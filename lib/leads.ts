import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';

const dataDirectory = path.join(process.cwd(), 'data');

async function appendJson(fileName: string, record: Record<string, unknown>) {
  await fs.mkdir(dataDirectory, { recursive: true });
  const filePath = path.join(dataDirectory, fileName);
  let records: Record<string, unknown>[] = [];
  try {
	records = JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch (error) {
	if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  records.push(record);
  await fs.writeFile(filePath, JSON.stringify(records, null, 2), 'utf8');
}

export type LeadInput = {
  name: string;
  email: string;
  company: string;
  phone?: string;
  need: string;
  timeline?: string;
  sessionId: string;
  question?: string;
  source: string;
};

export async function saveLead(input: LeadInput): Promise<{ persisted: boolean; notificationSent: boolean; notificationConfigured: boolean; notificationFailed?: boolean }> {
  let persisted = false;
  if (process.env.DATABASE_URL) {
	const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false });
	try {
	  await pool.query(`
		CREATE TABLE IF NOT EXISTS leads (
		  id SERIAL PRIMARY KEY,
		  name TEXT NOT NULL DEFAULT '',
		  email TEXT NOT NULL,
		  company TEXT NOT NULL DEFAULT '',
		  phone TEXT,
		  need TEXT NOT NULL DEFAULT '',
		  timeline TEXT,
		  session_id TEXT NOT NULL,
		  question TEXT,
		  source TEXT,
		  created_at TIMESTAMPTZ DEFAULT NOW()
		)
	  `);
	  await pool.query(`
		ALTER TABLE leads ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '',
		ADD COLUMN IF NOT EXISTS company TEXT NOT NULL DEFAULT '',
		ADD COLUMN IF NOT EXISTS phone TEXT,
		ADD COLUMN IF NOT EXISTS need TEXT NOT NULL DEFAULT '',
		ADD COLUMN IF NOT EXISTS timeline TEXT
	  `);
	  await pool.query(
		'INSERT INTO leads (name, email, company, phone, need, timeline, session_id, question, source) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
		[input.name, input.email, input.company, input.phone || null, input.need, input.timeline || null, input.sessionId, input.question || null, input.source]
	  );
	  persisted = true;
	} catch (error) {
	  console.error('Lead database write failed', error);
	} finally {
	  await pool.end();
	}
  } else if (process.env.NODE_ENV !== 'production') {
	await appendJson('leads.json', { ...input, createdAt: new Date().toISOString() });
	persisted = true;
  } else {
	console.warn('Lead database is not configured; production leads will only be emailed when email delivery is configured.');
  }

  if (!process.env.RESEND_API_KEY) return { persisted, notificationSent: false, notificationConfigured: false };

  const response = await fetch('https://api.resend.com/emails', {
	method: 'POST',
	headers: {
	  Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
	  'Content-Type': 'application/json'
	},
	body: JSON.stringify({
	  from: process.env.LEAD_FROM_EMAIL || 'DataVerityAI Website <onboarding@resend.dev>',
	  to: [process.env.NOTIFICATION_EMAIL || 'ssinfotechclass@gmail.com'],
	  subject: 'New DataVerityAI website inquiry',
	  text: `Name: ${input.name}\nEmail: ${input.email}\nCompany: ${input.company}\nPhone: ${input.phone || 'Not provided'}\nTechnology need: ${input.need}\nTimeline: ${input.timeline || 'Not provided'}\nSession: ${input.sessionId}\nMessage: ${input.question || 'Submitted via contact form'}\nSource: ${input.source}`
	})
  });
  if (!response.ok) {
	console.error(`Lead email notification failed with status ${response.status}`);
	return { persisted, notificationSent: false, notificationConfigured: true, notificationFailed: true };
  }
  return { persisted, notificationSent: true, notificationConfigured: true };
}

export async function trackAnalytics(record: { sessionId: string; question: string; humanFallback: boolean; leadCaptured: boolean }) {
  const event = { ...record, createdAt: new Date().toISOString() };
  if (process.env.NODE_ENV === 'production') {
    console.info('Chat analytics event', event);
    return;
  }
  await appendJson('analytics.json', event);
}
