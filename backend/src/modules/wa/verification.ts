/**
 * Port verifikasi nomor WhatsApp. Implementasi default "directory": nomor yang
 * sudah tercatat di direktori Avisa (partners.phone untuk mitra, wa_accounts
 * role pelelang untuk LPI) langsung dianggap terverifikasi.
 *
 * OTP menyusul: cukup tambah implementasi lain dari PhoneVerificationPort
 * (mis. kirim kode lewat WhatsApp lalu cocokkan) dan suntikkan lewat parameter
 * `verifier` di resolveWaActor(); tidak ada state global yang diubah.
 */
export interface PhoneCandidate {
  phone: string;
  role: "pelelang" | "mitra";
  userId: string;
  partnerId: string | null;
  /** Nama mitra/pengguna untuk pesan balasan. */
  displayName: string;
}

export interface PhoneVerificationResult {
  verified: boolean;
  /** "directory" = cocok dengan data resmi; "otp" = lolos kode OTP. */
  method: "directory" | "otp";
}

export interface PhoneVerificationPort {
  verify(candidate: PhoneCandidate): Promise<PhoneVerificationResult>;
}

/** Default v1: nomor yang ada di direktori resmi dianggap terverifikasi. */
export const directoryPhoneVerifier: PhoneVerificationPort = {
  async verify() {
    return { verified: true, method: "directory" };
  },
};
