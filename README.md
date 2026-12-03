# RAZBerry Browser

<p align="center">
  <img src="razberry-logo.png" alt="RAZBerry Browser Logo" width="150" />
</p>

<p align="center">
  <strong>Browser Modern yang Cepat, Fokus, dan Menjaga Privasi — Dibuat oleh RAZ Creative Studio</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Versi-1.2.0-D81B60.svg" alt="Versi" />
  <img src="https://img.shields.io/badge/Engine-Firefox%20%2F%20Gecko-BA1257.svg" alt="Engine" />
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-FF4081.svg" alt="Platform" />
  <img src="https://img.shields.io/badge/Website-razberry.it--raz.com-D81B60.svg" alt="Website" />
  <img src="https://img.shields.io/badge/CI%2FCD-Passing-brightgreen.svg" alt="CI/CD" />
</p>

---

## Apa Itu RAZBerry Browser?

**RAZBerry Browser** adalah browser web modern yang cepat, ringan, dan berfokus pada privasi serta produktivitas — dibuat oleh **RAZ Creative Studio** (`raz.web.id`). Browser ini dirancang buat kamu yang butuh kerja cepat, tampilan bersih tanpa gangguan visual, serta privasi penuh tanpa pelacakan (zero telemetry).

Website resmi: **[https://razberry.it-raz.com](https://razberry.it-raz.com)**

---

## Fungsi Utama

1. **Workspaces & Tab Vertikal**  
   Pisahkan tab kerja, riset, kuliah, dan hiburan ke ruang kerja masing-masing agar tidak menumpuk dan tetap rapi.
2. **Split View & Glance**  
   Buka dan bandingkan dua halaman web atau lebih secara berdampingan dalam satu jendela, serta intip halaman favorit dengan cepat lewat fitur Glance.
3. **Compact Mode**  
   Sembunyikan bar tab secara otomatis saat tidak dibutuhkan agar layar lebih lega dan fokus.
4. **RAZBerry SingleFile (Simpan Halaman Offline `.html` & `.zip`)**  
   Simpan halaman web utuh beserta CSS, gambar, web font, canvas, dan nested iframe ke dalam **1 file `.html` mandiri** atau **arsip `.zip`**. Dilengkapi mode anotasi (highlight teks, hapus elemen pengganggu, catatan tempel), simpan teks terpilih, simpan banyak tab, *auto-save*, dan *batch URLs*.
5. **RAZ Download Manager Extension (Download Manager Bawaan)**  
   Ekstensi resmi `integration@razdownloadmanager.com` (`v1.0.1`) sudah langsung terpasang di RAZBerry. **Sangat direkomendasikan** untuk menginstal aplikasi desktop **[RAZ Download Manager](https://github.com/razcreativestudio/razdownloadmanager/releases/latest)** ([`RAZDownloadManager-1.0.1-setup.exe`](https://github.com/razcreativestudio/razdownloadmanager/releases/download/v1.0.1/RAZDownloadManager-1.0.1-setup.exe)) sebagai **Download Manager Bawaan** agar akselerasi unduhan multi-koneksi, penangkap video/stream, dan *native messaging* berjalan maksimal!
6. **RAZBerry Mods**  
   Bebas kustomisasi tampilan dan perilaku browser melalui koleksi Mods di `razberry.it-raz.com/mods`.
7. **RAZBerry GitHub Update Server (`RAZUpdateManager`)**  
   Deteksi pembaruan otomatis langsung dari GitHub Releases (`updates/windows-x64.json`), menu **Help → Cek Update RAZBerry...**, dan tombol **Check for updates** di **About RAZBerry**, lengkap dengan unduhan installer `RAZBerrySetup.exe` + verifikasi SHA-256.

---

## Keunggulan Utama

- **Privasi Penuh (Zero Telemetry)** — Semua telemetri dan pelacakan bawaan dimatikan; riwayat, cookies, dan pengaturan tersimpan lokal di perangkatmu.
- **Kontrol Penuh atas Pembaruan** — Auto-update paksa dari upstream dinonaktifkan agar kustomisasi pengguna tidak tertimpa, sementara pembaruan resmi tetap tersedia melalui GitHub Update Server RAZBerry.
- **Arsitektur Modular & All-in-One** — Fitur produktivitas penting (SingleFile, Split View, Workspaces, Download Manager) tersedia bawaan tanpa perlu instal banyak ekstensi terpisah.
- **Ringan & Tanpa Efek Visual Berat** — Antarmuka solid berkinerja cepat tanpa *overhead* efek transparansi atau blur berlebih.
- **Installer Mandiri & Terintegrasi** — Distribusi tunggal (`RAZBerrySetup.exe`) yang otomatis mendaftarkan browser ke sistem Windows (termasuk dukungan Default Browser) dan menyertakan uninstaller terpadu.

---

## Teknologi yang Digunakan

| Komponen | Teknologi | Fungsi |
|----------|-----------|--------|
| **Mesin Browser** | Firefox / Gecko + Zen UI | Rendering web cepat, aman, dan mendukung ekstensi Firefox |
| **Tema & Antarmuka** | CSS Tokens, XUL, Fluent (`.ftl`), JS Modules (`.mjs`) | Antarmuka solid kontras tinggi, Welcome Onboarding, dan Migration Wizard |
| **Installer Windows** | C# WinForms (`.NET Framework 4.0+`) | `RAZBerrySetup.exe` & `Uninstall RAZBerry.exe` bergaya floating banner |
| **Website Resmi** | Astro, Tailwind CSS v4, React, TypeScript | Portal multi-bahasa (`Indo Oke`, `Indonesia`, `English`) |
| **CI/CD & Rilis** | GitHub Actions & GitHub Releases | Build otomatis, rilis binary, dan deploy ke `razberry.it-raz.com` |

---

## Cara Install (Windows 10 / 11)

1. Download installer terbaru (`v1.19.8b-raz5`):
   - **Direct Download (`RAZBerrySetup.exe`, 143 MB)**: [Download RAZBerrySetup.exe](https://github.com/razcreativestudio/razberry/releases/download/v1.19.8b-raz5/RAZBerrySetup.exe)
   - **Website Resmi**: [https://razberry.it-raz.com/download](https://razberry.it-raz.com/download)
   - **Halaman Rilis GitHub**: [Latest Release (`v1.19.8b-raz5`)](https://github.com/razcreativestudio/razberry/releases/latest)
2. Klik dua kali file `RAZBerrySetup.exe`.
3. Pada jendela **RAZBerry Setup Wizard**, klik tombol **Install**.
4. Tunggu progress bar selesai mengekstrak file ke `%LocalAppData%\RAZBerry` (termasuk `Uninstall RAZBerry.exe` yang otomatis terpasang dalam satu paket).
5. Setelah selesai, klik **Finish & Open** untuk langsung membuka RAZBerry Browser.

> **Rekomendasi Download Manager Bawaan:** Setelah menginstal RAZBerry, instal juga aplikasi desktop **[RAZ Download Manager (`RAZDownloadManager-1.0.1-setup.exe`)](https://github.com/razcreativestudio/razdownloadmanager/releases/download/v1.0.1/RAZDownloadManager-1.0.1-setup.exe)** sebagai **Download Manager Bawaan** agar ekstensi RAZ Download Manager di RAZBerry aktif penuh dengan akselerasi multi-koneksi & penangkap video.

### Cara Uninstall
- Buka **Windows Settings → Apps → Installed Apps → RAZBerry Browser → Uninstall**, atau
- Buka **Start Menu → RAZBerry → Remove RAZBerry**.

---

## Cara Pakai Sehari-hari

- **Pertama Kali Buka**: Ikuti Welcome Screen dan Migration Wizard untuk memindahkan bookmark/data dari Chrome, Edge, atau Brave (atau klik **Skip** jika ingin mulai dari nol).
- **Membuat Workspace**: Klik ikon workspace di sidebar kiri untuk memisahkan grup tab kerja dan pribadi.
- **Membuka Split View**: Klik kanan pada beberapa tab yang ingin dibandingkan → pilih *Split Tabs*.
- **Mengaktifkan Compact Mode**: Tekan pintasan keyboard bawaan atau klik tombol sidebar untuk menyembunyikan/menampilkan bar tab secara otomatis.
- **Mode Privat**: Jalankan shortcut **RAZBerry Private Mode** dari Start Menu atau tekan `Ctrl + Shift + P`.

---

## Shortcut Key Bawaan

Kamu bisa memakai kombinasi tombol berikut di Windows (untuk macOS, ganti `Ctrl` dengan `Cmd`, dan Workspace memakai `Control + 1–0`). Versi web interaktif juga tersedia di [https://razberry.it-raz.com/shortcuts](https://razberry.it-raz.com/shortcuts).

### Compact Mode & Sidebar
| Fungsi | Shortcut |
|--------|----------|
| Aktifkan / matikan Compact Mode | `Ctrl + S` |
| Tampilkan / sembunyikan Sidebar di Compact Mode | `Ctrl + Alt + S` |
| Buka / tutup Library | `Alt + Shift + L` |

### Split View
| Fungsi | Shortcut |
|--------|----------|
| Split View Vertical (kiri-kanan) | `Ctrl + Alt + V` |
| Split View Horizontal (atas-bawah) | `Ctrl + Alt + H` |
| Split View Grid | `Ctrl + Alt + G` |
| Lepaskan Split View (Unsplit) | `Ctrl + Alt + U` |
| Buka Split View kosong baru | `Ctrl + Shift + *` |

### Workspaces & Tab
| Fungsi | Shortcut |
|--------|----------|
| Pindah langsung ke Workspace 1 – 10 | `Alt + 1` s/d `Alt + 0` |
| Pindah ke Workspace berikutnya | `Ctrl + Alt + →` |
| Pindah ke Workspace sebelumnya | `Ctrl + Alt + ←` |
| Pin / Unpin tab aktif | `Ctrl + Shift + D` |
| Tutup semua tab yang tidak di-pin | `Ctrl + Shift + K` |

### Glance, URL & Window
| Fungsi | Shortcut |
|--------|----------|
| Perbesar pratinjau Glance | `Ctrl + O` |
| Copy URL halaman saat ini | `Ctrl + Shift + C` |
| Copy URL sebagai Markdown | `Ctrl + Alt + Shift + C` |
| Buka window baru tanpa sync | `Ctrl + Shift + N` |
| Buka Little Window | `Ctrl + Alt + N` |
| Buka jendela Private Mode | `Ctrl + Shift + P` |
| Buka RAZBerry SingleFile (Simpan Halaman HTML Mandiri) | `Ctrl + Shift + Y` |

> **Tips:** Semua shortcut dapat diubah atau ditambah sesuai kebutuhan lewat **Settings → Keyboard Shortcuts** di dalam RAZBerry Browser.

---

## Cara Build Sendiri (Untuk Developer)

Jika ingin membangun ulang browser, installer, atau website dari source code:

### 1. Clone Repository
```bash
git clone https://github.com/razcreativestudio/razberry.git
cd razberry
```

### 2. Build Browser Distribution (Windows)
```powershell
.\RAZBuildBrowser.ps1
```
Script ini menyiapkan folder distribusi di `dist\RAZBerry\`, menyalin branding, preferensi tema, dan mem-patch `omni.ja`.

### 3. Compile Installer & Uninstaller (`RAZBerrySetup.exe`)
Memerlukan Windows dengan `.NET Framework 4.0+` (`csc.exe`):
```powershell
.\RAZBuildInstaller.ps1
```
Output dihasilkan di:
- `dist\RAZBerrySetup.exe`
- `dist\razberry.installer.exe`
- `dist\Uninstall RAZBerry.exe`

### 4. Build Website (`razberry-www`)
Memerlukan Node.js 20+:
```bash
cd razberry-www
npm install
npm run build
```
Hasil build statis berada di `razberry-www/dist/` dengan dukungan 3 bahasa: **Indo Oke** (`/`), **Indonesia** (`/id/`), dan **English** (`/en/`).

---

## Ekosistem & Kontak RAZ Creative Studio

- **Website Studio**: [https://raz.web.id](https://raz.web.id)
- **Website RAZBerry**: [https://razberry.it-raz.com](https://razberry.it-raz.com)
- **RAZ Download Manager**: [https://dm.it-raz.com](https://dm.it-raz.com)
- **Email Resmi**: `razcreativestudio@gmail.com`
- **WhatsApp**: `+62 831 7300 2527`
- **Sosial Media**: Instagram `@raz_studio.id` • YouTube `@razcreativestudio` • TikTok `@razcreativestudio`

---

<p align="center">
  Dibuat dengan dedikasi oleh <strong>RAZ Creative Studio</strong>
</p>
