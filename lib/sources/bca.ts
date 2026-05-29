// BCA exchange rate scraper.
//
// VERIFIED: The page at https://www.bca.co.id/id/informasi/kurs is server-side
// rendered. The rate table is present in the raw HTML on first response (no JS
// needed). Verified May 2026.
//
// HOW IT WORKS:
// - Each currency row contains an <img> with src like ".../flags/usd.png"
// - Following 6 <td> cells contain: e-Rate buy/sell, TT Counter buy/sell,
//   Bank Notes buy/sell. Empty cells show "0,00".
// - Numbers use Indonesian format: "17.445,00" (dot=thousands, comma=decimal).
//
// IF THIS BREAKS:
// - BCA may have changed HTML structure. Inspect the page manually and update
//   the selectors below. The `flags/<code>.png` image convention is the most
//   stable anchor — start there.

import * as cheerio from 'cheerio';
import type { BankResult, CurrencyRate, RatePair } from '../types';

const BCA_URL = 'https://www.bca.co.id/id/informasi/kurs';

// Parse Indonesian number format "17.445,00" → 17445.00
// Returns null for "0,00", empty strings, or non-numeric input.
function parseIDR(text: string): number | null {
  const cleaned = text.trim().replace(/\./g, '').replace(',', '.');
  const n = parseFloat(cleaned);
  if (isNaN(n) || n === 0) return null;
  return n;
}

function pair(buy: number | null, sell: number | null): RatePair | undefined {
  if (buy == null || sell == null) return undefined;
  return { buy, sell };
}

export async function scrapeBCA(): Promise<BankResult> {
  const startedAt = new Date().toISOString();

  // Use a realistic browser User-Agent. Without one, some sites return blocked
  // or stripped responses.
  const res = await fetch(BCA_URL, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
        '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept':
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
      'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
    },
  });

  if (!res.ok) {
    throw new Error(`BCA HTTP ${res.status}`);
  }

  const html = await res.text();
  const $ = cheerio.load(html);
  const rates: CurrencyRate[] = [];

  // Iterate all table rows. Filter to those that contain a flag image.
  $('table tr').each((_, row) => {
    const $row = $(row);
    const flagImg = $row.find('img[src*="/flags/"]').first();
    if (!flagImg.length) return;

    const src = flagImg.attr('src') || '';
    const match = src.match(/\/([a-z]{3})\.png/i);
    if (!match) return;
    const currency = match[1].toUpperCase();

    // Skip the currency name cell; take the 6 numeric cells.
    const cells = $row.find('td').toArray();
    const nums = cells
      .slice(1) // drop the first cell containing the flag + name
      .map((c) => parseIDR($(c).text()));

    if (nums.length < 6) return;

    rates.push({
      currency,
      e_rate: pair(nums[0], nums[1]),
      tt_counter: pair(nums[2], nums[3]),
      bank_notes: pair(nums[4], nums[5]),
    });
  });

  if (rates.length === 0) {
    throw new Error('BCA: no rates parsed — HTML structure may have changed');
  }

  return {
    bank: 'bca',
    fetched_at: startedAt,
    source: 'scrape',
    source_url: BCA_URL,
    rates,
  };
}
