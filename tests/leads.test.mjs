import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { qualify, prioritize } from '../server/qualification.mjs';
import { fixture, salesperson, qualifiedLead, ADMIN } from './fixture.mjs';

test('timeline boundaries, score weights, missing data and priority ordering', () => {
  for (const [months, temperature, timelinePoints] of [[0, 'Hot', 40], [1, 'Hot', 40], [1.01, 'Warm', 25], [3, 'Warm', 25], [3.01, 'Cold', 10]]) {
    const result = qualify({ ...qualifiedLead, startInMonths: months });
    assert.equal(result.temperature, temperature);
    assert.equal(result.scoreBreakdown.timeline.points, timelinePoints);
    assert.equal(result.leadScore, timelinePoints + 60);
  }
  assert.equal(qualify({}).temperature, 'Unqualified');
  assert.equal(qualify({}).leadScore, 1);
  assert.equal(qualify(qualifiedLead).leadScore, 100);
  assert.equal(qualify({ ...qualifiedLead, budget: 12500 }).scoreBreakdown.budget.points, 20);
  assert.equal(qualify({ ...qualifiedLead, budget: 12499 }).scoreBreakdown.budget.points, 10);
  assert.equal(qualify({ ...qualifiedLead, budget: 0 }).scoreBreakdown.budget.points, 0);
  assert.throws(() => qualify({ startInMonths: -1 }));
  assert.throws(() => qualify({ startInMonths: '1' }));
  assert.throws(() => qualify({ locationStatus: 'rich_area' }));
  const sorted = [
    { id: 'c', temperature: 'Cold', leadScore: 100, createdAt: '2026-01-01' },
    { id: 'h', temperature: 'Hot', leadScore: 1, createdAt: '2026-01-01' },
    { id: 'w', temperature: 'Warm', leadScore: 90, createdAt: '2026-01-01' },
  ].sort(prioritize);
  assert.deepEqual(sorted.map((lead) => lead.id), ['h', 'w', 'c']);
});

test('authentication, CSRF protection, session revocation and bootstrap boundaries', async (t) => {
  const { request, anonymous } = await fixture(t, { setup: false });
  assert.equal((await anonymous('/state')).status, 401);
  assert.equal((await request('/auth/setup', 'POST', { ...ADMIN, password: 'short' })).status, 400);
  const setup = await request('/auth/setup', 'POST', ADMIN);
  assert.equal(setup.status, 201);
  assert.match(setup.headers.get('set-cookie'), /HttpOnly/);
  assert.match(setup.headers.get('set-cookie'), /SameSite=Lax/);
  assert.equal(setup.data.user.role, 'admin');
  assert.equal(setup.data.user.passwordHash, undefined);
  assert.equal((await anonymous('/auth/setup', 'POST', ADMIN)).status, 409);
  assert.equal((await request('/settings', 'PATCH', { goal: 1 }, { 'x-csrf-token': 'wrong' })).status, 403);
  assert.equal((await request('/auth/logout', 'POST')).status, 204);
  assert.equal((await request('/state')).status, 401);
  assert.equal((await request('/auth/login', 'POST', { ...ADMIN, password: 'not-the-password' })).status, 401);
  assert.equal((await request('/auth/login', 'POST', ADMIN)).status, 200);
});

test('salespeople see only their records and cannot reassign, administer or read another owner', async (t) => {
  const { request, newSession } = await fixture(t);
  const first = await salesperson(request, 1);
  const second = await salesperson(request, 2);
  const input = { company: 'First lead', name: 'Contact', email: 'test@example.com', closeDate: '2026-12-15' };
  const own = (await request('/clients', 'POST', { ...input, ownerId: first.id })).data;
  const other = (await request('/clients', 'POST', { ...input, company: 'Private other lead', ownerId: second.id })).data;
  const sales = newSession();
  const login = await sales('/auth/login', 'POST', { email: first.email, password: 'Temporary-test-only-2026!' });
  assert.equal(login.data.user.passwordChangeRequired, true);
  assert.equal((await sales('/state')).status, 403);
  assert.equal((await sales('/auth/password', 'POST', { currentPassword: 'Temporary-test-only-2026!', newPassword: 'Changed-test-only-2026!' })).status, 200);
  const state = (await sales('/state')).data;
  assert.deepEqual(state.clients.map((c) => c.id), [own.id]);
  assert.equal(state.team.length, 1);
  assert.ok(state.activities.every((a) => a.clientId === own.id));
  assert.equal((await sales(`/clients/${other.id}`, 'PATCH', { stage: 'Won' })).status, 404);
  assert.equal((await sales(`/clients/${other.id}/notes`, 'POST', { text: 'Not allowed' })).status, 404);
  assert.equal((await sales(`/clients/${own.id}`, 'PATCH', { ownerId: second.id })).status, 403);
  assert.equal((await sales(`/clients/${own.id}`, 'DELETE')).status, 403);
  assert.equal((await sales('/users', 'POST', {})).status, 403);
  assert.equal((await sales('/integrations')).status, 403);
  assert.equal((await sales('/settings', 'PATCH', { goal: 1 })).status, 403);
  assert.ok(!(await sales('/export')).data.includes('Private other lead'));
  const task = (await request('/state')).data.tasks.find((item) => item.clientId === other.id);
  assert.equal((await sales(`/tasks/${task.id}`, 'PATCH', { completed: true })).status, 404);
  assert.equal((await sales(`/clients/${own.id}/contact`, 'POST')).status, 200);
  const contacted = (await sales('/state')).data;
  assert.ok(contacted.clients[0].contactedAt);
  assert.ok(contacted.tasks[0].completed);
  await request(`/users/${first.id}`, 'PATCH', { active: false });
  assert.equal((await sales('/state')).status, 401);
  assert.equal((await request('/state')).data.clients.find((c) => c.id === own.id).ownerId, second.id);
});

test('intake distributes by capacity, pauses unavailable salespeople and deduplicates retries', async (t) => {
  const { request, anonymous } = await fixture(t);
  const first = await salesperson(request, 10, true, 2);
  const second = await salesperson(request, 11, true, 2);
  const paused = await salesperson(request, 12, false, 25);
  const key = (await request('/integrations/keys', 'POST', { name: 'Campaign connector' })).data;
  assert.equal((await anonymous('/leads/intake', 'POST', qualifiedLead)).status, 401);
  const intake = (id, body = {}) => anonymous('/leads/intake', 'POST', { ...qualifiedLead, ...body, externalId: id }, { 'x-api-key': key.token });
  const deliveries = [];
  for (let i = 0; i < 6; i++) deliveries.push(await intake(`event-${i}`, { name: `Lead ${i}`, startInMonths: i === 4 ? 6 : 1 }));
  assert.ok(deliveries.every((item) => item.status === 201));
  const state = (await request('/state')).data;
  assert.equal(state.clients.filter((c) => c.ownerId === first.id).length, 2);
  assert.equal(state.clients.filter((c) => c.ownerId === second.id).length, 2);
  assert.equal(state.clients.filter((c) => c.ownerId === paused.id).length, 0);
  assert.equal(state.clients.filter((c) => !c.ownerId).length, 2);
  assert.equal(state.tasks.length, 6);
  assert.ok(state.clients.every((c) => c.responseDueAt));
  assert.equal((await intake('event-0', { name: 'Lead 0' })).status, 200);
  assert.equal((await intake('event-0', { name: 'Different person' })).status, 409);
  assert.equal((await request('/state')).data.clients.length, 6);
  await request(`/clients/${deliveries[0].data.clientId}`, 'PATCH', { stage: 'Won' });
  const after = (await request('/state')).data;
  assert.ok(after.clients.find((c) => c.name === 'Lead 5').ownerId);
  assert.equal(after.clients.find((c) => c.name === 'Lead 4').ownerId, null);
  await request('/settings', 'PATCH', { budgetTarget: 60000 });
  assert.equal((await request('/state')).data.clients.find((c) => c.name === 'Lead 5').leadScore, 90);
  await request(`/integrations/keys/${key.id}`, 'DELETE');
  assert.equal((await intake('revoked')).status, 401);
});

test('public campaign forms validate, score server-side and never expose the workspace', async (t) => {
  const { request, anonymous } = await fixture(t);
  const form = (await request('/integrations')).data.forms[0];
  assert.equal((await anonymous(`/forms/${form.id}`)).status, 200);
  const input = { ...qualifiedLead, email: '', phone: '+1 555 010 1234', submissionId: 'public-1', leadScore: 10000, ownerId: 'attacker' };
  assert.equal((await anonymous(`/forms/${form.id}/leads`, 'POST', { ...input, consent: false })).status, 400);
  const result = await anonymous(`/forms/${form.id}/leads`, 'POST', input);
  assert.equal(result.status, 202);
  assert.deepEqual(Object.keys(result.data).sort(), ['accepted', 'reference']);
  const client = (await request('/state')).data.clients[0];
  assert.equal(client.leadScore, 100);
  assert.equal(client.ownerId, null);
  assert.equal(client.campaign.name, form.campaign);
  assert.equal((await anonymous(`/forms/${form.id}/leads`, 'POST', input)).status, 202);
  assert.equal((await request('/state')).data.clients.length, 1);
  await request(`/integrations/forms/${form.id}`, 'PATCH', { enabled: false });
  assert.equal((await anonymous(`/forms/${form.id}`)).status, 404);
  assert.equal((await anonymous('/state')).status, 401);
});

test('reopened opportunities retain a first-contact next step and timeline-based response targets', async (t) => {
  const { request } = await fixture(t);
  const lead = (await request('/clients', 'POST', { ...qualifiedLead, stage: 'Lost', closeDate: '2026-12-15' })).data;
  assert.equal((await request('/state')).data.tasks.length, 0);
  await request(`/clients/${lead.id}`, 'PATCH', { stage: 'Qualified' });
  let state = (await request('/state')).data;
  assert.equal(state.tasks.length, 1);
  assert.equal(state.tasks[0].completed, false);
  assert.equal(Date.parse(state.clients[0].responseDueAt) - Date.parse(lead.createdAt), 4 * 3600000);
  await request(`/clients/${lead.id}`, 'PATCH', { stage: 'Lost' });
  await request(`/clients/${lead.id}`, 'PATCH', { stage: 'New lead', startInMonths: 6 });
  state = (await request('/state')).data;
  assert.equal(state.tasks.length, 1);
  assert.equal(state.tasks[0].completed, false);
  assert.equal(state.tasks[0].priority, 'Low');
  assert.equal(Date.parse(state.tasks[0].dueAt) - Date.parse(lead.createdAt), 72 * 3600000);
  await request(`/tasks/${state.tasks[0].id}`, 'PATCH', { completed: true });
  assert.ok((await request('/state')).data.clients[0].contactedAt);
  await request(`/clients/${lead.id}`, 'PATCH', { stage: 'Won' });
  await request(`/clients/${lead.id}`, 'PATCH', { stage: 'Negotiation' });
  state = (await request('/state')).data;
  assert.equal(state.tasks.length, 1);
  assert.equal(state.tasks[0].completed, true);
});

test('Meta verification, signed delivery, durable retries and lead field mapping', async (t) => {
  const meta = { appSecret: 'test-app-secret-not-production', verifyToken: 'test-verification-token', pageToken: 'test-page-token', pageId: '12345', graphVersion: 'v25.0' };
  let shouldFail = true;
  let calls = 0;
  const { request, anonymous, processMetaJobs } = await fixture(t, {
    meta, autoProcessMeta: false,
    metaFetch: async (url, options) => {
      calls++;
      assert.equal(url.origin, 'https://graph.facebook.com');
      assert.equal(options.headers.Authorization, 'Bearer test-page-token');
      if (shouldFail) return new Response('{}', { status: 503 });
      return Response.json({
        id: '9988', campaign_id: 'cmp-1', campaign_name: 'Meta autumn', ad_id: 'ad-1', form_id: 'form-1',
        field_data: [
          { name: 'full_name', values: ['Meta Person'] }, { name: 'email', values: ['meta@example.com'] },
          { name: 'budget', values: ['30,000'] }, { name: 'timeline', values: ['within_a_month'] },
          { name: 'location_status', values: ['ready'] }, { name: 'decision_authority', values: ['decision_maker'] },
        ],
      });
    },
  });
  const challenge = await anonymous('/webhooks/meta?hub.mode=subscribe&hub.verify_token=test-verification-token&hub.challenge=123');
  assert.equal(challenge.status, 200);
  assert.equal(challenge.data, '123');
  assert.equal((await anonymous('/webhooks/meta?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123')).status, 403);
  const body = { object: 'page', entry: [{ id: '12345', changes: [{ field: 'leadgen', value: { leadgen_id: '9988', form_id: 'form-1' } }] }] };
  assert.equal((await anonymous('/webhooks/meta', 'POST', body)).status, 403);
  const signature = `sha256=${createHmac('sha256', meta.appSecret).update(JSON.stringify(body)).digest('hex')}`;
  assert.equal((await anonymous('/webhooks/meta', 'POST', body, { 'x-hub-signature-256': signature })).status, 200);
  await processMetaJobs();
  assert.equal((await request('/integrations')).data.jobs[0].status, 'pending');
  shouldFail = false;
  await request('/integrations/meta/jobs/9988/retry', 'POST');
  await processMetaJobs();
  const state = (await request('/state')).data;
  assert.equal(state.clients.length, 1);
  assert.equal(state.clients[0].temperature, 'Hot');
  assert.equal(state.clients[0].leadScore, 100);
  assert.equal(state.clients[0].source, 'Meta');
  assert.equal(state.clients[0].campaign.name, 'Meta autumn');
  const job = (await request('/integrations')).data.jobs[0];
  assert.equal(job.status, 'completed');
  assert.equal(state.clients[0].createdAt, job.createdAt);
  assert.equal(Date.parse(state.clients[0].responseDueAt) - Date.parse(job.createdAt), 4 * 3600000);
  await anonymous('/webhooks/meta', 'POST', body, { 'x-hub-signature-256': signature });
  await processMetaJobs();
  assert.equal(calls, 2);
});
