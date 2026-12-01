export default function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Method not allowed' });
  res.status(200).json({ ok: true, service: 'ChatGenius API', configured: Boolean(process.env.APPS_SCRIPT_URL && process.env.APPS_SCRIPT_SHARED_SECRET) });
}
