import { expect, test } from "@playwright/test";

const firstCatalogCard = (page) => page.locator(".catalog-results a.product-card").first();

test("Home reuses fresh first pages and refreshes them from the aggregate after expiry", async ({ page }) => {
  const paths = [];
  const card = page.locator(".collection-section .product-card").first();
  let revisedName = "Fresh aggregate product title";
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/v1/home")) paths.push(pathname);
  });
  await page.goto("/");
  await expect(card).toBeVisible();
  await page.waitForLoadState("networkidle");
  paths.length = 0;

  await page.locator(".hero-button").click();
  await expect(firstCatalogCard(page)).toBeVisible();
  await page.goBack();
  await expect(card).toBeVisible();
  expect(paths).toEqual([]);

  await page.locator(".hero-button").click();
  await expect(firstCatalogCard(page)).toBeVisible();
  await page.clock.setFixedTime(new Date(Date.now() + 20_000));
  await page.route("**/api/v1/home", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.sections[0].products[0].name = revisedName;
    await route.fulfill({ response, json: body });
  });
  await page.goBack();
  await expect(card.locator("h3")).toHaveText(revisedName);
  expect(paths).toEqual(["/api/v1/home"]);

  const section = page.locator(".collection-section").first();
  await section.getByRole("button", { name: "Page 2", exact: true }).click();
  await expect(section.getByRole("button", { name: "Page 2", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(card).toBeVisible();
  const browserTime = await page.evaluate(() => Date.now());
  await page.clock.setFixedTime(new Date(browserTime + 20_000));
  revisedName = "Updated first page after pagination";
  paths.length = 0;
  await section.getByRole("button", { name: "Page 1", exact: true }).click();
  await expect(card.locator("h3")).toHaveText(revisedName);
  expect(paths).toEqual(["/api/v1/home"]);
});

test("Keyboard intent shares the pending public read and keeps navigation retry on a transient failure", async ({ page }) => {
  await page.goto("/products");
  const card = firstCatalogCard(page);
  await expect(card).toBeVisible();
  const href = await card.getAttribute("href");
  const name = await card.locator("h3").textContent();
  const pending = Promise.withResolvers();
  const release = Promise.withResolvers();
  let reads = 0;
  await page.route((url) => url.pathname === "/api/v1" + href, async (route) => {
    reads += 1;
    if (reads === 1) {
      pending.resolve();
      await release.promise;
      await route.fulfill({ status: 503, json: { error: { message: "Temporary error" } } });
    } else {
      await route.continue();
    }
  });
  try {
    const firstRead = page.waitForRequest((req) => new URL(req.url()).pathname === "/api/v1" + href);
    await card.focus();
    await firstRead;
    await pending.promise;
    expect(reads).toBe(1);
    await card.press("Enter");
    await expect(page).toHaveURL(href);
    await expect(page.getByRole("navigation", { name: "Breadcrumb" }).locator('[aria-current="page"]')).toHaveText("Product details");
    expect(reads).toBe(1);
  } finally {
    release.resolve();
  }
  await expect(page.locator(".product-detail h1")).toHaveText(name);
  expect(reads).toBeGreaterThanOrEqual(2);
  await expect(page.getByText("Temporary error")).toHaveCount(0);
});

test("Data Saver skips intent prefetch while ordinary detail navigation remains available", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", {
      configurable: true,
      value: { saveData: true, effectiveType: "4g" },
    });
  });
  await page.goto("/products");
  const card = firstCatalogCard(page);
  const path = "/api/v1" + await card.getAttribute("href");
  let reads = 0;
  page.on("request", (req) => {
    if (new URL(req.url()).pathname === path) reads += 1;
  });
  await page.clock.install();
  await card.hover();
  await page.clock.runFor(400);
  expect(reads).toBe(0);
  await card.click();
  await expect(page.locator(".product-detail h1")).toBeVisible();
  expect(reads).toBeGreaterThan(0);
});

test("Catalog results and sorting remain ready while category metadata is pending or fails", async ({ page }) => {
  const release = Promise.withResolvers();
  await page.route("**/api/v1/categories", async (route) => {
    await release.promise;
    await route.fulfill({ status: 503, json: { error: { message: "Categories temporarily unavailable" } } });
  });
  try {
    await page.goto("/products");
    await expect(page.getByLabel("Category", { exact: true })).toHaveAccessibleDescription("Loading categories…");
    await expect(firstCatalogCard(page)).toBeVisible();
    await expect(page.getByLabel("Sort products")).toBeEnabled();
  } finally {
    release.resolve();
  }
  await expect(page.getByRole("alert").filter({ hasText: "Categories temporarily unavailable" })).toBeVisible();
  await expect(firstCatalogCard(page)).toBeVisible();
});

