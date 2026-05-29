// Template: scraper for any additional bank (BNI, CIMB, Permata, Danamon,
// Maybank, etc.).
//
// I have NOT verified the URLs or HTML structures for these banks. Don't trust
// this file's selectors — they're placeholders. Follow the steps below.
//
// === STEPS TO ADD A NEW BANK ===
//
// 1. Find the bank's public exchange rate page (Google "kurs <bank name>").
//
// 2. Open it in a desktop browser. View source (Ctrl+U on Linux/Win, Opt+Cmd+U
//    on Mac). Search for "USD" in the source. If you find a number near it →
//    page is SSR and scrapable. If "USD" only appears in <script> tags or not
//    at all → page is JS-rendered; you'll need a different approach
//    (Playwright, headless browser, or an internal API call you can replay).
//
// 3. If SSR: identify a stable anchor (a class name, an image src pattern, or
//    a text label). Adapt the selectors below.
//
// 4. Copy this file to `lib/sources/<bankname>.ts`, fill in URL + selectors,
//    then import and call from `api/rates.ts`.
//
// 5. Test locally before deploying:
//      npm run dev
//      curl http://localhost:3000/api/rates
//
// 6. Expect to revisit this every 6–12 months when the bank redesigns.

import * as cheerio from 'cheerio';
import type { BankResult, CurrencyRate, RatePair } from '../types';

// TODO: replace with the actual public kurs page for this bank
const BANK_URL = 'https://www.example-bank.co.id/kurs';
const BANK_ID = 'example';

function parseIDR(text: string): number | null {
  // Indonesian: "17.445,00" → 17445.00
  // Some banks use US: "17,445.00" → 17445.00 — adjust if needed
  const cleaned = text.trim().replace(/\./g, '').replace(',', '.');
  const n = parseFloat(cleaned);
  return isNaN(n) || n === 0 ? null : n;
}

function pair(buy: number | null, sell: number | null): RatePair | undefined {
  if (buy == null || sell == null) return undefined;
  return { buy, sell };
}

export async function scrapeExampleBank(): Promise<BankResult> {
  const res = await fetch(BANK_URL, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
        '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
    },
  });

  if (!res.ok) throw new Error(`${BANK_ID} HTTP ${res.status}`);
  const html = await res.text();
  const $ = cheerio.load(html);

  const rates: CurrencyRate[] = [];

  // TODO: replace with real selector for this bank's table rows
  $('table.kurs-table tbody tr').each((_, row) => {
    const $row = $(row);
    const cells = $row.find('td').toArray();
    if (cells.length < 3) return;

    // TODO: adjust column positions based on how the bank lays out its table
    const currency = $(cells[0]).text().trim().toUpperCase();
    const buy = parseIDR($(cells[1]).text());
    const sell = parseIDR($(cells[2]).text());

    if (!/^[A-Z]{3}$/.test(currency)) return;

    rates.push({
      currency,
      tt_counter: pair(buy, sell),
    });
  });

  if (rates.length === 0) {
    throw new Error(`${BANK_ID}: no rates parsed — check selectors`);
  }

  return {
    bank: BANK_ID,
    fetched_at: new Date().toISOString(),
    source: 'scrape',
    source_url: BANK_URL,
    rates,
  };
}
