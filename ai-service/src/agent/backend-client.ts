import { env } from "../config/env";

/**
 * Klien HTTP ke backend utama Avisa.
 * Digunakan tool agen agar AI service tidak pernah mengakses database langsung.
 */
export async function callBackend<T>(
  path: string,
  options: RequestInit & { cookie?: string } = {},
): Promise<T> {
  const { cookie, headers, ...rest } = options;
  const response = await fetch(`${env.BACKEND_URL}${path}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error ?? `Backend ${path} gagal (${response.status}).`);
  }
  return data;
}
