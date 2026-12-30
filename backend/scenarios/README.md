# Skenario agent

Satu kasus satu file di `cases/`, verdict dari state DB sesudah run, bukan
dari teks jawaban model. Trial yang memakai fallback deterministik dihitung
tidak lulus model asli.

Jalankan dengan backend tanpa tick berkala supaya scheduler tidak menyela
di tengah run; kasus race memanggil tick manual pada titik yang diuji:

```bash
cd backend
SCHEDULER=0 bun run start          # terminal 1, ai-service juga harus hidup
bun run scenarios                  # semua kasus sekali
bun run scenarios -- --only race   # filter nama kasus
bun run scenarios -- --repeat 3    # 3 trial per kasus, ringkasan pass^3
bun run scenarios -- --tier adversarial  # seed tekanan di seeds/: worst|degraded|adversarial
```

Kasus baru: salin file kasus terdekat, ubah setup, goal, tasks, dan verify.
Kegagalan nyata dari demo atau produksi masuk sini sebagai kasus regresi.
