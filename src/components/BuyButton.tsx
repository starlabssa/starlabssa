'use client';

import { useState } from 'react';

export default function BuyButton({ plan, label }: { plan: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function buy() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
      });
      if (res.status === 401) return window.location.assign('/sign-in?redirect_url=/pricing');
      const data = await res.json();
      if (res.ok) return window.location.assign(data.url);
      setError(data.error);
    } catch {
      setError('Checkout could not start. You have not been charged.');
    }
    setBusy(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={buy}
        disabled={busy}
        className="w-full bg-[#0a1628] text-white py-3 text-sm hover:opacity-90 disabled:bg-neutral-400"
      >
        {busy ? 'Opening payment page…' : label}
      </button>
      {error && <p role="alert" className="text-sm text-red-700 mt-3">{error}</p>}
    </>
  );
}
