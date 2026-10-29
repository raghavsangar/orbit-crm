import { createHmac, randomUUID } from 'node:crypto';
import { createLimiter, newToken, safeEqual, tokenHash } from './auth.mjs';
import { InputError, text, boolean } from './validation.mjs';

function normalizeMeta(lead) {
  const fields = Object.fromEntries((lead.field_data ?? []).map((field) => [field.name, field.values?.[0] ?? '']));
  const timeline = fields.start_in_months ?? fields.timeline;
  const timelines = { within_a_month: 1, within_1_month: 1, '1_3_months': 3, '1-3_months': 3, more_than_3_months: 6, over_3_months: 6 };
  const numericTimeline = timeline === undefined || timeline === '' ? null : Number(timeline);
  const months = Number.isFinite(numericTimeline) && numericTimeline !== null ? numericTimeline : timelines[timeline] ?? null;
  const budgetText = fields.budget ?? fields.project_budget;
  const budget = budgetText === undefined || budgetText === '' ? null : Number(String(budgetText).replaceAll(',', ''));
  const locationStatuses = { ready: 'ready', location_ready: 'ready', secured: 'secured', secured_preparing: 'secured', searching: 'searching', not_yet_secured: 'searching' };
  const authorities = { decision_maker: 'decision_maker', joint: 'joint', joint_decision_maker: 'joint', researching: 'researching' };
  return {
    name: fields.full_name || fields.name || `${fields.first_name ?? ''} ${fields.last_name ?? ''}`.trim(),
    company: fields.company_name || '', email: fields.email || '', phone: fields.phone_number || '',
    budget, startInMonths: months, location: fields.location || fields.city || '',
    locationStatus: locationStatuses[fields.location_status] ?? 'unknown',
    decisionAuthority: authorities[fields.decision_authority] ?? 'unknown',
    campaign: { id: lead.campaign_id ?? '', name: lead.campaign_name ?? '', adId: lead.ad_id ?? '', formId: lead.form_id ?? '' },
    consent: true,
  };
}
export function installIntegrations({ app, db, requireAdmin, ingestLead, getSettings, publicOrigin, meta = {}, metaFetch = fetch, autoProcessMeta = true }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, tokenHash TEXT NOT NULL UNIQUE,
      prefix TEXT NOT NULL, createdAt TEXT NOT NULL, lastUsedAt TEXT, revoked INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS lead_forms (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, campaign TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS intake_events (
      provider TEXT NOT NULL, externalId TEXT NOT NULL, fingerprint TEXT NOT NULL,
      clientId TEXT REFERENCES clients(id) ON DELETE SET NULL, createdAt TEXT NOT NULL,
      PRIMARY KEY(provider,externalId)
    );
    CREATE TABLE IF NOT EXISTS meta_jobs (
      id TEXT PRIMARY KEY, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0, nextAttemptAt INTEGER NOT NULL DEFAULT 0,
      error TEXT, createdAt TEXT NOT NULL, completedAt TEXT
    );
    CREATE INDEX IF NOT EXISTS meta_jobs_queue ON meta_jobs(status,nextAttemptAt);
  `);
  if (!db.prepare('SELECT id FROM lead_forms LIMIT 1').get()) {
    db.prepare('INSERT INTO lead_forms (id,name,campaign) VALUES (?,?,?)')
      .run(newToken().slice(0, 32), 'Project enquiry', 'Website enquiries');
  }
  const formById = (id) => {
    const form = db.prepare('SELECT * FROM lead_forms WHERE id=? AND enabled=1').get(id);
    if (!form) throw new InputError('This form is not available.', 404);
    if (!db.prepare('SELECT id FROM users LIMIT 1').get()) throw new InputError('This workspace is not accepting enquiries yet.', 503);
    return form;
  };
  app.get('/api/forms/:id', (req, res) => {
    const form = formById(req.params.id);
    res.json({ id: form.id, name: form.name, workspace: getSettings().workspace, campaign: form.campaign });
  });
  app.post('/api/forms/:id/leads', createLimiter(30, 60000), (req, res) => {
    const form = formById(req.params.id);
    if (req.body?.websiteTrap) throw new InputError('Unable to accept this enquiry.');
    const externalId = text(req.body?.submissionId, 'Submission ID', 100);
    if (req.body?.consent !== true) throw new InputError('Please agree to be contacted about your enquiry.');
    ingestLead(req.body, { provider: `form:${form.id}`, externalId, source: 'Website', campaign: { name: form.campaign, formId: form.id } });
    res.status(202).json({ accepted: true, reference: externalId });
  });
  app.post('/api/leads/intake', createLimiter(600, 60000), (req, res) => {
    const token = req.get('x-api-key') ?? req.get('authorization')?.replace(/^Bearer /, '');
    if (!token || token.length > 200) throw new InputError('A valid intake API key is required.', 401);
    const key = db.prepare('SELECT * FROM api_keys WHERE tokenHash=? AND revoked=0').get(tokenHash(token));
    if (!key) throw new InputError('A valid intake API key is required.', 401);
    const externalId = text(req.get('idempotency-key') ?? req.body?.externalId, 'External submission ID', 200);
    if (req.body?.consent !== true) throw new InputError('Confirm consent to contact the lead by setting consent to true.');
    const result = ingestLead(req.body, { provider: `api:${key.id}`, externalId, source: 'Campaign' });
    db.prepare('UPDATE api_keys SET lastUsedAt=? WHERE id=?').run(new Date().toISOString(), key.id);
    res.status(result.duplicate ? 200 : 201).json(result);
  });
  app.post('/api/integrations/keys', requireAdmin, (req, res) => {
    const name = text(req.body?.name, 'Integration name', 100);
    const token = `orb_${newToken()}`;
    const key = { id: randomUUID(), name, prefix: token.slice(0, 12), createdAt: new Date().toISOString() };
    db.prepare('INSERT INTO api_keys (id,name,tokenHash,prefix,createdAt) VALUES (?,?,?,?,?)')
      .run(key.id, name, tokenHash(token), key.prefix, key.createdAt);
    res.status(201).json({ ...key, token });
  });
  app.delete('/api/integrations/keys/:id', requireAdmin, (req, res) => {
    if (!db.prepare('UPDATE api_keys SET revoked=1 WHERE id=?').run(req.params.id).changes) throw new InputError('Key not found.', 404);
    res.status(204).end();
  });
  app.post('/api/integrations/forms', requireAdmin, (req, res) => {
    const id = newToken().slice(0, 32);
    db.prepare('INSERT INTO lead_forms (id,name,campaign) VALUES (?,?,?)')
      .run(id, text(req.body?.name, 'Form name', 100), text(req.body?.campaign, 'Campaign name', 150));
    res.status(201).json({ id });
  });
  app.patch('/api/integrations/forms/:id', requireAdmin, (req, res) => {
    const enabled = boolean(req.body?.enabled, 'Enabled');
    if (!db.prepare('UPDATE lead_forms SET enabled=? WHERE id=?').run(Number(enabled), req.params.id).changes) throw new InputError('Form not found.', 404);
    res.json({ ok: true });
  });
  const required = ['appSecret', 'verifyToken', 'pageToken', 'pageId', 'graphVersion'];
  const missing = required.filter((key) => !meta[key]);
  const configured = missing.length === 0;
  if (meta.graphVersion && !/^v\d+\.\d+$/.test(meta.graphVersion)) throw new Error('META_GRAPH_VERSION must use the format vNN.N.');
  if (meta.pageId && !/^\d+$/.test(meta.pageId)) throw new Error('META_PAGE_ID must be numeric.');
  app.get('/api/integrations', requireAdmin, (_req, res) => res.json({
    publicOrigin: publicOrigin ?? null,
    keys: db.prepare('SELECT id,name,prefix,createdAt,lastUsedAt,revoked FROM api_keys ORDER BY createdAt DESC').all(),
    forms: db.prepare('SELECT * FROM lead_forms').all().map((form) => ({ ...form, enabled: Boolean(form.enabled) })),
    meta: { configured, missing, graphVersion: meta.graphVersion ?? null, pageId: meta.pageId ?? null },
    jobs: db.prepare('SELECT id,status,attempts,error,createdAt,completedAt FROM meta_jobs ORDER BY createdAt DESC LIMIT 30').all(),
  }));
  app.get('/api/webhooks/meta', (req, res) => {
    if (!meta.verifyToken) throw new InputError('Meta integration is not configured.', 503);
    if (req.query['hub.mode'] !== 'subscribe' || typeof req.query['hub.verify_token'] !== 'string'
      || !safeEqual(req.query['hub.verify_token'], meta.verifyToken) || typeof req.query['hub.challenge'] !== 'string') {
      throw new InputError('Webhook verification failed.', 403);
    }
    res.type('text/plain').send(req.query['hub.challenge']);
  });
  app.post('/api/webhooks/meta', createLimiter(1200, 60000), (req, res) => {
    if (!configured) throw new InputError('Meta integration is not configured.', 503);
    const signature = req.get('x-hub-signature-256');
    const expected = `sha256=${createHmac('sha256', meta.appSecret).update(req.rawBody ?? Buffer.alloc(0)).digest('hex')}`;
    if (!signature || !safeEqual(signature, expected)) throw new InputError('Invalid webhook signature.', 403);
    if (req.body?.object !== 'page' || !Array.isArray(req.body.entry)) throw new InputError('Invalid Meta webhook.');
    const insert = db.prepare('INSERT OR IGNORE INTO meta_jobs (id,payload,createdAt) VALUES (?,?,?)');
    for (const entry of req.body.entry) {
      if (String(entry.id) !== meta.pageId) continue;
      for (const change of entry.changes ?? []) {
        if (change.field !== 'leadgen') continue;
        const id = String(change.value?.leadgen_id ?? '');
        if (!/^\d{1,40}$/.test(id)) throw new InputError('Invalid Meta lead ID.');
        insert.run(id, JSON.stringify(change.value), new Date().toISOString());
      }
    }
    res.json({ received: true });
  });
  let processing = false;
  let stopped = false;
  let running = Promise.resolve();
  db.prepare("UPDATE meta_jobs SET status='pending' WHERE status='processing'").run();
  const processJobs = async () => {
    if (!configured || processing || stopped) return;
    processing = true;
    try {
      const jobs = db.prepare("SELECT * FROM meta_jobs WHERE status='pending' AND nextAttemptAt<=? ORDER BY createdAt LIMIT 10").all(Date.now());
      for (const job of jobs) {
        if (stopped) break;
        db.prepare("UPDATE meta_jobs SET status='processing',attempts=attempts+1 WHERE id=?").run(job.id);
        try {
          const url = new URL(`https://graph.facebook.com/${meta.graphVersion}/${job.id}`);
          url.searchParams.set('fields', 'id,created_time,ad_id,form_id,campaign_id,campaign_name,field_data');
          const response = await metaFetch(url, { headers: { Authorization: `Bearer ${meta.pageToken}` }, signal: AbortSignal.timeout(8000) });
          if (!response.ok) throw new Error(`Meta retrieval returned HTTP ${response.status}. Check the Page token and lead retrieval permissions.`);
          const lead = await response.json();
          if (String(lead.id) !== job.id || !Array.isArray(lead.field_data)) throw new Error('Meta returned an invalid lead record.');
          ingestLead(normalizeMeta(lead), { provider: 'meta', externalId: job.id, source: 'Meta', allowIncomplete: true, receivedAt: job.createdAt });
          db.prepare("UPDATE meta_jobs SET status='completed',error=NULL,completedAt=? WHERE id=?").run(new Date().toISOString(), job.id);
        } catch (error) {
          const attempts = job.attempts + 1;
          const message = error instanceof InputError || error.message?.startsWith('Meta ') ? error.message : 'Meta retrieval timed out or could not connect. The lead will be retried.';
          db.prepare('UPDATE meta_jobs SET status=?,error=?,nextAttemptAt=? WHERE id=?')
            .run(attempts >= 8 ? 'failed' : 'pending', message.slice(0, 300), Date.now() + Math.min(3600000, 15000 * 2 ** attempts), job.id);
        }
      }
    } finally { processing = false; }
  };
  app.post('/api/integrations/meta/jobs/:id/retry', requireAdmin, (req, res) => {
    if (!configured) throw new InputError('Configure Meta before retrying deliveries.', 503);
    const result = db.prepare("UPDATE meta_jobs SET status='pending',attempts=0,nextAttemptAt=0,error=NULL WHERE id=? AND status IN ('failed','pending')").run(req.params.id);
    if (!result.changes) throw new InputError('This delivery is not waiting for a retry.', 409);
    res.json({ queued: true });
  });
  const timer = autoProcessMeta && configured ? setInterval(() => { running = processJobs(); running.catch(() => console.error('Meta queue processing failed.')); }, 2000) : null;
  timer?.unref();
  return {
    processMetaJobs: processJobs,
    close: async () => { stopped = true; if (timer) clearInterval(timer); await running; },
  };
}
