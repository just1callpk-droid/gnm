'use client';

import { useEffect, useMemo, useState } from 'react';
import type { DeliveryDayOption } from '../../lib/cart';
import { dayMonth, dayTitle, groupSlots, slotRange, weekdayDayMonth, type SlotPeriod } from '../../lib/checkout-state';
import type { DeliveryChoice } from '../../lib/delivery';
import { formatPrice } from '../../lib/market';
import { Icon, Modal, PrimaryButton, type IconName } from './ui';

const PERIOD_ICON: Record<SlotPeriod, { icon: IconName; className: string }> = {
  Morning: { icon: 'sunrise', className: 'text-orange-500' },
  'Afternoon / Evening': { icon: 'sun', className: 'text-amber-500' },
  Night: { icon: 'moon', className: 'text-sky-500' },
};

function previousDay(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/** The shopper's local "today": the first listed day when same-day is open, else the day before it. */
export function localToday(days: readonly DeliveryDayOption[]): string | null {
  const first = days[0];
  if (!first) return null;
  return first.sameDay ? first.date : previousDay(first.date);
}

/** "Delivery preference": Today / Tomorrow / Later on the left, the day's time slots grouped by part of day. */
export function SlotDialog({
  open,
  days,
  currency,
  value,
  onClose,
  onConfirm,
}: {
  open: boolean;
  days: DeliveryDayOption[];
  currency: string;
  value: DeliveryChoice | null;
  onClose: () => void;
  onConfirm: (choice: DeliveryChoice) => void;
}) {
  const today = localToday(days);
  const tomorrow = today ? new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : null;
  const laterDays = useMemo(() => days.filter((day) => day.date !== today && day.date !== tomorrow), [days, today, tomorrow]);
  const [date, setDate] = useState<string | null>(value?.date ?? null);
  const [slotCode, setSlotCode] = useState<string | undefined>(value?.slotCode);
  const [showLater, setShowLater] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initial = value?.date ?? days.find((day) => day.available)?.date ?? null;
    setDate(initial);
    setSlotCode(value?.slotCode);
    setShowLater(Boolean(initial && initial !== today && initial !== tomorrow));
    // Reset only when the dialog opens.
  }, [open]);

  const day = days.find((candidate) => candidate.date === date);
  const groups = day ? groupSlots(day.slots) : [];
  const valid = Boolean(day && day.available && (day.slots.length === 0 || day.slots.some((slot) => slot.code === slotCode && slot.available)));

  function pickDay(next: string) {
    setDate(next);
    const nextDay = days.find((candidate) => candidate.date === next);
    if (nextDay && !nextDay.slots.some((slot) => slot.code === slotCode && slot.available)) setSlotCode(undefined);
  }

  const dayButton = (target: string | null, title: string, subtitle: React.ReactNode, onClick: () => void, selected: boolean, disabled: boolean) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={selected}
      className={`relative flex-1 md:flex-none min-h-[72px] md:min-h-[120px] flex flex-col items-center justify-center gap-1 px-2 border-b md:border-b border-slate-200 cursor-pointer touch-manipulation disabled:cursor-not-allowed disabled:opacity-40 ${selected ? 'bg-white text-lime-700' : 'text-slate-600 hover:bg-white/60'}`}
      key={target ?? title}
    >
      <span className="text-[1rem] md:text-[1.0625rem] font-semibold">{title}</span>
      <span className="text-[0.875rem] md:text-[1rem]">{subtitle}</span>
      {selected ? <span className="absolute bottom-0 md:bottom-auto md:top-0 inset-x-0 md:inset-x-auto md:end-0 h-[3px] md:h-full md:w-[3px] bg-lime-500" /> : null}
    </button>
  );

  const todayDay = days.find((candidate) => candidate.date === today);
  const tomorrowDay = days.find((candidate) => candidate.date === tomorrow);

  return (
    <Modal open={open} onClose={onClose} label="Delivery preference" width="md:w-[880px]">
      <div className="flex flex-col md:flex-row min-h-0 flex-1">
        <div className="md:w-[260px] shrink-0 bg-slate-50 md:border-e border-slate-200 flex flex-col">
          <div className="flex items-center gap-2 px-5 md:px-6 h-16 md:h-[84px] border-b border-slate-200 pe-14 md:pe-6">
            <Icon name="calendar" size={22} className="text-slate-700" />
            <h2 className="text-[1.125rem] md:text-[1.1875rem] font-semibold text-slate-900">Delivery preference</h2>
          </div>
          <div className="flex md:flex-col">
            {today ? dayButton(today, 'Today', todayDay ? dayMonth(today) : 'Closed', () => { setShowLater(false); pickDay(today); }, date === today, !todayDay?.available) : null}
            {tomorrow ? dayButton(tomorrow, 'Tomorrow', dayMonth(tomorrow), () => { setShowLater(false); pickDay(tomorrow); }, date === tomorrow, !tomorrowDay?.available) : null}
            {dayButton(
              null,
              'Later',
              <span className="inline-flex items-center gap-1.5"><Icon name="calendar" size={16} />{showLater && date && date !== today && date !== tomorrow ? dayMonth(date) : 'Choose date'}</span>,
              () => {
                setShowLater(true);
                const first = laterDays.find((candidate) => candidate.available);
                if (first && (date === today || date === tomorrow)) pickDay(first.date);
              },
              showLater,
              laterDays.every((candidate) => !candidate.available),
            )}
          </div>
        </div>

        <div className="flex-1 min-w-0 flex flex-col min-h-0">
          <div className="hidden md:flex items-center gap-3 h-[84px] px-6 border-b border-slate-200 bg-slate-50 pe-16">
            <span className="min-h-11 inline-flex items-center rounded-full border border-lime-500 bg-lime-100 px-5 text-[1rem] text-lime-800">Scheduled</span>
          </div>
          <div className="flex-1 overflow-y-auto px-4 md:px-6 py-5 max-h-[55vh] md:max-h-[520px]">
            {showLater ? (
              <div className="mb-5 flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label="Delivery date">
                {laterDays.map((candidate) => (
                  <button
                    key={candidate.date}
                    type="button"
                    role="radio"
                    aria-checked={candidate.date === date}
                    disabled={!candidate.available}
                    onClick={() => pickDay(candidate.date)}
                    className={`shrink-0 min-h-14 min-w-[76px] rounded-xl border px-3 flex flex-col items-center justify-center text-[0.8125rem] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${candidate.date === date ? 'border-lime-500 bg-lime-100 text-lime-800' : 'border-slate-200 text-slate-700'}`}
                  >
                    <span className="font-semibold">{today ? dayTitle(candidate.date, today) : ''}</span>
                    <span>{dayMonth(candidate.date)}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {!day ? (
              <p className="text-[0.9375rem] text-slate-500">Choose a delivery day.</p>
            ) : day.slots.length === 0 ? (
              <section>
                <h3 className="flex items-center gap-2 text-[1rem] md:text-[1.0625rem] font-semibold text-slate-900 mb-3">
                  <Icon name="sun" size={22} className="text-amber-500" /> {weekdayDayMonth(day.date)}
                </h3>
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                  <span className="min-h-[72px] rounded-xl border border-lime-500 bg-lime-100 px-2 flex flex-col items-center justify-center gap-1" aria-current="true">
                    <span className="text-[0.9375rem] md:text-[1rem] text-lime-800">Anytime during the day</span>
                    <span className="text-[0.875rem] md:text-[0.9375rem] font-semibold text-lime-700">{day.chargeMinor === 0 ? 'Free' : formatPrice(day.chargeMinor, currency)}</span>
                  </span>
                </div>
              </section>
            ) : (
              groups.map((group, index) => (
                <section key={group.period} className={index > 0 ? 'mt-5 pt-5 border-t border-slate-200' : ''}>
                  <h3 className="flex items-center gap-2 text-[1rem] md:text-[1.0625rem] font-semibold text-slate-900 mb-3">
                    <Icon name={PERIOD_ICON[group.period].icon} size={22} className={PERIOD_ICON[group.period].className} />
                    {group.period}
                  </h3>
                  <div className="grid grid-cols-2 lg:grid-cols-3 gap-3" role="radiogroup" aria-label={group.period}>
                    {group.slots.map((slot) => {
                      const selected = slot.code === slotCode;
                      return (
                        <button
                          key={slot.code}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={!slot.available}
                          onClick={() => setSlotCode(slot.code)}
                          className={`min-h-[72px] rounded-xl border px-2 flex flex-col items-center justify-center gap-1 cursor-pointer touch-manipulation disabled:cursor-not-allowed disabled:opacity-40 ${selected ? 'border-lime-500 bg-lime-100' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                        >
                          <span className={`text-[0.9375rem] md:text-[1rem] ${selected ? 'text-lime-800' : 'text-slate-900'}`}>{slotRange(slot)}</span>
                          <span className={`text-[0.875rem] md:text-[0.9375rem] font-semibold ${selected ? 'text-lime-700' : 'text-slate-500'}`}>
                            {slot.chargeMinor === 0 ? 'Free' : formatPrice(slot.chargeMinor, currency)}
                          </span>
                          {!slot.available ? <span className="text-[0.75rem] text-slate-500">Unavailable</span> : null}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </div>
          <div className="border-t border-slate-200 px-4 md:px-6 py-4">
            <PrimaryButton disabled={!valid} onClick={() => date && onConfirm(day && day.slots.length ? { date, ...(slotCode ? { slotCode } : {}) } : { date })}>
              Confirm delivery preference
            </PrimaryButton>
          </div>
        </div>
      </div>
    </Modal>
  );
}
