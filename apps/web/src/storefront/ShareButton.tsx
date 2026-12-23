'use client';

import { useState } from 'react';

export function ShareButton({ title, label, copiedLabel }: { title: string; label: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      /* share dismissed */
    }
  }
  return (
    <button type="button" onClick={() => void share()} aria-label={label} title={copied ? copiedLabel : label} className="shrink-0 p-2 text-slate-600 hover:text-slate-900 cursor-pointer">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 4l-7 16-3-7-7-3 17-6z" />
      </svg>
      <span className="sr-only" role="status">{copied ? copiedLabel : ''}</span>
    </button>
  );
}
