// The Sales Meeting — AI endpoint (Vercel serverless function)
// Needs Vercel environment variable: ANTHROPIC_API_KEY
// Optional: ANTHROPIC_MODEL (defaults below)
// Optional: ALLOWED_ORIGINS = comma list of sites allowed to use it,
//   e.g. https://nusparklearnwow.com,https://nusparkpublishing.com

const DEFAULT_MODEL = 'claude-sonnet-5-5';

function originAllowed(req) {
  const list = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!list.length) return true;
  const origin = req.headers.origin || req.headers.referer || '';
  if (!origin) return true; // same-origin requests from the tool itself
  if (/\.vercel\.app/i.test(origin)) return true;
  return list.some(o => origin.startsWith(o));
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  if (!originAllowed(req)) return res.status(403).json({ error: 'Not allowed from this site' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: 'The AI key is not set up yet.' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const system = String(body.system || '').slice(0, 20000);
    const messages = Array.isArray(body.messages) ? body.messages.slice(-40) : [];
    const max_tokens = Math.min(Math.max(parseInt(body.max_tokens, 10) || 1500, 100), 4000);

    const clean = messages
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map(m => ({ role: m.role, content: m.content.slice(0, 20000) }));
    if (!clean.length || clean[0].role !== 'user') return res.status(400).json({ error: 'Nothing to send' });

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL,
        max_tokens,
        thinking: { type: 'disabled' }, // no hidden thinking first: faster, and it can't use up the room for the answer
        system,
        messages: clean
      })
    });

    const data = await r.json();
    if (!r.ok) {
      console.error('Anthropic error', data);
      return res.status(502).json({ error: 'The team had trouble answering. Please try again.' });
    }
    const text = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
    return res.status(200).json({ text });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};
