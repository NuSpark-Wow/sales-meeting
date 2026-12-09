// The Sales Meeting — voice endpoint (Vercel serverless function)
// Needs Vercel environment variable: ELEVENLABS_API_KEY
// If the key is missing or a call fails, the page falls back to the browser's built-in voice.

function originAllowed(req) {
  const list = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!list.length) return true;
  const origin = req.headers.origin || req.headers.referer || '';
  if (!origin) return true;
  if (/\.vercel\.app/i.test(origin)) return true;
  return list.some(o => origin.startsWith(o));
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  if (!originAllowed(req)) return res.status(403).json({ error: 'Not allowed from this site' });
  if (!process.env.ELEVENLABS_API_KEY) return res.status(500).json({ error: 'Voice key not set' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const voiceId = String(body.voiceId || '');
    const text = String(body.text || '').slice(0, 2500);
    if (!/^[A-Za-z0-9]{10,40}$/.test(voiceId) || !text.trim()) return res.status(400).json({ error: 'Bad request' });

    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': process.env.ELEVENLABS_API_KEY,
        'Accept': 'audio/mpeg'
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_flash_v2_5',
        voice_settings: { stability: 0.5, similarity_boost: 0.75 }
      })
    });
    if (!r.ok) {
      console.error('ElevenLabs error', r.status, await r.text());
      return res.status(502).json({ error: 'Voice unavailable' });
    }
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(buf);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Voice error' });
  }
};
