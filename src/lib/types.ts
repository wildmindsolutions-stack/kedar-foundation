import type { PrebookProduct } from './prebook';

export interface StoreProduct {
  id: string;
  slug: string;
  name: string;
  category: string;
  unit: string;
  unitName: string;
  price: number;
  hsnCode: string;
  gstRate: number;
  imageUrl: string | null;
  inStock: boolean;
  stock: number;
}

export interface CartItem {
  product: StoreProduct;
  quantity: number;
}

/** A pre-order line in the cart: booked now, paid in cash on delivery */
export interface PrebookCartItem {
  product: PrebookProduct;
  quantity: number;
}

export interface FoundationCustomer {
  id: string;
  customerId: string;
  name: string;
  /** Only present on accounts created before mobile-OTP login */
  email?: string | null;
  phone: string | null;
  city: string | null;
  state: string;
  type: 'foundation';
}

export interface OtpRequestResponse {
  otpSent: boolean;
  /** True when a code sent a moment ago is still valid and no new SMS went out */
  alreadySent?: boolean;
  expiresAt: string;
  resendInSec: number;
  phoneHint: string;
  /** Returned only by a local development API, never by the live one */
  devCode?: string;
}

/** A mobile number we have not seen before must give a name before it is signed in. */
export interface OtpVerifyResponse {
  needsProfile?: boolean;
  accessToken?: string;
  user?: FoundationCustomer;
  isNewCustomer?: boolean;
  linkedExistingCustomer?: boolean;
}

export interface PlacedOrder {
  id: string;
  status: string;
  customer: { name: string };
}
