import { apiFetch } from '@/lib/api';

export const ADDRESS_LABELS = ['Home', 'Work', 'Other'] as const;
export type AddressLabel = (typeof ADDRESS_LABELS)[number];

/** Everything the delivery person needs, as the customer types it. */
export interface AddressInput {
  label: AddressLabel;
  /** Who receives the delivery */
  name: string;
  /** Number the delivery person calls */
  phone: string;
  /** House / flat no. and building or society */
  line1: string;
  /** Street, area or village */
  line2: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

/** An address saved to the customer's account. */
export interface SavedAddress extends Omit<AddressInput, 'landmark' | 'label'> {
  id: string;
  label: string;
  landmark: string | null;
}

export type AddressErrors = Partial<Record<keyof AddressInput, string>>;

export function validateAddress(a: AddressInput): AddressErrors {
  const e: AddressErrors = {};
  if (a.name.trim().length < 2) e.name = "Please enter the receiver's full name.";
  if (!/^[6-9]\d{9}$/.test(a.phone.trim())) e.phone = 'Enter a valid 10-digit mobile number.';
  if (a.line1.trim().length < 3) e.line1 = 'Please enter the house / flat number and building.';
  if (a.line2.trim().length < 3) e.line2 = 'Please enter the street, area or village.';
  if (a.city.trim().length < 2) e.city = 'Please enter your city.';
  if (a.state.trim().length < 2) e.state = 'Please select your state.';
  if (!/^[1-9]\d{5}$/.test(a.pincode.trim())) e.pincode = 'Enter a valid 6-digit pincode.';
  return e;
}

/** Street part as one line: "B-204, Shivalik Residency, Sector 21, Landmark: Near temple". */
export function addressStreetLine(a: Pick<SavedAddress, 'line1' | 'line2' | 'landmark'>) {
  return [a.line1, a.line2, a.landmark ? `Landmark: ${a.landmark}` : ''].filter(Boolean).join(', ');
}

function toBody(a: AddressInput) {
  return JSON.stringify({
    label: a.label,
    name: a.name.trim(),
    phone: a.phone.trim(),
    line1: a.line1.trim(),
    line2: a.line2.trim(),
    landmark: a.landmark.trim(),
    city: a.city.trim(),
    state: a.state,
    pincode: a.pincode.trim(),
    isDefault: a.isDefault,
  });
}

/** The customer's saved addresses, default first. */
export function fetchAddresses(token: string) {
  return apiFetch<SavedAddress[]>('/store/addresses', { token, cache: 'no-store', timeoutMs: 20000 });
}

export function createAddress(token: string, address: AddressInput) {
  return apiFetch<SavedAddress>('/store/addresses', { method: 'POST', token, body: toBody(address), timeoutMs: 20000 });
}

export function updateAddress(token: string, id: string, address: AddressInput) {
  return apiFetch<SavedAddress>(`/store/addresses/${id}`, { method: 'PATCH', token, body: toBody(address), timeoutMs: 20000 });
}

export function deleteAddress(token: string, id: string) {
  return apiFetch<{ deleted: boolean }>(`/store/addresses/${id}`, { method: 'DELETE', token, timeoutMs: 20000 });
}
