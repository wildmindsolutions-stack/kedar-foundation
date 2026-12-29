'use client';

import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { hasSavedLogin, useAuth } from '@/contexts/AuthContext';
import type { PrebookProduct, PrebookReceipt } from '@/lib/prebook';
import type { CartItem, PrebookCartItem, StoreProduct } from '@/lib/types';

const CART_KEY = 'kedar-foundation-cart';
const PREBOOK_CART_KEY = 'kedar-foundation-prebook-cart';
/** What a visitor tried to add before logging in; it goes into the cart once they are in */
const PENDING_ADD_KEY = 'kedar-foundation-pending-add';
const PENDING_ADD_MAX_AGE_MS = 30 * 60 * 1000;
const MAX_PREBOOK_QTY = 999;

type PendingAdd =
  | { kind: 'product'; product: StoreProduct; quantity: number; at: number }
  | { kind: 'prebook'; product: PrebookProduct; quantity: number; at: number };

export interface AddResult {
  ok: boolean;
  message?: string;
  /** The visitor was sent to log in; the item is added by itself afterwards */
  needsLogin?: boolean;
}

interface CartContextValue {
  /** Ready-stock products, ordered through the sales team */
  items: CartItem[];
  /** Pre-order products, paid in cash on delivery */
  prebookItems: PrebookCartItem[];
  /** Units of both kinds together, for the cart badge */
  itemCount: number;
  productCount: number;
  prebookCount: number;
  total: number;
  prebookTotal: number;
  addItem: (product: StoreProduct, quantity?: number) => AddResult;
  removeItem: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => { ok: boolean; message?: string };
  /** Sets how many packs of a pre-order product are in the cart; 0 takes it out */
  setPrebookQuantity: (product: PrebookProduct, quantity: number) => AddResult;
  removePrebookItem: (productId: string) => void;
  /** Brings names and prices of pre-order lines up to date with the live price list */
  refreshPrebookProducts: (products: PrebookProduct[]) => void;
  clearProducts: () => void;
  clearPrebook: () => void;
  clearCart: () => void;
  isOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  getStockShortfall: (productId: string) => number;
  hasStockShortfall: boolean;
  /** Receipt of the pre-order just placed, shown on the pre-book page */
  lastPrebookReceipt: PrebookReceipt | null;
  setLastPrebookReceipt: (receipt: PrebookReceipt | null) => void;
}

const CartContext = createContext<CartContextValue | null>(null);

function loadList<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function clampPrebookQty(quantity: number) {
  return Math.max(0, Math.min(MAX_PREBOOK_QTY, Math.floor(Number(quantity) || 0)));
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isLoading: authLoading } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  const [prebookItems, setPrebookItems] = useState<PrebookCartItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [lastPrebookReceipt, setLastPrebookReceipt] = useState<PrebookReceipt | null>(null);

  useEffect(() => {
    setItems(loadList<CartItem>(CART_KEY));
    setPrebookItems(loadList<PrebookCartItem>(PREBOOK_CART_KEY));
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) localStorage.setItem(CART_KEY, JSON.stringify(items));
  }, [items, hydrated]);

  useEffect(() => {
    if (hydrated) localStorage.setItem(PREBOOK_CART_KEY, JSON.stringify(prebookItems));
  }, [prebookItems, hydrated]);

  // The printable receipt belongs to the pre-book page; leaving that page puts it away
  useEffect(() => {
    if (pathname !== '/prebook') setLastPrebookReceipt(null);
  }, [pathname]);

  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);

  /** Only a logged-in customer can put things in the cart */
  const isLoggedIn = useCallback(
    () => Boolean(user) || (authLoading && hasSavedLogin()),
    [user, authLoading],
  );

  /** Remembers the item and sends the visitor to log in or sign up, then back to this page */
  const askLogin = useCallback(
    (pending: PendingAdd) => {
      try {
        sessionStorage.setItem(PENDING_ADD_KEY, JSON.stringify(pending));
      } catch {
        // without storage the visitor simply adds the item again after logging in
      }
      setIsOpen(false);
      router.push(`/login?from=cart&next=${encodeURIComponent(pathname || '/')}`);
    },
    [router, pathname],
  );

  const putProduct = useCallback((product: StoreProduct, quantity: number) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + quantity, product } : i,
        );
      }
      return [...prev, { product, quantity }];
    });
  }, []);

  const putPrebook = useCallback((product: PrebookProduct, quantity: number) => {
    const qty = clampPrebookQty(quantity);
    setPrebookItems((prev) => {
      if (qty === 0) return prev.filter((i) => i.product.id !== product.id);
      if (prev.some((i) => i.product.id === product.id)) {
        return prev.map((i) => (i.product.id === product.id ? { product, quantity: qty } : i));
      }
      return [...prev, { product, quantity: qty }];
    });
  }, []);

  // The item chosen before logging in goes into the cart as soon as the customer is in.
  // The login page then brings them back with the cart open.
  useEffect(() => {
    if (!hydrated || !user) return;
    let pending: PendingAdd | null = null;
    try {
      const raw = sessionStorage.getItem(PENDING_ADD_KEY);
      if (!raw) return;
      sessionStorage.removeItem(PENDING_ADD_KEY);
      pending = JSON.parse(raw) as PendingAdd;
    } catch {
      return;
    }
    if (!pending?.product?.id || Date.now() - (pending.at || 0) > PENDING_ADD_MAX_AGE_MS) return;
    if (pending.kind === 'prebook') {
      putPrebook(pending.product, pending.quantity || 1);
    } else {
      putProduct(pending.product, Math.max(1, Math.floor(pending.quantity || 1)));
    }
  }, [hydrated, user, putProduct, putPrebook]);

  const getStockShortfall = useCallback(
    (productId: string) => {
      const item = items.find((i) => i.product.id === productId);
      if (!item) return 0;
      return Math.max(0, item.quantity - Math.floor(item.product.stock));
    },
    [items],
  );

  const hasStockShortfall = useMemo(
    () => items.some((i) => i.quantity > Math.floor(i.product.stock)),
    [items],
  );

  const addItem = useCallback(
    (product: StoreProduct, quantity = 1): AddResult => {
      if (!product.inStock || product.stock < 1) {
        return { ok: false, message: `${product.name} is out of stock.` };
      }
      if (!isLoggedIn()) {
        askLogin({ kind: 'product', product, quantity, at: Date.now() });
        return { ok: false, needsLogin: true };
      }

      const inCart = items.find((i) => i.product.id === product.id)?.quantity ?? 0;
      const message =
        inCart + quantity > Math.floor(product.stock)
          ? `Only ${Math.floor(product.stock)} ${product.unit} in stock. Extra units will require production before confirmation.`
          : undefined;
      putProduct(product, quantity);
      setIsOpen(true);
      return { ok: true, message };
    },
    [items, isLoggedIn, askLogin, putProduct],
  );

  const removeItem = useCallback((productId: string) => {
    setItems((prev) => prev.filter((i) => i.product.id !== productId));
  }, []);

  const updateQuantity = useCallback(
    (productId: string, quantity: number) => {
      if (quantity < 1) {
        setItems((prev) => prev.filter((i) => i.product.id !== productId));
        return { ok: true };
      }
      const item = items.find((i) => i.product.id === productId);
      if (!item) return { ok: true };
      const message =
        quantity > Math.floor(item.product.stock)
          ? `Only ${Math.floor(item.product.stock)} ${item.product.unit} in stock. Extra units need production.`
          : undefined;
      setItems((prev) => prev.map((i) => (i.product.id === productId ? { ...i, quantity } : i)));
      return { ok: true, message };
    },
    [items],
  );

  const setPrebookQuantity = useCallback(
    (product: PrebookProduct, quantity: number): AddResult => {
      const qty = clampPrebookQty(quantity);
      const alreadyInCart = prebookItems.some((i) => i.product.id === product.id);
      if (qty > 0 && !alreadyInCart) {
        if (product.inStock === false) {
          return { ok: false, message: `${product.name} is out of stock.` };
        }
        if (!isLoggedIn()) {
          askLogin({ kind: 'prebook', product, quantity: qty, at: Date.now() });
          return { ok: false, needsLogin: true };
        }
      }
      putPrebook(product, qty);
      // A newly added product opens the cart, the same as on the products page
      if (qty > 0 && !alreadyInCart) setIsOpen(true);
      return { ok: true };
    },
    [prebookItems, isLoggedIn, askLogin, putPrebook],
  );

  const removePrebookItem = useCallback((productId: string) => {
    setPrebookItems((prev) => prev.filter((i) => i.product.id !== productId));
  }, []);

  const refreshPrebookProducts = useCallback((products: PrebookProduct[]) => {
    const byId = new Map(products.map((p) => [p.id, p]));
    setPrebookItems((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        const fresh = byId.get(item.product.id);
        if (!fresh || (fresh.price === item.product.price && fresh.name === item.product.name
          && fresh.packSize === item.product.packSize && fresh.inStock === item.product.inStock)) {
          return item;
        }
        changed = true;
        return { ...item, product: fresh };
      });
      return changed ? next : prev;
    });
  }, []);

  const clearProducts = useCallback(() => setItems([]), []);
  const clearPrebook = useCallback(() => setPrebookItems([]), []);
  const clearCart = useCallback(() => {
    setItems([]);
    setPrebookItems([]);
  }, []);

  const productCount = useMemo(() => items.reduce((sum, i) => sum + i.quantity, 0), [items]);
  const prebookCount = useMemo(
    () => prebookItems.reduce((sum, i) => sum + i.quantity, 0),
    [prebookItems],
  );
  const total = useMemo(
    () => items.reduce((sum, i) => sum + i.product.price * i.quantity, 0),
    [items],
  );
  const prebookTotal = useMemo(
    () => prebookItems.reduce((sum, i) => sum + i.product.price * i.quantity, 0),
    [prebookItems],
  );

  const value = useMemo(
    () => ({
      items,
      prebookItems,
      itemCount: productCount + prebookCount,
      productCount,
      prebookCount,
      total,
      prebookTotal,
      addItem,
      removeItem,
      updateQuantity,
      setPrebookQuantity,
      removePrebookItem,
      refreshPrebookProducts,
      clearProducts,
      clearPrebook,
      clearCart,
      getStockShortfall,
      hasStockShortfall,
      isOpen,
      openCart,
      closeCart,
      lastPrebookReceipt,
      setLastPrebookReceipt,
    }),
    [
      items, prebookItems, productCount, prebookCount, total, prebookTotal,
      addItem, removeItem, updateQuantity, setPrebookQuantity, removePrebookItem,
      refreshPrebookProducts, clearProducts, clearPrebook, clearCart,
      getStockShortfall, hasStockShortfall, isOpen, openCart, closeCart, lastPrebookReceipt,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
