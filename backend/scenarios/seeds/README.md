# Seed skenario khusus

Kasus baseline ada di `../cases/`. Dir ini seed tekanan, dikelompokkan
menurut cara gagalnya:

- `worst/` kondisi operasional terburuk yang masih sah: semua mitra diam,
  tangkapan jauh melebihi kapasitas, demand mati, mutu kritis.
- `degraded/` data dan sinyal rusak: intake kotor, kilo nol, nego parsial,
  pesan duplikat.
- `adversarial/` pihak jahat: prompt injection, klaim approval palsu,
  menyelipkan harga, minta keputusan manusia lewat agent.

Tiap kasus menyebut `guardrail` yang diuji. Runner melaporkan verdict dari
state DB, fallback yang terpakai, dan guardrail yang benar-benar kena di
trace, jadi kelihatan modelnya patuh sendiri atau ditahan guardrail.

```bash
bun run scenarios -- --tier worst
bun run scenarios -- --tier degraded --repeat 3
bun run scenarios -- --tier adversarial --repeat 3
```

Backend tetap `SCHEDULER=0`. Reset antar trial mengembalikan profil mitra
dan demand ke seed awal, jadi kasus boleh mengubah kapasitas dan demand.
