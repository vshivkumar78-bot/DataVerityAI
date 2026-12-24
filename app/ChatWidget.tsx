'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';

type Message = { role: 'assistant' | 'user'; content: string };
type LeadDetails = { name: string; email: string; company: string; phone: string; need: string; timeline: string; consent: boolean };

function makeLeadEmailLink(details: LeadDetails, question: string) {
  const subject = encodeURIComponent('Website inquiry - DataVerityAI');
  const body = encodeURIComponent([
    `Name: ${details.name}`,
    `Work email: ${details.email}`,
    `Company: ${details.company}`,
    `Phone: ${details.phone || 'Not provided'}`,
    `Technology need: ${details.need}`,
    `Timeline: ${details.timeline || 'Not provided'}`,
    `Project details: ${question || 'Not provided'}`
  ].join('\\n'));
  return `mailto:ssinfotechclass@gmail.com?subject=${subject}&body=${body}`;
}

function makeSessionId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const [leadFormOpen, setLeadFormOpen] = useState(false);
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadStatus, setLeadStatus] = useState('');
  const [leadFallbackLink, setLeadFallbackLink] = useState('');
  const [leadDetails, setLeadDetails] = useState<LeadDetails>({ name: '', email: '', company: '', phone: '', need: '', timeline: '', consent: false });
  const [calendlyUrl, setCalendlyUrl] = useState(process.env.NEXT_PUBLIC_CALENDLY_URL || 'https://calendly.com/dataverityai');
  const [messages, setMessages] = useState<Message[]>([
	{ role: 'assistant', content: 'Hi! I can help with modernization, data, AI, quality engineering, cloud, or engagement options.' }
  ]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
	const stored = window.localStorage.getItem('dataverity-chat-session') || makeSessionId();
	window.localStorage.setItem('dataverity-chat-session', stored);
	setSessionId(stored);
  }, []);

  useEffect(() => {
	scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, open]);

  async function submit(event: FormEvent) {
	event.preventDefault();
	const question = input.trim();
	if (!question || loading) return;

	setInput('');
	setLoading(true);
	setMessages((current) => [...current, { role: 'user', content: question }, { role: 'assistant', content: '' }]);

	try {
	  const response = await fetch('/api/chat', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ message: question, sessionId })
	  });

	  if (!response.ok || !response.body) throw new Error('Chat request failed');
	  const reader = response.body.getReader();
	  const decoder = new TextDecoder();
	  let buffer = '';

	  while (true) {
		const { done, value } = await reader.read();
		buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
		const blocks = buffer.split('\n\n');
		buffer = blocks.pop() || '';

		for (const block of blocks) {
		  const line = block.trim();
		  if (!line.startsWith('data:')) continue;
		  const payload = JSON.parse(line.slice(5).trim());

		  if (payload.type === 'human') {
			setCalendlyUrl(payload.calendly || calendlyUrl);
			setMessages((current) => {
			  const next = [...current];
			  next[next.length - 1] = { role: 'assistant', content: `${payload.text}\n\n[Book a call](${payload.calendly || calendlyUrl})` };
			  return next;
			});
		  } else if (payload.type === 'token') {
			setMessages((current) => {
			  const next = [...current];
			  const last = next[next.length - 1];
			  next[next.length - 1] = { role: 'assistant', content: last.content + payload.text };
			  return next;
			});
		  } else if (payload.type === 'error') {
			setMessages((current) => {
			  const next = [...current];
			  next[next.length - 1] = { role: 'assistant', content: payload.text };
			  return next;
			});
		  }
		}
		if (done) break;
	  }
	} catch {
	  setMessages((current) => {
		const next = [...current];
		next[next.length - 1] = { role: 'assistant', content: 'I could not connect right now. Please try again or book a consultation.' };
		return next;
	  });
	} finally {
	  setLoading(false);
	}
  }

  async function submitLead(event: FormEvent) {
	event.preventDefault();
	if (leadSubmitting) return;
	setLeadSubmitting(true);
	setLeadStatus('');
	setLeadFallbackLink('');

	try {
	  const response = await fetch('/api/leads', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ ...leadDetails, sessionId, question: messages.filter((message) => message.role === 'user').at(-1)?.content || '' })
	  });
	  const result = await response.json();
	  if (!response.ok) throw new Error(result.error || 'Automated email could not be sent. Use the email link below.');
	  setLeadStatus(result.message);
	  setMessages((current) => [...current, { role: 'assistant', content: result.message }]);
	  if (!result.notificationSent) {
		setLeadFallbackLink(makeLeadEmailLink(leadDetails, messages.filter((message) => message.role === 'user').at(-1)?.content || ''));
	  }
	  if (result.notificationSent) setLeadFormOpen(false);
	} catch (error) {
	  setLeadStatus(`${error instanceof Error ? error.message : 'Automated email could not be sent.'} Please use the email link below to send your inquiry.`);
	  setLeadFallbackLink(makeLeadEmailLink(leadDetails, messages.filter((message) => message.role === 'user').at(-1)?.content || ''));
	} finally {
	  setLeadSubmitting(false);
	}
  }

  function renderText(text: string) {
	const match = text.match(/\[Book a call\]\(([^)]+)\)/);
	if (!match) return text;
	return <>{text.replace(match[0], '')} <a href={match[1]} target="_blank" rel="noopener">Book a call</a></>;
  }

  return (
	<div className="ai-chat-widget">
	  {open && (
		<section className="ai-chat-panel" aria-label="DataVerityAI chat">
		  <header className="ai-chat-header">
			<div className="ai-chat-title"><span className="ai-status" /> <div><strong>DataVerityAI Assistant</strong><small>Banking technology specialist</small></div></div>
			<button type="button" onClick={() => setOpen(false)} aria-label="Close chat">×</button>
		  </header>
		  <div className="ai-chat-messages" ref={scrollRef}>
			{messages.map((message, index) => (
			  <div className={`ai-message ${message.role}`} key={`${message.role}-${index}`}>
				{renderText(message.content)}
			  </div>
			))}
			{loading && messages[messages.length - 1]?.content === '' && <div className="ai-typing"><i /><i /><i /></div>}
		  </div>
		  {calendlyUrl && messages.some((message) => message.content.includes('Book a call')) && (
			<a className="ai-human-link" href={calendlyUrl} target="_blank" rel="noopener">Schedule with a specialist →</a>
		  )}
		  <button className="ai-lead-toggle" type="button" onClick={() => { setLeadFormOpen((value) => !value); setLeadStatus(''); }} aria-expanded={leadFormOpen}>
			{leadFormOpen ? 'Close contact form' : 'Share your project details'}
		  </button>
		  {leadFormOpen && (
			<form className="ai-lead-form" onSubmit={submitLead}>
			  <label>Name<input value={leadDetails.name} onChange={(event) => setLeadDetails({ ...leadDetails, name: event.target.value })} autoComplete="name" maxLength={120} required /></label>
			  <label>Work email<input type="email" value={leadDetails.email} onChange={(event) => setLeadDetails({ ...leadDetails, email: event.target.value })} autoComplete="email" maxLength={254} required /></label>
			  <label>Company<input value={leadDetails.company} onChange={(event) => setLeadDetails({ ...leadDetails, company: event.target.value })} autoComplete="organization" maxLength={160} required /></label>
			  <label>Phone <span>(optional)</span><input type="tel" value={leadDetails.phone} onChange={(event) => setLeadDetails({ ...leadDetails, phone: event.target.value })} autoComplete="tel" maxLength={40} /></label>
			  <label>Technology need<select value={leadDetails.need} onChange={(event) => setLeadDetails({ ...leadDetails, need: event.target.value })} required><option value="">Select an area</option><option>Core banking modernization</option><option>Data engineering</option><option>AI and GenAI</option><option>Quality engineering</option><option>Cloud and managed services</option><option>Cybersecurity and compliance</option><option>Other</option></select></label>
			  <label>Project timeline <span>(optional)</span><select value={leadDetails.timeline} onChange={(event) => setLeadDetails({ ...leadDetails, timeline: event.target.value })}><option value="">Select a timeline</option><option>As soon as possible</option><option>Within 1–3 months</option><option>Within 3–6 months</option><option>Exploring / not sure yet</option></select></label>
			  <label className="ai-consent"><input type="checkbox" checked={leadDetails.consent} onChange={(event) => setLeadDetails({ ...leadDetails, consent: event.target.checked })} required /><span>I agree that DataVerityAI may use these details to respond to my inquiry.</span></label>
			  {leadStatus && <p className="ai-lead-status" role="status">{leadStatus}</p>}
			  {leadFallbackLink && <a className="ai-lead-email-link" href={leadFallbackLink}>Email our team directly →</a>}
			  <button className="ai-lead-submit" type="submit" disabled={leadSubmitting}>{leadSubmitting ? 'Sending…' : 'Send details'}</button>
			</form>
		  )}
		  <form className="ai-chat-form" onSubmit={submit}>
			<label className="sr-only" htmlFor="ai-chat-input">Ask about DataVerityAI</label>
			<input
			  id="ai-chat-input"
			  value={input}
			  onChange={(event) => setInput(event.target.value)}
			  placeholder="Ask a technology question..."
			  maxLength={2000}
			  disabled={loading}
			/>
			<button type="submit" disabled={loading || !input.trim()} aria-label="Send message">→</button>
		  </form>
		  <div className="ai-chat-disclaimer">AI responses may need verification. Your data is not used to train models.</div>
		</section>
	  )}
	  <button className="ai-chat-toggle" type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label={open ? 'Close chat' : 'Open AI chat'}>
		<span>{open ? '×' : 'AI'}</span>
		{!open && <strong>Ask DataVerityAI</strong>}
	  </button>
	</div>
  );
}
