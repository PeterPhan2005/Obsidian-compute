import { api, queryString } from "./api.js";

export const maxCandidates = 64;
const refreshBatchSize = 8;

const capacityKeys = {
  laptop: { ram: "memory", storage: "storage" },
  desktop: { ram: "memory", storage: "storage" },
  ram: { ram: "capacity" },
  ssd: { storage: "capacity" },
  gpu: { vram: "memory" },
};

function matchesSpecifications(variant, category, specifications) {
  return specifications.every(({ attribute, value, unit }) => {
    const key = capacityKeys[category]?.[attribute];
    if (!key) return false;
    const capacity = String(variant.attributes[key]).match(
      /^\s*(\d+(?:[.,]\d+)?)\s*(gb|tb)\b/i,
    );
    return (
      capacity &&
      Number(capacity[1].replace(",", ".")) === value &&
      capacity[2].toLowerCase() === unit
    );
  });
}

function eligibleOffer(
  product,
  { category, minPrice, maxPrice, specifications },
) {
  if (
    !product.isActive ||
    !product.category.isActive ||
    (category && product.category.slug !== category)
  )
    return;

  // The API orders offers by price. Choose the lowest stocked offer that
  // satisfies every mandatory constraint, including the lower price bound.
  const variant = product.variants.find(
    (offer) =>
      offer.isAvailable &&
      (minPrice === undefined || Number(offer.priceVnd) >= minPrice) &&
      (maxPrice === undefined || Number(offer.priceVnd) <= maxPrice) &&
      matchesSpecifications(offer, product.category.slug, specifications),
  );
  if (!variant) return;
  return { product, variant };
}

export function productText(product) {
  const tags = product.tags.join(", ");
  return {
    id: product.id,
    category: product.category.slug,
    catalogLabels: [product.category.name, tags].filter(Boolean).join(". "),
    overview: [product.category.name, product.shortDescription, tags].join(
      ". ",
    ),
    details: product.descriptionLines.slice(0, 5),
  };
}

function sameProductText(product, candidate) {
  return (
    JSON.stringify(productText(product)) ===
    JSON.stringify(productText(candidate))
  );
}

export async function loadRecommendationCandidates(intent, signal, relevant) {
  const { category, minPrice, maxPrice, order, semanticQuery } = intent;
  const candidates = new Map();
  if ((minPrice ?? 0) > maxPrice) return candidates;
  let page = 1;
  let totalPages;
  do {
    // Catalog's active minimum is a safe upper-budget prefilter. Its lower
    // bound would discard products whose lowest eligible offer costs more.
    const listing = await api(
      `/products?${queryString({
        category,
        maxPrice,
        page,
        pageSize: maxCandidates,
        sort: "name_asc",
      })}`,
      { signal },
    );
    totalPages = listing.meta.totalPages;
    for (const product of listing.data) {
      if (relevant) {
        const candidate = relevant.get(product.id);
        if (!candidate || !sameProductText(product, candidate)) continue;
      }
      const offer = eligibleOffer(product, intent);
      if (offer) candidates.set(product.id, offer);
    }
    if (semanticQuery && !order && candidates.size > maxCandidates) return null;
    page++;
  } while (page <= totalPages);
  return candidates;
}

export function selectRecommendationOffers(candidates, { count, order }) {
  const offers = [...candidates.values()];
  if (order) {
    const direction = order === "asc" ? 1 : -1;
    // Stable sort preserves Catalog's name and ID order on ties.
    offers.sort(
      (a, b) => direction * (a.variant.priceVnd - b.variant.priceVnd),
    );
  }
  return offers.slice(0, count);
}

export async function checkRecommendation(candidate, intent, signal) {
  try {
    const { data: product } = await api(`/products/${candidate.slug}`, {
      signal,
    });
    if (
      product.id === candidate.id &&
      (!intent.semanticQuery || sameProductText(product, candidate))
    )
      return eligibleOffer(product, intent);
  } catch (error) {
    if (error.status !== 404) throw error;
  }
}

export async function refreshRankedOffers(candidates, ids, intent, signal) {
  const matching = [...new Set(ids)].filter((id) => candidates.has(id));
  const available = [];
  let index = 0;
  while (index < matching.length && available.length < intent.count) {
    const size = Math.min(refreshBatchSize, intent.count - available.length);
    const batch = matching.slice(index, index + size);
    const checked = await Promise.all(
      batch.map((id) =>
        checkRecommendation(candidates.get(id).product, intent, signal),
      ),
    );
    available.push(...checked.filter(Boolean));
    index += batch.length;
  }
  return available;
}
