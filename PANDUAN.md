# Catat Uang Yuk — Panduan

Aplikasi pencatat keuangan pribadi yang bisa dipasang di HP/tablet (Android & iPhone/iPad) seperti aplikasi biasa, dan tetap bisa dibuka tanpa internet.

## Fitur
- **Periode gajian**: atur tanggal gajian (mis. tgl 27) di menu Pemasukan → *Ubah*. Semua ringkasan dihitung per periode 27 s/d 26 bulan berikutnya. Isi 1 untuk bulan kalender biasa.
- **Beranda**: sisa uang periode ini, ke mana uang pergi, pengingat tagihan & jatuh tempo, kekayaan bersih.
- **Pemasukan**: gaji, bonus/THR, dan lainnya, beserta dompet tujuan.
- **Pengeluaran**: daftar pengeluaran wajib (kos, listrik, cicilan, dll.) dengan centang lunas per periode, ditambah pengeluaran harian per kategori.
- **Utang & piutang**: catat pinjaman, cicilan/pembayaran, sisa, dan jatuh tempo.
- **Simpanan → Dompet**: tempat uang harian (tunai, rekening bank, GoPay/OVO/DANA). Saldo terhitung otomatis dari setiap transaksi; ada riwayat, pindah saldo antar dompet, dan penyesuaian saldo.
- **Simpanan → Aset & Tabungan**: tempat menabung/investasi seperti Bibit (reksa dana), Pegadaian (tabungan emas), deposito, saham, SBN, kripto. Catat setor/tarik (atau beli/jual gram untuk emas), perbarui nilai terkini, dan lihat untung/rugi.
- **Cadangan data**: simpan & pulihkan data dalam file `.json` (menu ⚙️).

> Data tersimpan **hanya di perangkat**, tidak dikirim ke mana pun. Rutin buat cadangan lewat ⚙️ → *Simpan cadangan*.

## Cara memasang di HP / tablet

Aplikasi online di GitHub Pages: **https://riskamaghfira02.github.io/finny/**
(kode di repo https://github.com/riskamaghfira02/finny, branch `main`).

### Pasang di HP
- **Android (Chrome)**: buka alamatnya → menu ⋮ → **Instal aplikasi** / **Tambahkan ke layar utama**.
- **iPhone / iPad (Safari)**: buka alamatnya → tombol Bagikan ⬆️ → **Tambah ke Layar Utama**.

Ikon "Rp" akan muncul di layar utama. Setelah terpasang, aplikasi bisa dipakai tanpa internet.

### Memperbarui aplikasi
Setelah file diubah, kirim ke GitHub dari folder ini:
```
git add -A
git commit -m "Pembaruan"
git push
```
GitHub Pages memperbarui situs dalam 1–2 menit; aplikasi di HP ikut ter-update saat dibuka dengan internet. Data di HP tidak hilang.

## Isi folder
| File | Fungsi |
|---|---|
| `index.html` | Halaman utama |
| `styles.css` | Tampilan |
| `app.js` | Seluruh logika aplikasi |
| `manifest.webmanifest` | Info agar bisa di-install |
| `sw.js` | Supaya bisa dibuka offline |
| `icons/` | Ikon aplikasi |
