# Kanal Telegram Avisa

Telegram adalah adapter tipis di atas pipeline pesan yang sama dengan
WhatsApp, bukan agent kedua. Tujuannya: mitra atau penguji yang tidak punya
WhatsApp tetap bisa menerima penawaran, membalas YA/TOLAK/NEGO, mengirim
voice note, dan (untuk pelelang) menyetujui keputusan pending lewat chat.

## Cara kerja

- Worker Telegram (`backend/src/workers/telegram.ts`) melakukan long polling
  `getUpdates` Bot API. Tidak perlu webhook atau domain publik. Offset
  tersimpan di tabel `telegram_state`, jadi restart tidak memutar ulang
  update lama.
- Kanal hanya hidup bila `TELEGRAM_BOT_TOKEN` terisi dan `TELEGRAM_ENABLED`
  tidak `0`. Token kosong berarti worker tidak start dan tidak ada routing
  ke Telegram; perilaku WhatsApp lama utuh.
- Pesan dari akun terdaftar diteruskan ke `handleWhatsAppMessage` yang sama
  (dedupe, identity, onboarding, pending YA/BATAL, balasan penawaran, agent)
  memakai nomor pemetaan aktor. Id dedupe berbentuk `tg:<chatId>:<messageId>`.
- Voice note diunduh lewat Bot API `getFile`, lalu masuk jalur transkripsi
  STT yang sama dengan voice note WhatsApp. Format audio yang tidak
  didukung dibalas jujur dan dicatat di log, tidak ditebak.
- Teks keluar Telegram adalah teks polos aman (tanpa parse_mode), jadi
  penanda tebal WhatsApp tidak tampil apa adanya. Onboarding intro sekali
  per aktor Telegram, terpisah dari intro WhatsApp orang yang sama.

## Identitas dan pendaftaran

Identitas Telegram tidak dipercaya otomatis. Pemetaan eksplisit disimpan di
tabel `telegram_accounts` (telegram user id, chat id, role pelelang/mitra,
partner_id, nomor pemetaan, status, hash kode pendaftaran dan kedaluwarsanya).

1. Admin/LPI membuat kode sekali pakai untuk peran tertentu di server:

   ```bash
   cd backend
   bun scripts/telegram-code.ts --role pelelang
   bun scripts/telegram-code.ts --role mitra --partner partner-pasar-segar
   bun scripts/telegram-code.ts --list
   bun scripts/telegram-code.ts --revoke <accountId|telegramUserId>
   ```

2. Pengguna membuka bot di Telegram, mengirim `/start`, lalu `/daftar KODE`
   di chat pribadi. Kode berlaku sekali pakai, default 24 jam
   (`--ttl-hours` untuk mengubah). Di database hanya hash kode yang disimpan.
3. Akun asing tanpa kode hanya menerima instruksi daftar. Pesannya tidak
   masuk pipeline dan tidak menyentuh domain. Pendaftaran di grup ditolak;
   hanya chat pribadi yang dilayani.

Nomor pemetaan adalah nomor yang dipakai pipeline untuk mengenali aktor.
Defaultnya nomor sintetis awalan `999` untuk aktor tanpa WhatsApp; nomor itu
didaftarkan ke `wa_accounts` saat kode diklaim, dengan userId yang sama
seperti jalur direktori WhatsApp supaya pending dan riwayat konsisten.
Nomor sintetis tidak pernah ditulis ke `partners.phone`. Admin boleh memberi
nomor asli lewat `--phone 62812xxxx`; nomor yang sudah terpetakan ke aktor
lain ditolak.

## Keputusan routing keluar

Satu pesan keluar hanya dikirim ke satu kanal, tidak pernah dobel ke
WhatsApp dan Telegram sekaligus. Urutan keputusannya di
`backend/src/modules/notifications/service.ts`:

1. Kanal eksplisit dari pemanggil menang.
2. Balasan untuk aktor yang sedang menulis dari Telegram kembali ke chat
   Telegram-nya, termasuk pesan domain yang dibuat selama pemrosesan
   (konfirmasi deal, rencana alokasi, onboarding), walau aktor itu juga
   punya WhatsApp.
3. Notifikasi proaktif (penawaran, pengingat, alert keputusan): aktor
   terdaftar Telegram dan tidak punya alamat WhatsApp aktif diarahkan ke
   Telegram. Alamat WhatsApp aktif artinya `partners.phone` terisi untuk
   mitra, atau ada nomor WhatsApp LPI aktif di database untuk pelelang.
4. Selain itu WhatsApp seperti sebelumnya.

Baris outbox kanal `telegram` memakai `target_chat_id` untuk balasan ke
chat tertentu; kosong berarti alamat default aktor (semua chat pelelang
terdaftar untuk broadcast LPI, chat mitra untuk mitra), diselesaikan saat
flush oleh worker Telegram lewat `sendMessage`. Status `sent`/`failed`,
percobaan ulang, dan dedupe mengikuti aturan outbox yang sama dengan
WhatsApp.

Mitra Telegram-only (tanpa `partners.phone`) dianggap siap menerima
penawaran selama kanal Telegram hidup, jadi guardrail kesiapan nomor tidak
memblokirnya. Bila token Telegram dicabut, mitra seperti itu kembali
dianggap belum siap dan penawaran ditolak eksplisit, bukan gagal diam-diam.

## Batasan yang disengaja

- Hanya chat pribadi; grup tidak dilayani.
- Hanya teks dan voice note/audio yang formatnya didukung STT. Foto,
  stiker, dan dokumen dibalas belum bisa.
- Satu instance backend yang polling satu bot. Dua instance dengan token
  sama akan berebut `getUpdates` (Telegram membalas 409).
- Token tidak pernah dilog, ditampilkan, atau masuk pesan error.
