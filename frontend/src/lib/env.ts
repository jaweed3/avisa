/** Mode aplikasi frontend: dev (login cepat pakai tombol) | prod (form login normal). */
export const IS_DEV = import.meta.env.VITE_APP_ENV === "dev";

/** Toggle mode mock JSON lewat env VITE_USE_MOCK=true|false. */
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";
