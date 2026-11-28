const countryNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });

export function sellerMarketLabel(country?: string | null) {
  if (!country || !/^[A-Z]{2}$/.test(country)) return;
  const name = country === 'GB' ? 'UK' : country === 'US' ? 'US' : countryNames.of(country);
  return name ? `Sells in ${name}` : undefined;
}

export function SellerMarket({ country }: { country?: string | null }) {
  const label = sellerMarketLabel(country);
  if (!label || !country) return null;
  const flag = String.fromCodePoint(...Array.from(country, char => 0x1f1e6 + char.charCodeAt(0) - 65));
  return <span className="seller-market"><span className="seller-market-flag" aria-hidden="true">{flag}</span>{label}</span>;
}
