import assert from "node:assert/strict";
import test from "node:test";
import { recommendationIntent } from "../src/recommendation-intent.js";

const categories = [
  { slug: "laptop", name: "Laptops" },
  { slug: "monitor", name: "Monitors" },
  { slug: "gpu", name: "Graphics Cards" },
  { slug: "ssd", name: "Solid State Drives" },
  { slug: "ram", name: "Memory" },
];
const intent = (query, category = "", maxPrice) =>
  recommendationIntent(query, categories, category, maxPrice);

test("reads listing commands as explicit quantities independently of price and hardware numbers", () => {
  for (const prefix of [
    "List me",
    "List",
    "Show me",
    "Give me",
    "Recommend",
    "Top",
    "Liệt kê",
    "Cho tôi",
    "Gợi ý",
    "Tìm giúp tôi",
  ]) {
    const parsed = intent(
      `${prefix} 4 laptops price less than 30000000 with 16 GB RAM`,
    );
    assert.equal(parsed.count, 4, prefix);
    assert.equal(parsed.explicitCount, true, prefix);
    assert.equal(parsed.category, "laptop", prefix);
    assert.equal(parsed.maxPrice, 29_999_999, prefix);
    assert.equal(parsed.semanticQuery, undefined, prefix);
    assert.deepEqual(parsed.specifications, [
      { attribute: "ram", value: 16, unit: "gb" },
    ]);
  }
  const defaultCount = intent("List me laptops priced less than 30000000");
  assert.equal(defaultCount.count, 3);
  assert.equal(defaultCount.explicitCount, false);
  assert.equal(defaultCount.semanticQuery, undefined);
});

test("extracts bilingual count, category and price order without sending sort-only text to inference", () => {
  for (const [query, count, category, order] of [
    ["Top 5 những laptop mắc nhất", 5, "laptop", "desc"],
    ["Top 5 laptop đắt nhất", 5, "laptop", "desc"],
    ["TOP 5 LAPTOP GIA CAO NHAT", 5, "laptop", "desc"],
    ["Top 5 most expensive laptops", 5, "laptop", "desc"],
    ["Top 3 laptop re nhat", 3, "laptop", "asc"],
    ["5 lowest-priced monitors", 5, "monitor", "asc"],
    ["Gợi ý 4 card màn hình giá thấp nhất", 4, "gpu", "asc"],
    ["Rank four notebooks from lowest price", 4, "laptop", "asc"],
    ["Sort three monitors from the highest price", 3, "monitor", "desc"],
    ["Find five laptops, cheapest first", 5, "laptop", "asc"],
    ["Từ rẻ đến đắt, laptop rẻ nhất", 3, "laptop", "asc"],
    ["Sắp xếp bốn màn hình từ đắt đến rẻ", 4, "monitor", "desc"],
    ["100 cheapest laptops", 100, "laptop", "asc"],
    ["Recommend 5 monitors", 5, "monitor", undefined],
  ]) {
    const parsed = intent(query);
    assert.equal(parsed.count, count, query);
    assert.equal(parsed.category, category, query);
    assert.equal(parsed.order, order, query);
    assert.equal(parsed.semanticQuery, undefined, query);
  }
});

test("keeps original language for usage and defaults to three", () => {
  assert.equal(
    intent("Gợi ý 4 laptop để lập trình").semanticQuery,
    "laptop để lập trình",
  );
  assert.equal(intent("Cho tôi 3 laptop phù hợp để học tập").count, 3);
  const query = "Laptop phù hợp cho sinh viên";
  assert.equal(intent(query).semanticQuery, query);
  assert.equal(intent(query).count, 3);
  assert.equal(intent(query).explicitCount, false);
  assert.ok(
    intent("A laptop not only for work but also for travel").semanticQuery,
  );
  assert.ok(
    intent("Tôi cần laptop nhẹ không chỉ để làm việc mà còn để đi xa")
      .semanticQuery,
  );
  assert.equal(
    intent("Find four notebooks costing less than 30000000 VND for photo editing")
      .semanticQuery,
    "notebooks for photo editing",
  );
  assert.equal(
    intent("Rank four notebooks for road trips from lowest price").semanticQuery,
    "notebooks for road trips",
  );
});

test("quantity generalizes by its relationship to a product noun or counting marker", () => {
  const rows = [
    ["Tôi muốn tìm 4 cái laptop có giá dưới 30 triệu", 4, "laptop", 29_999_999],
    ["Có 4 laptop nào dưới 30 triệu không?", 4, "laptop", 29_999_999],
    [
      "toi dang xem bon chiec may tinh xach tay it hon 30 trieu",
      4,
      "laptop",
      29_999_999,
    ],
    ["BỐN LAPTOP DƯỚI 30 TRIỆU", 4, "laptop", 29_999_999],
    ["Find 4 laptops priced below 30 million VND", 4, "laptop", 29_999_999],
    ["Show 4 notebooks costing less than 30000000 VND", 4, "laptop", 29_999_999],
    ["Find two monitors that cost at most 5 million VND", 2, "monitor", 5_000_000],
    ["I need four laptops below 30000000 VND", 4, "laptop", 29_999_999],
    ["Could you pick twenty-one laptops?", 21, "laptop", undefined],
    ["Laptops, quantity: five", 5, "laptop", undefined],
    ["Monitors under 5 million VND, two please", 2, "monitor", 4_999_999],
    ["Màn hình tối đa 5 triệu, hai cái nhé", 2, "monitor", 5_000_000],
    ["Xem giúp mình mười lăm màn hình nhé", 15, "monitor", undefined],
    [
      "Could you select one notebook under 30,000,000 VND?",
      1,
      "laptop",
      29_999_999,
    ],
    ["Laptop nhé, số lượng: 2", 2, "laptop", undefined],
  ];
  for (const [prompt, quantity, category, maxPrice] of rows) {
    const parsed = intent(prompt);
    assert.equal(parsed.count, quantity, prompt);
    assert.equal(parsed.explicitCount, true, prompt);
    assert.equal(parsed.category, category, prompt);
    assert.equal(parsed.maxPrice, maxPrice, prompt);
    assert.equal(parsed.semanticQuery, undefined, prompt);
  }
  assert.equal(
    recommendationIntent("4 chiếc laptop dưới 30 triệu", [], "").count,
    4,
    "built-in category aliases do not require the category request to finish first",
  );
});

test("distinguishes quantities from exact capacities, model numbers, and unsupported dimensions", () => {
  const exact = intent("Tìm giúp mình năm laptop RAM 32GB dưới 30 triệu");
  assert.equal(exact.count, 5);
  assert.equal(exact.maxPrice, 29_999_999);
  assert.deepEqual(exact.specifications, [
    { attribute: "ram", value: 32, unit: "gb" },
  ]);
  assert.equal(exact.semanticQuery, undefined);
  const semantic = intent(
    "I'd like four portable laptops for reading documents",
  );
  assert.equal(semantic.count, 4);
  assert.match(
    semantic.semanticQuery,
    /portable laptops for reading documents/,
  );
  for (const prompt of [
    "RTX 4090 GPUs for rendering",
    "Laptop model 14",
    "XPS 13 laptops",
    "Laptop with 32 GB RAM",
  ]) {
    assert.equal(intent(prompt).count, 3, prompt);
    assert.equal(intent(prompt).explicitCount, false, prompt);
  }
  assert.equal(intent("Find two 14-inch laptops").problem, "clarify");
});

test("asks for clarification when an explicit quantity or bound is invalid or contradictory", () => {
  for (const prompt of [
    "Top 0 laptop",
    "Top -4 laptops",
    "2.5 laptops",
    "2-4 laptops",
    "Top 2 to 4 laptops",
    "Hai hoặc bốn laptop",
    "At least four laptops",
    "Top 3, quantity 5 laptops",
    "A few laptops",
    "Find one hundred and four laptops",
    "Laptops, quantity one hundred",
    "9007199254740992 laptops",
  ]) {
    assert.equal(intent(prompt).problem, "quantityConflict", prompt);
  }
  assert.equal(
    intent("Laptops above 25 million VND and below 20 million VND").problem,
    "priceConflict",
  );
  assert.equal(intent("Laptop with 16 GB RAM or 32 GB RAM").problem, "clarify");
  assert.equal(
    intent("Có máy tính nào không cần laptop không?").problem,
    "clarify",
  );
});

test("intersects prompt price boundaries with the form budget", () => {
  assert.equal(intent("Top 5 laptop dưới 20 triệu đồng").maxPrice, 19_999_999);
  const bounded = intent(
    "Top 5 laptop giá cao nhất từ 16,5 triệu, không quá 20 triệu",
    "laptop",
    18_500_000,
  );
  assert.equal(bounded.minPrice, 16_500_000);
  assert.equal(bounded.maxPrice, 18_500_000);
  assert.equal(bounded.order, "desc");
  assert.equal(bounded.semanticQuery, undefined);
  assert.equal(
    intent("Cheapest laptop over 16,000,000 VND").minPrice,
    16_000_001,
  );
  assert.equal(
    intent("Cheapest laptop no more than 20 million VND").maxPrice,
    20_000_000,
  );
  assert.equal(intent("Top 5 laptops", "monitor").problem, "categoryConflict");
});

test("extracts named exact capacities and still guards unsupported capacities and negation", () => {
  const query = "3 highest-priced laptops with 32 GB RAM and 1 TB SSD";
  assert.deepEqual(intent(query).specifications, [
    { attribute: "ram", value: 32, unit: "gb" },
    { attribute: "storage", value: 1, unit: "tb" },
  ]);
  assert.equal(intent(query).semanticQuery, undefined);
  assert.deepEqual(intent("2 cheapest GPUs with 16 GB VRAM").specifications, [
    { attribute: "vram", value: 16, unit: "gb" },
  ]);
  assert.equal(intent("Top 3 cheapest 1 TB SSDs").category, "ssd");
  assert.equal(intent("Recommend 4 RAM 32 GB").category, "ram");
  for (const unsupported of [
    "Laptop with 64 GB",
    "Laptop with at least 16 GB RAM",
    "Laptop without 16 GB RAM",
    "Không cần laptop",
    "Đừng gợi ý laptop",
    "Top 5 cheapest most expensive laptops",
  ]) {
    assert.equal(intent(unsupported).problem, "clarify", unsupported);
  }
});
