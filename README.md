# LOKA

LOKA adalah marketplace fashion multi-vendor berbasis Next.js 15: pembeli bisa menelusuri produk dari banyak toko, memasukkannya ke satu keranjang, lalu membayar dalam satu transaksi yang dipecah menjadi invoice per toko. Proyek ini dibangun sebagai portofolio dan disiapkan untuk diluncurkan.

Tagline: fashion lokal, banyak toko, satu keranjang.

![LOKA](./public/assets/brand/loka-hero-banner.jpg)

## Fitur Fase 1

- Katalog dan pencarian full-text (PostgreSQL) dengan filter ukuran, harga, dan kategori
- Detail produk dengan pilihan varian (warna dan ukuran)
- Keranjang multi-toko
- Checkout multi-toko dengan penguncian stok (row-level locking) dan harga yang selalu dihitung ulang di server
- Voucher toko dan voucher platform
- Pembayaran Midtrans Snap Sandbox, plus mode mock untuk pengembangan tanpa kunci API
- Webhook ber-signature dan idempoten
- Auto-expire pesanan yang belum dibayar setelah 24 jam, stok dikembalikan
- Riwayat pesanan dengan timeline status
- Autentikasi email/password dan Google

## Tech stack

| Lapisan | Teknologi |
| --- | --- |
| Framework | Next.js 15 (App Router), React 19, TypeScript |
| UI | Tailwind CSS 4, shadcn/ui (Base UI), Framer Motion, Sonner |
| State & form | Zustand, TanStack Query, React Hook Form, Zod |
| Database | PostgreSQL 16, Prisma 6 |
| Auth | Auth.js (next-auth v5), bcryptjs |
| Pembayaran | Midtrans Snap (Sandbox) |
| Test | Vitest (unit dan integrasi) |
| Infrastruktur | Docker Compose (lokal), Vercel + Neon/Supabase (deploy) |

## Arsitektur singkat

- Logika bisnis ada di `src/lib` sebagai service (`checkout.ts`, `pricing.ts`, `payments.ts`, `orders.ts`, `cart.ts`, `catalog.ts`, `midtrans/`, `jobs/`). Service ini tidak bergantung pada HTTP sehingga bisa diuji langsung.
- Route handler di `src/app/api` tipis: validasi input dengan Zod, panggil service, petakan error ke respons.
- Alur pembayaran:
  1. Checkout memvalidasi keranjang, mengunci stok, menghitung ulang harga, ongkir, dan voucher di server, lalu membuat satu grup pembayaran berisi satu order per toko. Baris yang stoknya habis dilewati (tetap di keranjang); jika total hasil hitung server berbeda dari total quote yang terakhir dilihat pembeli, checkout ditolak dengan `TOTAL_CHANGED` agar pembeli mengonfirmasi total baru.
  2. Server meminta Snap token (atau membuat transaksi mock) untuk grup tersebut.
  3. Pembeli membayar lewat Snap di halaman pembayaran.
  4. Midtrans memanggil `POST /api/webhooks/midtrans`. Signature diverifikasi dan pemrosesan idempoten, sehingga notifikasi ganda tidak mengubah status dua kali.
  5. Status order berpindah ke Diproses (sukses) atau Dibatalkan (gagal/expired, stok dikembalikan). Tombol "Cek Status Pembayaran" memakai Status API sebagai cadangan webhook.

## Menjalankan secara lokal

Prasyarat: Node.js 20.11 atau lebih baru (konfigurasi Vitest memakai `import.meta.dirname`), dan Docker Desktop.

```bash
cp .env.example .env
npm install          # postinstall menjalankan `prisma generate`
npm run db:up
npx prisma migrate deploy
npm run db:seed
npm run dev
```

Aplikasi berjalan di http://localhost:3000.

Jika port 5432 sudah dipakai, ubah `POSTGRES_PORT` di `.env` dan ganti port pada `DATABASE_URL` dan `DATABASE_URL_TEST` dengan nilai yang sama.

## Akun demo

Password semua akun: `loka12345`

| Email | Peran |
| --- | --- |
| buyer@loka.id | Pembeli |
| essentials@loka.id | Penjual (LOKA Essentials Official) |
| karya@loka.id | Penjual |
| ruang@loka.id | Penjual |
| admin@loka.id | Admin |

Panel penjual (Seller Center) dan panel admin belum tersedia: masing-masing dikerjakan di Fase 2 dan Fase 3. Di Fase 1 akun tersebut hanya bisa dipakai login sebagai pengguna biasa.

## Pembayaran

Mode diatur lewat `MIDTRANS_MODE`.

**Mode `mock` (default saat kunci tidak diisi).** Tidak ada panggilan ke Midtrans. Di halaman pembayaran pada environment development tersedia tombol Sandbox Helper (mis. "Simulasikan Bayar Sukses" dan "Simulasikan Expired") untuk menguji seluruh alur.

**Mode `sandbox`.**

1. Buat akun di https://dashboard.sandbox.midtrans.com dan ambil Server Key serta Client Key.
2. Isi `.env`: `MIDTRANS_MODE="sandbox"`, `MIDTRANS_SERVER_KEY`, dan `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` (Client Key hanya dipakai di browser untuk Snap).
3. Di dashboard Midtrans (Settings, Configuration), set Payment Notification URL ke `https://<host>/api/webhooks/midtrans`.
4. Secara lokal, buka tunnel dengan ngrok (`ngrok http 3000`) dan pakai URL-nya sebagai `<host>`. Alternatifnya, tanpa ngrok: setelah membayar, klik "Cek Status Pembayaran" di halaman pembayaran untuk menarik status lewat Status API.
5. Untuk menyelesaikan pembayaran uji non-kartu, gunakan Midtrans Payment Simulator: https://simulator.sandbox.midtrans.com

Format `order_id` Midtrans: `PAY-YYYYMMDD-NNNN-XXXX` (tanggal Asia/Jakarta, nomor urut, lalu 4 karakter hex acak). Sufiks acak mencegah bentrok `order_id` ketika beberapa environment (lokal, preview, production) memakai akun sandbox yang sama. Invoice per toko tetap `INV/YYYYMMDD/<KODETOKO>/NNNN`.

Pembayaran PENDING yang sudah lewat batas waktu lebih dari 15 menit juga langsung di-expire saat pembeli membuka halaman pembayaran (aturan yang sama dengan cron), tanpa menunggu cron berikutnya.

Catatan penting: di production, mode mock dinonaktifkan. Checkout menolak permintaan dan webhook mengembalikan 503 jika `MIDTRANS_MODE` bukan `sandbox` dengan kunci yang valid. Demo publik harus memakai kunci sandbox.

## Voucher uji

| Kode | Jenis | Aturan |
| --- | --- | --- |
| `LOKABARU` | Platform | Diskon 15%, maksimal Rp50.000, minimal belanja Rp200.000 |
| `GRATISONGKIR` | Platform | Potongan ongkir hingga Rp25.000, minimal belanja Rp150.000 |
| `HEMAT50K` | Toko (LOKA Essentials Official) | Potongan Rp50.000, minimal belanja Rp450.000 |

## Testing

```bash
npm run test:unit   # unit test, tanpa database
npm run test:int    # integrasi, memakai DATABASE_URL_TEST
npm test            # keduanya
```

Test integrasi memakai database terpisah dari `DATABASE_URL_TEST`. Nama database wajib berakhiran `_test` (default `loka_test`, dibuat otomatis oleh `docker/initdb`). Test akan melakukan truncate dan seed ulang database tersebut, jadi jangan diarahkan ke data yang penting.

## Cron auto-expire

Pesanan PENDING yang melewati 24 jam dibatalkan dan stoknya dikembalikan oleh:

```
GET /api/cron/expire-orders
Authorization: Bearer $CRON_SECRET
```

`vercel.json` menjadwalkannya setiap 5 menit (`*/5 * * * *`). Vercel Hobby hanya mengizinkan cron harian: ubah jadwal menjadi `0 0 * * *` atau panggil endpoint dari scheduler eksternal. Secara lokal jalankan `npm run cron:expire`.

Pembayaran berstatus CHALLENGE tidak di-expire otomatis; statusnya menunggu keputusan dari Midtrans.

Peringatan: `npm run db:seed` menulis ulang stok katalog. Jika seed dijalankan ulang saat masih ada pembayaran PENDING, stok yang sudah dipesan ikut dikembalikan ketika pembayaran itu expire, sehingga stok menggelembung melebihi angka seed. Jalankan seed ulang hanya saat tidak ada pembayaran PENDING (atau di database kosong).

## Deploy

Target: Vercel dengan PostgreSQL di Neon atau Supabase.

1. Buat database. Neon dan Supabase memberi dua connection string: **pooled** (lewat pooler, mis. host `-pooler` di Neon atau port 6543 di Supabase) dan **direct** (non-pooled). Pakai URL pooled untuk `DATABASE_URL` aplikasi di Vercel.
2. Jalankan migrasi dengan URL **direct**, karena `prisma migrate deploy` butuh koneksi sesi penuh (advisory lock) yang tidak didukung pooler mode transaction: `DATABASE_URL="<direct-url>" npx prisma migrate deploy` dari lokal. Seed hanya jika ingin data demo (lihat peringatan seed di bagian cron).
3. Prisma Client dibuat ulang otomatis setiap `npm install` lewat script `postinstall` (`prisma generate`), sehingga build Vercel yang memakai cache dependency tidak memakai client yang usang.
4. Set environment variable di Vercel:
   - `DATABASE_URL` (pooled)
   - `AUTH_SECRET` (acak, minimal 32 karakter; mis. `openssl rand -base64 32`)
   - `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` (opsional)
   - `MIDTRANS_MODE="sandbox"`, `MIDTRANS_SERVER_KEY`, `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`, `NEXT_PUBLIC_MIDTRANS_SNAP_URL`
   - `CRON_SECRET`
   - `NEXT_PUBLIC_APP_URL` (URL publik aplikasi; dipakai sebagai `metadataBase` untuk URL absolut Open Graph)
5. Daftarkan `https://<domain>/api/webhooks/midtrans` sebagai Payment Notification URL di dashboard Midtrans Sandbox.
6. Sesuaikan jadwal cron dengan paket Vercel (lihat bagian cron).

## Roadmap

- Fase 2: Seller Center (kelola produk, stok, pesanan, pengiriman) dan escrow/pencairan dana.
- Fase 3: panel Admin, chat realtime pembeli-penjual, wishlist, analitik, dan PWA.
