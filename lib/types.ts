// Shared types used by all bank source adapters and the main API endpoint.

export interface RatePair {
  buy: number;   // TT Buy — bank buys foreign currency from customer
  sell: number;  // TT Sell — bank sells foreign currency to customer
}

export interface CurrencyRate {
  currency: string;          // ISO code: USD, SGD, EUR, JPY, ...
  e_rate?: RatePair;         // electronic / digital banking rate
  tt_counter?: RatePair;     // teller / counter rate
  bank_notes?: RatePair;     // physical banknotes
  special_rate?: RatePair;   // Mandiri-only
}

export interface BankResult {
  bank: string;              // 'bca', 'bri', 'mandiri', ...
  fetched_at: string;        // ISO 8601 timestamp
  source: 'scrape' | 'api.co.id' | 'manual';
  source_url?: string;
  rates: CurrencyRate[];
  error?: string;            // present if fetch failed for this bank
}

export interface RatesResponse {
  success: boolean;
  fetched_at: string;
  banks: BankResult[];
  warnings?: string[];
}
