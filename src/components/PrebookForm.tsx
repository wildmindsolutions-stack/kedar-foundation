'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Banknote, Loader2, Minus, Plus, ShoppingBag, ShoppingCart, Truck } from 'lucide-react';
import { ProductImage } from '@/components/ProductImage';
import { PrebookReceipt } from '@/components/PrebookReceipt';
import { useAuth } from '@/contexts/AuthContext';
import { useCart } from '@/contexts/CartContext';
import { formatPrice } from '@/lib/products';
import { retryPrebookProducts, type PrebookProduct } from '@/lib/prebook';
import { cn } from '@/lib/utils';

function gstLabel(rate?: number) {
  if (typeof rate === 'number' && Number.isFinite(rate)) {
    return `${rate}% GST included`;
  }
  return 'GST included';
}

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

/**
 * The pre-order price list. Adding a product puts it in the site cart (its own "Pre-order" part),
 * where the delivery address is chosen and the booking is placed, the same way as on the products page.
 */
export function PrebookForm({
  products: initialProducts,
  live: initialLive,
}: {
  products: PrebookProduct[];
  live: boolean;
}) {
  const { user, isLoading: authLoading } = useAuth();
  const {
    prebookItems, prebookCount, prebookTotal, setPrebookQuantity, refreshPrebookProducts,
    openCart, lastPrebookReceipt, setLastPrebookReceipt,
  } = useCart();
  const [products, setProducts] = useState(initialProducts);
  const [live, setLive] = useState(initialLive);
  const [connecting, setConnecting] = useState(!initialLive);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [notice, setNotice] = useState('');

  // The server render gives up quickly, so a slow-waking API must not leave the page stuck offline.
  useEffect(() => {
    if (initialLive) return;
    const controller = new AbortController();
    retryPrebookProducts(controller.signal).then((fresh) => {
      if (controller.signal.aborted) return;
      if (fresh) {
        setProducts(fresh);
        setLive(true);
      }
      setConnecting(false);
    });
    return () => controller.abort();
  }, [initialLive]);

  // Prices in a cart saved on an earlier visit follow today's price list
  useEffect(() => {
    if (live) refreshPrebookProducts(products);
  }, [live, products, refreshPrebookProducts]);

  useEffect(() => {
    if (lastPrebookReceipt) window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [lastPrebookReceipt]);

  const qtyById = useMemo(
    () => new Map(prebookItems.map((i) => [i.product.id, i.quantity])),
    [prebookItems],
  );

  const filteredProducts = useMemo(() => {
    if (categoryFilter === 'ALL') return products;
    return products.filter((p) => p.category.toLowerCase() === categoryFilter.toLowerCase());
  }, [products, categoryFilter]);

  const changeQty = (product: PrebookProduct, value: number) => {
    const result = setPrebookQuantity(product, value);
    setNotice(result.message ?? '');
  };

  if (lastPrebookReceipt) {
    return <PrebookReceipt receipt={lastPrebookReceipt} onNew={() => setLastPrebookReceipt(null)} />;
  }

  const loggedOut = !authLoading && !user;

  return (
    <div className="grid gap-8 pb-24 lg:grid-cols-[1fr_380px] lg:pb-0">
      {/* Price list */}
      <section id="prebook-products" aria-labelledby="prebook-price-list">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="eyebrow">Pre-order</p>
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
        {notice && (
          <p role="alert" className="mb-4 flex items-center gap-2 text-sm font-medium text-red-600">
            <AlertCircle className="h-4 w-4" /> {notice}
          </p>
        )}

        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {filteredProducts.map((p) => {
            const q = qtyById.get(p.id) ?? 0;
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
                      onChange={(v) => changeQty(p, v)}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Summary of the pre-order part of the cart */}
      <aside aria-label="Pre-order summary">
        <div className="sticky top-28 card">
          <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-kedar-navy">
            <ShoppingBag className="h-5 w-5 text-kedar-gold-dark" /> Your pre-order
          </h2>

          {prebookItems.length === 0 ? (
            <p className="mt-4 rounded-xl bg-kedar-cream p-4 text-sm text-kedar-navy/60">
              No products added yet. Tap <strong>Add</strong> on any product to put it in your cart.
              {loggedOut && ' You will be asked to log in or sign up with your mobile number first.'}
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-kedar-navy/10">
              {prebookItems.map(({ product, quantity }) => (
                <li key={product.id} className="flex justify-between gap-3 py-2.5 text-sm">
                  <span className="text-kedar-navy">
                    {product.name}
                    <span className="block text-xs text-kedar-navy/55">
                      {quantity} × {formatPrice(product.price)}
                      {product.packSize ? ` · ${product.packSize}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold text-kedar-navy">{formatPrice(product.price * quantity)}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex items-baseline justify-between border-t border-kedar-navy/10 pt-4">
            <div>
              <span className="text-sm font-medium text-kedar-navy/70">Total amount</span>
              <span className="block text-[11px] text-emerald-700">GST included in prices</span>
            </div>
            <span className="font-serif text-2xl font-bold text-kedar-navy">{formatPrice(prebookTotal)}</span>
          </div>

          <div className="mt-4 space-y-2 rounded-xl bg-kedar-cream p-4 text-sm text-kedar-navy/75">
            <p className="flex items-center gap-2">
              <Banknote className="h-4 w-4 shrink-0 text-kedar-gold-dark" /> Pay cash at the time of delivery
            </p>
            <p className="flex items-center gap-2">
              <Truck className="h-4 w-4 shrink-0 text-kedar-gold-dark" /> Free local delivery · Call to confirm
            </p>
          </div>

          <button
            type="button"
            onClick={openCart}
            disabled={prebookItems.length === 0}
            className="btn-primary mt-5 flex w-full items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <ShoppingCart className="h-4 w-4" /> View Cart &amp; Place Order
          </button>
          <p className="mt-3 text-center text-xs text-kedar-navy/50">
            You choose the delivery address in the cart. Cash on delivery; an official GST invoice can be
            generated on delivery or on request.
          </p>
        </div>
      </aside>

      {/* Mobile bottom bar */}
      {prebookItems.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-kedar-navy/10 bg-white/95 px-4 py-3 shadow-lifted backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-4">
            <div>
              <p className="text-xs text-kedar-navy/60">{prebookCount} pack{prebookCount === 1 ? '' : 's'} · GST incl.</p>
              <p className="font-serif text-lg font-bold text-kedar-navy">{formatPrice(prebookTotal)}</p>
            </div>
            <button type="button" onClick={openCart} className="btn-primary px-5 py-2.5">
              View Cart
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
