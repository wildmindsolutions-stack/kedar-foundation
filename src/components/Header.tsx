'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ChevronDown, LogIn, LogOut, Menu, Package, ShoppingCart, User, X } from 'lucide-react';
import { CartDrawer } from '@/components/CartDrawer';
import { NotificationPanel } from '@/components/NotificationPanel';
import { useAuth } from '@/contexts/AuthContext';
import { useCart } from '@/contexts/CartContext';
import { NAV_LINKS, SITE } from '@/lib/content';
import { cn } from '@/lib/utils';

function isActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Header() {
  const [open, setOpen] = useState(false);
  const { itemCount, openCart } = useCart();
  const { user, logout, isLoading } = useAuth();
  const pathname = usePathname() || '/';
  /** The signed-in customer's menu (My Orders, Log out) */
  const [accountOpen, setAccountOpen] = useState(false);

  // Leaving the page closes the menu
  useEffect(() => {
    setAccountOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!accountOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [accountOpen]);

  return (
    <>
      <header className="sticky top-0 z-50 bg-gradient-to-b from-kedar-navy-light to-kedar-navy shadow-lg shadow-kedar-navy/25">
        {/* Gold gradient hairline at the bottom edge */}
        <span className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-kedar-gold/70 to-transparent" />

        <div className="section-container flex h-16 items-center justify-between gap-3 sm:h-20 xl:gap-5">
          {/* Brand */}
          <Link href="/" className="group flex shrink-0 flex-col items-start gap-1" onClick={() => setOpen(false)}>
            <span className="flex items-center gap-2.5">
              <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full ring-2 ring-kedar-gold/50 transition-all duration-300 group-hover:ring-kedar-gold sm:h-11 sm:w-11">
                <Image
                  src="/images/logo.png"
                  alt={SITE.name}
                  width={96}
                  height={96}
                  className="h-full w-full object-contain"
                  priority
                />
              </span>
              <span className="hidden leading-none sm:block">
                <span className="block font-sans text-xl font-extrabold tracking-tight text-kedar-gold">Kedar</span>
                <span className="mt-1 block text-[9px] font-semibold uppercase tracking-[0.34em] text-white/70">
                  Foundation
                </span>
              </span>
            </span>
            <span lang="hi" className="whitespace-nowrap text-[11px] font-semibold leading-4 text-kedar-gold-light sm:text-xs sm:leading-4">
              {SITE.motto}
            </span>
          </Link>

          {/* Desktop nav */}
          <nav className="hidden min-w-0 items-center gap-4 lg:flex xl:gap-6">
            {NAV_LINKS.map((link) => {
              const active = isActive(pathname, link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    'group relative whitespace-nowrap text-[11.5px] font-semibold uppercase tracking-[0.06em] transition-colors duration-200 xl:text-[13px] xl:tracking-[0.1em]',
                    active ? 'text-kedar-gold' : 'text-white/85 hover:text-white',
                  )}
                >
                  {link.label}
                  <span
                    className={cn(
                      'absolute -bottom-1.5 left-0 h-[2px] rounded-full bg-gold-gradient transition-all duration-300',
                      active ? 'w-full' : 'w-0 group-hover:w-full',
                    )}
                  />
                </Link>
              );
            })}
          </nav>

          {/* Actions */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={openCart}
              className="relative rounded-full p-2.5 text-white transition-colors hover:bg-white/10 hover:text-kedar-gold"
              aria-label={`Open cart, ${itemCount} items`}
            >
              <ShoppingCart className="h-5 w-5" />
              {itemCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-kedar-gold px-1 text-[10px] font-bold text-kedar-navy">
                  {itemCount > 99 ? '99+' : itemCount}
                </span>
              )}
            </button>

            {user && <NotificationPanel />}

            {user && (
              <Link
                href="/orders"
                className="relative flex items-center gap-1.5 whitespace-nowrap rounded-full p-2.5 text-white transition-colors hover:bg-white/10 hover:text-kedar-gold xl:ml-1 xl:border xl:border-white/15 xl:px-3 xl:py-1.5 xl:text-xs xl:font-medium xl:text-white/90 xl:hover:border-kedar-gold/40 xl:hover:bg-transparent"
                aria-label="My orders"
                title="My orders"
              >
                {/* Icon alone on narrower screens; the words join it where there is room */}
                <Package className="h-5 w-5 xl:h-3.5 xl:w-3.5" />
                <span className="hidden xl:inline">My Orders</span>
              </Link>
            )}

            {!isLoading && (
              user ? (
                <div className="relative hidden sm:block">
                  <button
                    type="button"
                    onClick={() => setAccountOpen((v) => !v)}
                    aria-haspopup="menu"
                    aria-expanded={accountOpen}
                    aria-label={`Account menu for ${user.name}`}
                    className="ml-1 flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/15 py-1.5 pl-2.5 pr-2 text-xs font-medium text-white/90 transition-colors hover:border-kedar-gold/40 hover:text-kedar-gold"
                  >
                    <User className="h-3.5 w-3.5 shrink-0 text-kedar-gold" />
                    <span className="max-w-[3.75rem] truncate xl:max-w-[4.5rem]">{user.name.split(' ')[0]}</span>
                    <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 transition-transform', accountOpen && 'rotate-180')} />
                  </button>

                  {accountOpen && (
                    <>
                      <button
                        type="button"
                        className="fixed inset-0 z-40 cursor-default"
                        onClick={() => setAccountOpen(false)}
                        aria-label="Close account menu"
                        tabIndex={-1}
                      />
                      <div
                        role="menu"
                        className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-xl border border-kedar-navy/10 bg-white py-1 text-sm shadow-2xl"
                      >
                        <div className="border-b border-kedar-navy/10 px-4 py-3">
                          <p className="truncate font-semibold text-kedar-navy">{user.name}</p>
                          {user.phone && <p className="text-xs text-kedar-navy/60">+91 {user.phone}</p>}
                        </div>
                        <Link
                          href="/orders"
                          role="menuitem"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2 px-4 py-2.5 text-kedar-navy hover:bg-kedar-cream"
                        >
                          <Package className="h-4 w-4 text-kedar-gold-dark" /> My Orders
                        </Link>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => { setAccountOpen(false); logout(); }}
                          className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-kedar-navy hover:bg-kedar-cream"
                        >
                          <LogOut className="h-4 w-4 text-kedar-gold-dark" /> Log out
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <Link
                  href="/login"
                  className="hidden items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium text-white/90 transition-colors hover:text-kedar-gold sm:inline-flex"
                >
                  <LogIn className="h-4 w-4" />
                  Login
                </Link>
              )
            )}

            {/* The menu already has Contact; the extra button shows only where there is room for it */}
            {!user && (
              <Link href="/contact" className="btn-primary !hidden whitespace-nowrap !px-5 !py-2.5 !text-xs xl:!inline-flex">
                Get in Touch
              </Link>
            )}

            <button
              type="button"
              className="rounded-full p-2 text-white transition-colors hover:bg-white/10 lg:hidden"
              onClick={() => setOpen(!open)}
              aria-label="Toggle menu"
            >
              {open ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        <div
          className={cn(
            'overflow-hidden border-t border-kedar-gold/10 bg-kedar-navy transition-[max-height,opacity] duration-300 lg:hidden',
            open ? 'max-h-[32rem] opacity-100' : 'max-h-0 opacity-0',
          )}
        >
          <nav className="section-container flex flex-col gap-1 py-4">
            {NAV_LINKS.map((link) => {
              const active = isActive(pathname, link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    'rounded-xl px-4 py-3 text-sm font-semibold uppercase tracking-[0.1em] transition-colors',
                    active
                      ? 'bg-kedar-gold/15 text-kedar-gold'
                      : 'text-white/90 hover:bg-white/5 hover:text-kedar-gold',
                  )}
                  onClick={() => setOpen(false)}
                >
                  {link.label}
                </Link>
              );
            })}

            <Link
              href="/contact"
              className="mt-2 btn-primary !py-3 !text-xs"
              onClick={() => setOpen(false)}
            >
              Get in Touch
            </Link>

            {user ? (
              <>
                <Link
                  href="/orders"
                  className="flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-kedar-gold hover:bg-white/5"
                  onClick={() => setOpen(false)}
                >
                  <Package className="h-4 w-4" />
                  My Orders
                </Link>
                <button
                  type="button"
                  onClick={() => { logout(); setOpen(false); }}
                  className="rounded-xl px-4 py-3 text-left text-sm font-medium text-white/90 hover:bg-white/5"
                >
                  Log out ({user.name})
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="rounded-xl px-4 py-3 text-sm font-medium text-kedar-gold hover:bg-white/5"
                onClick={() => setOpen(false)}
              >
                Login
              </Link>
            )}
          </nav>
        </div>
      </header>
      <CartDrawer />
    </>
  );
}
