// Adapter for api.co.id Bank Exchange Rate API.
//
// SUPPORTS: BCA, BRI, Mandiri (we only call this for BRI & Mandiri since BCA
// is scraped directly).
//
// SETUP:
// 1. Register a free account at https://api.co.id
// 2. Generate an API key
// 3. Set env var API_CO_ID_KEY in Vercel project settings
//
// FREE TIER (as advertised May 2026, verify current limits):
//   - 3,000 hits per month
//   - 10-minute refresh cadence on backend
//
// ⚠️ RESPONSE SHAPE NOTE:
// I have NOT independently verified the exact JSON shape of api.co.id's
// response. The mapping below is based on the public docs description
// ("E-Rate, TT Counter, Bank Notes, Special Rate for various currencies").
// On your first deploy, hit /api/rates and inspect the raw response. If the
// shape differs, adjust `normalizeApiCoId` accordingly.

import type { BankResult, CurrencyRate, RatePair } from '../types';

const API_BASE = 'https://api.co.id/api/bank-rates';

interface RawApiCoIdResponse {
  // Best-guess shape — adjust after first real call.
  is_success?: boolean;
  data?: {
    bank_code?: string;
    last_fetched_at?: number;
    rates?: Array<{
      currency: string;
      e_rate?: { buy: number | string; sell: number | string };
      tt_counter?: { buy: number | string; sell: number | string };
      bank_notes?: { buy: number | string; sell: number | string };
      special_rate?: { buy: number | string; sell: number | string };
    }>;
  };
  // Some APIs nest differently:
  rates?: any;
}

function toNum(v: number | string | undefined): number | null {
  if (v == null) return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return isNaN(n) || n === 0 ? null : n;
}

function pair(
  raw: { buy: number | string; sell: number | string } | undefined
): RatePair | undefined {
  if (!raw) return undefined;
  const buy = toNum(raw.buy);
  const sell = toNum(raw.sell);
  if (buy == null || sell == null) return undefined;
  return { buy, sell };
}

function normalizeApiCoId(raw: RawApiCoIdResponse): CurrencyRate[] {
  const rawRates = raw.data?.rates ?? raw.rates ?? [];
  if (!Array.isArray(rawRates)) return [];

  return rawRates.map((r: any) => ({
    currency: String(r.currency || '').toUpperCase(),
    e_rate: pair(r.e_rate),
    tt_counter: pair(r.tt_counter),
    bank_notes: pair(r.bank_notes),
    special_rate: pair(r.special_rate),
  })).filter((r) => r.currency.length === 3);
}

export async function fetchFromApiCoId(
  bankCode: 'bri' | 'mandiri' | 'bca',
  apiKey: string
): Promise<BankResult> {
  if (!apiKey) {
    throw new Error('API_CO_ID_KEY not set');
  }

  const url = `${API_BASE}?bank_code=${bankCode}`;
  const res = await fetch(url, {
    headers: {
      'x-api-co-id': apiKey,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    throw new Error(`api.co.id ${bankCode}: HTTP ${res.status}`);
  }

  const raw: RawApiCoIdResponse = await res.json();

  // Helpful one-time logging — comment out after you've verified the shape.
  if (process.env.DEBUG_RATES === '1') {
    console.log(`[api.co.id ${bankCode}] raw response:`, JSON.stringify(raw).slice(0, 800));
  }

  const rates = normalizeApiCoId(raw);
  if (rates.length === 0) {
    throw new Error(
      `api.co.id ${bankCode}: no rates parsed — verify response shape, then adjust normalizeApiCoId()`
    );
  }

  return {
    bank: bankCode,
    fetched_at: new Date().toISOString(),
    source: 'api.co.id',
    rates,
  };
}
