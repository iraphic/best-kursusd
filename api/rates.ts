// Main rates endpoint — orchestrates all bank sources in parallel and returns
// a unified JSON response.
//
// Cache strategy: Vercel CDN caches for 10 minutes, with stale-while-revalidate
// for another 2 minutes. This means most requests are served instantly from the
// edge, with a fresh fetch happening in the background when the cache is near
// expiry. Adjust s-maxage if you want more / less frequent updates.
//
// Failures per-bank are isolated: if BCA scrape breaks, BRI & Mandiri still
// return data and the failure is included as `error` on the BCA entry.

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { scrapeBCA } from '../lib/sources/bca';
import { fetchFromApiCoId } from '../lib/sources/apicoid';
import type { BankResult, RatesResponse } from '../lib/types';

const API_CO_ID_KEY = process.env.API_CO_ID_KEY || '';

// Wrap each source so a single failure doesn't abort the whole response.
async function safe(name: string, fn: () => Promise<BankResult>): Promise<BankResult> {
  try {
    return await fn();
  } catch (e: any) {
    return {
      bank: name,
      fetched_at: new Date().toISOString(),
      source: 'scrape',
      rates: [],
      error: e?.message || String(e),
    };
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // CORS — open since this is a public read-only data endpoint
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  // Cache at the edge for 10 min, allow stale for another 2 min while
  // background refresh happens. Adjust to taste.
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=120');

  const warnings: string[] = [];
  const tasks: Promise<BankResult>[] = [safe('bca', scrapeBCA)];

  if (API_CO_ID_KEY) {
    tasks.push(
      safe('bri', () => fetchFromApiCoId('bri', API_CO_ID_KEY)),
      safe('mandiri', () => fetchFromApiCoId('mandiri', API_CO_ID_KEY))
    );
  } else {
    warnings.push(
      'API_CO_ID_KEY not set — BRI & Mandiri unavailable. ' +
        'Register at https://api.co.id and add the key in Vercel env vars.'
    );
  }

  // TODO: add additional bank scrapers here as you implement them, e.g.:
  // tasks.push(safe('bni', scrapeBNI));
  // tasks.push(safe('cimb', scrapeCIMB));

  const banks = await Promise.all(tasks);

  const body: RatesResponse = {
    success: banks.some((b) => b.rates.length > 0),
    fetched_at: new Date().toISOString(),
    banks,
    warnings: warnings.length ? warnings : undefined,
  };

  res.status(200).json(body);
}
