'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { SenderDetails } from '../../lib/checkout-state';
import { FloatInput, Modal, PhoneInput, PrimaryButton, Toggle } from './ui';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Errors = Partial<Record<'firstName' | 'lastName' | 'phone' | 'email', string | undefined>>;

export function validateSender(sender: SenderDetails): Errors {
  const errors: Errors = {};
  if (sender.firstName.trim().length < 1) errors.firstName = 'Enter the first name';
  if (sender.lastName.trim().length < 1) errors.lastName = 'Enter the last name';
  const digits = sender.phone.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length < 7 || digits.length > 14) errors.phone = 'Enter a valid mobile number';
  if (!EMAIL.test(sender.email.trim())) errors.email = 'Enter a valid email address';
  return errors;
}

/** "Sender details": name, mobile, email and the surprise-gift switch. */
export function SenderDialog({
  open,
  initial,
  defaultDialCode,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: SenderDetails | undefined;
  defaultDialCode: string;
  onClose: () => void;
  onSave: (sender: SenderDetails) => void;
}) {
  const blank: SenderDetails = { firstName: '', lastName: '', dialCode: defaultDialCode, phone: '', email: '', surprise: false };
  const [form, setForm] = useState<SenderDetails>(initial ?? blank);
  const [errors, setErrors] = useState<Errors>({});

  useEffect(() => {
    if (open) {
      setForm(initial ?? blank);
      setErrors({});
    }
    // Reset only when the dialog opens.
  }, [open]);

  const set = <K extends keyof SenderDetails>(key: K, value: SenderDetails[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateSender(form);
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    onSave({ ...form, firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim().toLowerCase() });
  }

  return (
    <Modal open={open} onClose={onClose} label="Sender details">
      <form onSubmit={submit} noValidate className="flex flex-col min-h-0">
        <div className="overflow-y-auto px-5 md:px-9 pt-6 md:pt-8 pb-5">
          <h2 className="text-[1.375rem] md:text-[1.5rem] font-semibold text-slate-900 pe-12 mb-5">Sender details</h2>
          <div className="flex flex-col gap-4">
            <FloatInput label="First name" required value={form.firstName} onChange={(value) => set('firstName', value)} autoComplete="given-name" error={errors.firstName} maxLength={60} />
            <FloatInput label="Last name" required value={form.lastName} onChange={(value) => set('lastName', value)} autoComplete="family-name" error={errors.lastName} maxLength={60} />
            <PhoneInput
              dialCode={form.dialCode}
              onDialCode={(code) => set('dialCode', code)}
              phone={form.phone}
              onPhone={(phone) => set('phone', phone)}
              label="Mobile number"
              required
              error={errors.phone}
            />
            <FloatInput label="Email id" required type="email" inputMode="email" value={form.email} onChange={(value) => set('email', value)} autoComplete="email" error={errors.email} maxLength={120} />
          </div>
          <div className="mt-5 pt-5 border-t border-dashed border-slate-200 flex items-center gap-4">
            <p className="flex-1 text-[0.9375rem] md:text-[1rem] leading-relaxed text-slate-800">
              Make it a <strong className="font-semibold text-slate-900">Surprise Gift</strong>. Your details won&apos;t be shared at the time of delivery
            </p>
            <Toggle checked={form.surprise} onChange={(value) => set('surprise', value)} label="Surprise gift" />
          </div>
        </div>
        <div className="border-t border-slate-100 px-5 md:px-9 py-4">
          <PrimaryButton type="submit">Save Details</PrimaryButton>
        </div>
      </form>
    </Modal>
  );
}
