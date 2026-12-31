# AVISA — Landing Page, Brand Kit & Poster Assets (Tema Ocean & Teal)

Paket lengkap **Avisa** (AI Agent alokasi & distribusi hasil tangkapan ikan TPI) dengan tema & palet warna gradasi langit-ke-samudra (`#E2F3FC`, `#1674B8`, `#0B4F8A`, `#062C56`, `#0D9B9E`).

## Struktur Folder
```text
avisa-brand-kit/
├── index.html                           # Landing Page Avisa (animasi penuh + simulator Approval Gate)
├── brand-kit.html                       # Panduan Brand + Studio Poster 4:5 & Thumbnail 16:9
├── README.md                            # Panduan paket
└── assets/
    ├── logos/                           # Logo Resmi Terbaru — Ombak Lingkaran 1:1 (PNG & Favicons)
    │   ├── png/
    │   │   ├── logo-avisa-primary.png        # Utama latar terang (#04DCE4 + #0098D0 + #003C80, 1024×1024)
    │   │   ├── logo-avisa-dark-bg.png        # Berwarna latar gelap (#04DCE4 + #16B2E8 + #E2F3FC, 1024×1024)
    │   │   ├── logo-avisa-white.png          # Putih bersih monokrom latar gelap (1024×1024)
    │   │   ├── logo-avisa-mono-navy.png      # Monokrom #012D5A dokumen resmi (1024×1024)
    │   │   ├── logo-avisa-mono-black.png     # Monokrom #0F172A cetak/stempel (1024×1024)
    │   │   ├── logo-avisa-on-light-master.jpg # Master sumber RGB di latar putih (1024×1024)
    │   │   └── logo-avisa-on-dark-preview.png # Perbandingan white vs dark-bg di #041A36/#062C56
    │   └── favicons/
    │       ├── favicon.ico                   # Multi-size 16/32/48px transparan
    │       ├── favicon-32x32.png             # 32×32 transparan
    │       ├── favicon-64x64.png             # 64×64 transparan
    │       ├── favicon-192x192.png           # 192×192 transparan
    │       └── apple-touch-icon-512x512.png  # 512×512 latar sky solid #E2F3FC (aman iOS)
    │   # Catatan: arsip PNG logo Tuna Minimalis (2:1) tersimpan di riwayat git (commit d94e533).
    ├── brand/                           # Arsip SVG lama & token warna
    │   ├── avisa-tokens.css             # Variabel warna Ocean & Teal
    │   ├── logo-primary.svg             # Arsip SVG lama (tidak lagi dipakai HTML utama)
    │   ├── logo-white.svg               # Arsip SVG lama
    │   ├── logo-mono.svg                # Arsip SVG lama
    │   └── favicon.svg                  # Arsip SVG lama
    ├── mascot/                          # Maskot Resmi Avisa (14 Ekspresi & State Operasional)
    │   ├── original/                    # Master asli 1024×1024 PNG transparan (kebab-case, tanpa kompresi ulang)
    │   ├── png/                         # Versi siap pakai 512×512 PNG transparan (alpha noise dibersihkan)
    │   └── webp/                        # Versi ringan 1024×1024 WebP transparan (preview HTML & kanvas poster)
    └── images/
        ├── hero-tpi-pagi-16x9.jpg       # Ilustrasi TPI pagi hari (Hero / Login / Cover Proposal)
        ├── pelagic-fish-school-16x9.jpg # Ilustrasi ikan pelagis tongkol & cakalang
        ├── poster-avisa-4x5.jpg         # Latar Poster Final 4:5 (1080×1350)
        ├── thumbnail-video-16x9.jpg     # Latar Thumbnail Video Demo (16:9)
        ├── spot-approval-gate.jpg       # Spot Illustration Approval Gate & Timer Kesegaran
        └── spot-empty-state-pier.jpg    # Spot Illustration Empty State Dermaga Pagi
```

## Katalog Maskot Resmi Avisa (14 Ekspresi)

Seluruh nama berkas telah dinormalisasi ke format **kebab-case** (selaras dengan `logo-avisa-*.png`) dan tersedia di 3 subfolder:

- `assets/mascot/original/<slug>.png` — Master asli `1024×1024` PNG transparan (~29 MB total, byte-for-byte identik dengan sumber).
- `assets/mascot/png/<slug>.png` — Versi `512×512` PNG transparan siap pakai (~2,5 MB total, noise alpha `<= 2%` dibersihkan).
- `assets/mascot/webp/<slug>.webp` — Versi ringan `1024×1024` WebP transparan (~1,2 MB total, dipakai galeri HTML & kanvas Studio Poster).

| # | Slug Berkas | Kategori | Konteks Penggunaan | Sumber Asli |
| --- | --- | --- | --- | --- |
| 1 | `avisa-mascot-basic` | Sapaan & Info | Pose netral memegang clipboard data ikan (standby / profil agent) | `avisa_basic.png` |
| 2 | `avisa-mascot-greeting` | Sapaan & Info | Melambaikan tangan (onboarding / sapaan pembuka) | `avisa_greeting.png` |
| 3 | `avisa-mascot-informing` | Sapaan & Info | Mengangkat telunjuk (tips, panduan, rekomendasi alokasi) | `avisa_informing.png` |
| 4 | `avisa-mascot-listening` | Sapaan & Info | Mencatat dengan pena (input suara STT / menyimak nego) | `avisa_listening.png` |
| 5 | `avisa-mascot-loading` | Status & Sukses | Bersedekap dengan balon `...` (menunggu respons / loading) | `avisa_loading.png` |
| 6 | `avisa-mascot-done` | Status & Sukses | Acung jempol (deal terkunci / proses selesai) | `avisa_done.png` |
| 7 | `avisa-mascot-celebrate` | Status & Sukses | Melompat gembira (batch tuntas / selebrasi apresiasi) | `avisa_sugarglazing.png` |
| 8 | `avisa-mascot-batasan` | Batasan & Peringatan | Menyentuh headset & ragu (batas wewenang / Approval Gate) | `avisa_batasan.png` |
| 9 | `avisa-mascot-warning` | Batasan & Peringatan | Tangan menahan "stop" (batas harga / mendekati kedaluwarsa) | `avisa_warning.png` |
| 10 | `avisa-mascot-fallback` | Batasan & Peringatan | Jari di dagu/mic (butuh klarifikasi / tidak yakin) | `avisa_fallback.png` |
| 11 | `avisa-mascot-problem` | Kendala & Error | Jari telunjuk bertemu canggung (kendala ringan / minta maaf) | `avisa_problem.png` |
| 12 | `avisa-mascot-error` | Kendala & Error | Kedua tangan dekat pipi kaget (proses gagal / error sistem) | `avisa_error.png` |
| 13 | `avisa-mascot-bug` | Kendala & Error | Tangan terkatup memohon (bug / gangguan teknis) | `avisa_bug.png` |
| 14 | `avisa-mascot-sulking-late` | Kendala & Error | Bersedekap pipi cemberut (terlambat / mitra diam lewat batas waktu) | `avisa_sucking(late).png` |

> **Catatan**: Maskot dipakai sebagai pendamping komunikasi UI dan materi visual. Jangan mengganti logo utama ombak lingkaran 1:1 (`logo-avisa-*.png`) dengan maskot.
