'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { AlertCircle, Banknote, CheckCircle, Loader2, MapPin, Minus, Plus, ShoppingBag, Truck, X } from 'lucide-react';
import { ProductImage } from '@/components/ProductImage';
import { PrebookReceipt } from '@/components/PrebookReceipt';
import { useAuth } from '@/contexts/AuthContext';
import { DeliveryAddressStep } from '@/components/DeliveryAddressStep';
import { addressStreetLine, type SavedAddress } from '@/lib/address';
import { formatPrice } from '@/lib/products';
import {
  checkPincode,
  prebookProductKey,
  retryPrebookProducts,
  submitPrebooking,
  type PrebookCustomer,
  type PrebookProduct,
  type PrebookReceipt as Receipt,
} from '@/lib/prebook';
import { cn } from '@/lib/utils';

function remapQtyByProductKey(
  qty: Record<string, number>,
  from: PrebookProduct[],
  to: PrebookProduct[],
): Record<string, number> {
  const byKey = new Map(from.map((p) => [prebookProductKey(p), qty[p.id] ?? 0]));
  const next: Record<string, number> = {};
  for (const p of to) {
    const n = byKey.get(prebookProductKey(p)) ?? 0;
    if (n > 0) next[p.id] = n;
  }
  return next;
}

function gstLabel(rate?: number) {
  if (typeof rate === 'number' && Number.isFinite(rate)) {
    return `${rate}% GST included`;
  }
  return 'GST included';
}

const INPUT =
  'w-full rounded-lg border border-kedar-navy/15 bg-kedar-cream px-4 py-2.5 text-sm outline-none transition focus:border-kedar-gold focus:ring-2 focus:ring-kedar-gold/20';
const LABEL = 'mb-1 block text-sm font-medium text-kedar-navy';

const EMPTY_CUSTOMER: PrebookCustomer = {
  name: '',
  phone: '',
  address: '',
  city: '',
  state: 'Gujarat',
  pincode: '',
  notes: '',
  website: '',
};

const DRAFT_KEY = 'kedar-prebook-draft';

type Errors = Partial<Record<'items' | 'address', string>>;

function QtyStepper({
  qty,
  onChange,
  name,
  disabled,
}: {
  qty: number;
  onChange: (qty: number) => void;
  name: string;
  disabled?: boolean;
}) {
  if (qty === 0) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(1)}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full border-2 border-kedar-gold px-4 py-2 text-sm font-semibold text-kedar-gold-dark transition hover:bg-kedar-gold hover:text-kedar-navy disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus className="h-4 w-4" /> Add
      </button>
    );
  }
  return (
    <div className="flex w-full items-center justify-between rounded-full bg-kedar-navy p-1 text-white">
      <button
        type="button"
        onClick={() => onChange(qty - 1)}
        className="rounded-full p-2 transition hover:bg-white/10"
        aria-label={`Decrease ${name}`}
      >
        <Minus className="h-4 w-4" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={999}
        value={qty}
        onChange={(e) => onChange(Math.max(0, Math.min(999, Math.floor(Number(e.target.value) || 0))))}
        className="w-14 bg-transparent text-center text-sm font-semibold outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        aria-label={`${name} quantity`}
      />
      <button
        type="button"
        onClick={() => onChange(Math.min(999, qty + 1))}
        className="rounded-full p-2 transition hover:bg-white/10"
        aria-label={`Increase ${name}`}
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

const CATEGORY_FILTERS = [
  { value: 'ALL', label: 'All Products' },
  { value: 'Flour', label: 'Flour & Atta' },
  { value: 'Grains', label: 'Wheat Grain' },
  { value: 'Pulses', label: 'Chana Dal' },
];

export function PrebookForm({
  products: initialProducts,
  live: initialLive,
}: {
  products: PrebookProduct[];
  live: boolean;
}) {
  const router = useRouter();
  const { user, token, isLoading: authLoading } = useAuth();
  const [pincodeCheck, setPincodeCheck] = useState<{ serviceable: boolean; area: string | null } | null>(null);
  const [products, setProducts] = useState(initialProducts);
  const [live, setLive] = useState(initialLive);
  const [connecting, setConnecting] = useState(!initialLive);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [customer, setCustomer] = useState<PrebookCustomer>(EMPTY_CUSTOMER);
  /** The saved address this booking is delivered to (same address book as the cart) */
  const [addressId, setAddressId] = useState<string | null>(null);
  const [address, setAddress] = useState<SavedAddress | null>(null);
  /** True while an address is being added or edited: it must be saved before booking */
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  /** The address book opens in a side panel, the same way the cart does */
  const [addressPanelOpen, setAddressPanelOpen] = useState(false);
  /** Changing this starts the panel's contents afresh, dropping a half-typed address */
  const [addressPanelKey, setAddressPanelKey] = useState(0);

  const closeAddressPanel = () => {
    setAddressPanelOpen(false);
    if (addressFormOpen) {
      setAddressFormOpen(false);
      setAddressPanelKey((k) => k + 1);
    }
  };
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  // The server render gives up quickly, so a slow-waking API must not leave the page stuck offline.
  useEffect(() => {
    if (initialLive) return;
    const controller = new AbortController();
    retryPrebookProducts(controller.signal).then((fresh) => {
      if (controller.signal.aborted) return;
      if (fresh) {
        setQty((prev) => remapQtyByProductKey(prev, products, fresh));
        setProducts(fresh);
        setLive(true);
      }
      setConnecting(false);
    });
    return () => controller.abort();
    // products is only used for remapping the offline draft onto live IDs once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLive]);

  // Bring back what the customer picked before being sent to log in
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(DRAFT_KEY);
      if (!saved) return;
      const draft = JSON.parse(saved);
      setCustomer((c) => ({ ...c, ...draft.customer }));
      if (draft.qtyByKey && typeof draft.qtyByKey === 'object') {
        const next: Record<string, number> = {};
        for (const p of products) {
          const n = Number(draft.qtyByKey[prebookProductKey(p)] ?? 0);
          if (n > 0) next[p.id] = n;
        }
        setQty(next);
      } else if (draft.qty) {
        setQty(remapQtyByProductKey(draft.qty, products, products));
      }
    } catch {
      // an unreadable draft just means starting fresh
    }
    // Restore once against the catalogue currently on screen (fallback or live).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setPincodeCheck(null);
    const pincode = address?.pincode ?? '';
    if (!/^[1-9]\d{5}$/.test(pincode)) return;
    const controller = new AbortController();
    checkPincode(pincode, controller.signal)
      .then(setPincodeCheck)
      .catch(() => {
        // the server still checks the pincode on submit
      });
    return () => controller.abort();
  }, [address?.pincode]);

  const selected = useMemo(
    () => products.filter((p) => (qty[p.id] ?? 0) > 0).map((p) => ({ product: p, qty: qty[p.id] })),
    [products, qty],
  );
  const total = selected.reduce((sum, s) => sum + s.product.price * s.qty, 0);
  const totalUnits = selected.reduce((sum, s) => sum + s.qty, 0);

  const filteredProducts = useMemo(() => {
    if (categoryFilter === 'ALL') return products;
    return products.filter((p) => p.category.toLowerCase() === categoryFilter.toLowerCase());
  }, [products, categoryFilter]);

  const setField = (key: 'notes' | 'website') => (e: React.ChangeEvent<HTMLInputElement>) => {
    setCustomer((c) => ({ ...c, [key]: e.target.value }));
  };

  const updateQty = (id: string, value: number) => {
    setQty((q) => ({ ...q, [id]: value }));
    if (errors.items) setErrors((prev) => ({ ...prev, items: undefined }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError('');
    if (!live) {
      setSubmitError('Online pre-booking is still connecting. Please wait a moment and try again.');
      return;
    }
    if (!token) {
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          qtyByKey: Object.fromEntries(
            selected.map(({ product, qty: q }) => [prebookProductKey(product), q]),
          ),
          customer,
        }),
      );
      router.push('/login?from=prebook');
      return;
    }
    const found: Errors = {};
    if (selected.length === 0) found.items = 'Please add at least one product.';
    if (addressFormOpen || !address) {
      found.address = 'Please save your delivery address first.';
    } else if (pincodeCheck?.serviceable === false) {
      found.address = `Sorry, we do not deliver to pincode ${address.pincode} yet. Please choose or add another address.`;
    }
    setErrors(found);
    if (Object.keys(found).length || !address) {
      document
        .getElementById(found.items ? 'prebook-products' : 'prebook-address')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Nothing saved yet: take the customer straight to the address panel
      if (!found.items && !address) setAddressPanelOpen(true);
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitPrebooking(
        {
          ...customer,
          name: address.name,
          // The booking stays on the number verified by OTP; the receiver's number is sent beside it
          phone: user?.phone ?? '',
          contactPhone: address.phone,
          address: addressStreetLine(address),
          city: address.city,
          state: address.state,
          pincode: address.pincode,
        },
        selected.map((s) => ({ productId: s.product.id, qty: s.qty })),
        token,
      );
      sessionStorage.removeItem(DRAFT_KEY);
      setReceipt(result);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not place your pre-booking. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (receipt) {
    return (
      <PrebookReceipt
        receipt={receipt}
        onNew={() => {
          setReceipt(null);
          setQty({});
          setCustomer(EMPTY_CUSTOMER);
        }}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-8 pb-24 lg:grid-cols-[1fr_380px] lg:pb-0">
      <div className="space-y-10">
        {/* Price list */}
        <section id="prebook-products" aria-labelledby="prebook-price-list">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="eyebrow">Step 1</p>
              <h2 id="prebook-price-list" className="font-serif text-2xl font-semibold text-kedar-navy">
                Choose your products
              </h2>
            </div>
            <p className="text-sm font-medium text-emerald-800">
              Prices are per pack · GST included in the shelf price
            </p>
          </div>

          {/* Category filter pills */}
          <div className="mb-6 flex flex-wrap gap-2">
            {CATEGORY_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setCategoryFilter(f.value)}
                className={cn(
                  'rounded-full px-4 py-1.5 text-xs font-semibold transition',
                  categoryFilter === f.value
                    ? 'bg-kedar-navy text-kedar-gold shadow-sm'
                    : 'border border-kedar-navy/15 bg-white text-kedar-navy/70 hover:border-kedar-gold hover:text-kedar-navy',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          {connecting && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-kedar-navy/10 bg-white p-4 text-sm text-kedar-navy/75">
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
              Connecting to our booking system. This can take up to a minute…
            </div>
          )}
          {!live && !connecting && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              Online pre-booking is temporarily unavailable. Please call us at the number below to book.
            </div>
          )}
          {errors.items && (
            <p className="mb-4 flex items-center gap-2 text-sm font-medium text-red-600">
              <AlertCircle className="h-4 w-4" /> {errors.items}
            </p>
          )}

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {filteredProducts.map((p) => {
              const q = qty[p.id] ?? 0;
              const displayName = p.name.replace(/\s*\([^)]*\)\s*$/, '');
              const outOfStock = live && p.inStock === false;
              return (
                <article
                  key={p.id}
                  className={cn(
                    'flex flex-col overflow-hidden rounded-2xl border bg-white shadow-card transition-all duration-300',
                    q > 0 ? 'border-kedar-gold ring-2 ring-kedar-gold/30' : 'border-kedar-navy/10 hover:shadow-lifted',
                    outOfStock && 'opacity-80',
                  )}
                >
                  <div className="relative aspect-[4/5] bg-white">
                    <ProductImage
                      product={{ name: displayName || p.name, imageUrl: p.imageUrl, category: p.category }}
                      sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
                      contain
                    />
                    {p.packSize && (
                      <span className="absolute left-3 top-3 z-10 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-kedar-navy shadow">
                        {p.packSize}
                      </span>
                    )}
                    {outOfStock && (
                      <span className="absolute right-3 top-3 z-10 rounded-full bg-red-500/90 px-3 py-1 text-xs font-semibold text-white shadow">
                        Out of stock
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="font-serif text-lg font-semibold text-kedar-navy">{p.name}</h3>
                    {p.description && (
                      <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-kedar-navy/65">{p.description}</p>
                    )}
                    <div className="mt-auto pt-4">
                      <div className="mb-3">
                        <p className="text-kedar-navy">
                          {live ? (
                            <>
                              <span className="text-xl font-bold">{formatPrice(p.price)}</span>
                              <span className="text-sm text-kedar-navy/55"> / {p.packSize || p.unitName}</span>
                            </>
                          ) : (
                            <span className="text-sm text-kedar-navy/55">{p.packSize || p.unitName} · price shown when connected</span>
                          )}
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-emerald-700">{gstLabel(p.gstRate)}</p>
                      </div>
                      <QtyStepper
                        qty={q}
                        name={p.name}
                        disabled={!live || outOfStock}
                        onChange={(v) => updateQty(p.id, v)}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Customer details */}
        <section aria-labelledby="prebook-details" className="card">
          <p className="eyebrow">Step 2</p>
          <h2 id="prebook-details" className="mb-5 font-serif text-2xl font-semibold text-kedar-navy">
            Delivery details
          </h2>

          {/* Honeypot: hidden from people, tempting for bots */}
          <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden="true">
            <label htmlFor="prebook-website">Website</label>
            <input id="prebook-website" tabIndex={-1} autoComplete="off" value={customer.website} onChange={setField('website')} />
          </div>

          <div className="mb-5">
            <p className={LABEL}>Mobile number</p>
            {user?.phone ? (
              <p id="prebook-phone" className={cn(INPUT, 'flex items-center gap-2 bg-kedar-cream/60 text-kedar-navy/80')}>
                <CheckCircle className="h-4 w-4 shrink-0 text-emerald-600" />
                +91 {user.phone}
                <span className="text-xs text-emerald-700">Verified</span>
              </p>
            ) : (
              <p id="prebook-phone" className="rounded-lg border border-dashed border-kedar-navy/20 px-4 py-2.5 text-sm text-kedar-navy/60">
                We verify your mobile number with an OTP when you log in.
              </p>
            )}
          </div>

          <div id="prebook-address" className="mb-5">
            {user && token ? (
              <>
                <p className={LABEL}>
                  Delivery address <span className="text-kedar-gold-dark">*</span>
                </p>
                {address && !addressFormOpen ? (
                  <div className="flex flex-col gap-3 rounded-xl border border-kedar-gold/60 bg-kedar-gold/10 p-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 text-sm">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="flex items-center gap-1 rounded-full bg-kedar-navy/10 px-2 py-0.5 text-[11px] font-medium text-kedar-navy">
                          <MapPin className="h-3 w-3" />
                          {address.label}
                        </span>
                        <span className="font-medium text-kedar-navy">{address.name}</span>
                        <span className="text-kedar-navy/60">+91 {address.phone}</span>
                      </p>
                      <p className="mt-1.5 text-kedar-navy/75">{addressStreetLine(address)}</p>
                      <p className="text-kedar-navy/75">
                        {address.city}, {address.state} – {address.pincode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAddressPanelOpen(true)}
                      className="shrink-0 self-start rounded-full border border-kedar-navy/20 bg-white px-4 py-2 text-xs font-semibold text-kedar-navy transition hover:border-kedar-gold"
                    >
                      Change or add address
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddressPanelOpen(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-kedar-navy/25 px-4 py-5 text-sm font-medium text-kedar-navy/80 transition hover:border-kedar-gold hover:text-kedar-navy"
                  >
                    <Plus className="h-4 w-4" /> Add delivery address
                  </button>
                )}

                {!addressFormOpen && address && pincodeCheck?.serviceable === false && (
                  <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
                    Sorry, we do not deliver to pincode {address.pincode} yet. Please choose or add another address.
                  </p>
                )}
                {!addressFormOpen && address && pincodeCheck?.area && (
                  <p className="mt-2 text-sm text-emerald-700">
                    We deliver to {address.pincode} · {pincodeCheck.area}
                  </p>
                )}

                {/* Side panel, as in the cart. It stays mounted so the saved default address loads with the page,
                    and is drawn at the top of the document so it sits above the site header. */}
                {createPortal(
                <div className={addressPanelOpen ? undefined : 'hidden'}>
                  <button
                    type="button"
                    className="fixed inset-0 z-[60] bg-kedar-navy/50 backdrop-blur-sm"
                    onClick={closeAddressPanel}
                    aria-label="Close delivery address"
                  />
                  <aside
                    aria-label="Delivery address"
                    className="fixed right-0 top-0 z-[70] flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
                  >
                    <div className="flex items-center justify-between border-b border-kedar-navy/10 px-5 py-4">
                      <div className="flex items-center gap-2">
                        <MapPin className="h-5 w-5 text-kedar-gold" />
                        <h2 className="font-serif text-lg font-semibold text-kedar-navy">Delivery address</h2>
                      </div>
                      <button
                        type="button"
                        onClick={closeAddressPanel}
                        className="rounded-lg p-2 text-kedar-navy/60 hover:bg-kedar-cream"
                        aria-label="Close"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>
                    <div className="flex-1 overflow-y-auto px-5 py-4">
                      <DeliveryAddressStep
                        key={addressPanelKey}
                        token={token}
                        user={user}
                        selectedId={addressId}
                        onSelect={(id) => {
                          setAddressId(id);
                          setErrors((errs) => ({ ...errs, address: undefined }));
                        }}
                        onEditingChange={setAddressFormOpen}
                        onSelectedAddress={setAddress}
                      />
                    </div>
                    <div className="border-t border-kedar-navy/10 px-5 py-4">
                      {addressFormOpen || !address ? (
                        <p className="rounded-xl bg-kedar-cream px-3 py-3 text-center text-sm text-kedar-navy/70">
                          Save your delivery address above to continue.
                        </p>
                      ) : (
                        <button
                          type="button"
                          onClick={closeAddressPanel}
                          className="btn-primary flex w-full items-center justify-center gap-2"
                        >
                          <MapPin className="h-4 w-4" /> Deliver to this address
                        </button>
                      )}
                    </div>
                  </aside>
                </div>,
                document.body,
                )}
              </>
            ) : (
              <div className="rounded-xl bg-kedar-cream px-4 py-4 text-sm text-kedar-navy/75">
                <p className="font-medium text-kedar-navy">Delivery address</p>
                <p className="mt-1">
                  Log in with your mobile number to add your delivery address. It is saved to your account, so you
                  enter it only once and can add more addresses later.
                </p>
              </div>
            )}
            {/* The pincode message above already says why; do not repeat it */}
            {errors.address && !(address && !addressFormOpen && pincodeCheck?.serviceable === false) && (
              <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{errors.address}</p>
            )}
          </div>

          <div>
            <div>
              <label htmlFor="prebook-notes" className={LABEL}>
                Delivery note <span className="text-kedar-navy/40">(optional)</span>
              </label>
              <input
                id="prebook-notes"
                placeholder="e.g. Call before delivery"
                className={INPUT}
                value={customer.notes}
                onChange={setField('notes')}
              />
            </div>
          </div>
        </section>
      </div>

      {/* Cart sidebar */}
      <aside aria-label="Pre-booking summary">
        <div className="sticky top-28 card">
          <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-kedar-navy">
            <ShoppingBag className="h-5 w-5 text-kedar-gold-dark" /> Your pre-booking
          </h2>

          {selected.length === 0 ? (
            <p className="mt-4 rounded-xl bg-kedar-cream p-4 text-sm text-kedar-navy/60">
              No products added yet. Tap <strong>Add</strong> on any product to begin.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-kedar-navy/10">
              {selected.map(({ product, qty: q }) => (
                <li key={product.id} className="flex justify-between gap-3 py-2.5 text-sm">
                  <span className="text-kedar-navy">
                    {product.name}
                    <span className="block text-xs text-kedar-navy/55">
                      {q} × {formatPrice(product.price)}
                      {product.packSize ? ` · ${product.packSize}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold text-kedar-navy">{formatPrice(product.price * q)}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex items-baseline justify-between border-t border-kedar-navy/10 pt-4">
            <div>
              <span className="text-sm font-medium text-kedar-navy/70">Total amount</span>
              <span className="block text-[11px] text-emerald-700">GST included in prices</span>
            </div>
            <span className="font-serif text-2xl font-bold text-kedar-navy">{formatPrice(total)}</span>
          </div>

          <div className="mt-4 space-y-2 rounded-xl bg-kedar-cream p-4 text-sm text-kedar-navy/75">
            <p className="flex items-center gap-2">
              <Banknote className="h-4 w-4 shrink-0 text-kedar-gold-dark" /> Pay cash at the time of delivery
            </p>
            <p className="flex items-center gap-2">
              <Truck className="h-4 w-4 shrink-0 text-kedar-gold-dark" /> Free local delivery · Call to confirm
            </p>
          </div>

          {submitError && (
            <p className="mt-4 flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {submitError}
            </p>
          )}

          <button type="submit" disabled={submitting || !live} className="btn-primary mt-5 w-full disabled:cursor-not-allowed disabled:opacity-60">
            {submitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Placing pre-booking…
              </>
            ) : (
              !authLoading && !token ? 'Log in to Pre-book' : 'Confirm Pre-booking'
            )}
          </button>
          <p className="mt-3 text-center text-xs text-kedar-navy/50">
            Cash on delivery. Official GST invoice can be generated upon delivery or request from dashboard.
          </p>
        </div>
      </aside>

      {/* Mobile bottom bar */}
      {selected.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-kedar-navy/10 bg-white/95 px-4 py-3 shadow-lifted backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-4">
            <div>
              <p className="text-xs text-kedar-navy/60">{totalUnits} pack{totalUnits === 1 ? '' : 's'} · GST incl.</p>
              <p className="font-serif text-lg font-bold text-kedar-navy">{formatPrice(total)}</p>
            </div>
            <button
              type="button"
              onClick={() => document.getElementById('prebook-details')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="btn-primary px-5 py-2.5"
            >
              Continue
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
