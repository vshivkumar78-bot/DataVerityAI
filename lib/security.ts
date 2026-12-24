const buckets = new Map<string, { count: number; expiresAt: number }>();

export function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = buckets.get(ip);
  if (!entry || entry.expiresAt <= now) {
	buckets.set(ip, { count: 1, expiresAt: now + 60_000 });
	return true;
  }
  if (entry.count >= 20) return false;
  entry.count += 1;
  return true;
}

export function maskPii(text: string): string {
  return text
	.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email masked]')
	.replace(/\b(?:\+?1[-.( ]?)?(?:\d[-(). ]?){9}\d\b/g, '[phone masked]')
	.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[SSN masked]');
}

export function extractEmail(text: string): string | null {
  const match = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0] : null;
}

export function requestsHuman(text: string): boolean {
  return /\b(human|person|representative|agent|human agent|talk to someone|contact me|speak with)\b/i.test(text);
}

export function hasNegativeSentiment(text: string): boolean {
  return /\b(angry|frustrated|disappointed|unhappy|terrible|worst|scam|breach|cancel|complaint|bad experience|not satisfied)\b/i.test(text);
}
