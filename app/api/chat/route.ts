import { NextRequest } from 'next/server';
import { ChatOpenAI } from '@langchain/openai';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { retrieveKnowledge } from '../../../lib/rag';
import { checkRateLimit, extractEmail, hasNegativeSentiment, maskPii, requestsHuman } from '../../../lib/security';
import { saveLead, trackAnalytics } from '../../../lib/leads';

export const runtime = 'nodejs';

const memories = new Map<string, { role: 'user' | 'assistant'; content: string }[]>();

function ssePayload(payload: Record<string, unknown>) {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!checkRateLimit(ip)) {
	return new Response(ssePayload({ type: 'error', text: 'Please wait before sending another message.' }), {
	  status: 429,
	  headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' }
	});
  }

  const body = await request.json().catch(() => null);
  const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 2000) : '';
  const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.slice(0, 100) : crypto.randomUUID();
  if (!message) {
	return Response.json({ error: 'A message is required.' }, { status: 400 });
  }

  const email = extractEmail(message);
  if (email) {
	await saveLead({ name: '', email, company: '', need: 'Other', sessionId, question: message, source: 'chatbot' }).catch((error) =>
	  console.error('Lead save failed', error)
	);
  }

  const needsHuman = requestsHuman(message) || hasNegativeSentiment(message);
  if (needsHuman) {
	await trackAnalytics({ sessionId, question: message, humanFallback: true, leadCaptured: Boolean(email) });
	const calendly = process.env.NEXT_PUBLIC_CALENDLY_URL || 'https://calendly.com/dataverityai';
	return new Response(ssePayload({
	  type: 'human',
	  text: 'I understand. A DataVerityAI technology specialist can help you directly. Choose a time that works for you.',
	  calendly
	}), { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } });
  }

  if (!process.env.OPENAI_API_KEY) {
	await trackAnalytics({ sessionId, question: message, humanFallback: false, leadCaptured: Boolean(email) });
	return new Response(ssePayload({
	  type: 'token',
	  text: 'The AI chat is almost ready. Please configure OPENAI_API_KEY, or use WhatsApp to speak with our team.'
	}), { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } });
  }

  const maskedMessage = maskPii(message);
  const conversation = memories.get(sessionId) || [];
  conversation.push({ role: 'user', content: maskedMessage });
  const context = await retrieveKnowledge(maskedMessage);

  const systemPrompt = `You are the DataVerityAI BFSI technology assistant for CTOs and VPs of Technology.
Use only the approved company knowledge below. Be concise, accurate, and conversion-oriented.
Do not invent certifications, customer metrics, contracts, or case-study outcomes.
Do not store or train on personal data. Never claim that an activity is completed unless it is in the supplied context.
If the user asks for a price, explain the available engagement model and offer a consultation.
Approved knowledge:
${context || 'No approved context was retrieved; provide general information and suggest a consultation.'}`;

  const model = new ChatOpenAI({
	modelName: process.env.OPENAI_MODEL || 'gpt-4o-mini',
	temperature: 0.2,
	streaming: true
  });

  const history = conversation.slice(-10).flatMap((turn) =>
	turn.role === 'user' ? [new HumanMessage(turn.content)] : [new SystemMessage(`Previous assistant response: ${turn.content}`)]
  );

  const encoder = new TextEncoder();
  let assistantText = '';
  const stream = new ReadableStream({
	async start(controller) {
	  try {
		const response = await model.stream([new SystemMessage(systemPrompt), ...history]);
		for await (const chunk of response) {
		  const text = typeof chunk.content === 'string' ? chunk.content : '';
		  if (!text) continue;
		  assistantText += text;
		  controller.enqueue(encoder.encode(ssePayload({ type: 'token', text })));
		}
		conversation.push({ role: 'assistant', content: assistantText.slice(0, 2000) });
		if (conversation.length > 12) memories.set(sessionId, conversation.slice(-12));
		else memories.set(sessionId, conversation);
		await trackAnalytics({ sessionId, question: message, humanFallback: false, leadCaptured: Boolean(email) });
		controller.enqueue(encoder.encode(ssePayload({ type: 'done' })));
		controller.close();
	  } catch (error) {
		console.error('Chat streaming failed', error);
		controller.enqueue(encoder.encode(ssePayload({ type: 'error', text: 'I could not complete that request. Please try again or speak with our team.' })));
		controller.close();
	  }
	}
  });

  return new Response(stream, {
	headers: {
	  'Content-Type': 'text/event-stream',
	  'Cache-Control': 'no-cache, no-transform',
	  'Connection': 'keep-alive'
	}
  });
}
