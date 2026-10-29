import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { InputError, text, email, boolean } from './validation.mjs';

const derive = promisify(scrypt);
const COOKIE = 'orbit_session';
const SESSION_MS = 8 * 60 * 60 * 1000;
const SCRYPT = { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
const dummyHash = `${'0'.repeat(32)}:${'0'.repeat(128)}`;
export const tokenHash = (value) => createHash('sha256').update(value).digest('hex');
export const newToken = () => randomBytes(32).toString('hex');
export function safeEqual(a, b) {
  const left = Buffer.from(String(a ?? ''));
  const right = Buffer.from(String(b ?? ''));
  return left.length === right.length && timingSafeEqual(left, right);
}
function password(value) {
  if (typeof value !== 'string' || value.length < 12 || value.length > 128) {
    throw new InputError('Use a password of 12 to 128 characters.');
  }
  return value;
}
async function hashPassword(value) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password(value), salt, 64, SCRYPT);
  return `${salt}:${hash.toString('hex')}`;
}
async function verifyPassword(value, stored) {
  if (typeof value !== 'string' || value.length > 128) return false;
  const [salt, expected] = stored.split(':');
  const actual = await derive(value, salt, 64, SCRYPT);
  return timingSafeEqual(actual, Buffer.from(expected, 'hex'));
}
export function publicUser(row) {
  return {
    id: row.id, name: row.name, email: row.email, role: row.role, active: Boolean(row.active),
    available: Boolean(row.available), capacity: row.capacity,
    passwordChangeRequired: Boolean(row.mustChangePassword), createdAt: row.createdAt,
  };
}
export function createLimiter(limit, windowMs) {
  const entries = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip;
    for (const [id, entry] of entries) if (entry.reset <= now) entries.delete(id);
    if (!entries.has(key) && entries.size >= 10000) {
      res.set('Retry-After', '60');
      return res.status(429).json({ error: 'Please try again in a minute.' });
    }
    const entry = entries.get(key) ?? { count: 0, reset: now + windowMs };
    entry.count += 1;
    entries.set(key, entry);
    if (entry.count > limit) {
      res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    next();
  };
}
export function installAuth({ app, db, transaction, onSetup, onAvailability, publicOrigin }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      passwordHash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','sales')),
      active INTEGER NOT NULL DEFAULT 1, available INTEGER NOT NULL DEFAULT 0,
      capacity INTEGER NOT NULL DEFAULT 25, mustChangePassword INTEGER NOT NULL DEFAULT 0,
      lastAssigned INTEGER NOT NULL DEFAULT 0, createdAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      tokenHash TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      csrf TEXT NOT NULL, expiresAt INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expiresAt);
    CREATE INDEX IF NOT EXISTS users_assignment ON users(role,active,available,lastAssigned);
  `);
  const userById = (id) => db.prepare('SELECT * FROM users WHERE id=?').get(id);
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: publicOrigin?.startsWith('https://') ?? false, path: '/' };
  const issueSession = (res, user) => {
    const token = newToken();
    const csrf = newToken();
    db.prepare('DELETE FROM sessions WHERE expiresAt <= ?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(tokenHash(token), user.id, csrf, Date.now() + SESSION_MS);
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: SESSION_MS });
    return { user: publicUser(user), csrf };
  };
  app.use('/api', (req, _res, next) => {
    const raw = req.get('cookie')?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    if (raw && /^[a-f0-9]{64}$/.test(raw)) {
      const session = db.prepare('SELECT * FROM sessions WHERE tokenHash=? AND expiresAt>?').get(tokenHash(raw), Date.now());
      const user = session && userById(session.userId);
      if (user?.active) { req.user = publicUser(user); req.session = session; }
    }
    next();
  });
  const requireSession = (req, _res, next) => {
    if (!req.user) throw new InputError('Please sign in to continue.', 401);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !safeEqual(req.get('x-csrf-token'), req.session.csrf)) {
      throw new InputError('Your security token has expired. Refresh and try again.', 403);
    }
    next();
  };
  const requireUser = (req, res, next) => requireSession(req, res, () => {
    if (req.user.passwordChangeRequired) throw new InputError('Change your temporary password before opening the workspace.', 403);
    next();
  });
  const requireAdmin = (req, res, next) => requireUser(req, res, () => {
    if (req.user.role !== 'admin') throw new InputError('Administrator access is required.', 403);
    next();
  });
  app.get('/api/auth/session', (req, res) => res.json({
    user: req.user ?? null, csrf: req.session?.csrf ?? null,
    setupRequired: !db.prepare('SELECT id FROM users LIMIT 1').get(),
  }));
  const authLimit = createLimiter(20, 15 * 60 * 1000);
  app.post('/api/auth/setup', authLimit, async (req, res) => {
    if (db.prepare('SELECT id FROM users LIMIT 1').get()) throw new InputError('The workspace already has an administrator.', 409);
    // Bootstrap is local-only, even when a public campaign endpoint is configured.
    if (req.get('host') !== `localhost:${req.socket.localPort}` && req.get('host') !== `127.0.0.1:${req.socket.localPort}`) {
      throw new InputError('Create the administrator from localhost before publishing the site.', 403);
    }
    const name = text(req.body?.name, 'Name', 100);
    const address = email(req.body?.email);
    const hash = await hashPassword(req.body?.password);
    const id = randomUUID();
    transaction(() => {
      if (db.prepare('SELECT id FROM users LIMIT 1').get()) throw new InputError('The workspace already has an administrator.', 409);
      db.prepare('INSERT INTO users (id,name,email,passwordHash,role,createdAt) VALUES (?,?,?,?,?,?)')
        .run(id, name, address, hash, 'admin', new Date().toISOString());
      onSetup({ id, name, email: address });
    });
    res.status(201).json(issueSession(res, userById(id)));
  });
  app.post('/api/auth/login', authLimit, async (req, res) => {
    const address = email(req.body?.email);
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(address);
    const valid = await verifyPassword(req.body?.password, user?.passwordHash ?? dummyHash);
    if (!valid || !user?.active) throw new InputError('Email or password is incorrect.', 401);
    if (req.session) db.prepare('DELETE FROM sessions WHERE tokenHash=?').run(req.session.tokenHash);
    res.json(issueSession(res, user));
  });
  app.post('/api/auth/logout', requireSession, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE tokenHash=?').run(req.session.tokenHash);
    res.clearCookie(COOKIE, cookieOptions).status(204).end();
  });
  app.post('/api/auth/password', requireSession, authLimit, async (req, res) => {
    const user = userById(req.user.id);
    if (!await verifyPassword(req.body?.currentPassword, user.passwordHash)) throw new InputError('Your current password is incorrect.');
    if (req.body?.currentPassword === req.body?.newPassword) throw new InputError('Choose a different password.');
    const hash = await hashPassword(req.body?.newPassword);
    transaction(() => {
      db.prepare('UPDATE users SET passwordHash=?,mustChangePassword=0 WHERE id=?').run(hash, user.id);
      db.prepare('DELETE FROM sessions WHERE userId=?').run(user.id);
    });
    res.json(issueSession(res, userById(user.id)));
  });
  app.post('/api/users', requireAdmin, async (req, res) => {
    const name = text(req.body?.name, 'Name', 100);
    const address = email(req.body?.email);
    if (db.prepare('SELECT id FROM users WHERE email=?').get(address)) throw new InputError('An account already uses this email.', 409);
    const capacity = req.body?.capacity ?? 25;
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 10000) throw new InputError('Capacity must be between 1 and 10,000 open leads.');
    const hash = await hashPassword(req.body?.password);
    const id = randomUUID();
    transaction(() => {
      if (db.prepare('SELECT id FROM users WHERE email=?').get(address)) throw new InputError('An account already uses this email.', 409);
      db.prepare('INSERT INTO users (id,name,email,passwordHash,role,capacity,mustChangePassword,createdAt) VALUES (?,?,?,?,?,?,1,?)')
        .run(id, name, address, hash, 'sales', capacity, new Date().toISOString());
    });
    res.status(201).json(publicUser(userById(id)));
  });
  app.patch('/api/users/:id', requireAdmin, async (req, res) => {
    const user = userById(req.params.id);
    if (!user || user.role !== 'sales') throw new InputError('Salesperson not found.', 404);
    const active = boolean(req.body?.active ?? Boolean(user.active), 'Active');
    const available = active && boolean(req.body?.available ?? Boolean(user.available), 'Available');
    const capacity = req.body?.capacity ?? user.capacity;
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 10000) throw new InputError('Capacity must be between 1 and 10,000 open leads.');
    const hash = req.body?.password === undefined ? null : await hashPassword(req.body.password);
    transaction(() => {
      db.prepare('UPDATE users SET active=?,available=?,capacity=? WHERE id=?').run(Number(active), Number(available), capacity, user.id);
      if (hash) db.prepare('UPDATE users SET passwordHash=?,mustChangePassword=1 WHERE id=?').run(hash, user.id);
      if (!active || hash) db.prepare('DELETE FROM sessions WHERE userId=?').run(user.id);
      onAvailability(user.id, active);
    });
    res.json(publicUser(userById(user.id)));
  });
  app.patch('/api/me/availability', requireUser, (req, res) => {
    if (req.user.role !== 'sales') throw new InputError('Only salespeople accept distributed leads.');
    const available = boolean(req.body?.available, 'Available');
    transaction(() => {
      db.prepare('UPDATE users SET available=? WHERE id=?').run(Number(available), req.user.id);
      onAvailability(req.user.id, true);
    });
    res.json(publicUser(userById(req.user.id)));
  });
  return { requireUser, requireAdmin, userById };
}
