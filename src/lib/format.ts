import { CurrencyCode, RegionCode, StoreOffer } from '../types/game';

export const REGION_CONFIG: Record<
  RegionCode,
  { label: string; currency: CurrencyCode; locale: string; note: string }
> = {
  IN: {
    label: 'India (INR)',
    currency: 'INR',
    locale: 'en-IN',
    note: 'Live regional pricing in INR directly from Steam (cc=in). Add ITAD_API_KEY in .env.local for additional stores & historical lows.',
  },
  US: {
    label: 'United States (USD)',
    currency: 'USD',
    locale: 'en-US',
    note: 'Live USD multi-store pricing via Steam & CheapShark (and IsThereAnyDeal when configured). Never substituted for Indian pricing.',
  },
};

export function formatMoney(
  amountMinor: number,
  currency: CurrencyCode,
  locale?: string
): string {
  const resolvedLocale = locale ?? (currency === 'INR' ? 'en-IN' : 'en-US');
  const fractionDigits = currency === 'INR' && amountMinor % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat(resolvedLocale, {
    style: 'currency',
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amountMinor / 100);
}

/**
 * Returns offers strictly matching the requested region & currency,
 * sorted from lowest current price to highest. Never compares mixed currencies.
 */
export function getComparableOffers(
  offers: StoreOffer[],
  region: RegionCode
): StoreOffer[] {
  const expectedCurrency = REGION_CONFIG[region].currency;
  return offers
    .filter(
      (offer) =>
        offer.countryCode === region && offer.currencyCode === expectedCurrency
    )
    .sort((a, b) => a.currentPriceMinor - b.currentPriceMinor);
}

export function formatRatingScore(score: number, scale: number): string {
  if (scale === 100) return `${Math.round(score)} / 100`;
  if (scale === 10) return `${score.toFixed(1)} / 10`;
  return `${score} / ${scale}`;
}
