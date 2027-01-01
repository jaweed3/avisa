/**
 * Mode aplikasi frontend dari env build, jujur apa adanya:
 * - VITE_APP_ENV=prod: build produksi deploy (form login normal).
 * - VITE_APP_ENV=dev atau server dev Vite: mode dev (login cepat demo).
 * - Selain itu: build lokal, bukan produksi.
 */
const APP_ENV = import.meta.env.VITE_APP_ENV as string | undefined;

export const IS_DEV = APP_ENV === "dev" || import.meta.env.DEV;

/** Label lingkungan untuk halaman pengaturan. */
export const APP_ENV_LABEL = APP_ENV === "prod" ? "PROD" : IS_DEV ? "DEV" : "LOKAL";

/** Toggle mode mock JSON lewat env VITE_USE_MOCK=true|false. */
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";
