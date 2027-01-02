/**
 * Server statis frontend Avisa untuk produksi (tanpa dependensi tambahan).
 * Melayani isi folder `dist` hasil `bun run build` dengan fallback SPA ke
 * `index.html` untuk rute yang bukan aset.
 *
 * Jalankan:
 *   bun deploy/serve-frontend.ts --dir /path/ke/frontend/dist --port 3102
 */
import { join, resolve } from "node:path";

const args = Bun.argv.slice(2);

function argValue(name: string, fallback: string): string {
  const index = args.indexOf(name);
  const value = index >= 0 ? args[index + 1] : undefined;
  return value && value.length > 0 ? value : fallback;
}

const root = resolve(
  argValue("--dir", join(import.meta.dir, "..", "frontend", "dist")),
);
const port = Number(argValue("--port", "3102"));
const host = argValue("--host", "127.0.0.1");

/** Rute tanpa ekstensi (mis. /invite/abc, /tpi/mitra) adalah rute SPA. */
function isAssetPath(pathname: string): boolean {
  return /\.[a-zA-Z0-9]+$/.test(pathname);
}

/** Header keamanan halaman publik (anti clickjacking, sniffing, bocor referrer). */
const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
};

function cacheHeader(pathname: string): string {
  if (pathname.startsWith("/assets/"))
    return "public, max-age=31536000, immutable";
  return "no-cache";
}

const server = Bun.serve({
  hostname: host,
  port,
  async fetch(request) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", { status: 405 });
    }
    const url = new URL(request.url);
    let pathname: string;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return new Response("Bad Request", { status: 400 });
    }
    if (pathname.includes("..") || pathname.includes("\0")) {
      return new Response("Not Found", { status: 404 });
    }

    const relative =
      pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const candidate = Bun.file(join(root, relative));
    if (await candidate.exists()) {
      return new Response(candidate, {
        headers: {
          ...SECURITY_HEADERS,
          "cache-control": cacheHeader(pathname),
        },
      });
    }
    if (!isAssetPath(pathname)) {
      const index = Bun.file(join(root, "index.html"));
      if (await index.exists()) {
        return new Response(index, {
          headers: { ...SECURITY_HEADERS, "cache-control": "no-cache" },
        });
      }
    }
    return new Response("Not Found", { status: 404 });
  },
});

console.log(`Frontend Avisa (${root}) jalan di http://${host}:${server.port}`);
