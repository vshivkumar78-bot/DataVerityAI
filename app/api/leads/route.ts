import { NextRequest, NextResponse } from 'next/server';
import { saveLead, trackAnalytics } from '../../../lib/leads';
import { checkRateLimit } from '../../../lib/security';

export const runtime = 'nodejs';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const allowedNeeds = new Set([
  'Core banking modernization',
  'Data engineering',
  'AI and GenAI',
  'Quality engineering',
  'Cloud and managed services',
  'Cybersecurity and compliance',
  'Other'
]);

function clean(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!checkRateLimit(ip)) {
	return NextResponse.json({ error: 'Too many requests. Please try again shortly.' }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
	return NextResponse.json({ error: 'Please provide your contact details.' }, { status: 400 });
  }

  const name = clean(body.name, 120);
  const email = clean(body.email, 254).toLowerCase();
  const company = clean(body.company, 160);
  const phone = clean(body.phone, 40);
  const need = clean(body.need, 100);
  const timeline = clean(body.timeline, 100);
  const sessionId = clean(body.sessionId, 100) || crypto.randomUUID();
  const question = clean(body.question, 1000);
  const consent = body.consent === true;

  if (!name || !company || !need || !emailPattern.test(email) || !allowedNeeds.has(need)) {
	return NextResponse.json({ error: 'Enter your name, valid work email, company, and a technology need.' }, { status: 400 });
  }
  if (!consent) {
	return NextResponse.json({ error: 'Please consent to DataVerityAI using these details to respond to your inquiry.' }, { status: 400 });
  }

  try {
	const result = await saveLead({
	  name,
	  email,
	  company,
	  phone,
	  need,
	  timeline,
	  sessionId,
	  question,
	  source: 'website-chatbot'
	});
	await trackAnalytics({
	  sessionId,
	  question: `Lead captured: ${need}`,
	  humanFallback: false,
	  leadCaptured: true
	});

	return NextResponse.json({
	  ok: result.persisted || result.notificationSent,
	  persisted: result.persisted,
	  notificationSent: result.notificationSent,
	  notificationConfigured: result.notificationConfigured,
	  contactEmail: process.env.NOTIFICATION_EMAIL || 'ssinfotechclass@gmail.com',
	  message: result.notificationSent
		? 'Thanks. Your details have been emailed to our team, who will follow up.'
		: result.notificationFailed
		  ? result.persisted
			? 'Your details were saved, but the email alert could not be delivered. Please email our team directly using the link below.'
			: 'The email alert could not be delivered and this site could not store your details. Please email our team directly using the link below.'
		  : result.persisted
			? 'Your details were saved, but automated email alerts are not configured yet. Email our team using the link below so they receive your inquiry.'
			: 'Automated email and lead storage are not configured on this website yet. Email our team using the link below so they receive your inquiry.'
	});
  } catch (error) {
	console.error('Website lead submission failed', error);
	return NextResponse.json({ error: 'We could not save your details right now. Please try again or use the consultation email.' }, { status: 500 });
  }
}
