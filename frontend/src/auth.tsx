import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api, clearToken, getToken, setToken } from "./api";

export type User = {
  user_id: string;
  full_name: string;
  email: string;
  mobile?: string;
  role: "artist" | "admin";
  payment_status?: "pending" | "paid" | "failed";
  is_active?: boolean;
  bio?: string;
  pickup_address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  profile_photo_path?: string | null;
  payment_id?: string;
  amount_paid?: number;
};

type AuthState = {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string, admin?: boolean) => Promise<User>;
  register: (payload: any) => Promise<User>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const t = await getToken();
    if (!t) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api<User>("/auth/me");
      setUser(me);
    } catch {
      await clearToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const signIn = async (email: string, password: string, admin = false) => {
    const path = admin ? "/auth/admin/login" : "/auth/login";
    const res = await api<{ token: string; user: User }>(path, {
      method: "POST",
      body: JSON.stringify({ email, password }),
      auth: false,
    });
    await setToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const register = async (payload: any) => {
    const res = await api<{ token: string; user: User }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
      auth: false,
    });
    await setToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const signOut = async () => {
    await clearToken();
    setUser(null);
  };

  return (
    <Ctx.Provider value={{ user, loading, signIn, register, signOut, refresh }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
