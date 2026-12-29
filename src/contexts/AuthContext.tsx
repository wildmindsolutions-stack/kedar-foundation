'use client';

import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
} from 'react';
import { apiFetch } from '@/lib/api';
import type { FoundationCustomer, OtpRequestResponse, OtpVerifyResponse } from '@/lib/types';

const TOKEN_KEY = 'kedar-foundation-token';

/** True when this browser holds a login, even while it is still being checked on page load */
export function hasSavedLogin() {
  try {
    return Boolean(localStorage.getItem(TOKEN_KEY));
  } catch {
    return false;
  }
}
const USER_KEY = 'kedar-foundation-user';

export interface VerifyOtpData {
  phone: string;
  otp: string;
  /** Sent only for a new mobile number */
  name?: string;
  city?: string;
}

interface AuthContextValue {
  user: FoundationCustomer | null;
  token: string | null;
  isLoading: boolean;
  /** Step 1: text a one-time code to the mobile number. */
  requestOtp: (phone: string) => Promise<OtpRequestResponse>;
  /** Step 2: sign in with the code. `needsProfile` means a new number: ask for name and city, then call again. */
  verifyOtp: (data: VerifyOtpData) => Promise<{
    needsProfile: boolean;
    /** The signed-in customer, absent while a new number still has to give its name */
    user: FoundationCustomer | null;
    isNewCustomer: boolean;
  }>;
  logout: () => void;
  placeOrder: (
    items: { productId: string; qty: number; rate: number }[],
    /** One of the customer's saved delivery addresses */
    addressId: string,
    notes?: string,
  ) => Promise<{ id: string; awaitingStock?: boolean }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<FoundationCustomer | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const persistAuth = useCallback((data: { accessToken: string; user: FoundationCustomer }) => {
    localStorage.setItem(TOKEN_KEY, data.accessToken);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    setToken(data.accessToken);
    setUser(data.user);
  }, []);

  useEffect(() => {
    async function restore() {
      try {
        const savedToken = localStorage.getItem(TOKEN_KEY);
        if (!savedToken) return;

        const savedUser = localStorage.getItem(USER_KEY);
        if (savedUser) {
          setToken(savedToken);
          setUser(JSON.parse(savedUser) as FoundationCustomer);
        }

        const profile = await apiFetch<FoundationCustomer>('/store/auth/me', { token: savedToken });
        setUser(profile);
        localStorage.setItem(USER_KEY, JSON.stringify(profile));
      } catch {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        setToken(null);
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    }
    restore();
  }, []);

  const requestOtp = useCallback((phone: string) => (
    apiFetch<OtpRequestResponse>('/store/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone }),
      timeoutMs: 30000,
    })
  ), []);

  const verifyOtp = useCallback(async (data: VerifyOtpData) => {
    const res = await apiFetch<OtpVerifyResponse>('/store/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify(data),
      timeoutMs: 30000,
    });
    if (res.needsProfile || !res.accessToken || !res.user) {
      return { needsProfile: true, user: null, isNewCustomer: true };
    }
    persistAuth({ accessToken: res.accessToken, user: res.user });
    return { needsProfile: false, user: res.user, isNewCustomer: Boolean(res.isNewCustomer) };
  }, [persistAuth]);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const placeOrder = useCallback(async (
    items: { productId: string; qty: number; rate: number }[],
    addressId: string,
    notes?: string,
  ) => {
    if (!token) throw new Error('Please log in to place an order');
    const order = await apiFetch<{ id: string; awaitingStock?: boolean }>('/store/orders', {
      method: 'POST',
      token,
      body: JSON.stringify({ items, addressId, ...(notes ? { notes } : {}) }),
      timeoutMs: 30000,
    });
    return order;
  }, [token]);

  const value = useMemo(
    () => ({
      user, token, isLoading, requestOtp, verifyOtp, logout, placeOrder,
    }),
    [user, token, isLoading, requestOtp, verifyOtp, logout, placeOrder],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
