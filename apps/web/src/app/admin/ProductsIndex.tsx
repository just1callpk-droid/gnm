'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Card, EmptyState, FilterSelect, Icon, PageHeader, Pagination, ProductStatusBadge, SearchField, SkeletonRows, Tabs, Thumb,
  money, useDebounced, type AdminRequest,
} from './ui';

type ProductStatus = 'ACTIVE' | 'DRAFT' | 'ARCHIVED';

export interface ProductIndexRow {
  id: string;
  title: string;
  slug: string;
  status: ProductStatus;
  productType: string;
  vendor: string;
  tags: string[];
  imageUrl?: string;
  variantCount: number;
  sku?: string;
  price?: { amountMinor: number; currency: string };
  inventory: { tracked: false } | { tracked: true; available: number };
}

export interface ProductIndexResult {
  items: ProductIndexRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<'all' | ProductStatus, number>;
  facets: { productTypes: string[]; vendors: string[]; tags: string[] };
}

export interface ProductFilters {
  q: string;
  status: '' | ProductStatus;
  productType: string;
  vendor: string;
  tag: string;
  sort: string;
  page: number;
}

export const emptyProductFilters: ProductFilters = { q: '', status: '', productType: '', vendor: '', tag: '', sort: 'title-asc', page: 1 };

const sortOptions = [
  { value: 'title-asc', label: 'Title A–Z' },
  { value: 'title-desc', label: 'Title Z–A' },
  { value: 'created-desc', label: 'Newest' },
  { value: 'created-asc', label: 'Oldest' },
  { value: 'updated-desc', label: 'Recently updated' },
];

const PAGE_SIZE = 50;

function inventoryText(row: ProductIndexRow): { text: string; low: boolean } {
  if (!row.inventory.tracked) return { text: 'Not tracked', low: false };
  const variants = row.variantCount > 1 ? ` for ${row.variantCount} variants` : '';
  return { text: `${row.inventory.available.toLocaleString('en')} in stock${variants}`, low: row.inventory.available <= 0 };
}

export function ProductsIndex({
  request, filters, onFilters, onOpen, onCreate, onImport, onExport, canManage, busy,
}: {
  request: AdminRequest;
  filters: ProductFilters;
  onFilters: (filters: ProductFilters) => void;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onImport: (file: File) => Promise<void>;
  onExport: () => Promise<void>;
  canManage: boolean;
  busy: boolean;
}) {
  const [query, setQuery] = useState(filters.q);
  const debouncedQuery = useDebounced(query, 300);
  const [result, setResult] = useState<ProductIndexResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkMessage, setBulkMessage] = useState('');

  const update = useCallback((patch: Partial<ProductFilters>) => {
    onFilters({ ...filters, page: 1, ...patch });
  }, [filters, onFilters]);

  // Push the search term only when the debounced text itself changes, so clearing filters can't re-apply a stale term.
  const latest = useRef({ update, q: filters.q });
  latest.current = { update, q: filters.q };
  useEffect(() => {
    if (debouncedQuery !== latest.current.q) latest.current.update({ q: debouncedQuery });
  }, [debouncedQuery]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ sort: filters.sort, page: String(filters.page), pageSize: String(PAGE_SIZE) });
    if (filters.q) params.set('q', filters.q);
    if (filters.status) params.set('status', filters.status);
    if (filters.productType) params.set('productType', filters.productType);
    if (filters.vendor) params.set('vendor', filters.vendor);
    if (filters.tag) params.set('tag', filters.tag);
    try {
      setResult(await request<ProductIndexResult>(`/admin/products/search?${params.toString()}`));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Products could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [filters, request]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setSelected([]); }, [filters]);

  async function bulkStatus(status: ProductStatus) {
    setBulkMessage('');
    const results = await Promise.allSettled(
      selected.map((id) => request(`/products/${encodeURIComponent(id)}`, 'PATCH', { status })),
    );
    const failed = results.filter((item) => item.status === 'rejected').length;
    setBulkMessage(failed ? `${results.length - failed} updated, ${failed} failed.` : `${results.length} product${results.length === 1 ? '' : 's'} updated.`);
    setSelected([]);
    await load();
  }

  const items = result?.items ?? [];
  const allSelected = items.length > 0 && items.every((row) => selected.includes(row.id));
  const activeFilters = [filters.productType, filters.vendor, filters.tag].filter(Boolean).length;

  return (
    <div className="adm-page">
      <PageHeader
        title="Products"
        actions={(
          <>
            {canManage ? (
              <label className="adm-button" aria-disabled={busy}>
                <Icon name="upload" size={16} /> Import
                <input className="sr-only" type="file" accept=".csv,text/csv" disabled={busy} onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void onImport(file).then(load);
                  event.target.value = '';
                }} />
              </label>
            ) : null}
            <button type="button" className="adm-button" disabled={busy} onClick={() => void onExport()}><Icon name="download" size={16} /> Export</button>
            {canManage ? <button type="button" className="adm-button primary" onClick={onCreate}><Icon name="plus" size={16} /> Add product</button> : null}
          </>
        )}
      />
      <Card flush>
        <Tabs
          label="Product status"
          value={filters.status || 'all'}
          onChange={(id) => update({ status: id === 'all' ? '' : id })}
          tabs={[
            { id: 'all', label: 'All', ...(result ? { count: result.counts.all } : {}) },
            { id: 'ACTIVE', label: 'Active', ...(result ? { count: result.counts.ACTIVE } : {}) },
            { id: 'DRAFT', label: 'Draft', ...(result ? { count: result.counts.DRAFT } : {}) },
            { id: 'ARCHIVED', label: 'Archived', ...(result ? { count: result.counts.ARCHIVED } : {}) },
          ]}
        />
        <div className="adm-toolbar">
          <SearchField value={query} onChange={setQuery} placeholder="Search by title, SKU, tag or vendor" label="Search products" />
          <div className="adm-filters">
            <FilterSelect label="Product type" value={filters.productType} onChange={(productType) => update({ productType })}
              options={(result?.facets.productTypes ?? []).map((value) => ({ value, label: value }))} />
            <FilterSelect label="Vendor" value={filters.vendor} onChange={(vendor) => update({ vendor })}
              options={(result?.facets.vendors ?? []).map((value) => ({ value, label: value }))} />
            <FilterSelect label="Tag" value={filters.tag} onChange={(tag) => update({ tag })}
              options={(result?.facets.tags ?? []).map((value) => ({ value, label: value }))} />
            <FilterSelect label="Sort" value={filters.sort === 'title-asc' ? '' : filters.sort} allLabel="Title A–Z"
              onChange={(sort) => update({ sort: sort || 'title-asc' })} options={sortOptions.slice(1)} />
            {activeFilters || filters.q ? (
              <button type="button" className="adm-link" onClick={() => { setQuery(''); onFilters({ ...emptyProductFilters, status: filters.status }); }}>
                Clear all
              </button>
            ) : null}
          </div>
        </div>
        {selected.length > 0 ? (
          <div className="adm-bulkbar" role="region" aria-label="Bulk actions">
            <span>{selected.length} selected</span>
            <button type="button" className="adm-button small" onClick={() => void bulkStatus('ACTIVE')}>Set as active</button>
            <button type="button" className="adm-button small" onClick={() => void bulkStatus('DRAFT')}>Set as draft</button>
            <button type="button" className="adm-button small" onClick={() => void bulkStatus('ARCHIVED')}>Archive</button>
            <button type="button" className="adm-link" onClick={() => setSelected([])}>Cancel</button>
          </div>
        ) : null}
        {bulkMessage ? <p className="adm-inline-note" role="status">{bulkMessage}</p> : null}
        {error ? <p className="adm-banner critical" role="alert">{error}</p> : null}
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th className="adm-col-check">
                  {canManage ? (
                    <input
                      type="checkbox"
                      aria-label="Select all products on this page"
                      checked={allSelected}
                      onChange={(event) => setSelected(event.target.checked ? items.map((row) => row.id) : [])}
                    />
                  ) : null}
                </th>
                <th>Product</th>
                <th>Status</th>
                <th className="adm-hide-sm">Inventory</th>
                <th className="adm-hide-sm">Type</th>
                <th className="adm-hide-sm">Vendor</th>
                <th className="adm-num">Price</th>
              </tr>
            </thead>
            <tbody>
              {loading && !result ? <SkeletonRows columns={7} /> : null}
              {items.map((row) => {
                const stock = inventoryText(row);
                return (
                  <tr key={row.id} className={selected.includes(row.id) ? 'is-selected' : undefined}>
                    <td className="adm-col-check">
                      {canManage ? (
                        <input
                          type="checkbox"
                          aria-label={`Select ${row.title}`}
                          checked={selected.includes(row.id)}
                          onChange={(event) => setSelected(event.target.checked ? [...selected, row.id] : selected.filter((id) => id !== row.id))}
                        />
                      ) : null}
                    </td>
                    <td>
                      <button type="button" className="adm-row-link" onClick={() => onOpen(row.id)}>
                        <Thumb src={row.imageUrl} alt={row.title} />
                        <span>
                          <strong>{row.title}</strong>
                          <small>{row.sku ?? row.slug}</small>
                        </span>
                      </button>
                    </td>
                    <td><ProductStatusBadge status={row.status} /></td>
                    <td className={stock.low ? 'adm-critical-text adm-hide-sm' : 'adm-subdued adm-hide-sm'}>{stock.text}</td>
                    <td className="adm-subdued adm-hide-sm">{row.productType || '—'}</td>
                    <td className="adm-subdued adm-hide-sm">{row.vendor || '—'}</td>
                    <td className="adm-num">{row.price ? money(row.price.amountMinor, row.price.currency) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!loading && result && items.length === 0 ? (
            <EmptyState title="No products found" action={canManage && !filters.q && !activeFilters ? <button type="button" className="adm-button primary" onClick={onCreate}>Add product</button> : undefined}>
              Try changing the filters or search term.
            </EmptyState>
          ) : null}
        </div>
        {result && result.total > 0 ? (
          <Pagination page={filters.page} pageSize={PAGE_SIZE} total={result.total} onPage={(page) => onFilters({ ...filters, page })} />
        ) : null}
      </Card>
    </div>
  );
}
