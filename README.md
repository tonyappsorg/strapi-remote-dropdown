# Remote dropdown

This Strapi 5 plugin adds a dropdown and a multiselect custom field backed by an HTTP endpoint. It is tested with Strapi 5.66 and Node.js 22.

## Install

```sh
npm install strapi-remote-dropdown
```

Set `REMOTE_DROPDOWN_ALLOWED_ORIGINS` in the Strapi server environment, then restart Strapi and rebuild the admin panel with `npm run build`. The plugin is discovered from `node_modules`; no `config/plugins.ts` entry or application-level custom field registration is needed.

In the Content-type Builder, add **Zdalny dropdown** for one selection or **Zdalny multiselect** for multiple selections. Each field has its own endpoint URL, stored value key, displayed label key, and filtering mode. Local filtering is the default. The dropdown stores one value as a string; the multiselect stores an array of strings as JSON, for example `["a-1", "b-2"]`. Their schema identifiers are `plugin::remote-dropdown.remote-dropdown` and `plugin::remote-dropdown.remote-multiselect`.

## Beeceptor example

Set these field options:

| Option | Value |
| --- | --- |
| Endpoint URL | `https://dummy-json.mock.beeceptor.com/todos` |
| Value key | `id` |
| Label key | `title` |
| Filtering | Local |

Add `https://dummy-json.mock.beeceptor.com` to `REMOTE_DROPDOWN_ALLOWED_ORIGINS`. The [Beeceptor endpoint](https://app.beeceptor.com/virtual-sandbox/dummy-json) returns an array of objects with `id` and `title` properties. The adapter fetches the array without query parameters, stores `id` as a string, and displays `title`. Dotted paths such as `meta.id` are also supported.

## HTTP response formats

The module accepts either a JSON array returned by a plain `GET` request or a paginated source with a lookup response:

```text
GET /options?search=alp&page=1&pageSize=20
→ {"items":[{"value":"a-1","label":"Alpha"}],"total":1}

GET /options?value=a-1
→ {"item":{"value":"a-1","label":"Alpha"}}
```

For a JSON array, local filtering loads the full array and filters it in the admin panel by label or value. Remote filtering searches and paginates the array on the Strapi server; the upstream endpoint does not need to support query parameters. For a paginated source, local filtering fetches all pages, while remote filtering sends the search text in the `search` parameter. Paginated sources should support `page` and `pageSize` in both modes.

For a paginated source, local filtering requests pages of 50. Local filtering accepts up to 1,000 options by default. Use remote filtering for larger datasets. The admin panel requests 20 options per page in remote mode.

For a paginated source, `{ "item": null }` means that a saved value no longer exists. For a JSON array, the adapter looks up the saved value in the array. The multiselect field resolves each saved value to restore its label. Values must be unique within the results, and a lookup response must contain the requested value. Numeric values are stored as strings. `total` is the number of results for the current search, and page numbers start at 1.

## Server configuration

Set `REMOTE_DROPDOWN_ALLOWED_ORIGINS` to a comma-separated list of allowed origins, such as `https://catalog.example.com,https://other.example.com`. Each field's endpoint URL must match one of these origins. This prevents the server from fetching arbitrary client-supplied URLs.

`REMOTE_DROPDOWN_MAX_LOCAL_OPTIONS` controls the local filtering limit (default: 1,000; maximum: 10,000). The module sends no authentication header. Upstream requests have a 5-second timeout, do not follow redirects, and use a 30-second in-memory cache per Strapi process.

The admin route requires a signed-in Strapi administrator. Run `npm test` in the plugin checkout to build and test the source adapter and controller.
