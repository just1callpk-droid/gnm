'use client';

import Link from 'next/link';
import { useEffect, useId, type ReactNode } from 'react';
import { DIAL_CODES } from '../../lib/checkout-state';

/* ------------------------------------------------------------------ icons */

const PATHS = {
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1',
  pin: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0ZM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 6v6l4 2',
  card: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM2 10h20M6 15h4',
  pencil: 'M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  right: 'm9 18 6-6-6-6',
  down: 'm6 9 6 6 6-6',
  up: 'm18 15-6-6-6 6',
  back: 'M19 12H5M12 19l-7-7 7-7',
  x: 'M18 6 6 18M6 6l12 12',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  receipt: 'M6 3h12a2 2 0 0 1 2 2v16H4V5a2 2 0 0 1 2-2ZM8 8h8M8 12h8M8 16h5',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10ZM9 12l2 2 4-4',
  calendar: 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM16 2v4M8 2v4M3 10h18',
  headset: 'M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3',
  gift: 'M4 8h16a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1ZM12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C9 3 12 8 12 8s3-5 4.5-5a2.5 2.5 0 0 1 0 5',
  cash: 'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM6 12h.01M18 12h.01',
  check: 'M20 6 9 17l-5-5',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 16v-4M12 8h.01',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM22 7l-10 5L2 7',
  phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM12 18h.01',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4',
  sunrise: 'M12 2v6M4.9 10.9l1.4 1.4M2 18h2M20 18h2M19.1 10.9l-1.4 1.4M22 22H2M8 5l4-3 4 3M16 18a4 4 0 0 0-8 0',
  moon: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z',
  tag: 'M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4ZM7.5 8a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1Z',
  heart: 'M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className = '', strokeWidth = 1.6 }: { name: IconName; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d={PATHS[name]} />
    </svg>
  );
}

export function HomeIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="shrink-0">
      <path d="M11.3 2.6a1 1 0 0 1 1.4 0l8.5 8a1 1 0 0 1-.7 1.7H19V20a1 1 0 0 1-1 1h-4v-6h-4v6H6a1 1 0 0 1-1-1v-7.7H3.5a1 1 0 0 1-.7-1.7Z" />
    </svg>
  );
}

export function OfficeIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="shrink-0">
      <path d="M5 2h14a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1h-5v-4h-4v4H5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm3 3v2h2V5H8Zm6 0v2h2V5h-2ZM8 9v2h2V9H8Zm6 0v2h2V9h-2Zm-6 4v2h2v-2H8Zm6 0v2h2v-2h-2Z" />
    </svg>
  );
}

export function PinIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="shrink-0">
      <path d="M12 1.5a8 8 0 0 0-8 8c0 5.6 7 12.3 7.3 12.6a1 1 0 0 0 1.4 0C13 21.8 20 15.1 20 9.5a8 8 0 0 0-8-8Zm0 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z" />
    </svg>
  );
}

/* --------------------------------------------------------------- buttons */

export function PrimaryButton({
  children,
  onClick,
  type = 'button',
  disabled,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean | undefined;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`min-h-12 w-full rounded-full bg-lime-500 border-b-[3px] border-lime-700 px-6 text-[1rem] md:text-[1.0625rem] font-medium text-white cursor-pointer touch-manipulation transition-colors hover:bg-lime-600 active:translate-y-px disabled:cursor-not-allowed disabled:bg-lime-200 disabled:border-lime-200 disabled:text-lime-700 ${className}`}
    >
      {children}
    </button>
  );
}

/** The rounded "Edit ✎" / "Change ✎" button on the cart cards. */
export function PillButton({ children, onClick, icon = 'pencil' }: { children: ReactNode; onClick: () => void; icon?: IconName | null }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="shrink-0 inline-flex items-center gap-2 min-h-11 rounded-full border border-slate-200 bg-white px-4 text-[0.9375rem] text-slate-900 cursor-pointer touch-manipulation hover:bg-slate-50"
    >
      {children}
      {icon ? <Icon name={icon} size={16} /> : null}
    </button>
  );
}

/* ---------------------------------------------------------------- dialogs */

function useLockScroll(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);
}

function CloseCircle({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label="Close"
      onClick={onClick}
      className={`w-10 h-10 flex items-center justify-center rounded-full bg-slate-500/80 text-white cursor-pointer touch-manipulation hover:bg-slate-600 ${className}`}
    >
      <Icon name="x" size={18} strokeWidth={2.4} />
    </button>
  );
}

/** Centred popup like fnp's sender details and delivery preference dialogs; a bottom sheet on phones. */
export function Modal({
  open,
  onClose,
  label,
  children,
  width = 'md:w-[600px]',
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
  width?: string;
}) {
  useLockScroll(open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 flex items-end md:items-center justify-center bg-black/60 md:p-6" style={{ zIndex: 1000 }} role="dialog" aria-modal="true" aria-label={label} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className={`relative w-full ${width} max-h-[92vh] md:max-h-[88vh] flex flex-col bg-white rounded-t-3xl md:rounded-3xl shadow-2xl overflow-hidden`}>
        <CloseCircle onClick={onClose} className="absolute top-3 end-3 z-10" />
        {children}
      </div>
    </div>
  );
}

/** Right-hand drawer like fnp's recipient address panel; full width on phones. */
export function Drawer({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  useLockScroll(open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 flex justify-end bg-black/60" style={{ zIndex: 1000 }} role="dialog" aria-modal="true" aria-label={label} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="relative h-full w-full sm:w-[480px] md:w-[520px] bg-white shadow-2xl flex flex-col">
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="hidden sm:flex absolute top-3 -start-14 w-11 h-11 items-center justify-center rounded-full bg-slate-800/80 text-white cursor-pointer hover:bg-slate-900"
        >
          <Icon name="x" size={20} strokeWidth={2.4} />
        </button>
        {children}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- inputs */

/** Outlined field whose label sits inside and moves up once there is a value, like fnp's forms. */
export function FloatInput({
  label,
  value,
  onChange,
  required,
  type = 'text',
  inputMode,
  autoComplete,
  error,
  maxLength,
  name,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
  inputMode?: 'text' | 'email' | 'tel' | 'numeric';
  autoComplete?: string;
  error?: string | undefined;
  maxLength?: number;
  name?: string;
}) {
  const id = useId();
  return (
    <div>
      <div className={`relative rounded-xl border bg-white transition-colors focus-within:border-lime-500 ${error ? 'border-red-500' : 'border-slate-200'}`}>
        <input
          id={id}
          name={name}
          type={type}
          inputMode={inputMode}
          autoComplete={autoComplete}
          value={value}
          maxLength={maxLength}
          placeholder=" "
          aria-invalid={Boolean(error)}
          onChange={(event) => onChange(event.target.value)}
          className="peer block w-full h-[60px] rounded-xl bg-transparent px-4 pt-5 pb-1 text-[1rem] text-slate-900 outline-none"
        />
        <label
          htmlFor={id}
          className="pointer-events-none absolute start-4 top-2 text-[0.75rem] text-slate-500 transition-all peer-placeholder-shown:top-[19px] peer-placeholder-shown:text-[1rem] peer-placeholder-shown:text-slate-400 peer-focus:top-2 peer-focus:text-[0.75rem] peer-focus:text-slate-500"
        >
          {label}
          {required ? <span className="text-red-500"> *</span> : null}
        </label>
      </div>
      {error ? <p className="mt-1 ps-1 text-[0.8125rem] text-red-600">{error}</p> : null}
    </div>
  );
}

/** Flag + dial code picker and the number, in one outlined box. */
export function PhoneInput({
  dialCode,
  onDialCode,
  phone,
  onPhone,
  label = 'Phone',
  required,
  error,
}: {
  dialCode: string;
  onDialCode: (code: string) => void;
  phone: string;
  onPhone: (phone: string) => void;
  label?: string;
  required?: boolean;
  error?: string | undefined;
}) {
  const id = useId();
  const selected = DIAL_CODES.find((entry) => entry.code === dialCode) ?? DIAL_CODES[0]!;
  return (
    <div>
      <div className={`flex items-center h-[60px] rounded-xl border bg-white focus-within:border-lime-500 ${error ? 'border-red-500' : 'border-slate-200'}`}>
        <div className="relative h-full flex items-center gap-2 ps-4 pe-3 shrink-0">
          <span className="text-[1.375rem] leading-none" aria-hidden="true">{selected.flag}</span>
          <span className="text-[1rem] text-slate-900">{selected.code}</span>
          <Icon name="down" size={18} className="text-slate-700" />
          <select
            aria-label="Country code"
            value={selected.code}
            onChange={(event) => onDialCode(event.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer"
          >
            {DIAL_CODES.map((entry) => (
              <option key={entry.code} value={entry.code}>{entry.flag} {entry.country} ({entry.code})</option>
            ))}
          </select>
        </div>
        <div className="relative flex-1 h-full">
          <input
            id={id}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            value={phone}
            placeholder=" "
            maxLength={16}
            aria-invalid={Boolean(error)}
            onChange={(event) => onPhone(event.target.value.replace(/[^\d\s-]/g, ''))}
            className="peer block w-full h-full bg-transparent px-3 pt-5 pb-1 text-[1rem] text-slate-900 outline-none"
          />
          <label
            htmlFor={id}
            className="pointer-events-none absolute start-3 top-2 text-[0.75rem] text-slate-500 transition-all peer-placeholder-shown:top-[19px] peer-placeholder-shown:text-[1rem] peer-placeholder-shown:text-slate-400 peer-focus:top-2 peer-focus:text-[0.75rem]"
          >
            {label}
            {required ? <span className="text-red-500"> *</span> : null}
          </label>
        </div>
      </div>
      {error ? <p className="mt-1 ps-1 text-[0.8125rem] text-red-600">{error}</p> : null}
    </div>
  );
}

/** Olive switch with a tick in the knob when on. */
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative shrink-0 w-[58px] h-[32px] rounded-full transition-colors cursor-pointer touch-manipulation ${checked ? 'bg-lime-500' : 'bg-slate-200'}`}
    >
      <span className={`absolute top-[3px] w-[26px] h-[26px] rounded-full bg-white shadow flex items-center justify-center transition-all ${checked ? 'start-[29px] text-lime-600' : 'start-[3px] text-transparent'}`}>
        <Icon name="check" size={16} strokeWidth={2.4} />
      </span>
    </button>
  );
}

/* ----------------------------------------------------------------- header */

export type StepKey = 'sender' | 'address' | 'slot' | 'payment';

const STEPS: Array<{ key: StepKey; label: string; icon: IconName }> = [
  { key: 'sender', label: 'Sender info', icon: 'user' },
  { key: 'address', label: 'Delivery address', icon: 'pin' },
  { key: 'slot', label: 'Time slot', icon: 'clock' },
  { key: 'payment', label: 'Payment', icon: 'card' },
];

/** Logo, the four-step progress and the account button; the cart and checkout pages use it instead of the store header. */
export function CheckoutHeader({ done, showSteps = true }: { done: Partial<Record<StepKey, boolean>>; showSteps?: boolean }) {
  return (
    <header className="sticky top-0 bg-white border-b border-slate-100" style={{ zIndex: 50 }}>
      <div className="mx-auto max-w-[1440px] h-16 md:h-[72px] px-4 md:px-10 flex items-center gap-4">
        <Link href="/" aria-label="giftsnmoments home" className="shrink-0">
          <img src="/gnm-logo.png" alt="giftsnmoments" width={84} height={40} className="h-9 md:h-10 w-auto" />
        </Link>
        {showSteps ? (
          <ol className="flex-1 flex items-start justify-center gap-1 sm:gap-2 md:gap-3 min-w-0" aria-label="Checkout progress">
            {STEPS.map((step, index) => {
              const complete = Boolean(done[step.key]);
              const lineDone = index > 0 && Boolean(done[STEPS[index - 1]!.key]);
              return (
                <li key={step.key} className="flex items-start gap-1 sm:gap-2 md:gap-3 min-w-0">
                  {index > 0 ? <span className={`mt-[13px] h-[2px] w-4 sm:w-10 md:w-24 lg:w-28 rounded ${lineDone ? 'bg-lime-500' : 'bg-slate-200'}`} aria-hidden="true" /> : null}
                  <span className="flex flex-col items-center gap-1 min-w-0">
                    <span className={`w-7 h-7 rounded-full flex items-center justify-center ${complete ? 'bg-lime-500 text-white' : 'text-slate-500'}`}>
                      <Icon name={step.icon} size={complete ? 16 : 18} strokeWidth={complete ? 2 : 1.6} />
                    </span>
                    <span className={`hidden sm:flex items-center gap-0.5 text-[0.75rem] md:text-[0.8125rem] whitespace-nowrap ${complete ? 'text-lime-700' : 'text-slate-600'}`}>
                      {step.label}
                      {complete ? <Icon name="check" size={12} strokeWidth={2.2} /> : null}
                    </span>
                    <span className="sr-only">{complete ? 'done' : 'to do'}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <span className="flex-1" />
        )}
        <Link href="/account" aria-label="Account" className="shrink-0 w-11 h-11 md:w-12 md:h-12 rounded-full border border-slate-200 flex items-center justify-center text-slate-800 hover:bg-slate-50">
          <Icon name="user" size={22} />
        </Link>
      </div>
    </header>
  );
}

/* ----------------------------------------------------------- trust block */

const VISA = 'https://storage.googleapis.com/public-bucket-fnp/uploads/45f82247-c637-4c79-a1ec-2b464e578d4d_visa_5badd0b9-dbaf-4a2d-a7b0-eb88cb755c3d.avif';
const MASTERCARD = 'https://storage.googleapis.com/public-bucket-fnp/uploads/5d07ee63-2770-4f83-97da-184a835b5b45_mastercard_95b29551-18c2-48dc-99b8-2fca8a8f96a3.avif';

/** "100% Safe & Secure Payments" with the accepted methods, and the smile guarantee. */
export function TrustBlock({ cards }: { cards: boolean }) {
  return (
    <div className="flex flex-col items-center gap-6 pt-2">
      <div className="flex flex-col items-center gap-2">
        <p className="flex items-center gap-1.5 text-[0.8125rem] text-slate-700">
          <Icon name="shield" size={16} className="text-emerald-600" /> 100% Safe &amp; Secure Payments
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {cards ? (
            <>
              <span className="h-8 w-12 rounded-md border border-slate-200 bg-white flex items-center justify-center"><img src={VISA} alt="Visa" className="h-4 w-auto" /></span>
              <span className="h-8 w-12 rounded-md border border-slate-200 bg-white flex items-center justify-center"><img src={MASTERCARD} alt="Mastercard" className="h-5 w-auto" /></span>
            </>
          ) : null}
          <span className="h-8 px-2 rounded-md border border-slate-200 bg-white flex items-center gap-1 text-[0.6875rem] font-semibold text-slate-700">
            <Icon name="cash" size={16} /> COD
          </span>
        </div>
      </div>
      <div className="w-full border-t border-slate-200 pt-5 flex items-center justify-center gap-4">
        <span className="relative w-14 h-16 flex items-center justify-center" aria-hidden="true">
          <svg viewBox="0 0 56 64" className="absolute inset-0 w-full h-full">
            <path d="M28 2 52 10v20c0 16-11 26-24 32C15 56 4 46 4 30V10Z" fill="#3b3f45" stroke="#c9a227" strokeWidth="2" />
          </svg>
          <span className="relative text-white text-[0.875rem] font-semibold tracking-tight">gnm</span>
        </span>
        <div>
          <p className="text-[1.0625rem] font-semibold text-slate-900">100% Smile Guaranteed</p>
          <p className="text-[0.875rem] text-slate-500">Unique Products • On time Delivery</p>
        </div>
      </div>
    </div>
  );
}
