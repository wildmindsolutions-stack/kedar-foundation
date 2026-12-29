'use client';

import { useCallback, useEffect, useState } from 'react';
import { Briefcase, Home, Loader2, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  ADDRESS_LABELS,
  addressStreetLine,
  createAddress,
  deleteAddress,
  fetchAddresses,
  updateAddress,
  validateAddress,
  type AddressErrors,
  type AddressInput,
  type AddressLabel,
  type SavedAddress,
} from '@/lib/address';
import { INDIAN_STATES } from '@/lib/prebook';
import type { FoundationCustomer } from '@/lib/types';
import { cn } from '@/lib/utils';

const FIELD =
  'w-full rounded-xl border border-kedar-navy/15 bg-kedar-cream/50 px-3 py-2.5 text-sm outline-none focus:border-kedar-gold';
const FIELD_LABEL = 'mb-1 block text-sm font-medium text-kedar-navy';
const REQUIRED = <span className="text-kedar-gold-dark">*</span>;

const LABEL_ICON: Record<string, typeof Home> = { Home, Work: Briefcase, Other: MapPin };

interface Props {
  token: string;
  user: FoundationCustomer;
  /** The address the order will go to */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** True while the form is open, so the caller can hold "Place Order" until it is saved */
  onEditingChange: (editing: boolean) => void;
  /** The chosen address itself, for callers that need its details (pre-book checks the pincode) */
  onSelectedAddress?: (address: SavedAddress | null) => void;
}

/** What the form starts with: the customer's own name and number, so only the address is typed. */
function blankAddress(user: FoundationCustomer, isFirst: boolean): AddressInput {
  return {
    label: 'Home',
    name: user.name,
    phone: user.phone ?? '',
    line1: '',
    line2: '',
    landmark: '',
    city: user.city ?? '',
    state: user.state || 'Gujarat',
    pincode: '',
    isDefault: isFirst,
  };
}

/** Checkout step: pick one of the saved delivery addresses, or add / edit one. */
export function DeliveryAddressStep({ token, user, selectedId, onSelect, onEditingChange, onSelectedAddress }: Props) {
  const [addresses, setAddresses] = useState<SavedAddress[] | null>(null);
  const [loadError, setLoadError] = useState('');
  /** The open form; `id` is set when editing a saved address */
  const [form, setForm] = useState<{ id?: string; values: AddressInput } | null>(null);
  const [errors, setErrors] = useState<AddressErrors>({});
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const openForm = useCallback(
    (next: { id?: string; values: AddressInput } | null) => {
      setForm(next);
      setErrors({});
      setSaveError('');
      onEditingChange(next !== null);
    },
    [onEditingChange],
  );

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const list = await fetchAddresses(token);
      setAddresses(list);
      return list;
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load your addresses.');
      return null;
    }
  }, [token]);

  // First visit: choose the default address, or open the form when nothing is saved yet
  useEffect(() => {
    let cancelled = false;
    void load().then((list) => {
      if (cancelled || !list) return;
      if (list.length === 0) {
        openForm({ values: blankAddress(user, true) });
        onSelect(null);
      } else if (!list.some((a) => a.id === selectedId)) {
        onSelect(list[0].id);
      }
    });
    return () => {
      cancelled = true;
    };
    // Runs once per login; later changes are applied by the handlers below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Keep the caller's copy of the chosen address current, also after it is edited or deleted
  useEffect(() => {
    if (!onSelectedAddress || addresses === null) return;
    onSelectedAddress(addresses.find((a) => a.id === selectedId) ?? null);
    // The callback is not a dependency: only a change of list or choice is news
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addresses, selectedId]);

  const setField = (field: keyof AddressInput) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    let value: string = e.target.value;
    if (field === 'pincode') value = value.replace(/\D/g, '').slice(0, 6);
    if (field === 'phone') value = value.replace(/\D/g, '').slice(0, 10);
    setForm((f) => (f ? { ...f, values: { ...f.values, [field]: value } } : f));
    setErrors((errs) => ({ ...errs, [field]: undefined }));
  };

  async function handleSave() {
    if (!form || saving) return;
    const found = validateAddress(form.values);
    setErrors(found);
    if (Object.keys(found).length) return;

    setSaving(true);
    setSaveError('');
    try {
      const saved = form.id
        ? await updateAddress(token, form.id, form.values)
        : await createAddress(token, form.values);
      await load();
      onSelect(saved.id);
      openForm(null);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save the address.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(address: SavedAddress) {
    if (!window.confirm(`Delete the ${address.label.toLowerCase()} address at ${address.line1}?`)) return;
    setDeletingId(address.id);
    setLoadError('');
    try {
      await deleteAddress(token, address.id);
      const list = await load();
      if (!list) return;
      if (list.length === 0) {
        onSelect(null);
        openForm({ values: blankAddress(user, true) });
      } else if (address.id === selectedId) {
        onSelect(list[0].id);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not delete the address.');
    } finally {
      setDeletingId(null);
    }
  }

  function startEdit(address: SavedAddress) {
    openForm({
      id: address.id,
      values: {
        label: (ADDRESS_LABELS as readonly string[]).includes(address.label) ? (address.label as AddressLabel) : 'Other',
        name: address.name,
        phone: address.phone,
        line1: address.line1,
        line2: address.line2,
        landmark: address.landmark ?? '',
        city: address.city,
        state: address.state,
        pincode: address.pincode,
        isDefault: address.isDefault,
      },
    });
  }

  if (addresses === null && !loadError) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-sm text-kedar-navy/60">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading your addresses…
      </div>
    );
  }

  if (addresses === null) {
    return (
      <div className="rounded-lg bg-red-50 px-3 py-3 text-sm text-red-600">
        {loadError}
        <button type="button" onClick={() => void load()} className="mt-2 block font-medium underline">
          Try again
        </button>
      </div>
    );
  }

  const fieldError = (field: keyof AddressInput) =>
    errors[field] ? <p className="mt-1 text-xs text-red-600">{errors[field]}</p> : null;

  if (form) {
    const v = form.values;
    const editingDefault = Boolean(form.id && addresses.find((a) => a.id === form.id)?.isDefault);
    return (
      // Not a <form>: on the pre-book page this sits inside that page's form, and forms cannot nest
      <div
        role="group"
        aria-label="Delivery address"
        className="space-y-4"
        onKeyDown={(e) => {
          // Enter in a field saves the address instead of submitting a surrounding form
          if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement) || e.target.type === 'checkbox') return;
          e.preventDefault();
          void handleSave();
        }}
      >
        <p className="font-medium text-kedar-navy">{form.id ? 'Edit address' : addresses.length ? 'Add another address' : 'Add your delivery address'}</p>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="addr-name" className={FIELD_LABEL}>Receiver&apos;s name {REQUIRED}</label>
            <input id="addr-name" autoComplete="name" className={FIELD} value={v.name} onChange={setField('name')} />
            {fieldError('name')}
          </div>
          <div>
            <label htmlFor="addr-phone" className={FIELD_LABEL}>Mobile for delivery {REQUIRED}</label>
            <input
              id="addr-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="10 digits"
              className={FIELD}
              value={v.phone}
              onChange={setField('phone')}
            />
            {fieldError('phone')}
          </div>
        </div>

        <div>
          <label htmlFor="addr-line1" className={FIELD_LABEL}>House / Flat no., Building / Society {REQUIRED}</label>
          <input
            id="addr-line1"
            autoComplete="address-line1"
            placeholder="e.g. B-204, Shivalik Residency"
            className={FIELD}
            value={v.line1}
            onChange={setField('line1')}
          />
          {fieldError('line1')}
        </div>

        <div>
          <label htmlFor="addr-line2" className={FIELD_LABEL}>Street, Area or Village {REQUIRED}</label>
          <input
            id="addr-line2"
            autoComplete="address-line2"
            placeholder="e.g. Sector 21, Station Road"
            className={FIELD}
            value={v.line2}
            onChange={setField('line2')}
          />
          {fieldError('line2')}
        </div>

        <div>
          <label htmlFor="addr-landmark" className={FIELD_LABEL}>
            Landmark <span className="font-normal text-kedar-navy/45">(optional)</span>
          </label>
          <input
            id="addr-landmark"
            placeholder="e.g. Near the bus stand"
            className={FIELD}
            value={v.landmark}
            onChange={setField('landmark')}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="addr-pincode" className={FIELD_LABEL}>Pincode {REQUIRED}</label>
            <input
              id="addr-pincode"
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="6 digits"
              className={FIELD}
              value={v.pincode}
              onChange={setField('pincode')}
            />
            {fieldError('pincode')}
          </div>
          <div>
            <label htmlFor="addr-city" className={FIELD_LABEL}>City {REQUIRED}</label>
            <input id="addr-city" autoComplete="address-level2" className={FIELD} value={v.city} onChange={setField('city')} />
            {fieldError('city')}
          </div>
        </div>

        <div>
          <label htmlFor="addr-state" className={FIELD_LABEL}>State {REQUIRED}</label>
          <select id="addr-state" autoComplete="address-level1" className={FIELD} value={v.state} onChange={setField('state')}>
            {INDIAN_STATES.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
          {fieldError('state')}
        </div>

        <fieldset>
          <legend className={FIELD_LABEL}>Save this address as</legend>
          <div className="flex gap-2">
            {ADDRESS_LABELS.map((label) => {
              const Icon = LABEL_ICON[label];
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={v.label === label}
                  onClick={() => setForm((f) => (f ? { ...f, values: { ...f.values, label } } : f))}
                  className={cn(
                    'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                    v.label === label
                      ? 'border-kedar-navy bg-kedar-navy text-white'
                      : 'border-kedar-navy/15 text-kedar-navy/70 hover:border-kedar-navy/40',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
            })}
          </div>
        </fieldset>

        {addresses.length > 0 && !editingDefault && (
          <label className="flex items-center gap-2 text-sm text-kedar-navy/80">
            <input
              type="checkbox"
              className="h-4 w-4 accent-kedar-gold"
              checked={v.isDefault}
              onChange={(e) => setForm((f) => (f ? { ...f, values: { ...f.values, isDefault: e.target.checked } } : f))}
            />
            Make this my default address
          </label>
        )}

        {saveError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{saveError}</p>}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="btn-primary flex flex-1 items-center justify-center gap-2"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? 'Saving…' : 'Save Address'}
          </button>
          {addresses.length > 0 && (
            <button
              type="button"
              onClick={() => openForm(null)}
              disabled={saving}
              className="rounded-full border border-kedar-navy/20 px-5 text-sm font-medium text-kedar-navy/70 hover:border-kedar-navy/40"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="font-medium text-kedar-navy">Deliver to</p>
      {loadError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{loadError}</p>}

      <ul className="space-y-3" role="radiogroup" aria-label="Saved delivery addresses">
        {addresses.map((address) => {
          const selected = address.id === selectedId;
          const Icon = LABEL_ICON[address.label] ?? MapPin;
          return (
            <li
              key={address.id}
              className={cn(
                'rounded-xl border p-3 transition',
                selected ? 'border-kedar-gold bg-kedar-gold/10' : 'border-kedar-navy/10',
              )}
            >
              <label className="flex cursor-pointer gap-3">
                <input
                  type="radio"
                  name="delivery-address"
                  className="mt-1 h-4 w-4 shrink-0 accent-kedar-gold"
                  checked={selected}
                  onChange={() => onSelect(address.id)}
                />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-1 rounded-full bg-kedar-navy/10 px-2 py-0.5 text-[11px] font-medium text-kedar-navy">
                      <Icon className="h-3 w-3" />
                      {address.label}
                    </span>
                    {address.isDefault && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">Default</span>
                    )}
                  </span>
                  <span className="mt-1.5 block font-medium text-kedar-navy">
                    {address.name} <span className="font-normal text-kedar-navy/60">· +91 {address.phone}</span>
                  </span>
                  <span className="mt-0.5 block text-kedar-navy/75">{addressStreetLine(address)}</span>
                  <span className="block text-kedar-navy/75">
                    {address.city}, {address.state} – {address.pincode}
                  </span>
                </span>
              </label>
              <div className="mt-2 flex justify-end gap-4 text-xs">
                <button
                  type="button"
                  onClick={() => startEdit(address)}
                  className="flex items-center gap-1 font-medium text-kedar-gold-dark hover:underline"
                  aria-label={`Edit ${address.label} address at ${address.line1}`}
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(address)}
                  disabled={deletingId === address.id}
                  className="flex items-center gap-1 font-medium text-red-600 hover:underline disabled:opacity-50"
                  aria-label={`Delete ${address.label} address at ${address.line1}`}
                >
                  <Trash2 className="h-3 w-3" /> {deletingId === address.id ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={() => openForm({ values: blankAddress(user, false) })}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-kedar-navy/25 py-3 text-sm font-medium text-kedar-navy/80 hover:border-kedar-gold hover:text-kedar-navy"
      >
        <Plus className="h-4 w-4" /> Add another address
      </button>
    </div>
  );
}
