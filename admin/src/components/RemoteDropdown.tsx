import { forwardRef, useEffect, useMemo, useState } from 'react';
import { Combobox, ComboboxOption, Field } from '@strapi/design-system';
import { useFetchClient } from '@strapi/strapi/admin';
import { useIntl } from 'react-intl';

type Option = { value: string; label: string };
type SearchResult = { items: Option[]; total: number; page: number; pageSize: number };
type LocalResult = { items: Option[]; total: number };
type Props = {
  attribute: { type: string; options?: { url?: string; filterMode?: 'local' | 'remote'; valueKey?: string; labelKey?: string } };
  name: string;
  value?: string | null;
  onChange: (event: { target: { name: string; type: string; value: string | null } }) => void;
  intlLabel?: { id?: string; defaultMessage?: string };
  hint?: string;
  error?: string;
  disabled?: boolean;
  required?: boolean;
};

export const RemoteDropdown = forwardRef<HTMLInputElement, Props>(function RemoteDropdown(
  { attribute, name, value, onChange, intlLabel, hint, error, disabled, required },
  ref,
) {
  const { get } = useFetchClient();
  const { formatMessage } = useIntl();
  const fieldLabel = intlLabel?.id ? formatMessage({ id: intlLabel.id, defaultMessage: intlLabel.defaultMessage ?? name }) : (intlLabel?.defaultMessage ?? name);
  const endpoint = attribute.options?.url?.trim() ?? '';
  const mode = attribute.options?.filterMode === 'remote' ? 'remote' : 'local';
  const valueKey = attribute.options?.valueKey?.trim() || 'value';
  const labelKey = attribute.options?.labelKey?.trim() || 'label';
  const [selected, setSelected] = useState<Option | null>(null);
  const [textValue, setTextValue] = useState('');
  const [draftSearch, setDraftSearch] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Option[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState('');
  const [resolveProblem, setResolveProblem] = useState('');

  useEffect(() => {
    if (mode !== 'remote') return;
    const timer = window.setTimeout(() => setSearch(draftSearch), 250);
    return () => window.clearTimeout(timer);
  }, [draftSearch, mode]);

  useEffect(() => {
    if (!endpoint || !value) {
      setSelected(null);
      setTextValue('');
      setResolveProblem('');
      return;
    }
    let active = true;
    get<{ item: Option | null }>('/remote-dropdown/options', { params: { url: endpoint, value, valueKey, labelKey } })
      .then(({ data }) => {
        if (!active) return;
        setSelected(data.item);
        setTextValue(data.item?.label ?? value);
        setResolveProblem(data.item ? '' : 'Zapisana wartość nie istnieje już w źródle.');
      })
      .catch(() => {
        if (active) {
          setSelected(null);
          setTextValue(value);
          setResolveProblem('Nie udało się odtworzyć zapisanej wartości.');
        }
      });
    return () => { active = false; };
  }, [endpoint, value, valueKey, labelKey, get]);

  useEffect(() => {
    if (!endpoint || mode !== 'local') return;
    let active = true;
    setItems([]);
    setTotal(0);
    setLoading(true);
    setProblem('');
    get<LocalResult>('/remote-dropdown/options', { params: { url: endpoint, mode: 'local', valueKey, labelKey } })
      .then(({ data }) => {
        if (!active) return;
        setItems(data.items);
        setTotal(data.total);
      })
      .catch(() => { if (active) setProblem('Nie udało się pobrać całej listy. Dla dużego źródła wybierz filtrowanie zdalne.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [endpoint, mode, valueKey, labelKey, get]);

  useEffect(() => {
    if (!endpoint || mode !== 'remote') return;
    let active = true;
    setLoading(true);
    get<SearchResult>('/remote-dropdown/options', { params: { url: endpoint, mode: 'remote', search, page, pageSize: 20, valueKey, labelKey } })
      .then(({ data }) => {
        if (!active) return;
        setItems((current) => page === 1 ? data.items : [...current, ...data.items]);
        setTotal(data.total);
        setProblem('');
      })
      .catch(() => { if (active) setProblem('Nie udało się pobrać opcji. Spróbuj ponownie.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [endpoint, mode, search, page, valueKey, labelKey, get]);

  const options = useMemo(() => {
    const query = draftSearch.trim().toLocaleLowerCase();
    const visible = mode === 'local' && query
      ? items.filter((item) => item.label.toLocaleLowerCase().includes(query) || item.value.toLocaleLowerCase().includes(query))
      : items;
    const selectedMatches = !query || selected?.label.toLocaleLowerCase().includes(query) || selected?.value.toLocaleLowerCase().includes(query);
    if (selected && selectedMatches && !visible.some((item) => item.value === selected.value)) return [selected, ...visible];
    return visible;
  }, [selected, items, mode, draftSearch]);

  return (
    <Field.Root name={name} error={error || resolveProblem || problem} hint={hint} required={required}>
      <Field.Label>{fieldLabel}</Field.Label>
      <Combobox
        ref={ref}
        name={name}
        autocomplete="none"
        value={value ?? undefined}
        textValue={textValue}
        onTextValueChange={setTextValue}
        onInputChange={(event) => {
          const next = event.currentTarget.value;
          setDraftSearch(next);
          if (mode === 'remote') {
            setPage(1);
            setItems([]);
            setTotal(0);
          }
        }}
        onChange={(next) => {
          const option = options.find((item) => item.value === next) ?? null;
          setSelected(option);
          setTextValue(option?.label ?? '');
          setDraftSearch('');
          onChange({ target: { name, type: attribute.type, value: next ?? null } });
        }}
        onClear={() => {
          setSelected(null);
          setTextValue('');
          setDraftSearch('');
          onChange({ target: { name, type: attribute.type, value: null } });
        }}
        disabled={disabled || !endpoint}
        required={required}
        loading={loading}
        loadingMessage="Ładowanie opcji…"
        hasMoreItems={mode === 'remote' && !loading && items.length < total}
        onLoadMore={() => { if (mode === 'remote' && !loading && items.length < total) setPage((current) => current + 1); }}
        noOptionsMessage={() => problem || 'Brak wyników'}
        placeholder={endpoint ? 'Wyszukaj opcję' : 'Najpierw skonfiguruj adres endpointu'}
      >
        {options.map((item) => <ComboboxOption key={item.value} value={item.value} textValue={item.label}>{item.label}</ComboboxOption>)}
      </Combobox>
      <Field.Hint />
      <Field.Error />
    </Field.Root>
  );
});
