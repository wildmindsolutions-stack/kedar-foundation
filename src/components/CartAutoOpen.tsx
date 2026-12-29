'use client';

import { Suspense, useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCart } from '@/contexts/CartContext';

function CartAutoOpenInner() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const { openCart } = useCart();

  useEffect(() => {
    if (searchParams.get('cart') !== 'open') return;
    openCart();
    // Drop the marker so a refresh or the back button does not open the cart again
    const rest = new URLSearchParams(searchParams.toString());
    rest.delete('cart');
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [searchParams, pathname, router, openCart]);

  return null;
}

export function CartAutoOpen() {
  return (
    <Suspense fallback={null}>
      <CartAutoOpenInner />
    </Suspense>
  );
}
