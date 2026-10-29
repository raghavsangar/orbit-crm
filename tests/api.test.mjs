import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as httpRequest } from 'node:http';
import { createApp } from '../server/app.mjs';
import { fixture } from './fixture.mjs';

const clientInput = {
  company: 'Test Studio', name: 'Taylor Test', email: 'taylor@example.com',
  value: 12500, closeDate: '2026-12-15', stage: 'New lead',
};
test('client lifecycle preserves notes and checklist, logs progress, and cascades tasks', async (t) => {
  const { request } = await fixture(t);
  const created = await request('/clients', 'POST', clientInput);
  assert.equal(created.status, 201);
  assert.equal(created.data.onboarding.length, 5);
  const id = created.data.id;
  assert.equal((await request(`/clients/${id}/notes`, 'POST', { text: 'Ready for the next step.' })).status, 201);
  const task = await request('/tasks', 'POST', { title: 'Follow up', clientId: id, dueDate: '2026-12-10' });
  assert.equal(task.status, 201);
  assert.equal((await request(`/tasks/${task.data.id}`, 'PATCH', { completed: true })).data.completed, true);
  const moved = await request(`/clients/${id}`, 'PATCH', { stage: 'Won', onboarding: [true, true, true, true, false], notes: [], id: 'override', createdAt: 'invalid' });
  assert.equal(moved.data.stage, 'Won');
  assert.equal(moved.data.id, id);
  assert.equal(moved.data.createdAt, created.data.createdAt);
  assert.equal(moved.data.notes.length, 1);
  assert.ok(moved.data.closedAt.startsWith(new Date().toISOString().slice(0, 10)));
  const edited = await request(`/clients/${id}`, 'PATCH', { company: 'Updated Studio' });
  assert.equal(edited.data.closedAt, moved.data.closedAt);
  const state = (await request('/state')).data;
  assert.equal(state.clients.length, 1);
  assert.ok(state.activities.some((a) => a.kind === 'won'));
  assert.ok(state.activities.some((a) => a.kind === 'note'));
  const reopened = await request(`/clients/${id}`, 'PATCH', { stage: 'Qualified' });
  assert.equal(reopened.data.closedAt, null);
  assert.equal((await request(`/clients/${id}`, 'DELETE')).status, 204);
  const after = (await request('/state')).data;
  assert.equal(after.clients.length, 0);
  assert.equal(after.tasks.length, 0);
  assert.ok(after.activities.every((a) => a.clientId === null));
  assert.equal((await request(`/clients/${id}`, 'PATCH', { stage: 'Won' })).status, 404);
});
test('invalid input cannot corrupt client and task records', async (t) => {
  const { request } = await fixture(t);
  for (const invalid of [
    { email: 'invalid' }, { company: '   ' }, { name: null }, { value: -1 }, { value: '100' },
    { stage: 'Not a stage' }, { ownerId: 'Unknown' }, { website: 'javascript:alert(1)' },
    { closeDate: '2026-02-30' }, { closeDate: 'bad-date' }, { onboarding: [true] },
    { priority: 'Urgent' },
  ]) {
    const result = await request('/clients', 'POST', { ...clientInput, ...invalid });
    assert.equal(result.status, 400, JSON.stringify(invalid));
    assert.ok(result.data.error);
  }
  assert.equal((await request('/state')).data.clients.length, 0);
  assert.equal((await request('/tasks', 'POST', { title: 'Task', dueDate: '2026-11-01', clientId: 'missing' })).status, 404);
  const client = (await request('/clients', 'POST', clientInput)).data;
  assert.equal((await request(`/clients/${client.id}/notes`, 'POST', { text: ' ' })).status, 400);
  assert.equal((await request(`/clients/${client.id}/notes`, 'POST', { text: 'x'.repeat(4001) })).status, 400);
  const task = (await request('/tasks', 'POST', { title: 'Task', dueDate: '2026-11-01' })).data;
  assert.equal((await request(`/tasks/${task.id}`, 'PATCH', { completed: 'false' })).status, 400);
  assert.equal((await request('/settings', 'PATCH', { goal: -1 })).status, 400);
  assert.equal((await request('/missing')).status, 404);
});
test('CSV export quotes fields and neutralizes spreadsheet formulas', async (t) => {
  const { request } = await fixture(t);
  await request('/clients', 'POST', { ...clientInput, company: '=SUM(1,2)', name: 'Taylor "T" Test' });
  const result = await request('/export');
  assert.equal(result.status, 200);
  assert.match(result.headers.get('content-disposition'), /orbit-clients\.csv/);
  assert.ok(result.data.includes(`"'=SUM(1,2)"`));
  assert.ok(result.data.includes('"Taylor ""T"" Test"'));
});
test('workspace settings and records survive reopening the SQLite database', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'orbit-persistence-'));
  const path = join(directory, 'test.sqlite');
  const first = createApp({ databasePath: path, seed: true });
  await first.close();
  const { request } = await fixture(t, { databasePath: path });
  const start = (await request('/state')).data;
  assert.equal(start.clients.length, 24);
  const created = (await request('/clients', 'POST', clientInput)).data;
  await request('/settings', 'PATCH', { workspace: 'A persistent workspace', goal: 450000 });
  const reopened = await fixture(t, { databasePath: path });
  const saved = (await reopened.request('/state')).data;
  assert.equal(saved.settings.workspace, 'A persistent workspace');
  assert.equal(saved.settings.goal, 450000);
  assert.ok(saved.clients.some((c) => c.id === created.id));
  assert.equal(saved.clients.length, 25);
  t.after(() => {
    for (const name of readdirSync(directory)) rmSync(join(directory, name));
    rmdirSync(directory);
  });
});
test('local preview rejects external origins and hostnames', async (t) => {
  const { request, base } = await fixture(t);
  assert.equal((await request('/clients', 'POST', clientInput, { Origin: 'https://unrelated.example' })).status, 403);
  const status = await new Promise((resolve, reject) => {
    const req = httpRequest(`${base}/state`, { headers: { Host: 'unrelated.example' } }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject);
    req.end();
  });
  assert.equal(status, 403);
  assert.equal((await request('/health')).data.ok, true);
});
