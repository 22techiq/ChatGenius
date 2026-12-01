import crypto from 'node:crypto';

const json = (res, status, data) => res.status(status).json(data);

export default async function handler(req, res) {
  // The embeddable widget is installed on customer domains. No cookies are used.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'Method not allowed' });

  const scriptUrl = process.env.APPS_SCRIPT_URL;
  const sharedSecret = process.env.APPS_SCRIPT_SHARED_SECRET;
  if (!scriptUrl || !sharedSecret) return json(res, 503, { ok: false, error: 'API is not configured' });

  let payload = req.body;
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); } catch { return json(res, 400, { ok: false, error: 'Invalid JSON' }); }
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || typeof payload.action !== 'string') {
    return json(res, 400, { ok: false, error: 'A valid action is required' });
  }

  // Apps Script Web Apps do not reliably expose custom request headers, so
  // carry the HMAC signature in a server-to-server JSON envelope.
  const timestamp = String(Date.now());
  const canonical = timestamp + '.' + JSON.stringify(payload);
  const signature = crypto.createHmac('sha256', sharedSecret).update(canonical).digest('base64');
  const body = JSON.stringify({ ...payload, _gatewayTimestamp: timestamp, _gatewaySignature: signature });

  try {
    const upstream = await fetch(scriptUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CG-Gateway': 'vercel'
      },
      body,
      redirect: 'follow',
      signal: AbortSignal.timeout(25000)
    });
    const text = await upstream.text();
    let data;
    try { data = JSON.parse(text); } catch { return json(res, 502, { ok: false, error: 'Backend returned an invalid response' }); }
    return json(res, upstream.ok ? 200 : upstream.status, data);
  } catch (err) {
    return json(res, 502, { ok: false, error: 'Backend is temporarily unavailable' });
  }
}
