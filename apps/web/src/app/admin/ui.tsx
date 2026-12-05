'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { formatPrice } from '../../lib/market';

/** Calls the admin API through the signed-in proxy and returns `data`. */
export type AdminRequest = <T>(path: string, method?: string, body?: unknown, headers?: Record<string, string>) => Promise<T>;

export function money(amountMinor: number | undefined, currency: string | undefined): string {
  if (amountMinor === undefined || !currency) return '—';
  return formatPrice(amountMinor, currency);
}

export function humanize(value: string): string {
  const text = value.replaceAll('_', ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function shortDate(iso: string | undefined, withTime = false): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  }).format(new Date(iso));
}

/** Local (browser) date as YYYY-MM-DD. */
export function todayIso(offsetDays = 0): string {
  const date = new Date(Date.now() + offsetDays * 86_400_000);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function useDebounced<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

const iconPaths = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  orders: 'M4 4h16v16H4zM4 9h16M9 4v5',
  products: 'M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01',
  pricing: 'M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  inventory: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  customers: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  content: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h6',
  marketing: 'M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13',
  markets: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
  staff: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  activity: 'M22 12h-4l-3 9L9 3l-3 9H2',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  chevronDown: 'M6 9l6 6 6-6',
  chevronLeft: 'M15 18l-6-6 6-6',
  chevronRight: 'M9 18l6-6-6-6',
  close: 'M18 6 6 18M6 6l12 12',
  image: 'M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  menu: 'M3 6h18M3 12h18M3 18h18',
  plus: 'M12 5v14M5 12h14',
  arrowLeft: 'M19 12H5M12 19l-7-7 7-7',
  external: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  truck: 'M1 3h15v13H1zM16 8h4l3 3v5h-7zM5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  calendar: 'M3 4h18v18H3zM16 2v4M8 2v4M3 10h18',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
} as const;

export type IconName = keyof typeof iconPaths;

export function Icon({ name, size = 18, label }: { name: IconName; size?: number; label?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}

export type BadgeTone = 'success' | 'info' | 'warning' | 'attention' | 'critical' | 'neutral' | 'new';

export function Badge({ tone = 'neutral', children, dot = false }: { tone?: BadgeTone; children: ReactNode; dot?: boolean }) {
  return <span className={`adm-badge adm-badge-${tone}`}>{dot ? <span className="adm-badge-dot" aria-hidden="true" /> : null}{children}</span>;
}

export function Thumb({ src, alt, size = 40 }: { src?: string | undefined; alt: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="adm-thumb" style={{ width: size, height: size }}>
      {src && !failed ? (
        // Product images live on R2/CDN hosts; a plain lazy img avoids Next image-domain config for each host.
        <img src={src} alt={alt} loading="lazy" decoding="async" width={size} height={size} onError={() => setFailed(true)} />
      ) : (
        <Icon name="image" size={Math.round(size * 0.45)} label={`${alt}: no image`} />
      )}
    </span>
  );
}

export interface TabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
}

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: ReadonlyArray<TabItem<T>>; value: T; onChange: (id: T) => void; label: string }) {
  return (
    <div className="adm-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === value}
          className={tab.id === value ? 'adm-tab is-active' : 'adm-tab'}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
          {tab.count !== undefined ? <span className="adm-tab-count">{tab.count.toLocaleString('en')}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** A filter shown as a pill: label + native select, highlighted when it has a value. */
export function FilterSelect({
  label, value, onChange, options, allLabel = 'Any',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
  allLabel?: string;
}) {
  return (
    <label className={value ? 'adm-filter is-set' : 'adm-filter'}>
      <span className="adm-filter-label">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label}>
        <option value="">{allLabel}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <Icon name="chevronDown" size={14} />
    </label>
  );
}

export function SearchField({ value, onChange, placeholder, label }: { value: string; onChange: (value: string) => void; placeholder: string; label: string }) {
  return (
    <label className="adm-search">
      <Icon name="search" size={16} />
      <input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={label} />
      {value ? (
        <button type="button" className="adm-icon-button" onClick={() => onChange('')} aria-label="Clear search">
          <Icon name="close" size={14} />
        </button>
      ) : null}
    </label>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  return (
    <nav className="adm-pagination" aria-label="Pagination">
      <span>{first.toLocaleString('en')}–{last.toLocaleString('en')} of {total.toLocaleString('en')}</span>
      <div>
        <button type="button" className="adm-icon-button bordered" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <Icon name="chevronLeft" size={16} />
        </button>
        <button type="button" className="adm-icon-button bordered" disabled={last >= total} onClick={() => onPage(page + 1)} aria-label="Next page">
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
    </nav>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="adm-empty">
      <Icon name="search" size={28} />
      <h3>{title}</h3>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  );
}

export function SkeletonRows({ columns, rows = 8 }: { columns: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, row) => (
        <tr key={row} className="adm-skeleton-row" aria-hidden="true">
          {Array.from({ length: columns }, (_, column) => <td key={column}><span className="adm-skeleton" /></td>)}
        </tr>
      ))}
    </>
  );
}

export function PageHeader({ title, back, actions, subtitle }: { title: ReactNode; back?: () => void; actions?: ReactNode; subtitle?: ReactNode }) {
  return (
    <header className="adm-page-header">
      <div className="adm-page-title">
        {back ? (
          <button type="button" className="adm-icon-button" onClick={back} aria-label="Back">
            <Icon name="arrowLeft" size={18} />
          </button>
        ) : null}
        <div>
          <h1>{title}</h1>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="adm-page-actions">{actions}</div> : null}
    </header>
  );
}

export function Card({ title, actions, children, flush = false }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <section className={flush ? 'adm-card is-flush' : 'adm-card'}>
      {title || actions ? (
        <div className="adm-card-header">
          {title ? <h2>{title}</h2> : <span />}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

const orderTone: Record<string, BadgeTone> = {
  PENDING_PAYMENT: 'warning', PAYMENT_FAILED: 'critical', PAID: 'info', CONFIRMED: 'attention', PREPARING: 'attention',
  READY_FOR_DISPATCH: 'attention', DISPATCHED: 'info', DELIVERED: 'success', DELIVERY_FAILED: 'critical', CANCELLED: 'neutral',
  PARTIALLY_REFUNDED: 'warning', REFUNDED: 'neutral', RETURN_REQUESTED: 'warning', RETURNED: 'neutral',
  REPLACEMENT_REQUESTED: 'warning', REPLACED: 'success', DRAFT: 'neutral',
};

export function OrderStatusBadge({ status }: { status: string }) {
  return <Badge tone={orderTone[status] ?? 'neutral'} dot>{humanize(status)}</Badge>;
}

const paymentTone: Record<string, BadgeTone> = {
  PAID: 'success', CAPTURED: 'success', COD_PENDING: 'warning', SESSION_CREATED: 'warning', PENDING: 'warning',
  FAILED: 'critical', EXPIRED: 'neutral', REFUNDED: 'neutral', PARTIALLY_REFUNDED: 'warning',
};

export function PaymentBadge({ status, provider }: { status: string; provider: string }) {
  const label = status === 'COD_PENDING' ? 'COD · unpaid' : status === 'SESSION_CREATED' ? 'Awaiting payment' : humanize(status);
  return <Badge tone={paymentTone[status] ?? 'neutral'} dot>{provider === 'cod' || status === 'COD_PENDING' ? label : `${label}`}</Badge>;
}

export function ProductStatusBadge({ status }: { status: 'ACTIVE' | 'DRAFT' | 'ARCHIVED' }) {
  const tone: BadgeTone = status === 'ACTIVE' ? 'success' : status === 'DRAFT' ? 'info' : 'neutral';
  return <Badge tone={tone}>{humanize(status)}</Badge>;
}
