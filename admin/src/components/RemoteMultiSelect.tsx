import { forwardRef, useEffect, useMemo, useState } from 'react';
import { Field, MultiSelect, MultiSelectOption, TextInput, Typography } from '@strapi/design-system';
import { useFetchClient } from '@strapi/strapi/admin';
import { useIntl } from 'react-intl';

type Option = { value: string; label: string };
type SearchResult = { items: Option[]; total: number };
type Props = {
  attribute: { type: string; options?: { url?: string; filterMode?: 'local' | 'remote'; valueKey?: string; labelKey?: string } };
  name: string;
  value?: unknown;
  onChange: (event: { target: { name: string; type: string; value: string[] } }) => void;
  intlLabel?: { id?: string; defaultMessage?: string };
  hint?: string;
  error?: string;
  disabled?: boolean;
  required?: boolean;
};

export const RemoteMultiSelect = forwardRef<HTMLDivElement, Props>(function RemoteMultiSelect(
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
  const selectedValues = useMemo(
    () => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [],
    [value],
  );
  const selectedKey = JSON.stringify(selectedValues);
  const [resolved, setResolved] = useState<Record<string, Option>>({});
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
    if (!endpoint || selectedValues.length === 0) {
      setResolved({});
      setResolveProblem('');
      return;
    }
    let active = true;
    Promise.all(selectedValues.map((selectedValue) =>
      get<{ item: Option | null }>('/remote-dropdown/options', { params: { url: endpoint, value: selectedValue, valueKey, labelKey } })
        .then(({ data }) => data.item)
        .catch(() => null),
    )).then((options) => {
      if (!active) return;
      const found = options.filter((option): option is Option => option !== null);
      setResolved(Object.fromEntries(found.map((option) => [option.value, option])));
      setResolveProblem(found.length === selectedValues.length ? '' : 'Nie udało się odtworzyć części zapisanych wartości.');
    });
    return () => { active = false; };
  }, [endpoint, selectedKey, valueKey, labelKey, get]);

  useEffect(() => {
    if (!endpoint || mode !== 'local') return;
    let active = true;
    setItems([]);
    setTotal(0);
    setLoading(true);
    setProblem('');
    get<SearchResult>('/remote-dropdown/options', { params: { url: endpoint, mode: 'local', valueKey, labelKey } })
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

  const visible = useMemo(() => {
    const query = draftSearch.trim().toLocaleLowerCase();
    return mode === 'local' && query
      ? items.filter((item) => item.label.toLocaleLowerCase().includes(query) || item.value.toLocaleLowerCase().includes(query))
      : items;
  }, [items, mode, draftSearch]);

  const options = useMemo(() => {
    const byValue = new Map<string, Option>();
    for (const selectedValue of selectedValues) byValue.set(selectedValue, resolved[selectedValue] ?? { value: selectedValue, label: selectedValue });
    for (const option of visible) byValue.set(option.value, option);
    return [...byValue.values()];
  }, [selectedValues, resolved, visible]);
  const selectedLabelsKey = selectedValues
    .map((selectedValue) => options.find((option) => option.value === selectedValue)?.label ?? selectedValue)
    .join('\u0000');

  return (
    <Field.Root name={name} error={error || resolveProblem || problem} hint={hint} required={required}>
      <Field.Label>{fieldLabel}</Field.Label>
      <TextInput
        id={`${name}-search`}
        name={`${name}-search`}
        aria-label="Szukaj opcji"
        placeholder={mode === 'local' ? 'Filtruj opcje' : 'Szukaj w źródle'}
        value={draftSearch}
        onChange={(event) => {
          const next = event.currentTarget.value;
          setDraftSearch(next);
          if (mode === 'remote') {
            setPage(1);
            setItems([]);
            setTotal(0);
          }
        }}
        disabled={disabled || !endpoint}
      />
      <MultiSelect
        key={selectedLabelsKey}
        ref={ref}
        name={name}
        value={selectedValues}
        withTags
        onChange={(next) => {
          setResolved((current) => {
            const updated = { ...current };
            for (const option of options) if (next.includes(option.value)) updated[option.value] = option;
            return updated;
          });
          onChange({ target: { name, type: attribute.type, value: next } });
        }}
        onClear={() => onChange({ target: { name, type: attribute.type, value: [] } })}
        onReachEnd={() => { if (mode === 'remote' && !loading && items.length < total) setPage((current) => current + 1); }}
        loading={loading}
        disabled={disabled || !endpoint}
        required={required}
        placeholder={endpoint ? 'Wybierz opcje' : 'Najpierw skonfiguruj adres endpointu'}
      >
        {options.map((item) => <MultiSelectOption key={item.value} value={item.value}>{item.label}</MultiSelectOption>)}
      </MultiSelect>
      {!loading && !problem && draftSearch && visible.length === 0 && <Typography variant="pi">Brak wyników</Typography>}
      <Field.Hint />
      <Field.Error />
    </Field.Root>
  );
});
