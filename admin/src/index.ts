import type { StrapiApp } from '@strapi/strapi/admin';

export default {
  register(app: StrapiApp) {
    const field = {
      name: 'remote-dropdown',
      pluginId: 'remote-dropdown',
      type: 'string',
      intlLabel: { id: 'remote-dropdown.label', defaultMessage: 'Zdalny dropdown' },
      intlDescription: { id: 'remote-dropdown.description', defaultMessage: 'Opcje pobierane z endpointu HTTP' },
      components: {
        Input: async () => import('./components/RemoteDropdown').then((module) => ({ default: module.RemoteDropdown })),
      },
      options: {
        base: [
          {
            sectionTitle: { id: 'remote-dropdown.settings', defaultMessage: 'Źródło danych' },
            items: [
              {
                name: 'options.url',
                type: 'text',
                intlLabel: { id: 'remote-dropdown.url', defaultMessage: 'Adres endpointu' },
                description: { id: 'remote-dropdown.url.description', defaultMessage: 'Endpoint zwracający opcje i pojedynczą wartość.' },
              },
              {
                name: 'options.valueKey',
                type: 'text',
                defaultValue: 'value',
                intlLabel: { id: 'remote-dropdown.valueKey', defaultMessage: 'Klucz wartości' },
                description: { id: 'remote-dropdown.valueKey.description', defaultMessage: 'Pole zapisywane w Strapi, np. id. Można użyć ścieżki z kropkami.' },
              },
              {
                name: 'options.labelKey',
                type: 'text',
                defaultValue: 'label',
                intlLabel: { id: 'remote-dropdown.labelKey', defaultMessage: 'Klucz etykiety' },
                description: { id: 'remote-dropdown.labelKey.description', defaultMessage: 'Pole widoczne na liście, np. title. Można użyć ścieżki z kropkami.' },
              },
              {
                name: 'options.filterMode',
                type: 'select',
                intlLabel: { id: 'remote-dropdown.filterMode', defaultMessage: 'Filtrowanie' },
                description: { id: 'remote-dropdown.filterMode.description', defaultMessage: 'Lokalnie pobiera całą listę; zdalnie wysyła wpisaną frazę.' },
                defaultValue: 'local',
                options: [
                  { key: 'local', value: 'local', defaultValue: 'local', metadatas: { intlLabel: { id: 'remote-dropdown.filterMode.local', defaultMessage: 'Lokalne' } } },
                  { key: 'remote', value: 'remote', metadatas: { intlLabel: { id: 'remote-dropdown.filterMode.remote', defaultMessage: 'Zdalne' } } },
                ],
              },
            ],
          },
        ],
      },
    };
    const multiField = {
      ...field,
      name: 'remote-multiselect',
      type: 'json',
      intlLabel: { id: 'remote-multiselect.label', defaultMessage: 'Zdalny multiselect' },
      intlDescription: { id: 'remote-multiselect.description', defaultMessage: 'Wybór wielu opcji z endpointu HTTP' },
      components: {
        Input: async () => import('./components/RemoteMultiSelect').then((module) => ({ default: module.RemoteMultiSelect })),
      },
    };
    // The Content-type Builder accepts more setting names than the Strapi 5.66 type declares.
    app.customFields.register([field, multiField] as unknown as Parameters<typeof app.customFields.register>[0]);
  },
};
