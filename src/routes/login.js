import crypto from 'node:crypto';
import { config } from '../config.js';
import { HttpError } from '../errors.js';

const COOKIE = 'ops_session';
const TWELVE_HOURS = 12 * 60 * 60 * 1000;

const sign = (value) => crypto.createHmac('sha256', config.sessionSecret).update(value).digest('hex');

// Compare hashes in constant time, so response time says nothing about the secret.
function sameText(a, b) {
  const hash = (value) => crypto.createHash('sha256').update(String(value)).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
}

// The cookie is "expiry.signature". Nobody can change the expiry without the server's secret.
export function login(req, res) {
  const { username, password } = req.body ?? {};
  const configured = config.opsUsername && config.opsPassword && config.sessionSecret;
  if (!configured || !sameText(username, config.opsUsername) || !sameText(password, config.opsPassword)) {
    throw new HttpError(401, 'Wrong username or password.');
  }
  const expiry = String(Date.now() + TWELVE_HOURS);
  res.cookie(COOKIE, `${expiry}.${sign(expiry)}`, {
    httpOnly: true, sameSite: 'lax', secure: config.publicUrl.startsWith('https'), maxAge: TWELVE_HOURS,
  });
  res.json({ ok: true });
}

export function logout(req, res) {
  res.clearCookie(COOKIE);
  res.json({ ok: true });
}

export function requireLogin(req, res, next) {
  const cookies = (req.headers.cookie ?? '').split('; ');
  const value = cookies.find((cookie) => cookie.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? '';
  const [expiry, signature] = value.split('.');
  const valid = config.sessionSecret && expiry && signature
    && sameText(signature, sign(expiry)) && Number(expiry) > Date.now();
  if (!valid) throw new HttpError(401, 'Please sign in.');
  next();
}
