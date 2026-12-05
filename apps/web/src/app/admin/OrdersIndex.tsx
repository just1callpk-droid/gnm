'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Badge, Card, EmptyState, FilterSelect, Icon, OrderStatusBadge, PageHeader, Pagination, PaymentBadge, SearchField, SkeletonRows,
  Tabs, humanize, money, shortDate, todayIso, useDebounced, type AdminRequest,
} from './ui';

type OrderView = 'all' | 'unfulfilled' | 'unpaid' | 'in_transit' | 'delivered' | 'returns' | 'cancelled' | 'attention';

export interface OrderIndexRow {
  id: string;
  number: string;
  status: string;
  createdAt?: string;
  customerName: string;
  customerEmail: string;
  city: string;
  country: string;
  currency: string;
  totalMinor: number;
  refundedMinor: number;
  paymentProvider: string;
  paymentStatus: string;
  itemCount: number;
  fulfillmentLocationId: string;
  delivery?: { date: string; slotCode?: string; sameDay: boolean };
  attention?: string;
}

export interface OrderIndexResult {
  items: OrderIndexRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<OrderView, number>;
}

export interface OrderFilters {
  q: string;
  view: OrderView;
  provider: string;
  from: string;
  to: string;
  deliveryDate: string;
  sort: string;
  page: number;
}

export const emptyOrderFilters: OrderFilters = { q: '', view: 'all', provider: '', from: '', to: '', deliveryDate: '', sort: 'created-desc', page: 1 };

interface OrderDetail {
  id: string;
  number: string;
  status: string;
  currency?: string;
  totalMinor?: number;
  paymentProvider?: string;
  paymentStatus?: string;
  refundedMinor?: number;
  attention?: string;
  createdAt?: string;
  fulfillmentLocationId: string;
  customer: { email: string; name: string; phone: string };
  shippingAddress: {
    country: string;
    city: string;
    line1: string;
    building?: string;
    floor?: string;
    directions?: string;
    addressType?: 'HOME' | 'OFFICE' | 'OTHER';
    postalCode?: string;
  };
  recipient?: { name: string; phone: string };
  surpriseGift?: boolean;
  deliveryInstructions?: string;
  lines: Array<{ productId: string; variantSku: string; title: string; quantity: number; unitPriceMinor: number; totalMinor: number; personalization: Record<string, string> }>;
  totals: { subtotalMinor: number; discountMinor: number; deliveryMinor: number; platformFeeMinor?: number; taxMinor: number; totalMinor: number };
  delivery?: { date: string; slotCode?: string; sameDay: boolean };
  giftMessage?: string;
  statusHistory: Array<{ status: string; at: string; actorId: string; note?: string }>;
  refunds: Array<{ id: string; amountMinor: number; status: string; reason: string; createdAt?: string }>;
}

const addressTypeLabel = { HOME: 'Home', OFFICE: 'Office', OTHER: 'Other' } as const;

const nextStatuses: Record<string, string[]> = {
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PAID: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY_FOR_DISPATCH', 'CANCELLED'],
  READY_FOR_DISPATCH: ['DISPATCHED', 'CANCELLED'],
  DISPATCHED: ['DELIVERED', 'DELIVERY_FAILED'],
  DELIVERY_FAILED: ['READY_FOR_DISPATCH', 'CANCELLED'],
  DELIVERED: ['RETURN_REQUESTED', 'REPLACEMENT_REQUESTED', 'PARTIALLY_REFUNDED', 'REFUNDED'],
  PARTIALLY_REFUNDED: ['REFUNDED', 'RETURN_REQUESTED'],
  RETURN_REQUESTED: ['RETURNED', 'REPLACEMENT_REQUESTED'],
  RETURNED: ['REFUNDED', 'REPLACEMENT_REQUESTED'],
  REPLACEMENT_REQUESTED: ['REPLACED', 'CANCELLED'],
  REPLACED: ['DELIVERED'],
};

const refundableStatuses = ['PAID', 'CONFIRMED', 'PREPARING', 'READY_FOR_DISPATCH', 'DISPATCHED', 'DELIVERED', 'PARTIALLY_REFUNDED', 'RETURNED'];

const providers = [
  { value: 'cod', label: 'Cash on delivery' },
  { value: 'safepay', label: 'Safepay' },
  { value: 'jazzcash', label: 'JazzCash' },
  { value: 'easypaisa', label: 'Easypaisa' },
  { value: 'azanpay', label: 'Azan Pay' },
];

const sortOptions = [
  { value: 'created-asc', label: 'Oldest' },
  { value: 'total-desc', label: 'Highest total' },
  { value: 'total-asc', label: 'Lowest total' },
  { value: 'delivery-asc', label: 'Delivery date' },
];

const PAGE_SIZE = 50;

function toMinor(value: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(value.trim().replaceAll(',', ''));
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

function deliveryLabel(delivery: OrderIndexRow['delivery']): string {
  if (!delivery) return '—';
  const today = todayIso();
  const tomorrow = todayIso(1);
  const day = delivery.date === today ? 'Today' : delivery.date === tomorrow ? 'Tomorrow' : shortDate(`${delivery.date}T00:00:00`);
  return delivery.slotCode ? `${day} · ${humanize(delivery.slotCode)}` : day;
}

export function OrdersIndex({
  request, filters, onFilters, openOrderId, onOpenOrder, permissions, locationNames,
}: {
  request: AdminRequest;
  filters: OrderFilters;
  onFilters: (filters: OrderFilters) => void;
  openOrderId: string | null;
  onOpenOrder: (id: string | null) => void;
  permissions: string[];
  locationNames: Record<string, string>;
}) {
  const [query, setQuery] = useState(filters.q);
  const debouncedQuery = useDebounced(query, 300);
  const [result, setResult] = useState<OrderIndexResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const update = useCallback((patch: Partial<OrderFilters>) => onFilters({ ...filters, page: 1, ...patch }), [filters, onFilters]);
  const latest = useRef({ update, q: filters.q });
  latest.current = { update, q: filters.q };
  useEffect(() => {
    if (debouncedQuery !== latest.current.q) latest.current.update({ q: debouncedQuery });
  }, [debouncedQuery]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ view: filters.view, sort: filters.sort, page: String(filters.page), pageSize: String(PAGE_SIZE) });
    for (const key of ['q', 'provider', 'from', 'to', 'deliveryDate'] as const) if (filters[key]) params.set(key, filters[key]);
    try {
      setResult(await request<OrderIndexResult>(`/admin/orders/search?${params.toString()}`));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Orders could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [filters, request]);

  useEffect(() => { void load(); }, [load]);

  const items = result?.items ?? [];
  const counts = result?.counts;
  const filtered = Boolean(filters.q || filters.provider || filters.from || filters.to || filters.deliveryDate);
  const tab = (id: OrderView, label: string) => ({ id, label, ...(counts ? { count: counts[id] } : {}) });

  return (
    <div className="adm-page wide">
      <PageHeader
        title="Orders"
        actions={(
          <button type="button" className={filters.deliveryDate === todayIso() ? 'adm-button primary' : 'adm-button'}
            onClick={() => update({ deliveryDate: filters.deliveryDate === todayIso() ? '' : todayIso(), sort: 'delivery-asc' })}>
            <Icon name="truck" size={16} /> Delivering today
          </button>
        )}
      />
      <Card flush>
        <Tabs
          label="Order views"
          value={filters.view}
          onChange={(view) => update({ view })}
          tabs={[
            tab('all', 'All'), tab('unfulfilled', 'Unfulfilled'), tab('unpaid', 'Unpaid'), tab('in_transit', 'In transit'),
            tab('delivered', 'Delivered'), tab('returns', 'Returns & refunds'), tab('cancelled', 'Cancelled'), tab('attention', 'Needs attention'),
          ]}
        />
        <div className="adm-toolbar">
          <SearchField value={query} onChange={setQuery} placeholder="Search order number, customer, email or phone" label="Search orders" />
          <div className="adm-filters">
            <FilterSelect label="Payment" value={filters.provider} onChange={(provider) => update({ provider })} options={providers} />
            <label className={filters.deliveryDate ? 'adm-filter is-set' : 'adm-filter'}>
              <span className="adm-filter-label">Delivery date</span>
              <input type="date" value={filters.deliveryDate} onChange={(event) => update({ deliveryDate: event.target.value })} aria-label="Delivery date" />
            </label>
            <label className={filters.from ? 'adm-filter is-set' : 'adm-filter'}>
              <span className="adm-filter-label">Placed from</span>
              <input type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => update({ from: event.target.value })} aria-label="Placed from" />
            </label>
            <label className={filters.to ? 'adm-filter is-set' : 'adm-filter'}>
              <span className="adm-filter-label">to</span>
              <input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => update({ to: event.target.value })} aria-label="Placed to" />
            </label>
            <FilterSelect label="Sort" value={filters.sort === 'created-desc' ? '' : filters.sort} allLabel="Newest"
              onChange={(sort) => update({ sort: sort || 'created-desc' })} options={sortOptions} />
            {filtered ? (
              <button type="button" className="adm-link" onClick={() => { setQuery(''); onFilters({ ...emptyOrderFilters, view: filters.view }); }}>Clear all</button>
            ) : null}
          </div>
        </div>
        {error ? <p className="adm-banner critical" role="alert">{error}</p> : null}
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Order</th><th>Date</th><th>Customer</th><th>Delivery</th><th className="adm-num">Total</th>
                <th>Payment</th><th>Fulfillment</th><th className="adm-num">Items</th>
              </tr>
            </thead>
            <tbody>
              {loading && !result ? <SkeletonRows columns={8} /> : null}
              {items.map((row) => (
                <tr key={row.id} className={openOrderId === row.id ? 'is-selected is-clickable' : 'is-clickable'} onClick={() => onOpenOrder(row.id)}>
                  <td>
                    <button type="button" className="adm-row-link plain" onClick={(event) => { event.stopPropagation(); onOpenOrder(row.id); }}>
                      <strong>#{row.number.replace(/^GNM-/, '')}</strong>
                    </button>
                    {row.attention ? <span className="adm-attention" title={humanize(row.attention)}><Icon name="alert" size={14} label="Needs attention" /></span> : null}
                  </td>
                  <td className="adm-subdued">{shortDate(row.createdAt, true)}</td>
                  <td><span className="adm-cell-stack"><span>{row.customerName}</span><small>{row.city}, {row.country}</small></span></td>
                  <td className={row.delivery?.date === todayIso() ? 'adm-strong' : 'adm-subdued'}>{deliveryLabel(row.delivery)}</td>
                  <td className="adm-num">{money(row.totalMinor, row.currency)}</td>
                  <td><PaymentBadge status={row.paymentStatus} provider={row.paymentProvider} /></td>
                  <td><OrderStatusBadge status={row.status} /></td>
                  <td className="adm-num adm-subdued">{row.itemCount} item{row.itemCount === 1 ? '' : 's'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && result && items.length === 0 ? (
            <EmptyState title={filtered || filters.view !== 'all' ? 'No orders match these filters' : 'No orders yet'}>
              {filtered ? 'Try a different search or clear the filters.' : 'New storefront orders will appear here.'}
            </EmptyState>
          ) : null}
        </div>
        {result && result.total > 0 ? (
          <Pagination page={filters.page} pageSize={PAGE_SIZE} total={result.total} onPage={(page) => onFilters({ ...filters, page })} />
        ) : null}
      </Card>
      {openOrderId ? (
        <OrderDrawer
          key={openOrderId}
          request={request}
          orderId={openOrderId}
          permissions={permissions}
          locationNames={locationNames}
          onClose={() => onOpenOrder(null)}
          onChanged={load}
        />
      ) : null}
    </div>
  );
}

function OrderDrawer({
  request, orderId, permissions, locationNames, onClose, onChanged,
}: {
  request: AdminRequest;
  orderId: string;
  permissions: string[];
  locationNames: Record<string, string>;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    try {
      setOrder(await request<OrderDetail>(`/admin/orders/${encodeURIComponent(orderId)}`));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Order could not be loaded');
    }
  }, [orderId, request]);

  useEffect(() => { void load(); }, [load]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function transition(status: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/admin/orders/${encodeURIComponent(orderId)}/transitions`, 'POST', { status });
      setNotice(`Marked as ${humanize(status).toLowerCase()}`);
      await Promise.all([load(), onChanged()]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Order could not be updated');
    } finally {
      setBusy(false);
    }
  }

  async function refund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order) return;
    const data = new FormData(event.currentTarget);
    const remaining = (order.totalMinor ?? 0) - (order.refundedMinor ?? 0);
    const amountMinor = toMinor(String(data.get('amount') ?? ''));
    const reason = String(data.get('reason') ?? '').trim();
    if (amountMinor === null || amountMinor <= 0 || amountMinor > remaining) { setError('Enter an amount up to the remaining paid balance.'); return; }
    if (reason.length < 3) { setError('Add a short reason for the refund.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/admin/orders/${encodeURIComponent(orderId)}/refunds`, 'POST', { amountMinor, reason },
        { 'idempotency-key': `admin-${orderId}-${crypto.randomUUID()}` });
      setNotice('Refund submitted. Its final state updates when the payment provider confirms.');
      setRefundOpen(false);
      await Promise.all([load(), onChanged()]);
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : 'Refund could not be submitted');
    } finally {
      setBusy(false);
    }
  }

  const canManage = permissions.includes('orders.manage');
  const canRefund = permissions.includes('orders.refund');
  const remaining = order ? (order.totalMinor ?? 0) - (order.refundedMinor ?? 0) : 0;
  const currency = order?.currency ?? 'AED';

  return (
    <div className="adm-drawer-backdrop" onClick={onClose}>
      <aside className="adm-drawer" role="dialog" aria-modal="true" aria-label={order ? `Order ${order.number}` : 'Order'} onClick={(event) => event.stopPropagation()}>
        <header className="adm-drawer-header">
          <div>
            <h2>{order ? `#${order.number.replace(/^GNM-/, '')}` : 'Loading…'}</h2>
            {order ? <p className="adm-subdued small">{shortDate(order.createdAt, true)} · {order.number}</p> : null}
          </div>
          <button ref={closeRef} type="button" className="adm-icon-button" onClick={onClose} aria-label="Close order"><Icon name="close" /></button>
        </header>
        <div className="adm-drawer-body">
          {error ? <p className="adm-banner critical" role="alert">{error}</p> : null}
          {notice ? <p className="adm-banner success" role="status">{notice}</p> : null}
          {!order ? <span className="adm-skeleton tall" /> : (
            <>
              <div className="adm-badge-row">
                <OrderStatusBadge status={order.status} />
                {order.paymentStatus ? <PaymentBadge status={order.paymentStatus} provider={order.paymentProvider ?? ''} /> : null}
                {order.attention ? <Badge tone="critical">{humanize(order.attention)}</Badge> : null}
              </div>

              {canManage && (nextStatuses[order.status] ?? []).length ? (
                <div className="adm-action-row">
                  {(nextStatuses[order.status] ?? []).map((status, index) => (
                    <button key={status} type="button" disabled={busy}
                      className={index === 0 && status !== 'CANCELLED' ? 'adm-button primary' : status === 'CANCELLED' ? 'adm-button critical' : 'adm-button'}
                      onClick={() => {
                        if (status === 'CANCELLED' && !window.confirm(`Cancel order ${order.number}? Stock, discounts and the delivery slot are released.`)) return;
                        void transition(status);
                      }}>
                      {status === 'CANCELLED' ? 'Cancel order' : `Mark ${humanize(status).toLowerCase()}`}
                    </button>
                  ))}
                </div>
              ) : null}

              <section className="adm-drawer-section">
                <h3>Items</h3>
                <ul className="adm-line-items">
                  {order.lines.map((line) => (
                    <li key={line.variantSku}>
                      <span>
                        <strong>{line.title}</strong>
                        <small>{line.variantSku}</small>
                        {Object.entries(line.personalization ?? {}).map(([key, value]) => <small key={key} className="adm-personalization">{humanize(key)}: {value}</small>)}
                      </span>
                      <span className="adm-subdued">{money(line.unitPriceMinor, currency)} × {line.quantity}</span>
                      <strong>{money(line.totalMinor, currency)}</strong>
                    </li>
                  ))}
                </ul>
                <dl className="adm-totals">
                  <div><dt>Subtotal</dt><dd>{money(order.totals.subtotalMinor, currency)}</dd></div>
                  {order.totals.discountMinor ? <div><dt>Discount</dt><dd>−{money(order.totals.discountMinor, currency)}</dd></div> : null}
                  <div><dt>Delivery</dt><dd>{order.totals.deliveryMinor ? money(order.totals.deliveryMinor, currency) : 'Free'}</dd></div>
                  {order.totals.platformFeeMinor ? <div><dt>Platform fee</dt><dd>{money(order.totals.platformFeeMinor, currency)}</dd></div> : null}
                  {order.totals.taxMinor ? <div><dt>Tax</dt><dd>{money(order.totals.taxMinor, currency)}</dd></div> : null}
                  <div className="is-total"><dt>Total</dt><dd>{money(order.totals.totalMinor, currency)}</dd></div>
                  {order.refundedMinor ? <div><dt>Refunded</dt><dd>−{money(order.refundedMinor, currency)}</dd></div> : null}
                </dl>
              </section>

              <section className="adm-drawer-section">
                <h3>Delivery</h3>
                <p><strong>{deliveryLabel(order.delivery)}</strong>{order.delivery?.sameDay ? <> <Badge tone="attention">Same day</Badge></> : null}</p>
                {order.recipient ? (
                  <p><strong>{order.recipient.name}</strong><br /><a href={`tel:${order.recipient.phone}`}>{order.recipient.phone}</a></p>
                ) : null}
                <p>
                  {order.shippingAddress.addressType ? <span className="adm-subdued small">{addressTypeLabel[order.shippingAddress.addressType]}<br /></span> : null}
                  {[order.shippingAddress.line1, order.shippingAddress.floor ? `Floor ${order.shippingAddress.floor}` : '', order.shippingAddress.building ?? ''].filter(Boolean).join(', ')}<br />
                  {order.shippingAddress.city}{order.shippingAddress.postalCode ? ` ${order.shippingAddress.postalCode}` : ''}, {order.shippingAddress.country}
                  {order.shippingAddress.directions ? <><br /><span className="adm-subdued small">Directions: {order.shippingAddress.directions}</span></> : null}
                </p>
                {order.deliveryInstructions ? <p className="adm-subdued small">Instructions: {order.deliveryInstructions}</p> : null}
                {order.surpriseGift ? <p><Badge tone="attention">Surprise gift: don&apos;t share the sender&apos;s details</Badge></p> : null}
                <p className="adm-subdued small">Ships from {locationNames[order.fulfillmentLocationId] ?? order.fulfillmentLocationId}</p>
                {order.giftMessage ? <blockquote className="adm-gift-message"><span className="adm-subdued small">Gift message</span>{order.giftMessage}</blockquote> : null}
              </section>

              <section className="adm-drawer-section">
                <h3>Sender</h3>
                <p><strong>{order.customer.name}</strong><br /><a href={`mailto:${order.customer.email}`}>{order.customer.email}</a><br /><a href={`tel:${order.customer.phone}`}>{order.customer.phone}</a></p>
              </section>

              {canRefund && order.paymentProvider && order.paymentProvider !== 'cod' && remaining > 0 && refundableStatuses.includes(order.status) ? (
                <section className="adm-drawer-section">
                  <h3>Refund</h3>
                  {refundOpen ? (
                    <form className="adm-refund-form" onSubmit={(event) => void refund(event)}>
                      <label className="adm-field"><span>Amount ({currency})</span><input name="amount" inputMode="decimal" defaultValue={(remaining / 100).toFixed(2)} required /></label>
                      <label className="adm-field"><span>Reason</span><input name="reason" minLength={3} maxLength={300} required /></label>
                      <div className="adm-action-row">
                        <button type="submit" className="adm-button primary" disabled={busy}>Refund {money(remaining, currency)} max</button>
                        <button type="button" className="adm-button" onClick={() => setRefundOpen(false)}>Cancel</button>
                      </div>
                    </form>
                  ) : <button type="button" className="adm-button" onClick={() => setRefundOpen(true)}>Refund…</button>}
                  {order.refunds.length ? (
                    <ul className="adm-timeline">{order.refunds.map((item) => <li key={item.id}>{money(item.amountMinor, currency)} · {humanize(item.status)} · {item.reason}</li>)}</ul>
                  ) : null}
                </section>
              ) : null}

              <section className="adm-drawer-section">
                <h3>Timeline</h3>
                <ol className="adm-timeline">
                  {[...order.statusHistory].reverse().map((entry, index) => (
                    <li key={`${entry.at}-${index}`}>
                      <strong>{humanize(entry.status)}</strong>
                      <span className="adm-subdued small"> · {shortDate(entry.at, true)}{entry.note ? ` · ${entry.note}` : ''}</span>
                    </li>
                  ))}
                </ol>
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
