import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { createServer } from "vite";

const seed = JSON.parse(
  readFileSync(new URL("../../backend/seeds/catalog.json", import.meta.url)),
);
const portability = "A portable notebook for reading documents while I travel";
const travelAndWork = "Tôi cần laptop nhẹ không chỉ để làm việc mà còn để mang đi du lịch";
const gpuNeed = "Tôi muốn chơi trò chơi và dựng cảnh ba chiều";
const panel = (page) =>
  page.getByRole("region", { name: "AI product recommendations" });
const results = (page) =>
  panel(page).getByRole("list", { name: "Recommended products" });
const status = (page) => panel(page).getByRole("status");

async function open(page, url = "/products") {
  await page.goto(url);
  await expect(page.locator(".product-card").first()).toBeVisible();
  const toggle = panel(page).getByRole("button", {
    name: "AI product recommendations",
  });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

async function ask(page, query) {
  await panel(page).getByRole("textbox").fill(query);
  await panel(page)
    .getByRole("button", { name: "Get recommendations" })
    .click();
}

async function catalogOffers(page, category, { matches = () => true, min = 0, max = Infinity } = {}) {
  const offers = [];
  let pageNumber = 1;
  let totalPages;
  do {
    const response = await page.request.get("/api/v1/products", {
      params: { category, page: pageNumber++, pageSize: 100, sort: "name_asc" },
    });
    expect(response.ok()).toBe(true);
    const listing = await response.json();
    totalPages = listing.meta.totalPages;
    for (const product of listing.data) {
      const available = product.variants.filter((variant) =>
        variant.isAvailable && variant.priceVnd >= min && variant.priceVnd <= max && matches(variant),
      );
      const price = Math.min(...available.map((variant) => variant.priceVnd));
      if (available.length) {
        offers.push({ name: product.name, path: `/products/${product.slug}`, price });
      }
    }
  } while (pageNumber <= totalPages);
  return offers;
}

async function checkResultPages(page, expected, requested = expected.length) {
  const links = results(page).getByRole("link");
  const pagination = panel(page).getByRole("navigation", { name: "Recommendation pagination" });
  await expect(status(page)).toHaveText(expected.length
    ? `${expected.length} recommended ${expected.length === 1 ? "product" : "products"}${expected.length < requested ? ` (${requested} requested)` : ""}`
    : new RegExp(`No suitable products available.*0 of ${requested} requested`));
  if (!expected.length) {
    await expect(pagination).toHaveCount(0);
    return;
  }
  await expect(pagination).toContainText(`${expected.length} results`);
  const displayed = new Set();
  for (let i = 0; i < expected.length; i += 3) {
    const current = expected.slice(i, i + 3);
    if (i) await pagination.getByRole("button", { name: "Next page" }).click();
    await expect(links).toHaveCount(current.length);
    for (const [index, { name, path, price }] of current.entries()) {
      const link = links.nth(index);
      await expect(link).toHaveAttribute("href", path);
      await expect(link).toContainText(name);
      await expect(link).toContainText(`${price.toLocaleString("en-US")}₫ · In stock`);
      displayed.add(path);
    }
  }
  await expect(pagination.getByRole("button", { name: "Next page" })).toBeDisabled();
  expect(displayed.size).toBe(expected.length);
}

const listingPrompt = (count) =>
  `List me ${count} ${count === 1 ? "laptop" : "laptops"} price less than 30000000`;

test("Bilingual quantity paraphrases use Catalog variant eligibility and the full requested result set", async ({ page }, testInfo) => {
  await open(page);
  const laptops = await catalogOffers(page, "laptop", { max: 29_999_999 });
  const laptops32 = await catalogOffers(page, "laptop", {
    max: 29_999_999, matches: ({ attributes }) => attributes.memory === "32 GB",
  });
  const monitors = await catalogOffers(page, "monitor", { max: 5_000_000 });
  expect(laptops.length).toBeGreaterThanOrEqual(5);
  expect(laptops32.length).toBeGreaterThan(0);
  expect(monitors.length).toBeGreaterThanOrEqual(2);
  const examples = [
    ["Tôi muốn tìm 4 cái laptop có giá dưới 30 triệu", 4, laptops],
    ["Có bốn chiếc laptop nào dưới 30 triệu không?", 4, laptops],
    ["toi dang xem hai may tinh xach tay it hon 30 trieu", 2, laptops],
    ["Would you pick one notebook under 30,000,000 VND?", 1, laptops],
    ["Laptops below 30000000 VND, three please", 3, laptops],
    ["Could I see five notebooks for under 30 million VND?", 5, laptops],
    ["Tìm 5 laptop RAM 32GB dưới 30 triệu", 5, laptops32],
    ["Màn hình tối đa 5 triệu, hai cái nhé", 2, monitors],
    ["Laptops below 30 million VND, quantity eleven", 11, laptops],
  ];
  const workers = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  const observations = [];
  for (const [prompt, count, eligible] of examples) {
    await ask(page, prompt);
    await expect(panel(page).getByRole("button", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
    const expected = eligible.slice(0, count);
    await checkResultPages(page, expected, count);
    observations.push({ prompt, requested: count, count: expected.length, eligible: eligible.length, results: expected });
  }
  expect(workers).toEqual([]);
  await testInfo.attach("Catalog eligibility and Top-K", {
    body: JSON.stringify(observations, null, 2), contentType: "application/json",
  });
});

test("Minimum and maximum price plus capacity filter the variant before price ranking", async ({ page }) => {
  await open(page);
  const ui = panel(page);
  await ui.getByLabel("Product category").selectOption("laptop");
  await ui.getByLabel("Maximum budget (VND)").fill("25000000");
  const options = { min: 19_000_000, max: 25_000_000 };
  const range = await catalogOffers(page, "laptop", options);
  const lowest = new Map((await catalogOffers(page, "laptop")).map(({ path, price }) => [path, price]));
  const ascending = range.toSorted((a, b) => a.price - b.price).slice(0, 4);
  expect(ascending.some(({ path, price }) => lowest.get(path) < options.min && price >= options.min)).toBe(true);
  await ask(page, "Laptop rẻ nhất, số lượng bốn, từ 19 triệu và dưới 27 triệu");
  await checkResultPages(page, ascending, 4);

  const exact = await catalogOffers(page, "laptop", {
    ...options, matches: ({ attributes }) => attributes.memory === "32 GB" && attributes.storage === "1 TB SSD",
  });
  const descending = exact.toSorted((a, b) => b.price - a.price).slice(0, 4);
  await ask(page, "Show four highest-priced notebooks with 32 GB RAM, 1 TB SSD, at least 19 million and below 27 million VND");
  await checkResultPages(page, descending, 4);
  await ask(page, "Laptops over 26 million VND");
  await expect(status(page)).toHaveText("The minimum price exceeds the allowed maximum price.");
  await ask(page, "Top 2–4 laptops");
  await expect(status(page)).toHaveText("Enter one exact positive quantity, for example 4 laptops.");
});

test("Consecutive and fresh listing commands honor the latest Top-K and reset page one", async ({ page }) => {
  await open(page);
  const laptops = await catalogOffers(page, "laptop", { max: 29_999_999 });
  expect(laptops.length).toBeGreaterThanOrEqual(5);
  const workers = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  const currentPage = () =>
    panel(page).getByRole("navigation", { name: "Recommendation pagination" })
      .locator('[aria-current="page"]');
  const check = async (count) => {
    await ask(page, listingPrompt(count));
    await expect(currentPage()).toHaveAccessibleName("Page 1");
    await checkResultPages(page, laptops.slice(0, count));
    await expect(currentPage()).toHaveAccessibleName(count > 3 ? "Page 2" : "Page 1");
  };
  for (const count of [3, 2, 4, 5, 1, 1]) await check(count);
  for (const count of [3, 2, 4, 5, 1]) {
    await open(page);
    await check(count);
  }
  expect(workers).toEqual([]);
});

test("A superseded request keeps previous results in place and cannot overwrite updated intent", async ({ page }) => {
  await open(page);
  await ask(page, "Liệt kê 5 laptop");
  const pagination = panel(page).getByRole("navigation", { name: "Recommendation pagination" });
  await expect(status(page)).toHaveText("5 recommended products");
  await pagination.getByRole("button", { name: "Page 2" }).click();
  const prior = results(page).locator("li");
  await expect(prior).toHaveCount(2);
  const priorProducts = await prior.allTextContents();
  await panel(page).locator(".recommendation-output").evaluate(async (node) => {
    await Promise.allSettled(node.getAnimations({ subtree: true }).map((animation) => animation.finished));
  });

  const held = Promise.withResolvers();
  const release = Promise.withResolvers();
  const finished = Promise.withResolvers();
  await page.route((url) => url.pathname === "/api/v1/products" &&
    url.searchParams.get("pageSize") === "64" && url.searchParams.get("maxPrice") === "29999999", async (route) => {
    held.resolve();
    await release.promise;
    await route.continue().catch(() => {});
    finished.resolve();
  });
  try {
    await ask(page, listingPrompt(4));
    await held.promise;
    await expect(status(page)).toHaveText("Checking the catalog… · Previous results");
    const output = panel(page).locator(".recommendation-output");
    await expect(output).toHaveAttribute("inert", "");
    expect(await output.locator("li").allTextContents()).toEqual(priorProducts);
    await expect(output.locator('[aria-current="page"]')).toHaveAttribute("aria-label", "Page 2");
    const monitors = await catalogOffers(page, "monitor");
    const ordered = monitors.toSorted((a, b) => a.price - b.price);
    await panel(page).getByLabel("Product category").selectOption("monitor");
    await panel(page).getByLabel("Maximum budget (VND)").fill(String(ordered[2].price));
    await ask(page, "Tìm giúp tôi 2 màn hình rẻ nhất");
    await checkResultPages(page, ordered.slice(0, 2));
    release.resolve();
    await finished.promise;
    await checkResultPages(page, ordered.slice(0, 2));
    await ask(page, "Show me 2 highest-priced monitors");
    await checkResultPages(page, ordered.slice(0, 3).reverse().slice(0, 2));
    await panel(page).getByLabel("Maximum budget (VND)").fill(String(ordered[0].price));
    await ask(page, "Give me 2 cheapest monitors");
    await checkResultPages(page, ordered.slice(0, 1), 2);
  } finally {
    release.resolve();
  }
});

test("A newer usage request ignores obsolete worker messages and reuses its model", async ({ page }) => {
  test.setTimeout(90_000);
  const loading = Promise.withResolvers();
  const release = Promise.withResolvers();
  const downloads = [];
  await page.route("**/onnx/model_quantized.onnx", async (route) => {
    downloads.push(route.request().url());
    loading.resolve();
    await release.promise;
    await route.continue();
  });
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    const jobs = (window.recommendationJobs = []);
    Worker.prototype.postMessage = function (payload, ...args) {
      if (payload.requestId) {
        jobs.push(payload.requestId);
        if (jobs.length === 2) {
          this.dispatchEvent(new MessageEvent("message", {
            data: { requestId: jobs[0], status: "done", ids: [] },
          }));
        }
      }
      return post.call(this, payload, ...args);
    };
  });
  const workers = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  try {
    await open(page);
    await ask(page, portability);
    await loading.promise;
    await expect(status(page)).toContainText("Loading the on-device model");
    await ask(page, "Gợi ý 4 laptop để lập trình");
    await expect.poll(() => page.evaluate(() => window.recommendationJobs.length)).toBe(2);
    await expect(status(page)).toHaveText("Waiting for the current model request to finish…");
  } finally {
    release.resolve();
  }
  await expect(status(page)).toHaveText("4 recommended products", { timeout: 45_000 });
  const pagination = panel(page).getByRole("navigation", { name: "Recommendation pagination" });
  await pagination.getByRole("button", { name: "Page 2" }).click();
  await expect(results(page).getByRole("link")).toHaveCount(1);
  expect(await page.evaluate(() => window.recommendationJobs.length)).toBe(2);
  await ask(page, portability);
  await expect(status(page)).toHaveText("3 recommended products");
  expect(workers).toHaveLength(1);
  expect(downloads).toHaveLength(1);
});

for (const [theme, width, reducedMotion] of [
  ["dark", 1440, "no-preference"],
  ["light", 390, "reduce"],
]) {
  test(`Recommendation processing preserves layout in ${theme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion });
    await page.addInitScript((selection) => {
      localStorage.setItem("obsidian-theme", selection);
      window.measureRecommendation = () => {
        const box = (selector) => document.querySelector(selector).getBoundingClientRect();
        return [scrollY, box(".recommendation-form").height,
          box(".recommendation-filters button[type=submit]").top,
          box(".catalog-layout").top];
      };
    }, theme);
    await open(page);
    const recommendation = panel(page);
    const output = recommendation.locator(".recommendation-output");
    const button = recommendation.getByRole("button", { name: "Get recommendations" });
    await recommendation.evaluate(async (node) => {
      await Promise.allSettled(node.getAnimations({ subtree: true }).map((animation) => animation.finished));
    });
    await page.evaluate(() => {
      window.recommendationForm = document.querySelector(".recommendation-form");
      window.catalogGrid = document.querySelector(".catalog-results .product-grid");
    });
    let pending;
    await page.route((url) => url.pathname === "/api/v1/products" && url.searchParams.get("pageSize") === "64",
      async (route) => {
        const { started, release, fail } = pending;
        started.resolve();
        await release.promise;
        if (fail) await route.fulfill({ status: 503, json: {} });
        else await route.continue();
      });

    for (const [prompt, expected, fail] of [
      [listingPrompt(3), "3 recommended products", false],
      [listingPrompt(2), "2 recommended products", false],
      [listingPrompt(4), undefined, true],
      ["List me 4 laptops under 1 VND", /No suitable products available.*0 of 4 requested/, false],
    ]) {
      const started = Promise.withResolvers();
      const release = Promise.withResolvers();
      pending = { started, release, fail };
      await recommendation.getByRole("textbox").fill(prompt);
      await button.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
      const baseline = await page.evaluate(() => window.measureRecommendation());
      try {
        await button.click();
        await started.promise;
        await expect(button).toHaveAttribute("aria-busy", "true");
        const frames = await page.evaluate(async () => {
          const frames = [];
          for (let index = 0; index < 8; index++) {
            await new Promise(requestAnimationFrame);
            frames.push(window.measureRecommendation());
          }
          return frames;
        });
        for (const frame of frames) {
          const largestShift = Math.max(...frame.map((value, index) => Math.abs(value - baseline[index])));
          expect(largestShift, `${prompt}: frame ${frame} compared with ${baseline}`).toBeLessThanOrEqual(1);
        }
      } finally {
        release.resolve();
      }
      if (fail) await expect(recommendation.getByRole("alert")).toContainText("temporarily unavailable");
      else await expect(status(page)).toHaveText(expected);
      await output.evaluate(async (node) => {
        await Promise.allSettled(node.getAnimations({ subtree: true }).map((animation) => animation.finished));
      });
      expect(await page.evaluate((y) => Math.abs(scrollY - y), baseline[0])).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() =>
        document.querySelector(".recommendation-form") === window.recommendationForm &&
        document.querySelector(".catalog-results .product-grid") === window.catalogGrid,
      )).toBe(true);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page).toHaveURL(/\/products$/);
    }
  });
}

test("Bilingual price queries match the whole catalog and paginate without requests or model runs", async ({ page }) => {
  await open(page);
  const laptops = await catalogOffers(page, "laptop");
  const expensive = laptops.toSorted((a, b) => b.price - a.price).slice(0, 5);
  const inexpensive = laptops.toSorted((a, b) => a.price - b.price).slice(0, 3);
  const monitors = (await catalogOffers(page, "monitor")).sort((a, b) => a.price - b.price).slice(0, 5);
  expect(expensive).toHaveLength(5);
  expect(monitors).toHaveLength(5);
  const requests = [];
  const workers = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/products")) requests.push(request.url());
  });
  for (const query of [
    "Top 5 những laptop mắc nhất",
    "Top 5 laptop đắt nhất",
    "Top 5 laptop gia cao nhat",
    "Top 5 most expensive laptops",
  ]) {
    await ask(page, query);
    await expect(status(page)).toHaveText("5 recommended products");
    const requestCount = requests.length;
    await checkResultPages(page, expensive);
    const pagination = panel(page).getByRole("navigation", { name: "Recommendation pagination" });
    await expect(pagination.getByRole("button", { name: "Page 2" })).toHaveAttribute("aria-current", "page");
    await pagination.getByRole("button", { name: "Previous page" }).click();
    await expect(results(page).getByRole("link").first()).toHaveAttribute("href", expensive[0].path);
    expect(requests).toHaveLength(requestCount);
  }
  await ask(page, "Top 3 laptop rẻ nhất");
  await checkResultPages(page, inexpensive);
  await ask(page, "5 cheapest monitors");
  await checkResultPages(page, monitors);
  await ask(page, "Top 5 laptop dưới 20 triệu");
  await checkResultPages(page, laptops.filter(({ price }) => price < 20_000_000).slice(0, 5), 5);
  await panel(page).getByLabel("Product category").selectOption("laptop");
  await panel(page).getByLabel("Maximum budget (VND)").fill("18500000");
  await ask(page, "Top 5 laptop giá cao nhất từ 16,5 triệu, không quá 20 triệu đồng");
  const bounded = (await catalogOffers(page, "laptop", { min: 16_500_000, max: 18_500_000 }))
    .sort((a, b) => b.price - a.price).slice(0, 5);
  expect(bounded.length).toBeGreaterThan(0);
  expect(bounded.length).toBeLessThan(5);
  await checkResultPages(page, bounded, 5);
  await ask(page, "5 cheapest monitors");
  await expect(status(page)).toHaveText("The requested product category does not match the selected category.");
  await expect(results(page)).toHaveCount(0);
  expect(workers).toEqual([]);
});

test("Price sorting uses the stocked variant meeting exact RAM and storage constraints", async ({ page }) => {
  await open(page);
  const exact = await catalogOffers(page, "laptop", {
    matches: ({ attributes }) => attributes.memory === "32 GB" && attributes.storage === "1 TB SSD",
  });
  expect(exact.length).toBeGreaterThanOrEqual(3);
  await ask(page, "Top 3 cheapest laptops with 32 GB RAM and 1 TB SSD");
  await checkResultPages(page, exact.sort((a, b) => a.price - b.price).slice(0, 3));
  await ask(page, "Top 5 laptop đắt nhất RAM 64 GB");
  const unsupported = await catalogOffers(page, "laptop", {
    matches: ({ attributes }) => attributes.memory === "64 GB",
  });
  await checkResultPages(page, unsupported.sort((a, b) => b.price - a.price).slice(0, 5), 5);
  await ask(page, "Top 3 cheapest 1 TB SSDs");
  const drives = await catalogOffers(page, "ssd", {
    matches: ({ attributes }) => attributes.capacity === "1 TB",
  });
  expect(drives.length).toBeGreaterThanOrEqual(3);
  await checkResultPages(page, drives.sort((a, b) => a.price - b.price).slice(0, 3));
});

test("Usage searches honor explicit Top-K and sort the relevant set when requested", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const postMessage = Worker.prototype.postMessage;
    window.recommendationRuns = 0;
    window.matchedProductIds = [];
    Worker.prototype.postMessage = function (payload, ...rest) {
      if (payload?.query && Array.isArray(payload.candidates)) {
        window.recommendationRuns++;
        const capture = ({ data }) => {
          if (data.status === "done") window.matchedProductIds = data.ids;
          if (data.status === "done" || data.status === "failed")
            this.removeEventListener("message", capture);
        };
        this.addEventListener("message", capture);
      }
      return postMessage.call(this, payload, ...rest);
    };
  });
  await open(page);
  await ask(page, "Bạn có thể chọn bốn chiếc laptop để lập trình không?");
  await expect(status(page)).toHaveText("4 recommended products", { timeout: 45_000 });
  const pagination = panel(page).getByRole("navigation", { name: "Recommendation pagination" });
  const links = results(page).getByRole("link");
  const firstPage = await links.evaluateAll((items) => items.map((item) => item.pathname));
  expect(firstPage).toHaveLength(3);
  await pagination.getByRole("button", { name: "Next page" }).click();
  await expect(links).toHaveCount(1);
  expect(firstPage).not.toContain(await links.first().getAttribute("href"));
  expect(await page.evaluate(() => window.recommendationRuns)).toBe(1);
  await ask(page, "Laptop phù hợp cho sinh viên");
  await expect(status(page)).toHaveText("3 recommended products");
  await expect(pagination.getByRole("button", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
  await ask(page, "Top 4 laptop để lập trình giá cao nhất");
  await expect(status(page)).toHaveText("4 recommended products");
  const ids = new Set(await page.evaluate(() => window.matchedProductIds));
  const response = await page.request.get("/api/v1/products?category=laptop&pageSize=100");
  expect(response.ok()).toBe(true);
  const { data } = await response.json();
  const matching = new Set(data.filter(({ id }) => ids.has(id)).map(({ slug }) => `/products/${slug}`));
  const candidates = (await catalogOffers(page, "laptop")).filter(({ path }) => matching.has(path));
  await checkResultPages(page, candidates.sort((a, b) => b.price - a.price).slice(0, 4), 4);
  expect(await page.evaluate(() => window.recommendationRuns)).toBe(3);
});

test("Recommendation filters align in one row and stack without overflow", async ({ page }) => {
  await open(page);
  const filters = panel(page).locator(".recommendation-filters");
  await expect(filters.getByLabel("Product category")).toBeVisible();
  await expect(filters.getByLabel("Maximum budget (VND)")).toBeVisible();
  await expect(filters.getByRole("button", { name: "Get recommendations" })).toBeVisible();

  for (const width of [1440, 721, 720, 390, 375]) {
    await page.setViewportSize({ width, height: 1000 });
    const [category, budget, submit] = await filters.evaluate((element) => [
      element.querySelector("select[name=category]"),
      element.querySelector("input[name=budget]"),
      element.querySelector("button[type=submit]"),
    ].map((control) => control?.getBoundingClientRect().toJSON() ?? null));
    expect(category).not.toBeNull();
    expect(budget).not.toBeNull();
    expect(submit).not.toBeNull();

    if (width > 720) {
      for (const field of [category, budget]) {
        expect(Math.abs(field.height - submit.height), `height at ${width}px`).toBeLessThanOrEqual(1);
        expect(
          Math.abs(field.y + field.height - submit.y - submit.height),
          `bottom edge at ${width}px`,
        ).toBeLessThanOrEqual(1);
      }
      expect(category.x + category.width).toBeLessThan(budget.x);
      expect(budget.x + budget.width).toBeLessThan(submit.x);
    } else {
      expect(category.y + category.height).toBeLessThan(budget.y);
      expect(budget.y + budget.height).toBeLessThan(submit.y);
      for (const field of [category, budget]) {
        expect(Math.abs(field.x - submit.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(field.width - submit.width)).toBeLessThanOrEqual(1);
      }
    }

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `document width at ${width}px`,
    ).toBeLessThanOrEqual(width + 1);
  }
});

test("Closing recommendations animates an empty shell and cancels the current request", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const fetch = window.fetch;
    window.abortedRecommendationRequests = 0;
    window.fetch = function (url, options) {
      if (
        new URL(url, window.location.href).searchParams.get("pageSize") === "64"
      ) {
        options.signal.addEventListener(
          "abort",
          () => window.abortedRecommendationRequests++,
          { once: true },
        );
      }
      return fetch.call(this, url, options);
    };
  });
  const intercepted = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route(
    (url) =>
      url.pathname === "/api/v1/products" &&
      url.searchParams.get("pageSize") === "64",
    async (route) => {
      intercepted.resolve();
      await release.promise;
      await route.abort();
    },
  );
  await open(page);
  const shell = page.locator("#recommendation-form");
  const toggle = panel(page).getByRole("button", {
    name: "AI product recommendations",
  });
  const need = panel(page).getByRole("textbox");

  try {
    await ask(page, portability);
    await intercepted.promise;
    await expect(status(page)).toHaveText("Checking the catalog…");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(need).toHaveCount(0);
    await expect(shell).toHaveCSS("animation-name", "recommendation-collapse");
    await expect
      .poll(() => page.evaluate(() => window.abortedRecommendationRequests))
      .toBe(1);

    await toggle.click();
    await expect(need).toHaveValue("");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await toggle.click();
    await expect(need).toHaveCount(0);
    await expect(shell).toHaveCSS("animation-name", "none");
  } finally {
    release.resolve();
  }
});

test("English and Vietnamese needs rank different real catalog products without remote inference", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const external = [];
  const requested = [];
  const origin = new URL(baseURL).origin;
  await context.route("**/*", (route) => {
    const url = route.request().url();
    if (new URL(url).origin !== origin) {
      external.push(url);
      return route.abort();
    }
    requested.push(url);
    return route.continue();
  });
  await page.goto("/products");
  await expect(page.locator(".product-card").first()).toBeVisible();
  expect(
    requested.some((url) =>
      /recommendation.worker|recommendation-assets|\.wasm$/.test(url),
    ),
  ).toBe(false);
  await panel(page)
    .getByRole("button", { name: "AI product recommendations" })
    .click();

  const examples = [
    [portability, "laptop"],
    ["I fly often and need a portable notebook for documents", "laptop"],
    ["Tôi cần một chiếc laptop nhỏ nhẹ để làm việc khi đi xa", "laptop"],
    [travelAndWork, "laptop"],
    ["A screen with more room for several windows side by side", "monitor"],
    ["Một màn hình lớn để đặt nhiều cửa sổ làm việc cạnh nhau", "monitor"],
    ["Tôi muốn xem phim trên một màn hình lớn", "monitor"],
    ["I need storage to keep lots of large project files", "ssd"],
    ["Tôi cần thêm dung lượng để lưu nhiều tệp dự án lớn", "ssd"],
    [gpuNeed, "gpu"],
  ];
  for (const [query, category] of examples) {
    await ask(page, query);
    await expect(status(page), query).toHaveText(/^[1-3] recommended product/, {
      timeout: 45_000,
    });
    const paths = await results(page)
      .getByRole("link")
      .evaluateAll((links) => links.map((link) => link.pathname));
    expect(paths.length).toBeLessThanOrEqual(3);
    if (query === portability) {
      const pagination = panel(page).getByRole("navigation", { name: "Recommendation pagination" });
      const currentPage = pagination.getByRole("button", { name: "Page 1" });
      await expect(currentPage).toHaveAttribute("aria-current", "page");
      await expect(pagination.getByRole("button", { name: "Previous page" })).toBeDisabled();
      await expect(pagination.getByRole("button", { name: "Next page" })).toBeDisabled();
      const catalogUrl = page.url();
      const requestsBeforeClick = requested.filter((url) => url.includes("/api/v1/products")).length;
      await currentPage.click();
      await expect(status(page)).toHaveText(/^[1-3] recommended product/);
      expect(requested.filter((url) => url.includes("/api/v1/products"))).toHaveLength(requestsBeforeClick);
      expect(page.url()).toBe(catalogUrl);
    }
    const response = await page.request.get("/api/v1" + paths[0]);
    expect(response.ok()).toBe(true);
    const { data: product } = await response.json();
    expect(product.category.slug, `${query}: ${paths.join(", ")}`).toBe(
      category,
    );
    expect(
      paths.some((path) =>
        seed.some(
          (item) =>
            item.categorySlug === category && path === `/products/${item.slug}`,
        ),
      ),
    ).toBe(true);
  }
  for (const query of [
    "Where can I buy a cake for a birthday party?",
    "Tôi muốn đặt bánh sinh nhật vị sô cô la",
    "I need a keyboard for my computer",
    "Tôi cần chuột không dây làm việc văn phòng",
  ]) {
    await ask(page, query);
    await expect(status(page)).toHaveText(/No suitable products available/);
    await expect(results(page)).toHaveCount(0);
    await expect(panel(page).getByRole("navigation", { name: "Recommendation pagination" })).toHaveCount(0);
  }
  for (const query of [
    "Not a desktop or laptop, I want a lightweight mouse for office work",
    "Không cần máy tính, tôi cần một máy in cho tài liệu văn phòng",
    "I need at least 64GB RAM for virtualization",
    "Tôi muốn máy tính xách tay 64 GB để phân tích dữ liệu",
    "I need a 64GB RAM laptop for virtualization",
    "Tôi muốn máy tính xách tay RAM 64 GB để phân tích dữ liệu",
  ]) {
    await ask(page, query);
    await expect(status(page)).toHaveText(
      /Describe the intended use in positive terms/,
    );
    await expect(results(page)).toHaveCount(0);
  }
  expect(
    requested.some((url) => url.endsWith("/onnx/model_quantized.onnx")),
  ).toBe(true);
  expect(requested.some((url) => url.endsWith(".wasm"))).toBe(true);
  expect(external).toEqual([]);
});

test("A cold Vite optimizer keeps the first AI request running with local WASM", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const cacheDir = await mkdtemp(join(tmpdir(), "obsidian-vite-cold-"));
  let dev;
  try {
    dev = await createServer({
      root: fileURLToPath(new URL("../../frontend/", import.meta.url)),
      cacheDir,
      server: {
        host: "127.0.0.1",
        proxy: {
          "/api": baseURL,
          "/media": baseURL,
          // Use the verifier's packaged model even when the host has no prepared model assets.
          "/recommendation-assets": baseURL,
        },
      },
    });
    await dev.listen();
    const origin = new URL(dev.resolvedUrls.local[0]).origin;
    const assets = [];
    let navigations = 0;
    page.on("response", (response) => {
      if (/\.(?:onnx|wasm)$/.test(new URL(response.url()).pathname))
        assets.push(response);
    });
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) navigations++;
    });
    await open(page, `${origin}/products`);
    expect(assets).toHaveLength(0);
    const before = navigations;

    await ask(page, travelAndWork);
    await expect(results(page).getByRole("link").first()).toBeVisible({ timeout: 45_000 });
    expect(navigations).toBe(before);
    await expect(panel(page).getByRole("textbox")).toHaveValue(travelAndWork);
    const model = assets.find((response) => new URL(response.url()).pathname.endsWith(".onnx"));
    const wasm = assets.find((response) =>
      response.request().resourceType() === "fetch" &&
      new URL(response.url()).pathname.endsWith(".wasm"),
    );
    expect(model?.ok()).toBe(true);
    expect(wasm?.ok()).toBe(true);
    expect(new URL(model.url()).origin).toBe(origin);
    expect(new URL(wasm.url()).origin).toBe(origin);
    expect(wasm.headers()["content-type"]).toMatch(/^application\/wasm\b/);
  } finally {
    await dev?.close();
    await rm(cacheDir, { recursive: true, force: true });
  }
});

test("Recommendations respect the category and show the available variant price and detail link on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await open(page);
  await panel(page).getByLabel("Product category").selectOption("laptop");
  const budget = panel(page).getByLabel("Maximum budget (VND)");
  await budget.fill("15000000");
  await ask(page, portability);
  const links = results(page).getByRole("link");
  await expect(links.first()).toBeVisible({ timeout: 45_000 });
  for (const link of await links.all()) {
    const href = await link.getAttribute("href");
    const response = await page.request.get("/api/v1" + href);
    expect(response.ok()).toBe(true);
    const { data: product } = await response.json();
    expect(product.category.slug).toBe("laptop");
    const variant = product.variants.find((item) => item.isAvailable);
    expect(variant.priceVnd).toBeLessThanOrEqual(15_000_000);
    await expect(link).toContainText(
      `${variant.priceVnd.toLocaleString("en-US")}₫ · In stock`,
    );
    await expect(link.getByRole("img")).toHaveAttribute(
      "src",
      product.thumbnailUrl,
    );
    await expect(link).toContainText(product.name);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.setViewportSize({ width: 768, height: 900 });
  for (const text of await links.locator(":scope > span").all()) {
    expect((await text.boundingBox()).width).toBeGreaterThanOrEqual(140);
  }
  await page.setViewportSize({ width: 375, height: 900 });
  await budget.fill("0");
  await ask(page, portability);
  await expect(status(page)).toHaveText(/No suitable products available/);
  await budget.fill("15000000");
  await ask(page, portability);
  await expect(links.first()).toBeVisible();
  const href = await links.first().getAttribute("href");
  await links.first().click();
  await expect(page).toHaveURL(href);
});

test("Rendered recommendations refresh archived products and current offers without reranking", async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    window.recommendationRuns = 0;
    window.recommendationEntrances = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      if (options?.id === "recommendation-result-entrance") {
        window.recommendationEntrances.push({
          path: this.querySelector("a").pathname,
          delay: options.delay,
        });
      }
      return animate.call(this, keyframes, options);
    };
    Worker.prototype.postMessage = function (payload, ...transfer) {
      if (payload?.query && Array.isArray(payload.candidates)) window.recommendationRuns++;
      return post.call(this, payload, ...transfer);
    };
  });
  await open(page);
  await panel(page).getByLabel("Product category").selectOption("laptop");
  await panel(page).getByLabel("Maximum budget (VND)").fill("50000000");
  await ask(page, portability);
  const links = results(page).getByRole("link");
  await expect(links).toHaveCount(3, { timeout: 45_000 });
  const paths = await links.evaluateAll((items) => items.map((item) => item.pathname));
  const entranceEvents = () => page.evaluate(() => window.recommendationEntrances.map(({ path }) => path));
  await expect.poll(entranceEvents).toEqual(paths);
  const delays = await page.evaluate(() => window.recommendationEntrances.map(({ delay }) => delay));
  expect(delays[0]).toBeLessThan(delays[1]);
  expect(delays[1]).toBeLessThan(delays[2]);
  const settleEntrances = () => results(page).evaluate(async (list) => {
    await Promise.allSettled(list.getAnimations({ subtree: true }).map((animation) => animation.finished));
  });
  await settleEntrances();
  const archived = new Set([paths[0]]);
  const repriced = paths[1];
  await page.route("**/api/v1/products/*", async (route) => {
    const path = new URL(route.request().url()).pathname.slice("/api/v1".length);
    if (archived.has(path)) {
      await route.fulfill({ status: 404, json: { error: { code: "NOT_FOUND" } } });
      return;
    }
    if (path !== repriced) return route.continue();
    const response = await route.fetch();
    const { data } = await response.json();
    data.variants = [
      { ...data.variants[0], isAvailable: false, stock: 0 },
      { ...data.variants[1], isAvailable: true, stock: 3, priceVnd: 49_500_000 },
    ];
    await route.fulfill({ response, json: { data } });
  });

  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(links).toHaveCount(paths.length - 1);
  await expect(links.first()).toHaveAttribute("href", repriced);
  await expect(links.first()).toContainText("49,500,000₫ · In stock");
  expect(await links.evaluateAll((items) => items.map((item) => item.pathname))).toEqual(paths.slice(1));
  await expect(panel(page).getByRole("button", { name: "Page 1" })).toBeVisible();
  await settleEntrances();
  expect(await entranceEvents()).toEqual(paths);

  archived.add(repriced);
  await links.evaluateAll(([first, second]) => {
    first.click();
    second.click();
  });
  await expect(links).toHaveCount(paths.length - 2);
  await expect(page).toHaveURL(/\/products$/);
  expect(await page.evaluate(() => window.recommendationRuns)).toBe(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(results(page).getByRole("listitem")).toHaveCSS("animation-name", "none");
});

test("Price ordering scans past the semantic limit and recommendations exclude unavailable offers", async ({
  page,
}) => {
  test.skip(
    !process.env.OBSIDIAN_VERIFY_PROJECT,
    "Requires the isolated verifier",
  );
  const dbURL = new URL(process.env.DATABASE_URL);
  expect(dbURL.hostname).toBe("127.0.0.1");
  expect(dbURL.port).toBe("15433");
  expect(dbURL.pathname).toBe("/obsidian_test");
  expect(process.env.OBSIDIAN_VERIFY_PROJECT).toMatch(
    /^obsidian-test-[a-f0-9]{32}$/,
  );
  const db = new pg.Client({ connectionString: dbURL.href });
  await db.connect();
  const fixtureSlug = `recommendation-bound-${randomUUID()}`;
  const archived = "obsidian-air-13-laptop";
  const soldOut = "forma-air-14-laptop";
  let inventory = [];
  let fixturesAuthorized = false;
  let previousVisibility;
  try {
    const {
      rows: [identity],
    } = await db.query("SELECT current_database() AS db");
    expect(identity.db).toBe("obsidian_test");
    fixturesAuthorized = true;
    await db.query(
      `
      INSERT INTO products (slug, name, brand, category_id, short_description, description_lines, tags)
      SELECT $1 || '-' || n, 'Bound fixture ' || n, brand, category_id, short_description, description_lines, tags
      FROM products CROSS JOIN generate_series(1, 65) AS n WHERE slug = $2
    `,
      [fixtureSlug, archived],
    );
    await db.query(
      `
      INSERT INTO product_variants (product_id, sku, attributes, price_vnd, cost_price_vnd, stock)
      SELECT id, slug, '{"test":"fixture"}', 1, 1, 1 FROM products WHERE slug LIKE $1
    `,
      [fixtureSlug + "-%"],
    );
    await open(page);
    const workers = [];
    page.on("worker", (worker) => workers.push(worker.url()));
    await ask(page, portability);
    await expect(status(page)).toContainText("More than 64 products");
    expect(workers).toEqual([]);
    const top = (await catalogOffers(page, "laptop")).sort((a, b) => b.price - a.price).slice(0, 5);
    expect(top[0].price).toBeGreaterThan(1);
    const rankingPages = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/api/v1/products" && url.searchParams.get("pageSize") === "64")
        rankingPages.push(url.searchParams.get("page"));
    });
    await ask(page, "Top 5 most expensive laptops");
    await checkResultPages(page, top);
    expect(rankingPages).toEqual(["1", "2"]);
    expect(workers).toEqual([]);

    const exact = await catalogOffers(page, "laptop", {
      matches: ({ attributes }) => attributes.memory === "32 GB",
    });
    expect(exact.length).toBeGreaterThanOrEqual(5);
    await ask(page, "Find five laptops with 32 GB RAM");
    await checkResultPages(page, exact.slice(0, 5));
    expect(rankingPages).toEqual(["1", "2", "1", "2"]);
    expect(workers).toEqual([]);

    // The second laptop has a cheap sold-out offer and an expensive stocked offer.
    ({ rows: inventory } = await db.query(
      `
      SELECT v.id, v.stock, v.price_vnd FROM product_variants v JOIN products p ON p.id = v.product_id
      WHERE p.slug = $1 ORDER BY v.price_vnd
    `,
      [soldOut],
    ));
    expect(inventory).toHaveLength(2);
    const {
      rows: [original],
    } = await db.query("SELECT is_active FROM products WHERE slug = $1", [
      archived,
    ]);
    previousVisibility = original.is_active;
    await db.query("UPDATE products SET is_active = false WHERE slug = $1", [
      archived,
    ]);
    await db.query("UPDATE product_variants SET stock = 0 WHERE id = $1", [
      inventory[0].id,
    ]);
    await db.query("UPDATE product_variants SET stock = 1 WHERE id = $1", [
      inventory[1].id,
    ]);
    await db.query("UPDATE products SET is_active = false WHERE slug LIKE $1", [
      fixtureSlug + "-%",
    ]);
    const budget = Number(inventory[0].price_vnd);
    const listing = await page.request.get(
      `/api/v1/products?category=laptop&maxPrice=${budget}&pageSize=64`,
    );
    const { data } = await listing.json();
    expect(data.some((item) => item.slug === archived)).toBe(false);
    const offers = data.find((item) => item.slug === soldOut).variants;
    expect(offers.some((item) => item.priceVnd <= budget)).toBe(true);
    expect(offers.some((item) => item.isAvailable)).toBe(true);
    expect(
      data.every(
        (item) =>
          !item.variants.some(
            (offer) => offer.isAvailable && offer.priceVnd <= budget,
          ),
      ),
    ).toBe(true);
    await panel(page).getByLabel("Product category").selectOption("laptop");
    await panel(page).getByLabel("Maximum budget (VND)").fill(String(budget));
    await ask(page, portability);
    await expect(status(page)).toContainText("No suitable products available");
    expect(workers).toEqual([]);

    await db.query("UPDATE products SET is_active = true WHERE slug LIKE $1", [
      fixtureSlug + "-%",
    ]);
    await panel(page).getByLabel("Maximum budget (VND)").fill("");
    await ask(page, "Bạn có thể chọn bốn chiếc laptop RAM 32GB để lập trình không?");
    await expect(status(page)).toHaveText("4 recommended products", { timeout: 45_000 });
    expect(workers).toHaveLength(1);
  } finally {
    try {
      if (fixturesAuthorized) {
        for (const variant of inventory) {
          await db.query(
            "UPDATE product_variants SET stock = $2 WHERE id = $1",
            [variant.id, variant.stock],
          );
        }
        if (previousVisibility !== undefined) {
          await db.query("UPDATE products SET is_active = $2 WHERE slug = $1", [
            archived,
            previousVisibility,
          ]);
        }
        await db.query("DELETE FROM product_variants WHERE sku LIKE $1", [
          fixtureSlug + "-%",
        ]);
        await db.query("DELETE FROM products WHERE slug LIKE $1", [
          fixtureSlug + "-%",
        ]);
      }
    } finally {
      await db.end();
    }
  }
});

test("A model download failure leaves the storefront usable and a subsequent request can retry", async ({
  page,
  context,
}) => {
  const model = "**/onnx/model_quantized.onnx";
  await context.route(model, (route) => route.fulfill({ status: 404 }));
  await open(page);
  await ask(page, gpuNeed);
  await expect(panel(page).getByRole("alert")).toContainText(
    "temporarily unavailable",
  );
  await expect(page.locator(".product-card").first()).toBeVisible();
  await context.unroute(model);
  await ask(page, gpuNeed);
  await expect(results(page).getByRole("link").first()).toBeVisible({
    timeout: 35_000,
  });
});

test("An inference error after model initialization clears the loading state", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (payload, ...transfer) {
      return post.call(this, { ...payload, query: null }, ...transfer);
    };
  });
  await open(page);
  await ask(page, gpuNeed);
  await expect(panel(page).getByRole("alert")).toContainText(
    "temporarily unavailable",
    { timeout: 35_000 },
  );
  await expect(
    panel(page).getByRole("button", { name: "Get recommendations" }),
  ).toBeEnabled();
  await expect(results(page)).toHaveCount(0);
});
