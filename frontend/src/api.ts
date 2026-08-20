import { storage } from "@/src/utils/storage";

export const TOKEN_KEY = "artis_auth_token";

const BASE = (process.env.EXPO_PUBLIC_BACKEND_URL || "").replace(/\/$/, "");
export const API_BASE = `${BASE}/api`;
export const BACKEND_BASE = BASE;

// Public (no-login) API — always attaches public_base so image URLs resolve to the public host
export async function publicApi<T = any>(
  path: string,
  params: Record<string, any> = {},
): Promise<T> {
  const qs = new URLSearchParams();
  qs.set("public_base", BASE);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  });
  const sep = path.includes("?") ? "&" : "?";
  return api<T>(`${path}${sep}${qs.toString()}`, { auth: false });
}

// ---------- Customer (shop) auth — separate token from artist/admin ----------
export const CUSTOMER_TOKEN_KEY = "ba_customer_token";

export async function getCustomerToken(): Promise<string | null> {
  const t = await storage.secureGet<string>(CUSTOMER_TOKEN_KEY, "");
  return t && t.length > 0 ? (t as string) : null;
}
export async function setCustomerToken(t: string): Promise<void> {
  await storage.secureSet(CUSTOMER_TOKEN_KEY, t);
}
export async function clearCustomerToken(): Promise<void> {
  await storage.secureRemove(CUSTOMER_TOKEN_KEY);
}

// Customer-authenticated API call. Attaches customer token + public_base (for image URLs).
export async function capi<T = any>(
  path: string,
  opts: RequestInit & { params?: Record<string, any> } = {},
): Promise<T> {
  const t = await getCustomerToken();
  const qs = new URLSearchParams();
  qs.set("public_base", BASE);
  Object.entries(opts.params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  });
  const sep = path.includes("?") ? "&" : "?";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.headers as any),
    ...(t ? { Authorization: `Bearer ${t}` } : {}),
  };
  return api<T>(`${path}${sep}${qs.toString()}`, { ...opts, headers, auth: false });
}

export async function getToken(): Promise<string | null> {
  const t = await storage.secureGet<string>(TOKEN_KEY, "");
  return t && t.length > 0 ? (t as string) : null;
}

export async function setToken(t: string): Promise<void> {
  await storage.secureSet(TOKEN_KEY, t);
}

export async function clearToken(): Promise<void> {
  await storage.secureRemove(TOKEN_KEY);
}

async function authHeaders(): Promise<Record<string, string>> {
  const t = await getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

export async function api<T = any>(
  path: string,
  opts: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const url = `${API_BASE}${path}`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.headers as any),
  };
  if (opts.auth !== false) {
    Object.assign(headers, await authHeaders());
  }
  const res = await fetch(url, { ...opts, headers });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const detail =
      (data && (data.detail || data.message)) || `Request failed (${res.status})`;
    throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  return data as T;
}

// Multipart upload — returns { path, size }
export async function uploadImage(uri: string, filename: string, mime: string) {
  const form = new FormData();
  // Native shape: { uri, name, type }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (form as any).append("file", { uri, name: filename, type: mime });
  const t = await getToken();
  const res = await fetch(`${API_BASE}/upload`, {
    method: "POST",
    headers: t ? { Authorization: `Bearer ${t}` } : {},
    body: form as any,
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Upload failed: ${txt}`);
  }
  return (await res.json()) as { path: string; size: number };
}

// Return an authenticated URL for viewing a file (uses token in query)
export async function fileUrl(path: string): Promise<string | null> {
  if (!path) return null;
  const t = await getToken();
  if (!t) return null;
  return `${API_BASE}/files/${path}?token=${encodeURIComponent(t)}`;
}
