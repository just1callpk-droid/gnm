'use client';

import { useEffect, useState } from 'react';
import { loadDeliveryOptions, type DeliveryDayOption } from '../lib/cart';
import { CITIES, DEFAULT_CITY } from '../lib/checkout-state';
import { deliveryDayLabel } from '../lib/delivery';
import { formatPrice } from '../lib/market';

const CITY_KEY = 'gnm-delivery-city';

function cheapest(day: DeliveryDayOption): number | null {
  const prices = day.slots.length ? day.slots.filter((slot) => slot.available).map((slot) => slot.chargeMinor) : day.available ? [day.chargeMinor] : [];
  return prices.length ? Math.min(...prices) : null;
}

/** "Where should we deliver?": the shopper picks a city and sees the next delivery days and their lowest charge. */
export function ProductDeliveryCheck({ country, currency, subtotalMinor }: { country: string; currency: string; subtotalMinor: number }) {
  const cities = CITIES[country] ?? [];
  const [city, setCity] = useState(DEFAULT_CITY[country] ?? cities[0] ?? '');
  const [days, setDays] = useState<DeliveryDayOption[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem(CITY_KEY);
    if (saved && cities.includes(saved)) setCity(saved);
  }, [country]); // eslint-disable-line react-hooks/exhaustive-deps -- `cities` is fixed per country

  useEffect(() => {
    if (!city) return;
    let cancelled = false;
    setDays(null);
    setFailed(false);
    loadDeliveryOptions({ country, city, currency, subtotalMinor, days: 7 })
      .then((result) => {
        if (!cancelled) setDays(result.days);
      })
      .catch(() => {
        if (!cancelled) {
          setDays([]);
          setFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [country, city, currency, subtotalMinor]);

  if (!cities.length) return null;
  const open = (days ?? []).filter((day) => cheapest(day) !== null).slice(0, 4);
  const first = open[0];

  return (
    <div className="rounded-2xl border border-slate-200 p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="delivery-city" className="text-sm font-semibold text-slate-900">Deliver to</label>
        <select
          id="delivery-city"
          value={city}
          onChange={(event) => {
            setCity(event.target.value);
            localStorage.setItem(CITY_KEY, event.target.value);
          }}
          className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 cursor-pointer focus:outline-none focus:ring-2 focus:ring-lime-200"
        >
          {cities.map((name) => <option key={name}>{name}</option>)}
        </select>
      </div>
      <div aria-live="polite" className="text-sm">
        {days === null ? (
          <div className="flex gap-2" aria-label="Checking delivery dates">
            {[0, 1, 2, 3].map((index) => <span key={index} className="h-14 flex-1 rounded-xl bg-slate-100 animate-pulse" />)}
          </div>
        ) : failed || !first ? (
          <p className="text-slate-600">We can&apos;t deliver to {city} yet. Please choose another city.</p>
        ) : (
          <>
            <p className="text-slate-700">
              Earliest delivery: <strong className="text-lime-700">{deliveryDayLabel(first).title}, {deliveryDayLabel(first).subtitle}</strong>
            </p>
            <ul className="mt-3 grid grid-cols-4 gap-2">
              {open.map((day) => {
                const label = deliveryDayLabel(day);
                const price = cheapest(day)!;
                return (
                  <li key={day.date} className="flex flex-col items-center rounded-xl border border-slate-200 py-2 text-center">
                    <span className="text-xs font-semibold text-slate-900">{label.title}</span>
                    <span className="text-xs text-slate-500">{label.subtitle}</span>
                    <span className="mt-1 text-[0.6875rem] text-slate-600">{price === 0 ? 'Free' : formatPrice(price, currency)}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-xs text-slate-500">Pick the exact time slot in your bag.</p>
          </>
        )}
      </div>
    </div>
  );
}
