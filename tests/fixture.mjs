import { createApp } from '../server/app.mjs';

export const ADMIN = { name: 'Alex Morgan', email: 'admin@orbit.test', password: 'Orbit-test-admin-only-2026!' };
export async function fixture(t, options = {}) {
  const instance = createApp({ seed: false, ...options });
  const server = await new Promise((resolve) => { const s = instance.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); await instance.close(); });
  function newSession() {
    let cookie = '';
    let csrf = '';
    return async (path, method = 'GET', body, headers = {}) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { Cookie: cookie, 'x-csrf-token': csrf } : {}), ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      const data = response.status === 204 ? null : response.headers.get('content-type')?.includes('json') ? await response.json() : await response.text();
      if (data?.csrf) csrf = data.csrf;
      return { status: response.status, data, headers: response.headers };
    };
  }
  const request = newSession();
  if (options.setup !== false) {
    const state = await request('/auth/session');
    const result = await request(state.data.setupRequired ? '/auth/setup' : '/auth/login', 'POST', ADMIN);
    if (result.status !== 200 && result.status !== 201) throw new Error(`Test authentication failed: ${JSON.stringify(result.data)}`);
  }
  return { request, anonymous: newSession(), newSession, base, processMetaJobs: instance.processMetaJobs };
}
export async function salesperson(request, index, available = true, capacity = 25) {
  const result = await request('/users', 'POST', {
    name: `Sales ${index}`, email: `sales${index}@orbit.test`, password: 'Temporary-test-only-2026!', capacity,
  });
  if (result.status !== 201) throw new Error(`Test salesperson creation failed: ${JSON.stringify(result.data)}`);
  if (available) await request(`/users/${result.data.id}`, 'PATCH', { available });
  return result.data;
}
export const qualifiedLead = {
  name: 'Taylor Test', email: 'taylor@example.com', company: 'Test Project',
  budget: 30000, location: 'Project site', locationStatus: 'ready',
  startInMonths: 1, decisionAuthority: 'decision_maker', consent: true,
  campaign: { id: 'campaign-1', name: 'Autumn campaign' },
};
