const { test } = require('node:test');
const assert = require('node:assert/strict');
const createPlugin = require('../dist/server/index.js').default;

test('admin controller applies field mapping to a root-array source', async () => {
  const previousFetch = global.fetch;
  global.fetch = async () => Response.json([{ id: 1, title: 'Buy groceries' }]);
  try {
    const plugin = createPlugin({ env: (name, fallback) =>
      name === 'REMOTE_DROPDOWN_ALLOWED_ORIGINS' ? 'https://dummy-json.mock.beeceptor.com' : fallback });
    const controller = plugin.controllers.options({ strapi: { log: { warn() {} } } });
    const ctx = {
      query: {
        url: 'https://dummy-json.mock.beeceptor.com/todos',
        mode: 'local',
        valueKey: 'id',
        labelKey: 'title',
      },
      status: 200,
      body: null,
    };
    await controller.find(ctx);
    assert.equal(ctx.status, 200);
    assert.deepEqual(ctx.body, { items: [{ value: '1', label: 'Buy groceries' }], total: 1 });

    ctx.query = { ...ctx.query, value: '1' };
    await controller.find(ctx);
    assert.deepEqual(ctx.body, { item: { value: '1', label: 'Buy groceries' } });
  } finally {
    global.fetch = previousFetch;
  }
});
