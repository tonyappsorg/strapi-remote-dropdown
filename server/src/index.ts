import type { Core } from '@strapi/strapi';
import { createRemoteSource, SourceError } from './source';
export { createRemoteSource, SourceError } from './source';

type Context = {
  query: Record<string, unknown>;
  status: number;
  body: unknown;
};

const oneString = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.length <= max ? value : null;

export default ({ env }: { env: (name: string, fallback?: string) => string }) => {
  const source = createRemoteSource({
    allowedOrigins: env('REMOTE_DROPDOWN_ALLOWED_ORIGINS', '').split(',').map((value) => value.trim()).filter(Boolean),
    maxLocalOptions: Number(env('REMOTE_DROPDOWN_MAX_LOCAL_OPTIONS', '1000')),
  });
  return {
    register({ strapi }: { strapi: Core.Strapi }) {
      strapi.customFields.register([
        { name: 'remote-dropdown', plugin: 'remote-dropdown', type: 'string' },
        { name: 'remote-multiselect', plugin: 'remote-dropdown', type: 'json' },
      ]);
    },
    routes: {
      admin: {
        type: 'admin' as const,
        routes: [{ method: 'GET', path: '/options', handler: 'options.find', config: {} }],
      },
    },
    controllers: {
      options: ({ strapi }: { strapi: Core.Strapi }) => ({
        async find(ctx: Context) {
          const endpoint = oneString(ctx.query.url, 2048);
          const value = ctx.query.value === undefined ? undefined : oneString(ctx.query.value, 256);
          const search = ctx.query.search === undefined ? '' : oneString(ctx.query.search, 200);
          const page = ctx.query.page === undefined ? 1 : Number(ctx.query.page);
          const pageSize = ctx.query.pageSize === undefined ? 20 : Number(ctx.query.pageSize);
          const mode = ctx.query.mode === undefined ? 'remote' : ctx.query.mode;
          const valueKey = ctx.query.valueKey === undefined ? 'value' : oneString(ctx.query.valueKey, 128);
          const labelKey = ctx.query.labelKey === undefined ? 'label' : oneString(ctx.query.labelKey, 128);
          if (!endpoint || search === null || value === null || valueKey === null || labelKey === null || !['local', 'remote'].includes(String(mode)) || !Number.isSafeInteger(page) || page < 1 || page > 10000 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 50) {
            ctx.status = 400;
            ctx.body = { error: 'Nieprawidłowe parametry dropdownu.' };
            return;
          }
          try {
            const mapping = { valueKey, labelKey };
            ctx.body = value === undefined
              ? mode === 'local'
                ? await source.listAll(endpoint, mapping)
                : await source.search(endpoint, search, page, pageSize, mapping)
              : { item: await source.resolve(endpoint, value, mapping) };
          } catch (error) {
            const problem = error instanceof SourceError ? error : new SourceError('Nie udało się pobrać opcji.');
            strapi.log.warn(`remote-dropdown: ${problem.message}`);
            ctx.status = problem.status;
            ctx.body = { error: problem.message };
          }
        },
      }),
    },
  };
};
