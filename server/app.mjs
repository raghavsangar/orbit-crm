import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { STAGES, CHECKLIST, makeSeed } from './seed.mjs';
import { InputError, text, choice, amount, date, email } from './validation.mjs';
import { installAuth, publicUser, tokenHash } from './auth.mjs';
import { qualify, prioritize, responseDueAt } from './qualification.mjs';
import { installIntegrations } from './integrations.mjs';

const encode = JSON.stringify;
const isOpen = (client) => !['Won', 'Lost'].includes(client.stage);
function validateClient(input, existing, budgetTarget) {
  const v = { ...existing, ...input };
  const website = text(v.website ?? '', 'Website', 500, false);
  if (website) {
    try { if (!['http:', 'https:'].includes(new URL(website).protocol)) throw new Error(); }
    catch { throw new InputError('Website must start with http:// or https://.'); }
  }
  const onboarding = v.onboarding ?? CHECKLIST.map(() => false);
  if (!Array.isArray(onboarding) || onboarding.length !== CHECKLIST.length || onboarding.some((x) => typeof x !== 'boolean')) {
    throw new InputError('Invalid onboarding checklist.');
  }
  const address = v.email ? email(v.email) : '';
  const phone = text(v.phone ?? '', 'Phone', 40, false);
  if (!address && phone.replace(/\D/g, '').length < 7) throw new InputError('Provide an email address or a valid phone number.');
  const stage = choice(v.stage ?? 'New lead', STAGES, 'stage');
  const closedAt = !isOpen({ stage })
    ? existing?.stage === stage && existing.closedAt ? existing.closedAt : new Date().toISOString()
    : null;
  return {
    id: existing?.id ?? randomUUID(),
    company: text(v.company, 'Company', 100),
    name: text(v.name, 'Contact name', 100), email: address, phone, website,
    role: text(v.role ?? '', 'Role', 100, false),
    industry: text(v.industry ?? 'Other', 'Industry', 100),
    ownerId: existing?.ownerId ?? null, owner: existing?.owner ?? 'Unassigned',
    assignedAt: existing?.assignedAt ?? null, contactedAt: existing?.contactedAt ?? null,
    stage, closedAt, value: amount(v.value ?? 0),
    source: choice(v.source ?? 'Website', ['Referral', 'Website', 'LinkedIn', 'Outbound', 'Event', 'Other', 'Campaign', 'Meta'], 'source'),
    priority: choice(v.priority ?? 'Medium', ['Low', 'Medium', 'High'], 'priority'),
    closeDate: date(v.closeDate, 'expected close date'),
    ...qualify(v, budgetTarget),
    campaign: existing?.campaign ?? null, intakeProvider: existing?.intakeProvider ?? 'manual',
    consentAt: existing?.consentAt ?? null, responseDueAt: existing?.responseDueAt ?? null,
    onboarding, notes: existing?.notes ?? [],
    createdAt: existing?.createdAt ?? new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}
export function createApp({
  databasePath = ':memory:', seed = true, staticDir, publicOrigin,
  meta, metaFetch, autoProcessMeta = true,
} = {}) {
  if (publicOrigin) {
    const url = new URL(publicOrigin);
    if (url.protocol !== 'https:' || url.origin !== publicOrigin) throw new Error('ORBIT_PUBLIC_ORIGIN must be an HTTPS origin without a trailing slash or path.');
  }
  if (databasePath !== ':memory:') mkdirSync(dirname(resolve(databasePath)), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)));
    CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, clientId TEXT REFERENCES clients(id) ON DELETE CASCADE, data TEXT NOT NULL CHECK(json_valid(data)));
    CREATE TABLE IF NOT EXISTS activities (id TEXT PRIMARY KEY, clientId TEXT REFERENCES clients(id) ON DELETE SET NULL, data TEXT NOT NULL CHECK(json_valid(data)));
    CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS clients_owner_stage ON clients(json_extract(data,'$.ownerId'),json_extract(data,'$.stage'));
    CREATE INDEX IF NOT EXISTS tasks_client ON tasks(clientId);
    CREATE INDEX IF NOT EXISTS tasks_owner ON tasks(json_extract(data,'$.ownerId'));
    CREATE INDEX IF NOT EXISTS activities_client ON activities(clientId);
  `);
  const statements = Object.fromEntries(['clients', 'tasks', 'activities'].map((table) => [table, {
    all: db.prepare(`SELECT * FROM ${table}`), get: db.prepare(`SELECT * FROM ${table} WHERE id = ?`),
    remove: db.prepare(`DELETE FROM ${table} WHERE id = ?`),
    put: table === 'clients'
      ? db.prepare('INSERT INTO clients (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data')
      : db.prepare(`INSERT INTO ${table} (id,clientId,data) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET clientId=excluded.clientId,data=excluded.data`),
  }]));
  const put = (table, record) => table === 'clients'
    ? statements[table].put.run(record.id, encode(record))
    : statements[table].put.run(record.id, record.clientId || null, encode(record));
  const getSettings = () => ({ budgetTarget: 25000, ...JSON.parse(db.prepare('SELECT data FROM settings WHERE id=1').get().data) });
  const saveSettings = (settings) => db.prepare('INSERT INTO settings (id,data) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(encode(settings));
  const transaction = (callback) => {
    db.exec('BEGIN IMMEDIATE');
    try { const result = callback(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  const activity = (title, detail, kind, clientId = null) => put('activities', {
    id: randomUUID(), title, detail, kind, clientId, time: new Date().toISOString(),
  });
  if (!db.prepare('SELECT id FROM settings WHERE id=1').get()) {
    transaction(() => {
      const data = makeSeed();
      saveSettings({ ...data.settings, budgetTarget: 25000 });
      if (seed) for (const table of ['clients', 'tasks', 'activities']) data[table].forEach((item) => put(table, item));
    });
  }
  const app = express();
  app.disable('x-powered-by');
  if (publicOrigin) app.set('trust proxy', 'loopback');
  app.use((req, res, next) => {
    const host = req.get('host')?.toLowerCase();
    const hostname = req.hostname;
    const isLocal = ['127.0.0.1', 'localhost', '[::1]'].includes(hostname);
    const publicHost = publicOrigin && new URL(publicOrigin).host.toLowerCase();
    if (!isLocal && host !== publicHost) return res.status(403).json({ error: 'This host is not configured for the workspace.' });
    const origin = req.get('origin');
    const allowedOrigins = [publicOrigin, ...(isLocal ? [`http://${host}`] : [])].filter(Boolean);
    if (origin && !allowedOrigins.includes(origin)) return res.status(403).json({ error: 'Cross-origin requests are not allowed.' });
    res.set({
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    });
    if (publicOrigin && !isLocal) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  app.use(express.json({ limit: '128kb', verify: (req, _res, buffer) => { if (req.path === '/api/webhooks/meta') req.rawBody = buffer; } }));
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'Orbit CRM' }));
  const auth = installAuth({
    app, db, transaction, publicOrigin,
    onSetup: (user) => saveSettings({ ...getSettings(), name: user.name, email: user.email }),
    onAvailability: (id, active) => {
      if (!active) {
        for (const client of all('clients').filter((c) => c.ownerId === id && isOpen(c))) {
          setOwner(client, null);
          put('clients', client);
          activity('Lead returned to the queue', `${client.company}'s salesperson was deactivated.`, 'assignment', client.id);
        }
      }
      drainQueue();
    },
  });
  const hydrate = (table, record) => {
    if (table === 'clients') return {
      ...record, ownerId: record.ownerId ?? null, owner: record.ownerId ? auth.userById(record.ownerId)?.name ?? 'Unassigned' : 'Unassigned',
      ...qualify(record, getSettings().budgetTarget),
      campaign: record.campaign ?? null, contactedAt: record.contactedAt ?? null, responseDueAt: record.responseDueAt ?? null,
    };
    if (table === 'tasks') return { ...record, ownerId: record.ownerId ?? null, owner: record.ownerId ? auth.userById(record.ownerId)?.name ?? 'Unassigned' : 'Unassigned' };
    return record;
  };
  function all(table, user) {
    let rows;
    if (!user || user.role === 'admin') rows = statements[table].all.all();
    else if (table === 'clients') rows = db.prepare("SELECT * FROM clients WHERE json_extract(data,'$.ownerId')=?").all(user.id);
    else if (table === 'tasks') rows = db.prepare(`SELECT t.* FROM tasks t LEFT JOIN clients c ON c.id=t.clientId
      WHERE (t.clientId IS NOT NULL AND json_extract(c.data,'$.ownerId')=?) OR (t.clientId IS NULL AND json_extract(t.data,'$.ownerId')=?)`).all(user.id, user.id);
    else rows = db.prepare("SELECT a.* FROM activities a JOIN clients c ON c.id=a.clientId WHERE json_extract(c.data,'$.ownerId')=?").all(user.id);
    return rows.map((row) => hydrate(table, { ...JSON.parse(row.data), ...(table !== 'clients' ? { clientId: row.clientId } : {}) }));
  }
  const get = (table, id, user) => {
    const row = statements[table].get.get(id);
    if (!row) throw new InputError('This record no longer exists.', 404);
    const record = hydrate(table, JSON.parse(row.data));
    if (user?.role === 'sales') {
      const ownerId = table === 'clients' ? record.ownerId
        : record.clientId ? JSON.parse(statements.clients.get.get(record.clientId)?.data ?? '{}').ownerId : record.ownerId;
      if (ownerId !== user.id) throw new InputError('This record no longer exists.', 404);
    }
    return record;
  };
  const openCount = (id, exceptId = '') => db.prepare("SELECT count(*) AS n FROM clients WHERE json_extract(data,'$.ownerId')=? AND json_extract(data,'$.stage') NOT IN ('Won','Lost') AND id<>?").get(id, exceptId).n;
  const availableOwner = () => db.prepare(`
    SELECT u.*,count(c.id) AS openLeads FROM users u LEFT JOIN clients c
      ON json_extract(c.data,'$.ownerId')=u.id AND json_extract(c.data,'$.stage') NOT IN ('Won','Lost')
    WHERE u.role='sales' AND u.active=1 AND u.available=1
    GROUP BY u.id HAVING count(c.id)<u.capacity
    ORDER BY openLeads,u.lastAssigned,u.createdAt,u.id LIMIT 1
  `).get();
  function setOwner(client, ownerId) {
    const user = ownerId ? auth.userById(ownerId) : null;
    if (ownerId && (!user?.active || user.role !== 'sales')) throw new InputError('Choose an active salesperson.');
    if (user && isOpen(client) && openCount(user.id, client.id) >= user.capacity) throw new InputError('This salesperson has reached their open-lead capacity.', 409);
    const changed = client.ownerId !== (user?.id ?? null);
    client.ownerId = user?.id ?? null;
    client.owner = user?.name ?? 'Unassigned';
    if (changed) {
      client.assignedAt = user ? new Date().toISOString() : null;
      if (user) db.prepare('UPDATE users SET lastAssigned=(SELECT coalesce(max(lastAssigned),0)+1 FROM users) WHERE id=?').run(user.id);
      for (const row of db.prepare('SELECT * FROM tasks WHERE clientId=?').all(client.id)) {
        const task = JSON.parse(row.data);
        put('tasks', { ...task, ownerId: client.ownerId, owner: client.owner });
      }
    }
  }
  function drainQueue() {
    let count = 0;
    const queued = all('clients').filter((c) => !c.ownerId && isOpen(c)).sort(prioritize);
    for (const client of queued) {
      const owner = availableOwner();
      if (!owner) break;
      setOwner(client, owner.id);
      client.updatedAt = new Date().toISOString();
      put('clients', client);
      activity('Lead assigned', `${client.company} is now with ${owner.name}.`, 'assignment', client.id);
      count++;
    }
    return count;
  }
  const createClient = (input, ownerId, user, receivedAt) => {
    const client = validateClient(input, undefined, getSettings().budgetTarget);
    if (receivedAt) client.createdAt = receivedAt;
    if (user?.role === 'sales') setOwner(client, user.id);
    else setOwner(client, ownerId || availableOwner()?.id || null);
    client.responseDueAt = isOpen(client) ? responseDueAt(client.temperature, client.createdAt) : null;
    put('clients', client);
    if (isOpen(client)) put('tasks', {
      id: randomUUID(), clientId: client.id, title: `First contact: ${client.company}`, kind: 'first_contact',
      dueAt: client.responseDueAt, dueDate: client.responseDueAt.slice(0, 10),
      priority: client.temperature === 'Hot' ? 'High' : client.temperature === 'Cold' ? 'Low' : 'Medium',
      ownerId: client.ownerId, owner: client.owner, completed: false, createdAt: client.createdAt,
    });
    activity('A new relationship begins', `${client.company} joined your workspace${client.ownerId ? `, assigned to ${client.owner}` : ', awaiting an available salesperson'}.`, 'client', client.id);
    return client;
  };
  const ingestLead = (input, { provider, externalId, source, campaign, allowIncomplete = false, receivedAt }) => {
    const qualification = qualify(input, getSettings().budgetTarget);
    if (!allowIncomplete && !qualification.qualificationComplete) throw new InputError('Budget, startInMonths, locationStatus, and decisionAuthority are required for form intake.');
    const campaignInput = campaign ?? input.campaign ?? {};
    const normalized = {
      name: text(input.name, 'Contact name', 100), email: input.email ? email(input.email) : '',
      phone: text(input.phone ?? '', 'Phone', 40, false),
      company: text(input.company || input.name, 'Company', 100),
      ...qualification,
      campaign: {
        id: text(campaignInput.id ?? '', 'Campaign ID', 200, false), name: text(campaignInput.name ?? '', 'Campaign name', 150, false),
        adId: text(campaignInput.adId ?? '', 'Ad ID', 100, false), formId: text(campaignInput.formId ?? '', 'Form ID', 100, false),
      },
    };
    const fingerprint = tokenHash(encode({
      name: normalized.name, email: normalized.email, phone: normalized.phone, company: normalized.company,
      budget: normalized.budget, startInMonths: normalized.startInMonths, location: normalized.location,
      locationStatus: normalized.locationStatus, decisionAuthority: normalized.decisionAuthority, campaign: normalized.campaign,
    }));
    return transaction(() => {
      const previous = db.prepare('SELECT * FROM intake_events WHERE provider=? AND externalId=?').get(provider, externalId);
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new InputError('This submission ID has already been used with different details.', 409);
        return { duplicate: true, clientId: previous.clientId };
      }
      const expectedClose = new Date();
      expectedClose.setDate(expectedClose.getDate() + Math.ceil((normalized.startInMonths ?? 1) * 30));
      const client = createClient({
        ...normalized, source, stage: 'New lead', value: normalized.budget ?? 0,
        closeDate: expectedClose.toISOString().slice(0, 10),
      }, undefined, undefined, receivedAt);
      client.campaign = normalized.campaign;
      client.consentAt = new Date().toISOString();
      client.intakeProvider = provider;
      put('clients', client);
      db.prepare('INSERT INTO intake_events VALUES (?,?,?,?,?)').run(provider, externalId, fingerprint, client.id, client.createdAt);
      return { duplicate: false, clientId: client.id, temperature: client.temperature, score: client.leadScore, assignedTo: client.ownerId };
    });
  };
  const integrations = installIntegrations({
    app, db, requireAdmin: auth.requireAdmin, ingestLead, getSettings, publicOrigin, meta, metaFetch, autoProcessMeta,
  });
  app.use('/api', auth.requireUser);
  app.get('/api/state', (req, res) => {
    const team = db.prepare('SELECT * FROM users ORDER BY createdAt').all().map((user) => ({
      ...publicUser(user), openLeads: openCount(user.id),
    }));
    res.json({
      clients: all('clients', req.user).sort(prioritize),
      tasks: all('tasks', req.user).sort((a, b) => (a.dueAt ?? a.dueDate).localeCompare(b.dueAt ?? b.dueDate)),
      activities: all('activities', req.user).sort((a, b) => b.time.localeCompare(a.time)).slice(0, 100),
      settings: getSettings(), currentUser: req.user,
      team: req.user.role === 'admin' ? team : team.filter((user) => user.id === req.user.id),
    });
  });
  app.post('/api/clients', (req, res) => {
    if (req.user.role === 'sales' && req.body?.ownerId && req.body.ownerId !== req.user.id) throw new InputError('You can only create leads assigned to you.', 403);
    const client = transaction(() => createClient(req.body, req.body?.ownerId, req.user));
    res.status(201).json(client);
  });
  app.patch('/api/clients/:id', (req, res) => {
    const previous = get('clients', req.params.id, req.user);
    if (req.user.role === 'sales' && req.body?.ownerId !== undefined && req.body.ownerId !== previous.ownerId) throw new InputError('Only an administrator can reassign leads.', 403);
    const client = validateClient(req.body, previous, getSettings().budgetTarget);
    transaction(() => {
      if (req.body?.ownerId !== undefined && req.body.ownerId !== previous.ownerId) {
        setOwner(client, req.body.ownerId);
        activity('Lead reassigned', `${client.company} is now with ${client.owner}.`, 'assignment', client.id);
      } else if (client.ownerId && isOpen(client) && !isOpen(previous)) setOwner(client, client.ownerId);
      if (isOpen(client) && !client.contactedAt) {
        client.responseDueAt = responseDueAt(client.temperature, client.createdAt);
        let hasFirstContact = false;
        for (const row of db.prepare('SELECT * FROM tasks WHERE clientId=?').all(client.id)) {
          const task = JSON.parse(row.data);
          if (task.kind === 'first_contact') {
            hasFirstContact = true;
            put('tasks', { ...task, completed: false, dueAt: client.responseDueAt, dueDate: client.responseDueAt.slice(0, 10), priority: client.temperature === 'Hot' ? 'High' : client.temperature === 'Cold' ? 'Low' : 'Medium' });
          }
        }
        if (!hasFirstContact) put('tasks', {
          id: randomUUID(), clientId: client.id, title: `First contact: ${client.company}`, kind: 'first_contact',
          dueAt: client.responseDueAt, dueDate: client.responseDueAt.slice(0, 10),
          priority: client.temperature === 'Hot' ? 'High' : client.temperature === 'Cold' ? 'Low' : 'Medium',
          ownerId: client.ownerId, owner: client.owner, completed: false, createdAt: new Date().toISOString(),
        });
      }
      put('clients', client);
      if (client.stage !== previous.stage) activity(client.stage === 'Won' ? 'Another win for the team' : `Deal moved to ${client.stage}`, `${client.company}: ${previous.stage} to ${client.stage}.`, client.stage === 'Won' ? 'won' : 'stage', client.id);
      else if (encode(client.onboarding) !== encode(previous.onboarding)) activity('Onboarding progress updated', `${client.company}: ${client.onboarding.filter(Boolean).length} of ${CHECKLIST.length} steps complete.`, 'checklist', client.id);
      else activity('Client details updated', `${client.company}'s record is up to date.`, 'client', client.id);
      if (!isOpen(client)) {
        for (const row of db.prepare('SELECT * FROM tasks WHERE clientId=?').all(client.id)) {
          const task = JSON.parse(row.data);
          if (task.kind === 'first_contact') put('tasks', { ...task, completed: true });
        }
        drainQueue();
      } else if (previous.ownerId && client.ownerId && previous.ownerId !== client.ownerId) drainQueue();
    });
    res.json(client);
  });
  const markContacted = (client) => {
    if (!client.contactedAt) {
      client.contactedAt = new Date().toISOString();
      client.updatedAt = client.contactedAt;
      put('clients', client);
      activity('First contact recorded', `${client.company} received a first response.`, 'contact', client.id);
    }
    for (const row of db.prepare('SELECT * FROM tasks WHERE clientId=?').all(client.id)) {
      const task = JSON.parse(row.data);
      if (task.kind === 'first_contact' && !task.completed) put('tasks', { ...task, completed: true });
    }
  };
  app.post('/api/clients/:id/contact', (req, res) => {
    const client = get('clients', req.params.id, req.user);
    transaction(() => markContacted(client));
    res.json(client);
  });
  app.delete('/api/clients/:id', auth.requireAdmin, (req, res) => {
    const client = get('clients', req.params.id);
    transaction(() => {
      statements.clients.remove.run(client.id);
      activity('Client removed', `${client.company} and their follow-up tasks were removed.`, 'client');
      drainQueue();
    });
    res.status(204).end();
  });
  app.post('/api/clients/:id/notes', (req, res) => {
    const client = get('clients', req.params.id, req.user);
    const note = { id: randomUUID(), text: text(req.body?.text, 'Note', 4000), author: req.user.name, createdAt: new Date().toISOString() };
    client.notes.unshift(note);
    client.updatedAt = note.createdAt;
    transaction(() => { put('clients', client); activity('A note for the next conversation', `A note was added to ${client.company}.`, 'note', client.id); });
    res.status(201).json(note);
  });
  app.post('/api/leads/distribute', auth.requireAdmin, (_req, res) => res.json({ assigned: transaction(drainQueue) }));
  const validateTask = (input, existing, user) => {
    const v = { ...existing, ...input };
    const clientId = v.clientId || null;
    let client;
    if (clientId) {
      if (typeof clientId !== 'string') throw new InputError('Choose a valid client.');
      client = get('clients', clientId, user);
    }
    if (v.completed !== undefined && typeof v.completed !== 'boolean') throw new InputError('Invalid task status.');
    const ownerId = client ? client.ownerId : user.role === 'sales' ? user.id : v.ownerId || user.id;
    const owner = ownerId ? auth.userById(ownerId) : null;
    if (ownerId && !owner?.active) throw new InputError('Choose an active task owner.');
    if (user.role === 'sales' && input.ownerId && input.ownerId !== user.id) throw new InputError('You can only assign your own tasks.', 403);
    return {
      id: existing?.id ?? randomUUID(), title: text(v.title, 'Task title', 200), clientId,
      dueDate: date(v.dueDate, 'due date'), dueAt: existing?.dueAt ?? null, kind: existing?.kind ?? 'follow_up',
      priority: choice(v.priority ?? 'Medium', ['Low', 'Medium', 'High'], 'priority'),
      ownerId, owner: owner?.name ?? 'Unassigned', completed: v.completed ?? false,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
  };
  app.post('/api/tasks', (req, res) => {
    const task = validateTask(req.body, undefined, req.user);
    transaction(() => { put('tasks', task); activity('Your next step is set', task.title, 'task', task.clientId); });
    res.status(201).json(task);
  });
  app.patch('/api/tasks/:id', (req, res) => {
    const previous = get('tasks', req.params.id, req.user);
    const task = validateTask(req.body, previous, req.user);
    transaction(() => {
      put('tasks', task);
      if (task.completed !== previous.completed) {
        activity(task.completed ? 'One less thing on your list' : 'Task reopened', task.title, 'task', task.clientId);
        if (task.completed && task.kind === 'first_contact' && task.clientId) markContacted(get('clients', task.clientId, req.user));
      }
    });
    res.json(task);
  });
  app.delete('/api/tasks/:id', (req, res) => { get('tasks', req.params.id, req.user); statements.tasks.remove.run(req.params.id); res.status(204).end(); });
  app.patch('/api/settings', auth.requireAdmin, (req, res) => {
    const v = { ...getSettings(), ...req.body };
    const budgetTarget = amount(v.budgetTarget, 'Target budget');
    if (!budgetTarget) throw new InputError('Target budget must be greater than zero.');
    const settings = { ...getSettings(), workspace: text(v.workspace, 'Workspace name', 100), goal: amount(v.goal, 'Revenue goal'), budgetTarget };
    saveSettings(settings);
    res.json(settings);
  });
  app.get('/api/export', (req, res) => {
    const escape = (v) => {
      let value = String(v ?? '');
      const firstCharacter = [...value].find((character) => character.trim() && character.charCodeAt(0) > 31);
      if (firstCharacter && '=+-@'.includes(firstCharacter)) value = `'${value}`;
      return `"${value.replaceAll('"', '""')}"`;
    };
    const fields = ['company', 'name', 'email', 'phone', 'industry', 'stage', 'value', 'owner', 'source', 'temperature', 'leadScore', 'budget', 'startInMonths', 'location', 'locationStatus', 'decisionAuthority', 'closeDate', 'closedAt', 'contactedAt', 'responseDueAt'];
    const csv = [fields, ...all('clients', req.user).sort(prioritize).map((client) => fields.map((field) => client[field]))].map((row) => row.map(escape).join(',')).join('\r\n');
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="orbit-clients.csv"' }).send(`\uFEFF${csv}`);
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));
  if (staticDir) {
    app.use(express.static(staticDir));
    app.get('/{*path}', (_req, res) => res.sendFile(resolve(staticDir, 'index.html')));
  }
  app.use((error, _req, res, _next) => {
    if (error instanceof InputError) return res.status(error.status).json({ error: error.message });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    console.error('Request failed:', error.name);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return { app, processMetaJobs: integrations.processMetaJobs, close: async () => { await integrations.close(); db.close(); } };
}
