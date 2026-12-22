import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const env = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
  ASSETS: { fetch: async () => new Response('asset') }
};

test('GET /api/health returns a configured API health response', async () => {
  const response = await worker.fetch(
    new Request('https://ymgc.test/api/health'), env, {}
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, 'YMGC Learning API');
});

test('unknown API routes return JSON 404 instead of the static app', async () => {
  const response = await worker.fetch(
    new Request('https://ymgc.test/api/not-yet-migrated'), env, {}
  );
  assert.equal(response.status, 404);
  const body = await response.json();
  assert.match(body.error, /belum tersedia/i);
});

test('non-API requests are passed through to the asset binding', async () => {
  const response = await worker.fetch(
    new Request('https://ymgc.test/'), env, {}
  );
  assert.equal(await response.text(), 'asset');
});
