import type { StructuredData } from "./schema.js";

/** Small, explicit project vocabulary; not an official industry classification. */
export const industryTaxonomy = {
  version: "learning-v1",
  categories: [
    { canonical: "Fashion", aliases: ["fashion", "clothing", "apparel", "clothes", "mode", "kläder", "klädföretag"] },
    { canonical: "Cafe", aliases: ["cafe", "café", "kafé", "coffee shop"] },
    { canonical: "Software", aliases: ["software", "mjukvara", "mjukvaruföretag"] },
    { canonical: "Bakery", aliases: ["bakery", "bageri"] },
    { canonical: "Consulting", aliases: ["consulting", "consultancy", "konsultverksamhet"] },
    { canonical: "Bookstore", aliases: ["bookstore", "bookshop", "bokhandel"] }
  ]
} as const;

type CanonicalIndustry = typeof industryTaxonomy.categories[number]["canonical"];

const key = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const aliases = new Map<string, CanonicalIndustry>();
for (const category of industryTaxonomy.categories) {
  aliases.set(key(category.canonical), category.canonical);
  for (const alias of category.aliases) aliases.set(key(alias), category.canonical);
}

export type IndustryNormalization = {
  taxonomyVersion: typeof industryTaxonomy.version;
  status: "canonical" | "normalized" | "unmapped";
  rawIndustry: string;
  canonicalIndustry: CanonicalIndustry | null;
  reviewRequired: boolean;
};

export type NormalizedData = {
  data: StructuredData;
  rawData: StructuredData;
  normalization: IndustryNormalization;
};

/** Never guesses from substrings or turns a broad category into a specific one. */
export function normalizeIndustry(data: StructuredData): NormalizedData {
  const canonical = aliases.get(key(data.industry));
  return {
    data: { ...data, industry: canonical ?? data.industry },
    rawData: { ...data },
    normalization: {
      taxonomyVersion: industryTaxonomy.version,
      status: canonical === undefined ? "unmapped" : canonical === data.industry ? "canonical" : "normalized",
      rawIndustry: data.industry,
      canonicalIndustry: canonical ?? null,
      reviewRequired: canonical === undefined
    }
  };
}
