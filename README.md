# Duitku

Pencatatan keuangan pribadi berbasis web, tanpa akun aplikasi dan tanpa backend berbayar.

- Dompet multi-rekening (bank, e-wallet, kartu kredit, tunai) dengan saldo per dompet.
- Transfer antar dompet: uang berpindah, bukan pengeluaran.
- Mutasi gaya rekening koran: saldo berjalan, saldo awal dan akhir per bulan, filter per dompet.
- Utang dan piutang dengan pembayaran sebagian; pelunasan otomatis tercatat sebagai transaksi.
- Pemasukan dan pengeluaran, kategori dengan ikon, pencarian dan filter.
- Ringkasan bulanan, perbandingan dengan bulan sebelumnya, arus kas enam bulan.
- Anggaran per kategori, penyalinan anggaran bulan lalu.
- Tagihan mingguan, bulanan, dan tahunan dengan tanggal jatuh tempo lengkap.
- Impor CSV mutasi bank, cadangan/pemulihan JSON, ekspor CSV, cadangan Google Sheets.
- Tema terang/gelap, tampilan desktop dan HP, keyboard, PWA offline.

**Sumber data utama adalah browser pada perangkat ini.** Menghapus data situs, memakai mode privat, atau berganti browser tidak memindahkan catatan. Unduh JSON secara berkala atau gunakan Sheets.

## Lokal

Tidak ada framework, proses build, CDN, atau dependency runtime. Font Public Sans disimpan lokal beserta lisensinya.

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Buka `http://127.0.0.1:4173/`. `file://` tidak mendukung alur ES modules dan service worker. HTTPS diperlukan di luar localhost.

## Pengujian

Node.js 22 atau lebih baru. Dependensi npm hanya untuk pengujian.

```sh
npm ci
npm test
# Jalankan server lokal pada terminal lain, lalu:
npm run test:browser
```

Tes browser memakai Chromium sistem bila tersedia; alternatifnya jalankan `npx playwright install chromium` atau set `CHROMIUM_PATH`. Pengujian mencakup alur transaksi, tagihan, JSON/CSV, migrasi v1, mode gelap, aksesibilitas axe, layout 320–1440 px, dan offline. Integrasi Sheets diuji menggunakan **fixture transport dan adapter spreadsheet lokal**, bukan akun Google sungguhan.

## Cadangan Google Sheets

1. Buat spreadsheet kosong khusus Duitku; jangan gunakan dokumen penting yang sudah memiliki tab bernama `transactions`, `accounts`, `debts`, `budgets`, `bills`, atau `categories`.
2. Buka **Extensions → Apps Script**, tempel `apps-script/Code.gs` (versi v3), lalu simpan.
3. **Deploy → New deployment → Web app**, **Execute as: Me**, **Who has access: Anyone**.
4. Selesaikan otorisasi Google dan salin URL yang berakhir `/exec`.
5. Di Duitku buka **Pengaturan → Google Sheets → Atur koneksi**. Isi URL Web App dan, bila perlu, URL spreadsheet.
6. **Tes koneksi** hanya membaca respons; tidak menyimpan URL atau mengganti catatan lokal. Tekan **Simpan** untuk mengonfirmasi pengaturan.
7. **Kirim cadangan ke Sheets** mengganti enam tab tersebut dengan data perangkat ini. **Pulihkan dari Sheets** melakukan arah sebaliknya, setelah konfirmasi.

**Privasi:** endpoint Apps Script tidak memiliki login aplikasi. Siapa pun yang memegang URL `/exec` dapat membaca atau mengganti cadangan. Jangan bagikan URL, jangan commit pengaturan pribadi, dan jangan gunakan konfigurasi ini untuk data finansial bersama atau organisasi yang memerlukan autentikasi. JSON juga tidak dienkripsi. Tambahkan autentikasi sebelum penggunaan dengan kebutuhan keamanan lebih tinggi.

Cadangan ini bukan sinkronisasi dua arah dengan resolusi konflik. Sebelum pindah perangkat, kirim dari perangkat lama, lalu pulihkan di perangkat baru. Jangan mengaktifkan cadangan otomatis pada beberapa perangkat sekaligus. Cadangan otomatis mengganti isi Sheets dengan data lokal; tidak menggabungkan perubahan dari perangkat lain.

Untuk memperbarui Apps Script v1: unduh JSON terlebih dahulu, ganti kode dengan versi baru, lalu **Deploy → Manage deployments → Edit → New version**. Impor masih menerima kolom kategori versi lama. Tagihan tahunan/mingguan v1 yang belum memiliki tanggal lengkap perlu diperiksa di form edit karena versi lama tidak menyimpan anchor kalender yang memadai.

## GitHub Pages

Repo ini memakai branch **`master`**, sumber Pages **`/ (root)`**. Push ke branch tersebut memperbarui situs; tidak perlu build. Workflow `Verify` menjalankan tes terpisah.

- Situs: https://esenef17.github.io/duitku/
- Repo: https://github.com/esenef17/duitku

Worker offline diperbarui lewat versi cache. Update tidak menghapus `duitku.v1` atau tema. Jika browser masih menampilkan versi lama, tutup lalu buka kembali situs atau refresh setelah worker selesai diperbarui.

## Struktur

- `index.html`, `styles.css`: tampilan responsif.
- `js/app.js`: interaksi, form, tema, alat data.
- `js/store.js`: penyimpanan lokal, migrasi dan validasi cadangan.
- `js/views.js`: render dan ringkasan turunan.
- `js/ui.js`, `js/icons.js`: komponen UI, formatter, ikon SVG.
- `js/sheets.js`, `apps-script/Code.gs`: protokol cadangan dan script yang ditempel pengguna.
- `sw.js`, `manifest.webmanifest`, `icons/`, `fonts/`: PWA dan aset offline.
- `tests/`: regresi model, kontrak Sheets, dan browser.

Nominal disimpan sebagai rupiah bulat. “Selisih bulan ini” adalah pemasukan dikurangi pengeluaran pada bulan yang dipilih, bukan saldo rekening bank atau saldo akumulatif.
