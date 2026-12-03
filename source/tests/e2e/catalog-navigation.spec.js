import { expect, test } from "@playwright/test";

const filteredQuery = new URLSearchParams({
  q: "Obsidian",
  category: "laptop",
  tag: "portable",
  brand: "Obsidian",
  minPrice: "16000000",
  maxPrice: "26000000",
  ratingMin: "4",
  sort: "price_desc",
  pageSize: "1",
});
const firstPage = `/products?${filteredQuery}`;
const secondPage = `${firstPage}&page=2`;
const secondProduct = "/products/obsidian-studio-16-laptop";

test("Catalog restores the exact history entry and position from Product Details", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 720 });
  await page.addInitScript(() => {
    window.catalogEntrances = 0;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (options?.id === "page-entrance" && location.pathname === "/products")
        window.catalogEntrances++;
      return animate.call(this, frames, options);
    };
    document.addEventListener("click", (event) => {
      if (event.target.closest(".catalog-results .product-card"))
        window.catalogClickScroll = window.scrollY;
    }, true);
  });
  await page.goto(firstPage);
  await page.getByRole("button", { name: "Page 2", exact: true }).click();
  const card = page.locator(".catalog-results .product-card");
  await expect(page).toHaveURL(secondPage);
  await expect(card).toHaveAttribute("href", secondProduct);
  const entrances = await page.evaluate(() => window.catalogEntrances);
  await card.click();
  await expect(page).toHaveURL(secondProduct);
  const scroll = await page.evaluate(() => window.catalogClickScroll);
  expect(scroll).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  await page.goBack();
  await expect(page).toHaveURL(secondPage);
  await expect(card).toHaveAttribute("href", secondProduct);
  await expect(page.getByRole("button", { name: "Page 2", exact: true }))
    .toHaveAttribute("aria-current", "page");
  await expect(page.getByLabel("Search collection")).toHaveValue("Obsidian");
  await expect(page.getByLabel("Sort products")).toHaveValue("price_desc");
  await expect.poll(() => page.evaluate((y) => Math.abs(window.scrollY - y), scroll))
    .toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => window.catalogEntrances)).toBe(entrances);

  await page.goForward();
  await expect(page).toHaveURL(secondProduct);
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Obsidian Studio 16");
  await expect(breadcrumb.getByRole("link", { name: "Laptops" }))
    .toHaveAttribute("href", "/products?category=laptop");
  await breadcrumb.getByRole("link", { name: "Collection" }).click();
  await expect(page).toHaveURL(secondPage);
  await expect.poll(() => page.evaluate((y) => Math.abs(window.scrollY - y), scroll))
    .toBeLessThanOrEqual(2);
  await page.goForward();
  await expect(page).toHaveURL(secondProduct);
  await breadcrumb.getByRole("link", { name: "Laptops" }).click();
  await expect(page).toHaveURL("/products?category=laptop");
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Laptops");
  await expect(page.getByLabel("Search collection")).toHaveValue("");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("A returning page waits for fresh results and replaces a page that disappeared", async ({ page }) => {
  await page.clock.install();
  await page.goto(secondPage);
  const card = page.locator(".catalog-results .product-card");
  await expect(card).toHaveAttribute("href", secondProduct);
  await card.click();
  await expect(page).toHaveURL(secondProduct);
  await page.clock.fastForward(20_000);

  const requested = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route((url) => url.pathname === "/api/v1/products" && url.searchParams.has("ratingMin"), async (route) => {
    const isSecond = new URL(route.request().url()).searchParams.get("page") === "2";
    if (isSecond) {
      requested.resolve();
      await release.promise;
    }
    const response = await route.fetch();
    const result = await response.json();
    await route.fulfill({
      response,
      json: {
        ...result,
        data: isSecond ? [] : result.data,
        meta: { ...result.meta, totalItems: 1, totalPages: 1 },
      },
    });
  });
  try {
    await page.goBack();
    await requested.promise;
    await expect(page).toHaveURL(secondPage);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  } finally {
    release.resolve();
  }
  await expect(page).toHaveURL(firstPage);
  await expect(card).toHaveAttribute("href", "/products/obsidian-slate-13-laptop");
  await expect(page.getByRole("button", { name: "Page 1", exact: true }))
    .toHaveAttribute("aria-current", "page");
  await page.goForward();
  await expect(page).toHaveURL(secondProduct);
});

test("Filter chips remove only their matching parameters and stay independent from AI filters", async ({ page }) => {
  await page.goto(secondPage);
  const filters = page.getByRole("region", { name: "Applied filters" });
  await expect(filters.getByRole("listitem")).toHaveCount(5);
  await expect(filters).toContainText("Category: Laptops");
  await expect(filters).toContainText("Price range: 16,000,000₫ – 26,000,000₫");
  await expect(filters).toContainText("Customer rating: 4 stars & above");
  await page.getByRole("button", { name: "AI product recommendations" }).click();
  await page.getByLabel("Product category").selectOption("monitor");
  await page.getByLabel("Maximum budget (VND)").fill("3000000");

  const removeCategory = filters.getByRole("button", { name: /Clear category/ });
  await removeCategory.focus();
  await removeCategory.press("Enter");
  await expect(filters.getByRole("button", { name: /Clear tag/ })).toBeFocused();
  await expect(filters.getByRole("button", { name: /Clear tag/ }))
    .toHaveCSS("outline-style", "solid");
  await expect(page.getByLabel("Category", { exact: true })).toHaveValue("");
  await expect(page).not.toHaveURL(/(?:[?&])(?:page|category)=/);

  for (const [label, parameter, field] of [
    ["tag", "tag", "Tag"],
    ["brand", "brand", "Brand"],
    ["price range", "minPrice", "Minimum"],
  ]) {
    await filters.getByRole("button", { name: new RegExp(`Clear ${label}`) }).click();
    await expect(page).not.toHaveURL(new RegExp(`[?&]${parameter}=`));
    await expect(page.getByLabel(field, { exact: true })).toHaveValue("");
  }
  await expect(page.getByLabel("Maximum", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Search collection")).toHaveValue("Obsidian");
  await expect(page.getByLabel("Sort products")).toHaveValue("price_desc");
  await expect(page.getByLabel("Product category")).toHaveValue("monitor");
  await expect(page.getByLabel("Maximum budget (VND)")).toHaveValue("3000000");
  await filters.getByRole("button", { name: /Clear customer rating/ }).click();
  await expect(filters).toHaveCount(0);
  await expect(page.getByLabel("Customer rating")).toHaveValue("");

  await page.getByLabel("Brand", { exact: true }).selectOption("Obsidian");
  await filters.getByRole("button", { name: "Clear all" }).click();
  await expect(page).toHaveURL("/products");
  await expect(filters).toHaveCount(0);
  await expect(page.getByLabel("Search collection")).toHaveValue("");
  await expect(page.getByLabel("Sort products")).toHaveValue("newest");
  await expect(page.getByLabel("Maximum budget (VND)")).toHaveValue("3000000");
});

test.describe("Catalog on a touch viewport", () => {
  test.use({ viewport: { width: 375, height: 840 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });

  test("Light theme chips wrap and stay synchronized with the filter drawer", async ({ page }) => {
    await page.goto(secondPage);
    await page.getByRole("button", { name: "Light mode" }).tap();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const filters = page.getByRole("region", { name: "Applied filters" });
    await expect(filters.getByRole("listitem")).toHaveCount(5);
    expect(await filters.evaluate((node) => node.scrollWidth)).toBeLessThanOrEqual(375);
    await filters.getByRole("button", { name: /Clear tag/ }).tap();
    await page.getByRole("button", { name: "Filters", exact: true }).tap();
    await expect(page.getByLabel("Tag", { exact: true })).toHaveValue("");
    await page.getByLabel("Tag", { exact: true }).selectOption("portable");
    await page.getByRole("button", { name: "Close filters" }).tap();
    await expect(filters.getByRole("button", { name: "Clear tag: portable" })).toBeVisible();
    const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Laptops");
    await breadcrumb.getByRole("link", { name: "Collection" }).tap();
    await expect(page).toHaveURL("/products");
    await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Collection");
  });
});
