const english = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const tens = [
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
];
const vietnamese = [
  "khong",
  "mot",
  "hai",
  "ba",
  "bon",
  "nam",
  "sau",
  "bay",
  "tam",
  "chin",
];

const words = new Map(english.map((word, value) => [word, value]));
vietnamese.forEach((word, value) => words.set(word, value));
words.set("muoi", 10);
for (let ten = 1; ten <= 9; ten++) {
  const vnTen = ten === 1 ? "muoi" : `${vietnamese[ten]} muoi`;
  if (ten > 1) {
    words.set(vnTen, ten * 10);
    words.set(tens[ten - 2], ten * 10);
  }
  for (let one = 1; one <= 9; one++) {
    const value = ten * 10 + one;
    words.set(`${vnTen} ${vietnamese[one]}`, value);
    if (one === 4) words.set(`${vnTen} tu`, value);
    if (one === 5) words.set(`${vnTen} lam`, value);
    if (ten > 1) words.set(`${tens[ten - 2]} ${english[one]}`, value);
  }
}

const spelled = [...words.keys()]
  .sort((a, b) => b.length - a.length)
  .map((word) => word.replaceAll(" ", "[\\s-]+"))
  .join("|");
const amount = String.raw`(?:[+-]?\d+(?:[.,]\d+)?|${spelled})`;
const count = String.raw`(?<![\w.-])(${amount})(?![\w]|[.,]\d)`;
const classifier = "cai|chiec|may|san pham|units?|pieces?";
const nounModifiers = String.raw`(?:${classifier}|of|the|nhung|cac)`;
const connector = String.raw`(?:-|to|through|or|and|den|hoac|hay|va)`;
const qualifier =
  /\b(?:about|around|roughly|at least|at most|up to|from|it nhat|toi da|khoang|tu)\s*$/;
const numberScale =
  /\b(?:hundred|thousand|dozen|tram|nghin|ngan|ta)(?:\s+(?:and|le|linh))?\s*$/;
const modelPrefix =
  /\b(?:model(?: no)?|series|gen(?:eration)?|version|rtx|gtx|rx|xps|doi|dong)\s*$/;
const numberSuffix =
  /^\s*(?:gb|tb|gib|tib|inch(?:es)?|hz|khz|w|vnd|dong|trieu|million|nghin|ngan)\b/;
const beforeCategory = new RegExp(
  String.raw`${count}\s+(?:${nounModifiers}\s+)*$`,
);
const beforeModifiers = new RegExp(
  String.raw`${count}\s+((?:[a-z]+(?:-[a-z]+)?\s+){1,2})$`,
);
const nonModifier =
  /\b(?:to|through|or|and|for|of|below|under|above|over|with|den|hoac|hay|va|cho|voi|duoi|tren|khong)\b/;
const rangeBeforeCategory = new RegExp(
  String.raw`\b${amount}\s*${connector}\s*${amount}\s+(?:${nounModifiers}\s+)*$`,
);
const rangeAfter = new RegExp(String.raw`^\s*${connector}\s*${amount}(?!\w)`);
const labeledCount = new RegExp(
  String.raw`\b(?:top(?:\s+|-(?=\w))|(?:quantity|count|so luong)\s*[:=]?\s*)${count}`,
  "g",
);
const countedUnits = new RegExp(
  String.raw`${count}\s+(?:${classifier})\b`,
  "g",
);
const countAfterCategory = new RegExp(
  String.raw`^\s*[,;:]\s*${count}(?=\s*(?:please|nhe|nha|voi)\b|\s*[.!?]*\s*$)`,
);
const unsupportedWordsBeforeCategory = new RegExp(
  String.raw`\b(?:hundred|thousand|dozen|half|few|several|couple of|tram|nghin|ngan|ta|nua|vai)\s+(?:${nounModifiers}\s+)*$`,
);

function valueOf(text) {
  return (
    words.get(text.replace(/[\s-]+/g, " ")) ?? Number(text.replace(",", "."))
  );
}

// Quantity is licensed by a category noun, a counting unit, or an explicit
// count marker. Introductory wording is irrelevant to those relationships.
export function extractRecommendationCount(
  getText,
  categories,
  erase,
  hasCategory,
  hasFramingOnly,
) {
  const values = new Set();
  let ambiguous = false;
  function take(value, start, end) {
    const text = getText();
    const before = text.slice(0, start);
    const after = text.slice(end);
    if (numberSuffix.test(after)) return;
    ambiguous ||=
      qualifier.test(before) ||
      numberScale.test(before) ||
      rangeAfter.test(after) ||
      /^\s+(?:hundred|thousand|dozen|tram|nghin|ngan|ta)\b/.test(after);
    values.add(valueOf(value));
    erase(start, end);
  }

  for (const match of getText().matchAll(labeledCount)) {
    take(match[1], match.index, match.index + match[0].length);
  }
  for (const { start, end } of categories) {
    const before = getText().slice(0, start);
    const match = before.match(beforeCategory);
    const range = before.match(rangeBeforeCategory);
    ambiguous ||=
      (range && (!match || range.index < match.index)) ||
      unsupportedWordsBeforeCategory.test(before);
    if (match && !modelPrefix.test(before.slice(0, match.index))) {
      take(match[1], match.index, start);
    } else if (!match) {
      const modified = before.match(beforeModifiers);
      if (
        modified &&
        !nonModifier.test(modified[2]) &&
        hasFramingOnly(
          before
            .slice(0, modified.index)
            .split(/[.!?;,]/)
            .at(-1),
        )
      ) {
        take(modified[1], modified.index, modified.index + modified[1].length);
      }
    }
    const trailing = getText().slice(end).match(countAfterCategory);
    if (trailing) take(trailing[1], end, end + trailing[0].length);
  }
  if (categories.length || hasCategory) {
    for (const match of getText().matchAll(countedUnits)) {
      // The adjacent-category pass already handles a classifier next to its noun.
      take(match[1], match.index, match.index + match[0].length);
    }
  }
  if (!values.size && hasCategory) {
    const standalone = new RegExp(count, "g");
    for (const match of getText().matchAll(standalone)) {
      const end = match.index + match[0].length;
      if (
        hasFramingOnly(getText().slice(0, match.index) + getText().slice(end))
      ) {
        take(match[1], match.index, end);
      }
    }
  }
  const [value] = values;
  if (
    ambiguous ||
    values.size > 1 ||
    (values.size && (!Number.isSafeInteger(value) || value < 1))
  ) {
    return { problem: "quantityConflict" };
  }
  return values.size ? { value } : {};
}
