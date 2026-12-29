/**
 * Tap Payments. Hosted checkout: card details are entered on Tap's page and
 * never touch this site. Passes are single charges; nothing renews by itself.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

const API = 'https://api.tap.company/v2/charges';

export type TapCharge = {
  id: string;
  status: string;
  amount: number;
  currency: string;
  reference?: { gateway?: string; payment?: string; order?: string };
  transaction?: { url?: string; created?: string };
};

export const billingEnabled = () => Boolean(process.env.TAP_SECRET_KEY);

async function call(url: string, init?: RequestInit): Promise<TapCharge> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.TAP_SECRET_KEY}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(20_000),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Tap ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

export function createCharge(input: {
  paymentId: string;
  amount: number;
  currency: string;
  description: string;
  firstName: string;
  email: string;
  siteUrl: string;
}) {
  return call(`${API}/`, {
    method: 'POST',
    body: JSON.stringify({
      amount: input.amount,
      currency: input.currency,
      customer_initiated: true,
      threeDSecure: true,
      save_card: false,
      description: input.description,
      reference: { transaction: input.paymentId, order: input.paymentId },
      receipt: { email: true, sms: false },
      customer: { first_name: input.firstName, email: input.email },
      ...(process.env.TAP_MERCHANT_ID ? { merchant: { id: process.env.TAP_MERCHANT_ID } } : {}),
      source: { id: 'src_all' },
      post: { url: `${input.siteUrl}/api/billing/webhook` },
      redirect: { url: `${input.siteUrl}/billing/return` },
    }),
  });
}

export const isChargeId = (id: unknown): id is string => typeof id === 'string' && /^chg_[A-Za-z0-9_]{6,80}$/.test(id);
export const getCharge = (id: string) => call(`${API}/${id}`);

const THREE_DECIMALS = new Set(['BHD', 'KWD', 'OMR', 'JOD']);

/** Signature Tap sends in the `hashstring` header: HMAC-SHA256 keyed with the secret API key. */
export function chargeSignature(c: TapCharge, secret: string): string {
  const amount = Number(c.amount).toFixed(THREE_DECIMALS.has(c.currency) ? 3 : 2);
  const text =
    `x_id${c.id}x_amount${amount}x_currency${c.currency}` +
    `x_gateway_reference${c.reference?.gateway ?? ''}x_payment_reference${c.reference?.payment ?? ''}` +
    `x_status${c.status}x_created${c.transaction?.created ?? ''}`;
  return createHmac('sha256', secret).update(text).digest('hex');
}

export function validSignature(c: TapCharge, header: string | null, secret: string): boolean {
  if (!header) return false;
  const a = Buffer.from(chargeSignature(c, secret));
  const b = Buffer.from(header.trim().toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}
