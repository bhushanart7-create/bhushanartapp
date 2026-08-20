import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { storage } from "@/src/utils/storage";
import { api, capi, setCustomerToken, clearCustomerToken, getCustomerToken } from "@/src/api";

const CART_KEY = "ba_cart_v1";
const WISH_KEY = "ba_wishlist_local_v1";

export type CartItem = {
  painting_id: string;
  title: string;
  artist_name: string;
  image: string;
  customer_price: number;
  quantity: number;
};

type Customer = { user_id: string; full_name: string; email: string; mobile?: string } | null;

type ShopCtx = {
  ready: boolean;
  customer: Customer;
  login: (email: string, password: string) => Promise<void>;
  register: (full_name: string, email: string, password: string, mobile?: string) => Promise<void>;
  logout: () => Promise<void>;
  cart: CartItem[];
  addToCart: (item: Omit<CartItem, "quantity">, qty?: number) => void;
  removeFromCart: (id: string) => void;
  setQty: (id: string, qty: number) => void;
  clearCart: () => void;
  cartCount: number;
  cartTotal: number;
  wishIds: string[];
  isWishlisted: (id: string) => boolean;
  toggleWishlist: (painting_id: string) => Promise<boolean>; // returns true if now wishlisted, throws {needLogin} if guest
  refreshWishlist: () => Promise<void>;
};

const Ctx = createContext<ShopCtx>(null as any);
export const useShop = () => useContext(Ctx);

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [customer, setCustomer] = useState<Customer>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [wishIds, setWishIds] = useState<string[]>([]);

  // Bootstrap
  useEffect(() => {
    (async () => {
      const rawCart = await storage.getItem<string>(CART_KEY, "");
      if (rawCart) { try { setCart(JSON.parse(rawCart as string)); } catch {} }
      const rawWish = await storage.getItem<string>(WISH_KEY, "");
      if (rawWish) { try { setWishIds(JSON.parse(rawWish as string)); } catch {} }
      const t = await getCustomerToken();
      if (t) {
        try {
          const me = await capi<Customer>("/customer/me");
          setCustomer(me);
          await syncWishlist();
        } catch { await clearCustomerToken(); }
      }
      setReady(true);
    })();
  }, []);

  const persistCart = useCallback((next: CartItem[]) => {
    setCart(next);
    storage.setItem(CART_KEY, JSON.stringify(next));
  }, []);
  const persistWishLocal = useCallback((next: string[]) => {
    setWishIds(next);
    storage.setItem(WISH_KEY, JSON.stringify(next));
  }, []);

  const syncWishlist = useCallback(async () => {
    try {
      const list = await capi<any[]>("/customer/wishlist");
      setWishIds(list.map((p) => p.painting_id));
    } catch {}
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api<any>("/customer/login", { method: "POST", body: JSON.stringify({ email, password }), auth: false });
    await setCustomerToken(res.token);
    setCustomer(res.user);
    await syncWishlist();
  }, [syncWishlist]);

  const register = useCallback(async (full_name: string, email: string, password: string, mobile?: string) => {
    const res = await api<any>("/customer/register", { method: "POST", body: JSON.stringify({ full_name, email, password, mobile }), auth: false });
    await setCustomerToken(res.token);
    setCustomer(res.user);
  }, []);

  const logout = useCallback(async () => {
    await clearCustomerToken();
    setCustomer(null);
    persistWishLocal([]);
  }, [persistWishLocal]);

  const addToCart = useCallback((item: Omit<CartItem, "quantity">, qty = 1) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.painting_id === item.painting_id);
      const next = existing
        ? prev.map((c) => c.painting_id === item.painting_id ? { ...c, quantity: c.quantity + qty } : c)
        : [...prev, { ...item, quantity: qty }];
      storage.setItem(CART_KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  const removeFromCart = useCallback((id: string) => { setCart((prev) => { const n = prev.filter((c) => c.painting_id !== id); storage.setItem(CART_KEY, JSON.stringify(n)); return n; }); }, []);
  const setQty = useCallback((id: string, qty: number) => { setCart((prev) => { const n = prev.map((c) => c.painting_id === id ? { ...c, quantity: Math.max(1, qty) } : c); storage.setItem(CART_KEY, JSON.stringify(n)); return n; }); }, []);
  const clearCart = useCallback(() => persistCart([]), [persistCart]);

  const isWishlisted = useCallback((id: string) => wishIds.includes(id), [wishIds]);

  const toggleWishlist = useCallback(async (painting_id: string) => {
    if (!customer) { const e: any = new Error("Login required"); e.needLogin = true; throw e; }
    const has = wishIds.includes(painting_id);
    if (has) {
      setWishIds((p) => p.filter((x) => x !== painting_id));
      await capi(`/customer/wishlist/${painting_id}`, { method: "DELETE" });
      return false;
    }
    setWishIds((p) => [...p, painting_id]);
    await capi(`/customer/wishlist/${painting_id}`, { method: "POST" });
    return true;
  }, [customer, wishIds]);

  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);
  const cartTotal = cart.reduce((s, c) => s + c.customer_price * c.quantity, 0);

  return (
    <Ctx.Provider value={{
      ready, customer, login, register, logout,
      cart, addToCart, removeFromCart, setQty, clearCart, cartCount, cartTotal,
      wishIds, isWishlisted, toggleWishlist, refreshWishlist: syncWishlist,
    }}>
      {children}
    </Ctx.Provider>
  );
}
