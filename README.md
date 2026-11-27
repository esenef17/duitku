# Duitku — catatan keuangan pribadi

Web app PWA mobile-first untuk:

- catat pemasukan dan pengeluaran
- kategori custom
- ringkasan bulanan + grafik 6 bulan
- anggaran per kategori
- tagihan berulang dan tombol Bayar
- pencarian/filter transaksi
- ekspor CSV
- offline-first: data langsung tersimpan di browser
- backup/sinkronisasi ke Google Sheets milik sendiri lewat Apps Script

## Jalankan lokal

Tidak memakai framework atau dependency build.

```bash
python3 -m http.server 4173
# buka http://localhost:4173
```

`file://` tidak disarankan karena ES modules dan service worker butuh HTTP.

## Google Sheets gratis

1. Buat Google Spreadsheet kosong.
2. Buka **Extensions → Apps Script**.
3. Salin kode dari `apps-script/Code.gs` ke editor Apps Script, lalu Save.
4. **Deploy → New deployment → Web app**.
5. Execute as: **Me**. Who has access: **Anyone**.
6. Copy URL yang berakhir `/exec`.
7. Di Duitku buka **Lainnya → Atur koneksi Google Sheets**, paste URL, lalu tes.

Apps Script akan membuat/mengisi tab `transactions`, `budgets`, `bills`, dan `categories`.
Data utama tetap di browser. Gunakan tombol **Sinkronkan sekarang** setelah memakai perangkat lain. Untuk perubahan lokal yang ingin dicadangkan, aplikasi melakukan push otomatis setelah perubahan.

> Web app Apps Script `Anyone` berarti siapa pun yang memiliki URL bisa memanggil endpoint. Jangan membagikan URL Web App. Untuk penggunaan pribadi, URL acak panjang ini berfungsi sebagai secret sederhana; kalau perlu privasi lebih kuat, tambahkan autentikasi sendiri sebelum deploy.

## Deploy gratis dengan GitHub Pages

1. Buat repo GitHub, misalnya `duitku`.
2. Upload seluruh isi folder ini ke branch `main`.
3. Repo → **Settings → Pages**.
4. Source: **Deploy from a branch** → `main` → `/ (root)` → Save.
5. Buka URL Pages yang diberikan GitHub.

PWA membutuhkan HTTPS; GitHub Pages sudah HTTPS. Google Sheets URL tidak ditanam di repo—disimpan di localStorage browser.

## Struktur

```text
index.html
styles.css
manifest.webmanifest
sw.js
icons/icon.svg
apps-script/Code.gs
js/
  app.js       # event wiring + forms
  ui.js        # format, modal, toast, date helpers
  store.js     # localStorage data model
  views.js     # dashboard render
  sheets.js    # Apps Script sync + CSV
```

## Catatan data

- IDR tanpa pecahan.
- ID transaksi dibuat lokal.
- Google Sheets adalah mirror/backup, bukan backend multi-user.
- Jika ingin benar-benar multi-device bersamaan dengan konflik yang aman, tahap berikutnya sebaiknya pindah ke Supabase dengan login.
