'use client';

import { useEffect } from 'react';

/**
 * Chromium can refract the backdrop through an SVG filter (`backdrop-filter: url(#liquid-glass)`);
 * other engines would drop the whole declaration, so they keep the plain frosted blur.
 */
export function LiquidFlag() {
  useEffect(() => {
    const brands =
      (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData
        ?.brands ?? [];
    if (brands.some((b) => b.brand === 'Chromium')) document.documentElement.dataset.liquid = 'on';
  }, []);
  return null;
}
