'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  addressLine,
  CITIES,
  COUNTRY_NAMES,
  fullName,
  newAddressId,
  type AddressType,
  type RecipientAddress,
  type SenderDetails,
} from '../../lib/checkout-state';
import { Drawer, FloatInput, HomeIcon, Icon, OfficeIcon, PhoneInput, PinIcon, PrimaryButton, Toggle } from './ui';

type View = 'list' | 'form' | 'unknown';
type Errors = Partial<Record<'firstName' | 'lastName' | 'phone' | 'line1' | 'city', string | undefined>>;

const FLAGS: Record<string, string> = { AE: '🇦🇪', PK: '🇵🇰' };
const DIAL: Record<string, string> = { AE: '+971', PK: '+92' };

function validate(address: RecipientAddress): Errors {
  const errors: Errors = {};
  if (!address.firstName.trim()) errors.firstName = 'Enter the first name';
  if (!address.lastName.trim()) errors.lastName = 'Enter the last name';
  const digits = address.phone.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length < 7 || digits.length > 14) errors.phone = 'Enter a valid phone number';
  if (!address.city) errors.city = 'Choose a city';
  if (!address.unknownAddress && !address.line1.trim()) errors.line1 = 'Enter the apartment, floor or villa number';
  return errors;
}

export function AddressTypeIcon({ type, size = 20 }: { type: AddressType; size?: number }) {
  if (type === 'OFFICE') return <OfficeIcon size={size} />;
  if (type === 'OTHER') return <PinIcon size={size} />;
  return <HomeIcon size={size} />;
}

function RowButton({ icon, children, onClick }: { icon: ReactNode; children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full min-h-[64px] flex items-center gap-4 px-4 text-start text-[1.0625rem] text-slate-900 cursor-pointer touch-manipulation hover:bg-slate-50">
      <span className="text-lime-600">{icon}</span>
      <span className="flex-1">{children}</span>
      <Icon name="right" size={20} className="text-slate-700" />
    </button>
  );
}

/** "Select or add recipient's address": saved addresses, a new address form, or "Don't know the address?". */
export function AddressDrawer({
  open,
  country,
  defaultCity,
  addresses,
  selectedId,
  sender,
  editing,
  onClose,
  onSelect,
  onSave,
  onDelete,
}: {
  open: boolean;
  country: string;
  defaultCity: string;
  addresses: RecipientAddress[];
  selectedId: string | undefined;
  sender: SenderDetails | undefined;
  /** Open straight on the form for this address. */
  editing?: RecipientAddress | undefined;
  onClose: () => void;
  onSelect: (address: RecipientAddress) => void;
  onSave: (address: RecipientAddress) => void;
  onDelete: (id: string) => void;
}) {
  const usable = addresses.filter((address) => address.country === country);
  const blank = (): RecipientAddress => ({
    id: newAddressId(),
    firstName: '',
    lastName: '',
    dialCode: DIAL[country] ?? '+971',
    phone: '',
    type: 'HOME',
    country,
    city: defaultCity,
    line1: '',
    building: '',
    floor: '',
    directions: '',
  });
  const [view, setView] = useState<View>('list');
  const [form, setForm] = useState<RecipientAddress>(blank);
  const [errors, setErrors] = useState<Errors>({});
  const [forSelf, setForSelf] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForSelf(false);
    if (editing) {
      setForm(editing);
      setView(editing.unknownAddress ? 'unknown' : 'form');
    } else {
      setForm(blank());
      setView('list');
    }
    // Reset only when the drawer opens.
  }, [open]);

  const set = <K extends keyof RecipientAddress>(key: K, value: RecipientAddress[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  function applySenderDetails(on: boolean) {
    setForSelf(on);
    if (on && sender) {
      setForm((current) => ({ ...current, firstName: sender.firstName, lastName: sender.lastName, dialCode: sender.dialCode, phone: sender.phone }));
      setErrors((current) => ({ ...current, firstName: undefined, lastName: undefined, phone: undefined }));
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const candidate: RecipientAddress = view === 'unknown'
      ? { ...form, unknownAddress: true, line1: '', building: '', floor: '', directions: '', type: 'OTHER' }
      : { ...form, unknownAddress: false };
    const found = validate(candidate);
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    onSave(candidate);
  }

  const cities = CITIES[country] ?? [defaultCity];

  const receiver = (
    <>
      <div className="grid grid-cols-2 gap-3">
        <FloatInput label="First name" required value={form.firstName} onChange={(value) => set('firstName', value)} autoComplete="off" error={errors.firstName} maxLength={60} />
        <FloatInput label="Last name" required value={form.lastName} onChange={(value) => set('lastName', value)} autoComplete="off" error={errors.lastName} maxLength={60} />
      </div>
      <PhoneInput dialCode={form.dialCode} onDialCode={(code) => set('dialCode', code)} phone={form.phone} onPhone={(phone) => set('phone', phone)} required error={errors.phone} />
    </>
  );

  const cityPicker = (
    <div className="grid grid-cols-2 gap-3">
      <div className="relative h-[60px] rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-3 px-4 text-slate-400" aria-label="Country">
        <span className="text-[1.5rem] leading-none" aria-hidden="true">{FLAGS[country] ?? '🌐'}</span>
        <span className="flex-1 text-[1rem]">{COUNTRY_NAMES[country] ?? country}</span>
        <Icon name="down" size={18} />
      </div>
      <div className={`relative h-[60px] rounded-xl border bg-white ${errors.city ? 'border-red-500' : 'border-slate-200'} focus-within:border-lime-500`}>
        <select
          aria-label="City"
          value={form.city}
          onChange={(event) => set('city', event.target.value)}
          className="w-full h-full appearance-none bg-transparent ps-4 pe-10 text-[1rem] text-slate-900 outline-none cursor-pointer"
        >
          {cities.map((city) => <option key={city} value={city}>{city}</option>)}
        </select>
        <Icon name="down" size={20} className="pointer-events-none absolute end-3 top-[19px] text-slate-700" />
      </div>
    </div>
  );

  return (
    <Drawer open={open} onClose={onClose} label="Recipient's address">
      {view === 'list' ? (
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-6 pb-8">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-[1.375rem] md:text-[1.5rem] font-semibold text-slate-900">Select or add recipient&apos;s address</h2>
            <button type="button" aria-label="Close" onClick={onClose} className="sm:hidden w-10 h-10 flex items-center justify-center rounded-full bg-slate-100 cursor-pointer"><Icon name="x" size={18} /></button>
          </div>
          <p className="mt-2 text-[0.9375rem] md:text-[1rem] text-slate-500">Tell us the recipient&apos;s location to check product availability at the location</p>
          {usable.length ? (
            <ul className="mt-6 flex flex-col gap-3">
              {usable.map((address) => {
                const selected = address.id === selectedId;
                return (
                  <li key={address.id} className={`rounded-2xl border ${selected ? 'border-lime-500 bg-lime-50' : 'border-slate-200 bg-white'}`}>
                    <button type="button" onClick={() => onSelect(address)} className="w-full flex items-start gap-3 p-4 text-start cursor-pointer touch-manipulation">
                      <span className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center ${selected ? 'border-lime-500' : 'border-slate-300'}`} aria-hidden="true">
                        {selected ? <span className="w-2.5 h-2.5 rounded-full bg-lime-500" /> : null}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center gap-2 text-[1rem] font-semibold text-slate-900"><AddressTypeIcon type={address.type} size={18} /> {fullName(address)}</span>
                        <span className="block mt-1 text-[0.875rem] text-slate-600">{addressLine(address)}</span>
                        <span className="block text-[0.875rem] text-slate-600">{address.dialCode} {address.phone}</span>
                      </span>
                    </button>
                    <div className="flex gap-1 px-3 pb-2 -mt-1">
                      <button type="button" onClick={() => { setForm(address); setErrors({}); setView(address.unknownAddress ? 'unknown' : 'form'); }} className="min-h-10 px-3 text-[0.875rem] text-lime-700 font-medium cursor-pointer">Edit</button>
                      <button type="button" onClick={() => onDelete(address.id)} className="min-h-10 px-3 text-[0.875rem] text-slate-500 cursor-pointer">Remove</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <div className="mt-6 rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-200 overflow-hidden">
            <RowButton icon={<Icon name="plus" size={26} strokeWidth={1.8} />} onClick={() => { setForm(blank()); setErrors({}); setView('form'); }}>Add new address</RowButton>
            <RowButton icon={<Icon name="headset" size={26} />} onClick={() => { setForm(blank()); setErrors({}); setView('unknown'); }}>Don&apos;t know the address?</RowButton>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-5 pb-6">
            <div className="flex items-center gap-3 mb-6">
              <button type="button" aria-label="Back" onClick={() => setView('list')} className="w-10 h-10 -ms-2 flex items-center justify-center rounded-full hover:bg-slate-100 cursor-pointer"><Icon name="back" size={24} /></button>
              <h2 className="text-[1.375rem] md:text-[1.5rem] font-semibold text-slate-900">{view === 'unknown' ? "Don't know the address?" : 'Delivery details'}</h2>
            </div>

            <p className="text-[0.8125rem] font-semibold tracking-[0.15em] text-slate-500 uppercase">Receiver&apos;s details</p>
            <p className="mt-1 mb-3 text-[0.9375rem] text-slate-600">
              {view === 'unknown'
                ? "Share the receiver's name and number. We'll call them to get the address before delivery, without spoiling the surprise."
                : "Enter receiver's details for a seamless delivery experience."}
            </p>
            {view === 'form' && sender ? (
              <div className="mb-4 min-h-[56px] rounded-xl bg-slate-100 flex items-center gap-3 px-4">
                <span className="flex-1 text-[0.9375rem] text-slate-700">Ordering for yourself? Use your details.</span>
                <Toggle checked={forSelf} onChange={applySenderDetails} label="Use my details" />
              </div>
            ) : null}
            <div className="flex flex-col gap-3">{receiver}</div>

            <div className="my-6 border-t border-slate-200" />
            <p className="mb-3 text-[0.8125rem] font-semibold tracking-[0.15em] text-slate-500 uppercase">Delivery address</p>
            {view === 'form' ? (
              <div className="flex flex-wrap gap-3 mb-4" role="radiogroup" aria-label="Address type">
                {([['HOME', 'Home'], ['OFFICE', 'Office'], ['OTHER', 'Others']] as const).map(([type, label]) => {
                  const active = form.type === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => set('type', type)}
                      className={`min-h-12 inline-flex items-center gap-2 rounded-full border px-5 text-[1rem] cursor-pointer touch-manipulation ${active ? 'border-lime-500 bg-lime-100 text-lime-800' : 'border-slate-200 bg-white text-slate-900'}`}
                    >
                      <AddressTypeIcon type={type} /> {label}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <div className="flex flex-col gap-3">
              {cityPicker}
              {view === 'form' ? (
                <>
                  <FloatInput label="Apt & floor no. / Villa no." required value={form.line1} onChange={(value) => set('line1', value)} error={errors.line1} maxLength={120} autoComplete="address-line1" />
                  <FloatInput label="Building / cluster name" value={form.building} onChange={(value) => set('building', value)} maxLength={200} autoComplete="address-line2" />
                  <FloatInput label="Floor" value={form.floor} onChange={(value) => set('floor', value)} maxLength={40} />
                  <FloatInput label="Directions to reach" value={form.directions} onChange={(value) => set('directions', value)} maxLength={300} />
                </>
              ) : null}
            </div>
          </div>
          <div className="border-t border-slate-200 px-4 sm:px-6 py-4">
            <PrimaryButton type="submit">Save address</PrimaryButton>
          </div>
        </form>
      )}
    </Drawer>
  );
}
