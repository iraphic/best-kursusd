# KursBank — PWA + Vercel Scraper

PWA mobile untuk perbandingan kurs USD/SGD/EUR/JPY → IDR dari bank-bank Indonesia, dengan backend serverless yang scrape + ambil data live.

---

## Apa yang sudah jalan vs apa yang masih perlu kamu lakukan

### ✅ Yang langsung jalan setelah deploy

- **BCA** — di-scrape langsung dari `bca.co.id/id/informasi/kurs`. Saya sudah verifikasi struktur HTML-nya per Mei 2026; selektor di `lib/sources/bca.ts` matches struktur asli. Semua mata uang (USD/SGD/EUR/JPY + 14 lainnya) ter-cover, dengan 3 jenis rate: e-Rate, TT Counter, Bank Notes.
- **Frontend PWA** — semua fitur dari v1.1 (4 currency, manual edit, best-rate sort) plus badge sumber data per bank dan auto-fallback ke estimasi kalau API gagal.

### ⚠️ Yang butuh setup tambahan

- **BRI & Mandiri** — pakai api.co.id (third-party scraper service). Gratis 3.000 hit/bulan, tapi butuh API key:
  1. Daftar di https://api.co.id
  2. Generate API key
  3. Di Vercel project settings → Environment Variables, tambahkan `API_CO_ID_KEY=your_key`
  4. Redeploy
- ⚠️ **Saya belum 100% verify response shape api.co.id.** Setelah pertama kali deploy, hit `/api/rates` dan inspect response. Kalau shape-nya beda dari yang saya asumsikan di `lib/sources/apicoid.ts`, sesuaikan function `normalizeApiCoId()`. Untuk debug, set env var `DEBUG_RATES=1` — raw response akan di-log ke Vercel function logs.

### ❌ Belum di-scrape (jatuh ke estimasi)

- BNI, CIMB Niaga, Permata, Danamon, Maybank
- Untuk add bank baru, copy `lib/sources/_template-bank.ts` dan ikuti instruksi di file tersebut. Setiap bank perlu inspect HTML masing-masing — beberapa bank pakai JS-rendering yang butuh approach beda (Playwright headless).
- Sementara belum di-scrape, bank-bank ini tetap muncul di UI dengan label `EST` (estimasi dari kurs tengah + spread tipikal). User bisa override manual via tombol Edit.

---

## Deployment

### Prasyarat

- Node.js 20+
- Akun Vercel (free tier OK)
- (Opsional) API key api.co.id untuk BRI/Mandiri

### Steps

```bash
# 1. Install dependencies
npm install

# 2. Test lokal
npx vercel dev
# Buka http://localhost:3000

# 3. Test endpoint API
curl http://localhost:3000/api/rates

# 4. Deploy
npx vercel --prod

# 5. (Opsional) Set env var untuk BRI/Mandiri
npx vercel env add API_CO_ID_KEY production
# Paste API key, lalu redeploy:
npx vercel --prod
```

---

## Arsitektur

```
┌───────────────────────────────┐
│  PWA (public/index.html)      │
│  • Currency picker            │
│  • Bank comparison cards      │
│  • localStorage cache         │
└──────────────┬────────────────┘
               │ GET /api/rates
               ▼
┌───────────────────────────────┐
│  Vercel serverless function   │
│  api/rates.ts                 │
│  • 10-min edge cache (CDN)    │
│  • Parallel fetch all sources │
│  • Per-source error isolation │
└──┬─────────────────────┬──────┘
   │                     │
   ▼                     ▼
┌─────────────┐   ┌──────────────────┐
│ BCA scraper │   │ api.co.id        │
│ (direct)    │   │ (BRI, Mandiri)   │
└──────┬──────┘   └────────┬─────────┘
       │                   │
       ▼                   ▼
┌────────────────┐  ┌──────────────────┐
│ bca.co.id HTML │  │ api.co.id JSON   │
└────────────────┘  └──────────────────┘
```

**Mid-market rate (untuk kurs tengah + estimasi):** open.er-api.com, dipanggil langsung dari frontend (gratis, no key).

---

## Sumber data — limitations & jujur

### Frequency update

| Source       | Update cadence              | Notes                                                       |
|--------------|------------------------------|-------------------------------------------------------------|
| BCA scrape   | Tiap kali cache expire (10m) | BCA sendiri update kurs beberapa kali sehari, jam kerja     |
| api.co.id    | Tiap 10 menit (mereka claim) | Belum saya verify independent                                |
| open.er-api  | ~1x/hari                     | Cukup untuk reference; intraday FX swing biasanya < 0.5%    |

### Kalau scraper BCA break

Akan terjadi kalau BCA redesign HTML mereka. Symptom: bank "bca" akan return `error` di JSON, frontend otomatis fallback ke estimasi.

Cara fix:
1. Buka https://www.bca.co.id/id/informasi/kurs di browser
2. View source, cari "USD"
3. Identify struktur table baru
4. Update selektor di `lib/sources/bca.ts`

Saya sengaja pakai `img[src*="/flags/"]` sebagai anchor karena konvensi ini sangat stable (BCA sudah pakai struktur ini bertahun-tahun). Tapi selalu ada risiko break.

### Legalitas scraping

Scraping public data dari website bank tidak dilarang secara hukum di Indonesia, tapi:
- Hormati `robots.txt` (BCA tidak block scraper di `/id/informasi/kurs` per Mei 2026)
- Jangan abuse — cache 10 menit di kita = max 6 hit/jam/IP, sangat sopan
- Jangan claim sebagai official data
- Disclaimer di UI: data unofficial, untuk reference only

### Cost

Free tier Vercel cukup untuk personal use:
- 100GB bandwidth/bulan
- 100k function invocations/bulan (~3.3k/hari)
- Dengan edge cache 10 menit, requests ke origin << invocations

api.co.id free tier: 3.000 hit/bulan. Kalau cache 10 menit jalan, kira-kira 144 hit/hari × 30 = 4.320 — slightly above free. Naikkan cache ke 20 menit untuk fit di free tier.

---

## File structure

```
kursbank-vercel/
├── api/
│   └── rates.ts                # Main serverless endpoint
├── lib/
│   ├── types.ts                # Shared TypeScript types
│   └── sources/
│       ├── bca.ts              # ✅ Verified working scraper
│       ├── apicoid.ts          # ⚠️ Response shape needs verification
│       └── _template-bank.ts   # ❌ Template for adding new banks
├── public/
│   └── index.html              # PWA frontend
├── package.json
├── vercel.json
├── tsconfig.json
└── README.md
```

---

## Roadmap ide

- [ ] Verify response shape api.co.id setelah punya API key, fix mapping kalau perlu
- [ ] Scraper untuk BNI (perlu inspect halaman)
- [ ] Scraper untuk CIMB Niaga
- [ ] Rate type picker di UI (e-Rate vs TT Counter vs Bank Notes)
- [ ] Historical chart (simpan snapshot di Vercel KV)
- [ ] Push notification kalau rate hit target user
- [ ] Bank Indonesia JISDOR sebagai official reference
