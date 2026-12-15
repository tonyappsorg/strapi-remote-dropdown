const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRemoteSource, SourceError } = require('../dist/server/index.js');

test('search, exact lookup, and cache use the configured endpoint', async () => {
  const seen = [];
  const source = createRemoteSource({
    allowedOrigins: ['https://catalog.example.com'],
    fetchImpl: async (url) => {
      seen.push(new URL(url));
      const payload = url.searchParams.has('value')
        ? { item: { value: 'a-1', label: 'Alpha' } }
        : { items: [{ value: 'a-1', label: 'Alpha' }], total: 1 };
      return Response.json(payload);
    },
  });
  assert.deepEqual(await source.search('https://catalog.example.com/options?locale=pl', 'alp', 1, 20), {
    items: [{ value: 'a-1', label: 'Alpha' }], total: 1, page: 1, pageSize: 20,
  });
  await source.search('https://catalog.example.com/options?locale=pl', 'alp', 1, 20);
  assert.deepEqual(await source.resolve('https://catalog.example.com/options', 'a-1'), { value: 'a-1', label: 'Alpha' });
  assert.equal(seen.length, 4);
  assert.equal(seen[1].searchParams.get('search'), 'alp');
  assert.equal(seen[1].searchParams.get('locale'), 'pl');
  assert.equal(seen[3].searchParams.get('value'), 'a-1');
});

test('rejects origins outside the server allowlist before fetching', async () => {
  let called = false;
  const source = createRemoteSource({
    allowedOrigins: ['https://catalog.example.com'],
    fetchImpl: async () => { called = true; return Response.json({ items: [], total: 0 }); },
  });
  await assert.rejects(source.search('http://127.0.0.1/private', '', 1, 20), (error) => error instanceof SourceError && error.status === 400);
  assert.equal(called, false);
});

test('rejects malformed and mismatched upstream responses', async () => {
  const source = createRemoteSource({
    allowedOrigins: ['https://catalog.example.com'],
    fetchImpl: async (url) => Response.json(url.searchParams.has('value')
      ? { item: { value: 'wrong', label: 'Wrong' } }
      : { items: [{ value: 'x' }], total: 1 }),
  });
  await assert.rejects(source.search('https://catalog.example.com/options', '', 1, 20), SourceError);
  await assert.rejects(source.resolve('https://catalog.example.com/options', 'expected'), SourceError);
});

test('local mode collects every page without sending a search phrase', async () => {
  const seen = [];
  const source = createRemoteSource({
    allowedOrigins: ['https://catalog.example.com'],
    fetchImpl: async (url) => {
      seen.push(new URL(url));
      const page = Number(url.searchParams.get('page'));
      const count = page === 1 ? 50 : 2;
      return Response.json({
        items: Array.from({ length: count }, (_, index) => ({ value: String((page - 1) * 50 + index), label: `Opcja ${(page - 1) * 50 + index}` })),
        total: 52,
      });
    },
  });
  const result = await source.listAll('https://catalog.example.com/options');
  assert.equal(result.items.length, 52);
  assert.equal(result.total, 52);
  assert.deepEqual(seen.map((url) => url.searchParams.get('page')), [null, '1', '2']);
  assert.ok(seen.slice(1).every((url) => url.searchParams.get('search') === ''));
});

test('local mode refuses lists above its configured limit', async () => {
  const source = createRemoteSource({
    allowedOrigins: ['https://catalog.example.com'],
    maxLocalOptions: 10,
    fetchImpl: async () => Response.json({ items: [], total: 11 }),
  });
  await assert.rejects(source.listAll('https://catalog.example.com/options'), (error) => error instanceof SourceError && error.status === 413);
});

test('maps a root array like Beeceptor id/title without adding query parameters', async () => {
  const seen = [];
  const source = createRemoteSource({
    allowedOrigins: ['https://dummy-json.mock.beeceptor.com'],
    fetchImpl: async (url) => {
      seen.push(new URL(url));
      assert.equal(url.search, '');
      return Response.json([
        { userId: 3, id: 1, title: 'Buy groceries' },
        { userId: 5, id: 2, title: 'Go for a walk' },
      ]);
    },
  });
  const endpoint = 'https://dummy-json.mock.beeceptor.com/todos';
  const mapping = { valueKey: 'id', labelKey: 'title' };
  assert.deepEqual(await source.listAll(endpoint, mapping), {
    items: [{ value: '1', label: 'Buy groceries' }, { value: '2', label: 'Go for a walk' }], total: 2,
  });
  assert.deepEqual(await source.search(endpoint, 'walk', 1, 20, mapping), {
    items: [{ value: '2', label: 'Go for a walk' }], total: 1, page: 1, pageSize: 20,
  });
  assert.deepEqual(await source.resolve(endpoint, '1', mapping), { value: '1', label: 'Buy groceries' });
  assert.equal(seen.length, 1);
});

test('supports nested paths and rejects unsafe mapping paths', async () => {
  const source = createRemoteSource({
    allowedOrigins: ['https://catalog.example.com'],
    fetchImpl: async () => Response.json([{ meta: { id: 7, name: 'Seven' } }]),
  });
  assert.deepEqual(await source.listAll('https://catalog.example.com/options', { valueKey: 'meta.id', labelKey: 'meta.name' }), {
    items: [{ value: '7', label: 'Seven' }], total: 1,
  });
  await assert.rejects(source.listAll('https://catalog.example.com/options', { valueKey: '__proto__', labelKey: 'meta.name' }),
    (error) => error instanceof SourceError && error.status === 400);
});
