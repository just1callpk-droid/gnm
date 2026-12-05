'use client';

import { useEffect, useState } from 'react';
import { loadDeliveryOptions, type DeliveryDayOption } from '../lib/cart';
import { formatMoney } from '../lib/catalog';
import { defaultDeliveryChoice, deliveryDayLabel, slotHours, type DeliveryChoice } from '../lib/delivery';

interface Props {
  country: string;
  city: string;
  currency: string;
  subtotalMinor: number;
  value: DeliveryChoice | null;
  onChange: (choice: DeliveryChoice | null, days: DeliveryDayOption[]) => void;
}

/** Delivery date chips and time-slot cards for the shopper's city, loaded from the store's delivery rules. */
export function DeliveryPicker({ country, city, currency, subtotalMinor, value, onChange }: Props) {
  const [days, setDays] = useState<DeliveryDayOption[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const trimmed = city.trim();
    if (trimmed.length < 2) {
      setDays([]);
      setState('idle');
      onChange(null, []);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setState('loading');
      loadDeliveryOptions({ country, city: trimmed, currency, subtotalMinor, days: 14 })
        .then((result) => {
          if (cancelled) return;
          setDays(result.days);
          setState('ready');
          setMessage('');
          const keep = value && result.days.some((day) => day.date === value.date && (day.slots.length === 0
            ? day.available
            : day.slots.some((slot) => slot.code === value.slotCode && slot.available)));
          onChange(keep ? value : defaultDeliveryChoice(result.days), result.days);
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          setDays([]);
          setState('error');
          setMessage(error instanceof Error ? error.message : 'Delivery options could not be loaded.');
          onChange(null, []);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // `value` and `onChange` are read for the default choice only; refetch when the address or total changes.
  }, [country, city, currency, subtotalMinor]);

  const selectedDay = days.find((day) => day.date === value?.date);

  return (
    <fieldset className="delivery-picker" aria-busy={state === 'loading'}>
      <legend>Delivery date &amp; time</legend>
      {state === 'idle' ? <p className="tax-copy">Enter your city to see delivery dates.</p> : null}
      {state === 'loading' && days.length === 0 ? <p className="tax-copy">Checking delivery dates…</p> : null}
      {state === 'error' ? <p className="form-message" role="alert">{message}</p> : null}
      {days.length > 0 ? (
        <>
          <div className="delivery-days" role="radiogroup" aria-label="Delivery date">
            {days.map((day) => {
              const label = deliveryDayLabel(day);
              const selected = day.date === value?.date;
              return (
                <button
                  key={day.date}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={!day.available}
                  className={`delivery-day${selected ? ' is-selected' : ''}`}
                  onClick={() => {
                    const slot = day.slots.find((candidate) => candidate.available);
                    onChange(day.slots.length === 0 ? { date: day.date } : slot ? { date: day.date, slotCode: slot.code } : null, days);
                  }}
                >
                  <strong>{label.title}</strong>
                  <span>{label.subtitle}</span>
                  {!day.available ? <small>Full</small> : null}
                </button>
              );
            })}
          </div>
          {selectedDay && selectedDay.slots.length > 0 ? (
            <div className="delivery-slots" role="radiogroup" aria-label="Delivery time">
              {selectedDay.slots.map((slot) => {
                const selected = slot.code === value?.slotCode;
                return (
                  <button
                    key={slot.code}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={!slot.available}
                    className={`delivery-slot${selected ? ' is-selected' : ''}`}
                    onClick={() => onChange({ date: selectedDay.date, slotCode: slot.code }, days)}
                  >
                    <span className="delivery-slot-name">{slot.label}</span>
                    <span className="delivery-slot-hours">{slotHours(slot)}</span>
                    <span className="delivery-slot-price">
                      {slot.chargeMinor === 0 ? 'Free' : formatMoney(slot.chargeMinor, currency)}
                    </span>
                    {!slot.available ? (
                      <small>Unavailable</small>
                    ) : slot.remaining !== undefined && slot.remaining <= 5 ? (
                      <small>{slot.remaining} left</small>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}
          {selectedDay && selectedDay.slots.length === 0 ? (
            <p className="tax-copy">
              Delivery charge: {selectedDay.chargeMinor === 0 ? 'Free' : formatMoney(selectedDay.chargeMinor, currency)}
            </p>
          ) : null}
        </>
      ) : null}
    </fieldset>
  );
}
