import type { ServiceCatalogEntry } from "./types";

export interface ServiceCardConfig {
  slug: string;
  serviceKey: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  featured?: boolean;
  extraServiceKey?: string;
}

export interface ServiceCardData extends ServiceCardConfig {
  priceLabel: string;
  price: number;
  extraPrice?: number;
}

export function getServiceCardData(
  catalog: ServiceCatalogEntry[],
  config: ServiceCardConfig
): ServiceCardData {
  const item = catalog.find((entry) => entry.subServiceKey === config.serviceKey);
  const extraItem = config.extraServiceKey
    ? catalog.find((entry) => entry.subServiceKey === config.extraServiceKey)
    : undefined;
  const price = item?.price ?? 0;
  const extraPrice = extraItem?.price;

  let priceLabel = `From ₹${price.toLocaleString("en-IN")}`;
  if (config.slug === "fssai" && extraPrice !== undefined) {
    priceLabel = `₹${price.toLocaleString("en-IN")} / 1 yr; ₹${extraPrice.toLocaleString("en-IN")} / 5 yrs`;
  }

  return { ...config, price, extraPrice, priceLabel };
}

export function getNikahPackages(catalog: ServiceCatalogEntry[]): ServiceCatalogEntry[] {
  const keys = ["TYPED_NIKAH", "OLD_NIKAH_DIGITIZE", "TRILINGUAL_NIKAH"];
  return keys
    .map((key) => catalog.find((entry) => entry.subServiceKey === key))
    .filter((entry): entry is ServiceCatalogEntry => Boolean(entry));
}
