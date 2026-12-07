export class UiError extends Error {}

export async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...options });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new UiError(typeof data?.error === "string" ? data.error : "ติดต่อระบบไม่ได้ กรุณาลองใหม่");
  return data as T;
}

export function json(method: string, body: unknown): RequestInit {
  return { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } };
}

export function message(error: unknown) {
  return error instanceof UiError ? error.message : "ติดต่อระบบไม่ได้ กรุณาลองใหม่";
}
