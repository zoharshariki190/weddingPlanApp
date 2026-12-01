const { send, readBody, isAuthed, authRequired, authCookie, checkPassword } = require('../lib/http');

module.exports = async (req, res) => {
  if (req.method === 'GET') {
    return send(res, 200, { authRequired: authRequired(), authed: isAuthed(req) });
  }
  if (req.method === 'DELETE') {
    return send(res, 200, { ok: true }, { 'Set-Cookie': authCookie(true) });
  }
  if (req.method === 'POST') {
    const body = await readBody(req);
    if (!authRequired() || checkPassword(body.password)) {
      return send(res, 200, { ok: true }, { 'Set-Cookie': authCookie() });
    }
    await new Promise((r) => setTimeout(r, 600));
    return send(res, 401, { error: 'סיסמה שגויה' });
  }
  send(res, 405, { error: 'Method not allowed' });
};
