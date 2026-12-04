import { extractRecommendationCount } from "./recommendation-quantity.js";

const categoryAliases = {
  laptop: "laptops?|notebooks?|may tinh xach tay|may xach tay",
  desktop: "desktops?|desktop computers?|may tinh de ban|may ban",
  monitor: "monitors?|computer screens?|man hinh",
  gpu: "gpus?|graphics cards?|card do hoa|card man hinh",
  ram: "ram|memory modules?|thanh ram",
  ssd: "ssds?|solid state drives?|o cung ssd|o ssd",
};

const negativeRequirement =
  /\b(?:not(?!\s+only\b)|no|without|don['’]t|exclude|avoid|khong(?!\s+(?:gian|day|chi)\b)|chang|dung(?=\s+(?:goi y|chon|lay|hien thi|de xuat)\b)|ngoai tru|loai tru)\b/iu;
const accentedNegation = /(?<![\p{L}\p{M}\p{N}_])đừng(?![\p{L}\p{M}\p{N}_])/iu;
const capacityRequirement = /\b\d+(?:[.,]\d+)?\s*(?:gb|tb|gib|tib)\b/i;
const unsupportedNumericSpec =
  /\b\d+(?:[.,]\d+)?\s*-?\s*(?:inch(?:es)?|hz|khz|watt(?:s)?)\b|\b\d+(?:[.,]\d+)?\s*["″]/i;
const capacity = String.raw`(\d+(?:[.,]\d+)?)\s*(gb|tb)\b`;
const specification = String.raw`(?:video memory|vram|memory modules?|ram|memory|bo nho ram|storage|disk|ssds?|solid state drives?|o cung|dung luong luu tru)`;
const exactSpecification = new RegExp(
  String.raw`\b(?:(${specification})\s*[:=]?\s*${capacity}|${capacity}\s*(?:of\s+)?(${specification})\b)`,
  "g",
);
const moneyAmount = String.raw`(\d+(?:[.,]\d+)*)(?:\s*(trieu|million|mil|tr|m|nghin|ngan|thousand|k|vnd|dong|₫|d)(?!\w)(?:\s*(?:vnd|dong|₫|d)(?!\w))?)?(?![\w.,]\d|\w)`;
const unresolvedMoney =
  /\b\d+(?:[.,]\d+)*\s*(?:vnd|usd|eur|dong|trieu|million|nghin|ngan|thousand)\b|\b\d[\d.,]*\s*₫|[$€£]\s*\d/;
const priceBoundary = new RegExp(
  String.raw`\b(?:(?:that\s+)?cost(?:ing|s)?\s+)?(khong vuot qua|khong qua|toi da|it nhat|at (?:most|least)|no (?:more|less) than|not exceeding|up to|duoi|thap hon|it hon|cao hon|nhieu hon|tren|tu|under|below|over|above|less than|more than|(?:maximum|max|minimum|min)(?: (?:budget|price))?|budget|ngan sach)\s*(?:of\s+)?[:=]?\s*${moneyAmount}`,
  "g",
);
const lowerBounds =
  /^(?:it nhat|at least|no less than|cao hon|nhieu hon|tren|tu|over|above|more than|min(?:imum)?\b)/;
const exclusiveBounds =
  /^(?:duoi|thap hon|it hon|cao hon|nhieu hon|tren|under|below|over|above|less than|more than)$/;
const descending =
  /\b(?:(?:tu\s+)?(?:dat|mac|cao)\s+(?:den|toi)\s+(?:re|thap)|mac nhat|dat nhat|gia cao nhat|(?:from\s+(?:the\s+)?)?(?:most expensive|highest[ -]priced|highest price)(?:\s+first)?)\b/g;
const ascending =
  /\b(?:(?:tu\s+)?(?:re|thap)\s+(?:den|toi)\s+(?:dat|mac|cao)|re nhat|gia thap nhat|(?:from\s+(?:the\s+)?)?(?:cheapest|lowest[ -]priced|lowest price)(?:\s+first)?)\b/g;
const orderingCommand = /^\s*(?:rank|sort|order|sap xep|xep hang)\b/g;
const englishFraming =
  /\b(?:in stock|available|please|kindly|recommend(?:ations?)?|suggest(?:ions?)?|give|show|see|find|list|pick|choose|select|help|looking|searching|need|want|like|get|have|has|do|does|would|could|can|is|are|there|some|any|you|i(?:['’](?:d|m))?|we(?:['’](?:d|re))?|me|my|the|a|an|of|with|and|for|that|which|priced?)\b/g;
const vietnameseFraming =
  /\b(?:goi y|de xuat|liet ke|tu van|san pham|con hang|co san|vui long|toi|minh|em|ban|xin|dang|can|muon|tim|kiem|xem|chon|giup|cho|duoc|dung|mot|nhung|cac|chiec|cai|loai|co|gia|va|nao|nhe|nha|voi)\b/g;

function hasFramingOnly(text) {
  return !/[\p{L}\p{N}]/u.test(
    text.replace(englishFraming, "").replace(vietnameseFraming, ""),
  );
}

function fold(text) {
  // Keep offsets aligned so the worker can still embed the original accented text.
  return text.replace(/[\p{Script=Latin}\p{M}–—‑]/gu, (character) =>
    character
      .normalize("NFD")
      .toLowerCase()
      .replace(/\p{M}/gu, "")
      .replace(/đ/g, "d")
      .replace(/[–—‑]/g, "-")
      .padEnd(character.length, " "),
  );
}

function priceValue(digits, unit) {
  if (/^(?:trieu|million|mil|tr|m|nghin|ngan|thousand|k)$/.test(unit)) {
    const scale = /^(?:nghin|ngan|thousand|k)$/.test(unit) ? 1_000 : 1_000_000;
    return Math.round(Number(digits.replace(",", ".")) * scale);
  }
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(digits))
    return Number(digits.replace(/[.,]/g, ""));
  return /^\d+$/.test(digits) ? Number(digits) : NaN;
}

export function recommendationIntent(query, categories, category, maxPrice) {
  const source = query.normalize("NFC");
  let remaining = fold(source);
  let semantic = source;
  const intent = {
    count: 3,
    explicitCount: false,
    category,
    maxPrice,
    specifications: [],
  };

  function erase(start, end, removeFromSemantic = true) {
    const whitespace = " ".repeat(end - start);
    remaining = remaining.slice(0, start) + whitespace + remaining.slice(end);
    if (removeFromSemantic)
      semantic = semantic.slice(0, start) + whitespace + semantic.slice(end);
  }

  function consume(pattern, accept) {
    for (const match of remaining.matchAll(pattern)) {
      if (!accept(match)) continue;
      erase(match.index, match.index + match[0].length);
    }
  }

  let invalid = false;
  consume(priceBoundary, (match) => {
    const [matched, comparison, digits, unit] = match;
    const tail = remaining.slice(match.index + matched.length);
    if (!unit && /^\s*(?:gb|tb|gib|tib|inch(?:es)?|hz|watts?)\b/.test(tail))
      return false;
    if (/^\s*(?:usd|eur|dollars?|euros?)\b/.test(tail)) {
      invalid = true;
      return true;
    }
    const value = priceValue(digits, unit);
    if (
      !unit &&
      !/(?:budget|price|ngan sach)/.test(comparison) &&
      value < 1_000
    )
      return false;
    if (
      !Number.isSafeInteger(value) ||
      (exclusiveBounds.test(comparison) && value === Number.MAX_SAFE_INTEGER)
    ) {
      invalid = true;
      return true;
    }
    const exclusive = exclusiveBounds.test(comparison);
    if (lowerBounds.test(comparison))
      intent.minPrice = Math.max(
        intent.minPrice ?? 0,
        value + Number(exclusive),
      );
    else
      intent.maxPrice = Math.min(
        intent.maxPrice ?? Infinity,
        value - Number(exclusive),
      );
    return true;
  });
  if (invalid || unresolvedMoney.test(remaining))
    return { problem: "priceClarify" };
  if (intent.minPrice !== undefined && intent.minPrice > intent.maxPrice)
    return { problem: "priceConflict" };

  // A sentence-final Vietnamese question particle is not an exclusion.
  const question = remaining.match(/\bkhong\s*\?+\s*$/);
  if (
    question &&
    /(?:^\s*co\b|\bco the\b|\bco\b.*\bnao\b|\bduoc\s*$)/.test(
      remaining.slice(0, question.index),
    )
  )
    erase(question.index, question.index + question[0].length);
  if (negativeRequirement.test(remaining) || accentedNegation.test(source))
    return { problem: "clarify" };

  const componentCategories = new Set();
  consume(exactSpecification, (match) => {
    const before = remaining.slice(0, match.index);
    if (
      /\b(?:at least|at most|under|over|minimum|maximum|it nhat|toi da|duoi|tren|tu)\s*$/.test(
        before,
      )
    )
      return false;
    const [, prefix, prefixValue, prefixUnit, suffixValue, suffixUnit, suffix] =
      match;
    const name = prefix ?? suffix;
    const attribute = /^(?:video memory|vram)$/.test(name)
      ? "vram"
      : /^(?:ram|memory(?: modules?)?|bo nho ram)$/.test(name)
        ? "ram"
        : "storage";
    if (/^(?:ram|memory modules?)$/.test(name)) componentCategories.add("ram");
    if (/^(?:ssds?|solid state drives?)$/.test(name))
      componentCategories.add("ssd");
    const spec = {
      attribute,
      value: Number((prefixValue ?? suffixValue).replace(",", ".")),
      unit: prefixUnit ?? suffixUnit,
    };
    const previous = intent.specifications.find(
      (entry) => entry.attribute === attribute,
    );
    if (previous)
      invalid ||= previous.value !== spec.value || previous.unit !== spec.unit;
    else intent.specifications.push(spec);
    return true;
  });
  if (
    invalid ||
    capacityRequirement.test(remaining) ||
    unsupportedNumericSpec.test(remaining)
  )
    return { problem: "clarify" };

  for (const [pattern, order] of [
    [descending, "desc"],
    [ascending, "asc"],
  ]) {
    consume(pattern, () => {
      invalid ||= Boolean(intent.order && intent.order !== order);
      intent.order = order;
      return true;
    });
  }
  if (invalid) return { problem: "clarify" };
  if (intent.order) consume(orderingCommand, () => true);

  const matches = new Set();
  const categoryTerms = [
    ...Object.entries(categoryAliases).map(([slug, term]) => ({ slug, term })),
    ...categories.flatMap(({ name, slug }) =>
      [name, slug].map((label) => ({
        slug,
        term: fold(label).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      })),
    ),
  ];
  // Match compound names such as 'card man hinh' before their shorter aliases.
  const alternatives = categoryTerms.sort(
    (a, b) => b.term.length - a.term.length,
  );
  const spans = [];
  if (alternatives.length) {
    const pattern = new RegExp(
      `\\b(?:${alternatives.map(({ term }) => `(${term})`).join("|")})\\b`,
      "g",
    );
    for (const match of remaining.matchAll(pattern)) {
      matches.add(alternatives[match.slice(1).findIndex(Boolean)].slug);
      spans.push({ start: match.index, end: match.index + match[0].length });
    }
  }
  const [componentCategory] = componentCategories;
  const standaloneComponent =
    !spans.length && intent.specifications.length === 1
      ? componentCategory
      : undefined;
  const quantity = extractRecommendationCount(
    () => remaining,
    spans,
    erase,
    Boolean(category || standaloneComponent),
    hasFramingOnly,
  );
  if (quantity.problem) return quantity;
  if (quantity.value !== undefined) {
    intent.count = quantity.value;
    intent.explicitCount = true;
  }
  for (const { start, end } of spans) erase(start, end, false);
  const hasUsage = !hasFramingOnly(remaining);
  // In a standalone component request, the capacity phrase can also name
  // the product type. A laptop with named RAM and SSD capacities remains a laptop.
  if (!hasUsage && !category && standaloneComponent)
    matches.add(standaloneComponent);
  if (matches.size > 1 && (!hasUsage || intent.order))
    return { problem: "clarify" };
  const promptCategory = matches.size === 1 ? [...matches][0] : undefined;
  if (category && promptCategory && category !== promptCategory)
    return { problem: "categoryConflict" };
  intent.category = category || promptCategory;

  if (hasUsage) {
    const categoryStart = spans[0]?.start;
    if (
      intent.explicitCount &&
      categoryStart !== undefined &&
      hasFramingOnly(fold(semantic.slice(0, categoryStart)))
    ) {
      semantic = semantic.slice(categoryStart);
    }
    intent.semanticQuery = semantic.trim().replace(/\s+/g, " ");
  } else if (
    !intent.category &&
    !intent.order &&
    !intent.specifications.length &&
    intent.maxPrice === undefined &&
    intent.minPrice === undefined
  )
    return { problem: "clarify" };
  return intent;
}
