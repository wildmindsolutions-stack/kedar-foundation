'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, Banknote, CalendarClock, CheckCircle, Loader2, LogIn, MapPin, Minus,
  Package, Plus, ShoppingCart, Trash2, X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useCart } from '@/contexts/CartContext';
import { DeliveryAddressStep } from '@/components/DeliveryAddressStep';
import { addressStreetLine, type SavedAddress } from '@/lib/address';
import { checkPincode, submitPrebooking, type PrebookReceipt } from '@/lib/prebook';
import { formatPrice } from '@/lib/products';
import { cn } from '@/lib/utils';

const QTY_BUTTON = 'rounded border border-kedar-navy/15 p-1 hover:bg-kedar-cream';

/** Heading of one of the two parts of the cart */
function SectionHeading({
  icon: Icon, title, hint, units, subtotal,
}: {
  icon: typeof Package;
  title: string;
  hint: string;
  units: number;
  subtotal: number;
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3 border-b border-kedar-navy/10 pb-2">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2 font-serif text-base font-semibold text-kedar-navy">
          <Icon className="h-4 w-4 shrink-0 text-kedar-gold-dark" />
          {title}
          <span className="rounded-full bg-kedar-navy/10 px-2 py-0.5 font-sans text-[11px] font-medium text-kedar-navy/70">
            {units}
          </span>
        </h3>
        <p className="mt-0.5 text-[11px] text-kedar-navy/55">{hint}</p>
      </div>
      <p className="shrink-0 text-sm font-semibold text-kedar-navy">{formatPrice(subtotal)}</p>
    </div>
  );
}

export function CartDrawer() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, placeOrder } = useAuth();
  const {
    items, prebookItems, itemCount, productCount, prebookCount, total, prebookTotal, isOpen, closeCart,
    updateQuantity, removeItem, setPrebookQuantity, removePrebookItem,
    clearProducts, clearPrebook, clearCart, getStockShortfall, hasStockShortfall, setLastPrebookReceipt,
  } = useCart();
  const [placing, setPlacing] = useState(false);
  /** Set once everything in the cart has been placed */
  const [done, setDone] = useState<{ order: boolean; awaitingStock: boolean } | null>(null);
  /** The pre-order placed from this cart, kept for the confirmation screen */
  const [booking, setBooking] = useState<PrebookReceipt | null>(null);
  const [error, setError] = useState('');
  const [itemMessage, setItemMessage] = useState('');
  /** The cart first, then where to deliver it */
  const [step, setStep] = useState<'cart' | 'address'>('cart');
  /** The saved address everything in the cart goes to */
  const [addressId, setAddressId] = useState<string | null>(null);
  const [address, setAddress] = useState<SavedAddress | null>(null);
  /** True while an address is being added or edited: it must be saved before ordering */
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [note, setNote] = useState('');
  /** Pre-orders are delivered only to the pincodes we serve */
  const [pincodeCheck, setPincodeCheck] = useState<{ serviceable: boolean; area: string | null } | null>(null);

  const hasProducts = items.length > 0;
  const hasPrebook = prebookItems.length > 0;
  const isEmpty = !hasProducts && !hasPrebook;
  const grandTotal = total + prebookTotal;
  const userId = user?.id;

  // Another customer's address must never carry over after a new login
  useEffect(() => {
    setAddressId(null);
    setAddress(null);
    setAddressFormOpen(false);
    setStep('cart');
  }, [userId]);

  const pincode = address?.pincode ?? '';
  useEffect(() => {
    setPincodeCheck(null);
    if (!hasPrebook || !/^[1-9]\d{5}$/.test(pincode)) return;
    const controller = new AbortController();
    checkPincode(pincode, controller.signal)
      .then(setPincodeCheck)
      .catch(() => {
        // the server still checks the pincode when the pre-order is placed
      });
    return () => controller.abort();
  }, [hasPrebook, pincode]);

  if (!isOpen) return null;

  const notDeliverable = hasPrebook && Boolean(address) && pincodeCheck?.serviceable === false;

  async function handlePlaceOrder() {
    setError('');
    if (!addressId || !address || !token) {
      setError('Please save a delivery address first.');
      return;
    }
    if (notDeliverable) {
      setError(`Sorry, we do not deliver pre-orders to pincode ${address.pincode} yet. Please choose or add another address.`);
      return;
    }

    const deliveryNote = note.trim();
    setPlacing(true);
    let placedBooking = booking;
    try {
      if (hasPrebook) {
        placedBooking = await submitPrebooking(
          {
            name: address.name,
            // The booking stays on the number verified by OTP; the receiver's number is sent beside it
            phone: user?.phone ?? '',
            contactPhone: address.phone,
            address: addressStreetLine(address),
            city: address.city,
            state: address.state,
            pincode: address.pincode,
            notes: deliveryNote,
            website: '',
          },
          prebookItems.map(({ product, quantity }) => ({ productId: product.id, qty: quantity })),
          token,
        );
        setBooking(placedBooking);
        clearPrebook();
        // Someone on the pre-book page sees the printable receipt there straight away
        if (pathname === '/prebook') setLastPrebookReceipt(placedBooking);
      }

      let awaitingStock = false;
      if (hasProducts) {
        try {
          const result = await placeOrder(
            items.map(({ product, quantity }) => ({
              productId: product.id,
              qty: quantity,
              rate: product.price,
            })),
            addressId,
            deliveryNote ? `Order placed via Kedar Foundation website. Delivery note: ${deliveryNote}` : undefined,
          );
          awaitingStock = Boolean(result?.awaitingStock);
          clearProducts();
        } catch (err) {
          const reason = err instanceof Error ? err.message : 'Please try again.';
          setError(
            hasPrebook && placedBooking
              ? `Your pre-order ${placedBooking.bookingNo} is confirmed, but the products could not be ordered: ${reason}`
              : reason,
          );
          return;
        }
      }

      setDone({ order: hasProducts, awaitingStock });
      setStep('cart');
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not place your order.');
    } finally {
      setPlacing(false);
    }
  }

  function handleClose() {
    setDone(null);
    setBooking(null);
    setError('');
    setItemMessage('');
    setStep('cart');
    closeCart();
  }

  function handleUpdateQty(productId: string, qty: number) {
    const result = updateQuantity(productId, qty);
    if (result.message) {
      setItemMessage(result.message);
      setTimeout(() => setItemMessage(''), 4000);
    }
  }

  function viewReceipt() {
    if (booking) setLastPrebookReceipt(booking);
    handleClose();
    if (pathname !== '/prebook') router.push('/prebook');
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const loginHref = `/login?from=cart&next=${encodeURIComponent(pathname || '/')}`;
  const placeLabel = hasProducts && hasPrebook
    ? 'Place Order & Pre-order'
    : hasPrebook ? 'Confirm Pre-order' : 'Place Order';

  return (
    <>
      <button
        type="button"
        className="fixed inset-0 z-[60] bg-kedar-navy/50 backdrop-blur-sm"
        onClick={handleClose}
        aria-label="Close cart"
      />
      <aside aria-label="Cart" className="fixed right-0 top-0 z-[70] flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-kedar-navy/10 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-kedar-gold" />
            <h2 className="font-serif text-lg font-semibold text-kedar-navy">
              {step === 'address' && user && !done ? 'Delivery address' : `Your Cart (${itemCount})`}
            </h2>
          </div>
          <button type="button" onClick={handleClose} className="rounded-lg p-2 text-kedar-navy/60 hover:bg-kedar-cream" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {done ? (
            <div className="flex min-h-full flex-col items-center justify-center py-6 text-center">
              <CheckCircle className="mb-4 h-14 w-14 text-green-500" />
              <p className="font-serif text-xl font-semibold text-kedar-navy">
                {done.order && booking ? 'Order & Pre-order Placed!' : booking ? 'Pre-order Confirmed!' : 'Order Placed!'}
              </p>
              {done.order && (
                <p className="mt-2 text-sm text-kedar-navy/65">
                  {done.awaitingStock
                    ? 'Your order is received. Some items need production before our team can confirm it. We will notify you when ready.'
                    : 'Your order has been sent to our sales team. They will review and confirm it shortly.'}
                </p>
              )}
              {booking && (
                <div className="mt-4 w-full rounded-xl border border-kedar-gold/50 bg-kedar-gold/10 px-4 py-3 text-left text-sm">
                  <p className="font-medium text-kedar-navy">Pre-booking no. {booking.bookingNo}</p>
                  <p className="mt-1 text-kedar-navy/70">
                    {formatPrice(booking.total)} · pay cash on delivery
                  </p>
                  <p className="mt-1 text-kedar-navy/70">
                    Our team will call you on +91 {booking.contactPhone || booking.phone} to arrange delivery.
                  </p>
                </div>
              )}
              <div className="mt-6 flex w-full flex-col gap-2">
                {booking && (
                  <button type="button" onClick={viewReceipt} className="btn-primary w-full">
                    View Receipt
                  </button>
                )}
                <Link
                  href="/orders"
                  onClick={handleClose}
                  className={cn(
                    'w-full rounded-full border border-kedar-navy/20 px-6 py-3 text-center text-sm font-semibold text-kedar-navy transition hover:border-kedar-gold',
                    !booking && 'order-2',
                  )}
                >
                  My Orders
                </Link>
                <button
                  type="button"
                  onClick={handleClose}
                  className={booking ? 'py-2 text-xs text-kedar-navy/60 hover:text-kedar-navy' : 'btn-primary order-1 w-full'}
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          ) : isEmpty ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <ShoppingCart className="mb-4 h-12 w-12 text-kedar-navy/20" />
              <p className="font-medium text-kedar-navy/70">Your cart is empty</p>
              <Link href="/products" className="btn-primary mt-6" onClick={handleClose}>
                View Products
              </Link>
              <Link href="/prebook" className="mt-3 text-sm font-medium text-kedar-gold-dark hover:underline" onClick={handleClose}>
                Or pre-order wheat &amp; atta
              </Link>
            </div>
          ) : step === 'address' && user && token ? (
            <>
              <DeliveryAddressStep
                token={token}
                user={user}
                selectedId={addressId}
                onSelect={setAddressId}
                onEditingChange={setAddressFormOpen}
                onSelectedAddress={setAddress}
              />
              {!addressFormOpen && address && (
                <>
                  {notDeliverable && (
                    <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
                      Sorry, we do not deliver pre-orders to pincode {address.pincode} yet. Please choose or add
                      another address.
                    </p>
                  )}
                  {hasPrebook && pincodeCheck?.serviceable && pincodeCheck.area && (
                    <p className="mt-3 text-sm text-emerald-700">
                      We deliver pre-orders to {address.pincode} · {pincodeCheck.area}
                    </p>
                  )}
                  <div className="mt-5">
                    <label htmlFor="cart-delivery-note" className="mb-1 block text-sm font-medium text-kedar-navy">
                      Delivery note <span className="font-normal text-kedar-navy/40">(optional)</span>
                    </label>
                    <input
                      id="cart-delivery-note"
                      value={note}
                      maxLength={200}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="e.g. Call before delivery"
                      className="w-full rounded-xl border border-kedar-navy/15 bg-kedar-cream/50 px-3 py-2.5 text-sm outline-none focus:border-kedar-gold"
                    />
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="space-y-7">
              {hasProducts && (
                <section aria-label="Products">
                  <SectionHeading
                    icon={Package}
                    title="Products"
                    hint="Confirmed by our sales team"
                    units={productCount}
                    subtotal={total}
                  />
                  <ul className="space-y-3">
                    {items.map(({ product, quantity }) => {
                      const shortfall = getStockShortfall(product.id);
                      return (
                        <li key={product.id} className="flex gap-3 rounded-xl border border-kedar-navy/10 p-3">
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-kedar-gold/15 font-serif text-sm font-bold text-kedar-gold-dark">
                            {product.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <Link href={`/products/${product.id}`} className="font-medium text-kedar-navy hover:text-kedar-gold-dark" onClick={handleClose}>
                              {product.name}
                            </Link>
                            <p className="text-xs text-kedar-navy/55">
                              {formatPrice(product.price)} / {product.unit}
                              {' · '}
                              {Math.floor(product.stock)} in stock
                            </p>
                            {shortfall > 0 && (
                              <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-700">
                                <AlertTriangle className="h-3 w-3" />
                                {shortfall} {product.unit} need production
                              </p>
                            )}
                            <div className="mt-2 flex items-center gap-2">
                              <button type="button" onClick={() => handleUpdateQty(product.id, quantity - 1)} className={QTY_BUTTON} aria-label={`Decrease ${product.name}`}>
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="min-w-[1.5rem] text-center text-sm font-medium">{quantity}</span>
                              <button type="button" onClick={() => handleUpdateQty(product.id, quantity + 1)} className={QTY_BUTTON} aria-label={`Increase ${product.name}`}>
                                <Plus className="h-3 w-3" />
                              </button>
                              <button type="button" onClick={() => removeItem(product.id)} className="ml-auto rounded p-1 text-red-500 hover:bg-red-50" aria-label={`Remove ${product.name}`}>
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                          <p className="shrink-0 text-sm font-semibold text-kedar-navy">{formatPrice(product.price * quantity)}</p>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {hasPrebook && (
                <section aria-label="Pre-order">
                  <SectionHeading
                    icon={CalendarClock}
                    title="Pre-order"
                    hint="Pay cash on delivery"
                    units={prebookCount}
                    subtotal={prebookTotal}
                  />
                  <ul className="space-y-3">
                    {prebookItems.map(({ product, quantity }) => (
                      <li key={product.id} className="flex gap-3 rounded-xl border border-kedar-gold/40 bg-kedar-gold/5 p-3">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-kedar-navy/10 font-serif text-sm font-bold text-kedar-navy">
                          {product.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-kedar-navy">{product.name}</p>
                          <p className="text-xs text-kedar-navy/55">
                            {formatPrice(product.price)} / {product.packSize || product.unitName}
                          </p>
                          <div className="mt-2 flex items-center gap-2">
                            <button type="button" onClick={() => setPrebookQuantity(product, quantity - 1)} className={QTY_BUTTON} aria-label={`Decrease ${product.name}`}>
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="min-w-[1.5rem] text-center text-sm font-medium">{quantity}</span>
                            <button type="button" onClick={() => setPrebookQuantity(product, quantity + 1)} className={QTY_BUTTON} aria-label={`Increase ${product.name}`}>
                              <Plus className="h-3 w-3" />
                            </button>
                            <button type="button" onClick={() => removePrebookItem(product.id)} className="ml-auto rounded p-1 text-red-500 hover:bg-red-50" aria-label={`Remove ${product.name}`}>
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                        <p className="shrink-0 text-sm font-semibold text-kedar-navy">{formatPrice(product.price * quantity)}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>

        {!isEmpty && !done && (
          <div className="border-t border-kedar-navy/10 px-5 py-4">
            {itemMessage && (
              <p className="mb-3 flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {itemMessage}
              </p>
            )}
            {hasStockShortfall && step === 'cart' && (
              <p className="mb-3 flex items-start gap-1.5 rounded-lg bg-orange-50 px-3 py-2 text-xs text-orange-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Some items exceed current stock. Your order will be held until production is complete — it cannot be confirmed until stock is available.
              </p>
            )}

            {step === 'cart' && hasProducts && hasPrebook && (
              <dl className="mb-2 space-y-1 text-sm text-kedar-navy/70">
                <div className="flex justify-between">
                  <dt>Products</dt>
                  <dd>{formatPrice(total)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Pre-order</dt>
                  <dd>{formatPrice(prebookTotal)}</dd>
                </div>
              </dl>
            )}
            <div className="mb-3 flex justify-between text-base">
              <span className="text-kedar-navy/70">Total</span>
              <span className="font-serif text-xl font-bold text-kedar-navy">{formatPrice(grandTotal)}</span>
            </div>
            {step === 'cart' && (
              <div className="mb-4 space-y-1 text-xs text-kedar-navy/50">
                {hasProducts && <p>Products: GST included where applicable. Reviewed by our sales team before confirmation.</p>}
                {hasPrebook && (
                  <p className="flex items-center gap-1.5">
                    <Banknote className="h-3.5 w-3.5 shrink-0 text-kedar-gold-dark" />
                    Pre-order: GST included. Pay cash when it is delivered.
                  </p>
                )}
              </div>
            )}

            {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

            {!user ? (
              <Link
                href={loginHref}
                className="btn-primary flex w-full items-center justify-center gap-2"
                onClick={closeCart}
              >
                <LogIn className="h-4 w-4" />
                Login to Place Order
              </Link>
            ) : step === 'cart' ? (
              <button
                type="button"
                onClick={() => { setError(''); setStep('address'); }}
                className="btn-primary flex w-full items-center justify-center gap-2"
              >
                <MapPin className="h-4 w-4" />
                Continue to Delivery Address
              </button>
            ) : addressFormOpen || !addressId || !address ? (
              // The address form has its own Save button; ordering waits until an address is saved
              <p className="rounded-xl bg-kedar-cream px-3 py-3 text-center text-sm text-kedar-navy/70">
                Save your delivery address above to place the order.
              </p>
            ) : notDeliverable ? (
              <p className="rounded-xl bg-kedar-cream px-3 py-3 text-center text-sm text-kedar-navy/70">
                Choose another address above to continue.
              </p>
            ) : (
              <button
                type="button"
                onClick={handlePlaceOrder}
                disabled={placing}
                className="btn-primary flex w-full items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {placing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingCart className="h-4 w-4" />}
                {placing ? 'Placing…' : placeLabel}
              </button>
            )}

            {!user && (
              <p className="mt-2 text-center text-xs text-kedar-navy/50">
                New customer?{' '}
                <Link href={`${loginHref}&mode=signup`} className="font-medium text-kedar-gold-dark hover:underline" onClick={closeCart}>
                  Create an account
                </Link>{' '}
                — only your name and mobile number.
              </p>
            )}

            {user && step === 'address' ? (
              <button
                type="button"
                onClick={() => { setAddressFormOpen(false); setError(''); setStep('cart'); }}
                className="mt-2 flex w-full items-center justify-center gap-1 py-2 text-xs text-kedar-navy/60 hover:text-kedar-navy"
              >
                <ArrowLeft className="h-3 w-3" />
                Back to cart
              </button>
            ) : (
              <button type="button" onClick={clearCart} className="mt-2 w-full py-2 text-xs text-kedar-navy/50 hover:text-kedar-navy">
                Clear cart
              </button>
            )}
          </div>
        )}
      </aside>
    </>
  );
}
