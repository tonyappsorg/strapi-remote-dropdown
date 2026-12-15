export type Option = { value: string; label: string };
export type SearchResult = { items: Option[]; total: number; page: number; pageSize: number };
export type LocalResult = { items: Option[]; total: number };
export type Mapping = { valueKey?: string; labelKey?: string };

export class SourceError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

type Settings = {
  allowedOrigins: string[];
  timeoutMs?: number;
  cacheTtlMs?: number;
  maxLocalOptions?: number;
  fetchImpl?: typeof fetch;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readPath = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((current, segment) =>
    isRecord(current) && Object.hasOwn(current, segment) ? current[segment] : undefined, value);

const normalizeMapping = (mapping: Mapping): Required<Mapping> => {
  const valueKey = mapping.valueKey ?? 'value';
  const labelKey = mapping.labelKey ?? 'label';
  const valid = (path: string) => path.length <= 128
    && /^[A-Za-z_][A-Za-z0-9_-]*(\.[A-Za-z_][A-Za-z0-9_-]*)*$/.test(path)
    && path.split('.').every((part) => !['__proto__', 'prototype', 'constructor'].includes(part));
  if (!valid(valueKey) || !valid(labelKey)) throw new SourceError('Nieprawidłowy klucz wartości lub etykiety.', 400);
  return { valueKey, labelKey };
};

const parseOption = (value: unknown, mapping: Required<Mapping>): Option => {
  const rawValue = readPath(value, mapping.valueKey);
  const rawLabel = readPath(value, mapping.labelKey);
  if ((typeof rawValue !== 'string' && typeof rawValue !== 'number') || (typeof rawLabel !== 'string' && typeof rawLabel !== 'number')) {
    throw new SourceError('Źródło zwróciło nieprawidłową opcję.');
  }
  const option = { value: String(rawValue), label: String(rawLabel) };
  if (!option.value || !option.label) throw new SourceError('Źródło zwróciło pustą opcję.');
  return option;
};

const mapOptions = (rows: unknown[], mapping: Required<Mapping>): Option[] => {
  const items = rows.map((row) => parseOption(row, mapping));
  if (new Set(items.map((item) => item.value)).size !== items.length) throw new SourceError('Źródło zwróciło zduplikowane wartości.');
  return items;
};

export const createRemoteSource = (settings: Settings) => {
  const cache = new Map<string, { expires: number; data: unknown }>();
  const shapes = new Map<string, 'array' | 'paged'>();
  const allowed = new Set(settings.allowedOrigins.map((origin) => new URL(origin).origin));
  const maxLocalOptions = settings.maxLocalOptions ?? 1000;
  if (!Number.isSafeInteger(maxLocalOptions) || maxLocalOptions < 1 || maxLocalOptions > 10000) {
    throw new SourceError('REMOTE_DROPDOWN_MAX_LOCAL_OPTIONS musi być liczbą od 1 do 10000.', 400);
  }
  const request = async (endpoint: string, params: Record<string, string>): Promise<unknown> => {
    let url: URL;
    try {
      url = new URL(endpoint);
    } catch {
      throw new SourceError('Nieprawidłowy adres źródła.', 400);
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash || !allowed.has(url.origin)) {
      throw new SourceError('Adres źródła nie jest dozwolony.', 400);
    }
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    const key = url.toString();
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.data;
    let response: Response;
    try {
      response = await (settings.fetchImpl ?? fetch)(url, {
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(settings.timeoutMs ?? 5000),
      });
    } catch {
      throw new SourceError('Nie udało się pobrać opcji ze źródła.');
    }
    if (!response.ok) throw new SourceError(`Źródło zwróciło HTTP ${response.status}.`);
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new SourceError('Źródło nie zwróciło poprawnego JSON.');
    }
    if (cache.size >= 300) cache.delete(cache.keys().next().value!);
    cache.set(key, { expires: Date.now() + (settings.cacheTtlMs ?? 30000), data });
    return data;
  };

  const arraySource = async (endpoint: string): Promise<unknown[] | null> => {
    if (shapes.get(endpoint) === 'paged') return null;
    let data: unknown;
    try {
      data = await request(endpoint, {});
    } catch (error) {
      if (error instanceof SourceError && error.status === 400) throw error;
      return null;
    }
    shapes.set(endpoint, Array.isArray(data) ? 'array' : 'paged');
    return Array.isArray(data) ? data : null;
  };

  return {
    async search(endpoint: string, search: string, page: number, pageSize: number, mapping: Mapping = {}): Promise<SearchResult> {
      const keys = normalizeMapping(mapping);
      const rawArray = await arraySource(endpoint);
      if (rawArray) {
        const all = mapOptions(rawArray, keys);
        const query = search.trim().toLocaleLowerCase();
        const matches = query ? all.filter((item) => item.label.toLocaleLowerCase().includes(query) || item.value.toLocaleLowerCase().includes(query)) : all;
        return { items: matches.slice((page - 1) * pageSize, page * pageSize), total: matches.length, page, pageSize };
      }
      const data = await request(endpoint, { search, page: String(page), pageSize: String(pageSize) });
      if (!isRecord(data) || !Array.isArray(data.items) || !Number.isSafeInteger(data.total) || (data.total as number) < 0 || data.items.length > pageSize) {
        throw new SourceError('Źródło zwróciło nieprawidłową listę opcji.');
      }
      const items = mapOptions(data.items, keys);
      return { items, total: data.total as number, page, pageSize };
    },
    async resolve(endpoint: string, value: string, mapping: Mapping = {}): Promise<Option | null> {
      const keys = normalizeMapping(mapping);
      const rawArray = await arraySource(endpoint);
      if (rawArray) return mapOptions(rawArray, keys).find((item) => item.value === value) ?? null;
      const data = await request(endpoint, { value });
      if (!isRecord(data) || !('item' in data)) throw new SourceError('Źródło zwróciło nieprawidłowy pojedynczy element.');
      if (data.item === null) return null;
      const item = parseOption(data.item, keys);
      if (item.value !== value) throw new SourceError('Źródło zwróciło inną wartość niż żądana.');
      return item;
    },
    async listAll(endpoint: string, mapping: Mapping = {}): Promise<LocalResult> {
      const keys = normalizeMapping(mapping);
      const rawArray = await arraySource(endpoint);
      if (rawArray) {
        if (rawArray.length > maxLocalOptions) throw new SourceError(`Źródło ma ponad ${maxLocalOptions} opcji. Wybierz filtrowanie zdalne.`, 413);
        const items = mapOptions(rawArray, keys);
        return { items, total: items.length };
      }
      const pageSize = 50;
      const first = await this.search(endpoint, '', 1, pageSize, keys);
      if (first.total > maxLocalOptions) {
        throw new SourceError(`Źródło ma ponad ${maxLocalOptions} opcji. Wybierz filtrowanie zdalne.`, 413);
      }
      const items = [...first.items];
      const pages = Math.ceil(first.total / pageSize);
      for (let start = 2; start <= pages; start += 4) {
        const batch = await Promise.all(
          Array.from({ length: Math.min(4, pages - start + 1) }, (_, index) =>
            this.search(endpoint, '', start + index, pageSize, keys)),
        );
        for (const result of batch) {
          if (result.total !== first.total) throw new SourceError('Liczba opcji zmieniła się podczas pobierania.');
          items.push(...result.items);
        }
      }
      if (items.length !== first.total || new Set(items.map((item) => item.value)).size !== items.length) {
        throw new SourceError('Źródło zwróciło niepełną lub zduplikowaną listę opcji.');
      }
      return { items, total: items.length };
    },
  };
};
