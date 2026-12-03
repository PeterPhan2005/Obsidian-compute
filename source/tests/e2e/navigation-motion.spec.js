import { test, expect } from "@playwright/test";

async function recordEntrances(page) {
  await page.addInitScript(() => {
    window.entranceEvents = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      if (options?.id === "page-entrance" || options?.id === "results-entrance") {
        window.entranceEvents.push({
          id: animation.id,
          path: location.pathname,
          targets: this.className,
        });
      }
      return animation;
    };
  });
}

function entranceCount(page, id, path) {
  return page.evaluate(
    ({ id, path }) =>
      window.entranceEvents.filter((event) => event.id === id && event.path === path).length,
    { id, path },
  );
}

function holdPage(page, path, pageNumber = "2") {
  const gate = Promise.withResolvers();
  let requests = 0;
  return {
    register: () =>
      page.route(
        (url) => url.pathname === path && url.searchParams.get("page") === pageNumber,
        async (route) => {
          requests += 1;
          await gate.promise;
          await route.continue();
        },
      ),
    release: gate.resolve,
    count: () => requests,
  };
}

async function recordCatalogScroll(page) {
  await page.addInitScript(() => {
    window.catalogScrolls = [];
    window.catalogScrollPositions = [];
    const scrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) {
      if (this.matches(".catalog-layout")) {
        window.catalogScrolls.push({
          behavior: options.behavior,
          start: scrollY,
          target: scrollY + this.getBoundingClientRect().top,
          hasProducts: !!this.querySelector(".product-card"),
          page: new URLSearchParams(location.search).get("page"),
        });
        window.catalogScrollPositions = [];
      }
      return scrollIntoView.call(this, options);
    };
    window.addEventListener("scroll", () => window.catalogScrollPositions.push(scrollY));
  });
}

async function expectCatalogAligned(page) {
  await expect.poll(() => page.locator(".catalog-layout").evaluate((node) =>
    Math.abs(node.getBoundingClientRect().top),
  )).toBeLessThanOrEqual(2);
}

test("Incoming content follows page visits, leaves the header mounted and respects reduced motion", async ({ page }) => {
  await recordEntrances(page);
  await page.goto("/");
  await expect.poll(() => entranceCount(page, "page-entrance", "/")).toBeGreaterThan(0);
  await page.evaluate(() => { window.initialHeader = document.querySelector(".site-header"); });

  await page.getByRole("link", { name: "Explore the collection" }).click();
  await expect(page).toHaveURL(/\/products$/);
  await expect.poll(() => entranceCount(page, "page-entrance", "/products")).toBeGreaterThan(0);
  const catalogEntries = await entranceCount(page, "page-entrance", "/products");
  const search = page.getByRole("combobox", { name: "Search collection" });
  const searchResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/v1/products" && url.searchParams.get("q") === "Northstar";
  });
  await search.fill("Northstar");
  expect((await searchResponse).ok()).toBe(true);
  const card = page.locator(".product-card").first();
  await expect(card).toBeVisible();
  expect(await entranceCount(page, "page-entrance", "/products")).toBe(catalogEntries);
  expect(await entranceCount(page, "results-entrance", "/products")).toBe(0);

  const path = await card.getAttribute("href");
  await card.click();
  await expect.poll(() => entranceCount(page, "page-entrance", path)).toBeGreaterThan(0);
  const firstVisit = await entranceCount(page, "page-entrance", path);
  await page.getByRole("button", { name: "Shopping bag" }).click();
  await page.getByRole("dialog", { name: "Shopping bag" }).getByRole("link", { name: "View cart" }).click();
  await expect.poll(() => entranceCount(page, "page-entrance", "/cart")).toBeGreaterThan(0);
  await page.goBack();
  await expect.poll(() => entranceCount(page, "page-entrance", path)).toBeGreaterThan(firstVisit);
  await page.goForward();
  await expect(page).toHaveURL(/\/cart$/);
  expect(await page.evaluate(() => window.initialHeader === document.querySelector(".site-header"))).toBe(true);

  const homeEntries = await entranceCount(page, "page-entrance", "/");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("link", { name: "Obsidian Compute home" }).click();
  await expect(page.getByRole("heading", { name: "Power, without the noise." })).toBeVisible();
  expect(await entranceCount(page, "page-entrance", "/")).toBe(homeEntries);
});

test("Catalog pagination preserves the pager and replaces the real pending data without replay on the active page", async ({ page }) => {
  await recordEntrances(page);
  await recordCatalogScroll(page);
  const pending = holdPage(page, "/api/v1/products");
  await pending.register();
  await page.goto("/products");
  const catalog = page.locator(".catalog-results");
  const results = catalog.locator(".paged-results");
  const products = results.locator(".product-card");
  const next = catalog.getByRole("button", { name: "Page 2", exact: true });
  await expect(products.first()).toBeVisible();
  const firstPageProduct = await products.first().getAttribute("href");
  const height = await results.evaluate((node) => node.offsetHeight);
  const pager = await catalog.getByRole("navigation", { name: "Pagination" }).elementHandle();
  await next.scrollIntoViewIfNeeded();
  const initialScroll = await page.evaluate(() => window.scrollY);
  expect(initialScroll).toBeGreaterThan(0);

  try {
    await next.click();
    await expect(results).toHaveAttribute("data-page-loading", "page");
    await expect(results.locator(".store-skeleton")).toBeVisible();
    await expect(products).toHaveCount(0);
    await expect(next).toBeFocused();
    expect(Math.abs(await page.evaluate(() => window.scrollY) - initialScroll)).toBeLessThanOrEqual(2);
    expect(await page.evaluate(() => window.catalogScrolls)).toEqual([]);
    expect(await pager.evaluate((node) => node.isConnected)).toBe(true);
    expect(await results.evaluate((node) => node.offsetHeight)).toBeGreaterThanOrEqual(height);
  } finally {
    pending.release();
  }
  await expect(products.first()).toBeVisible();
  await expect(products.first()).not.toHaveAttribute("href", firstPageProduct);
  await expect.poll(() => entranceCount(page, "results-entrance", "/products")).toBe(1);
  await expectCatalogAligned(page);
  const { calls, positions } = await page.evaluate(() => ({
    calls: window.catalogScrolls, positions: window.catalogScrollPositions,
  }));
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ behavior: "smooth", page: "2", hasProducts: true });
  const { start, target } = calls[0];
  expect(positions.filter((y) => y > target + 5 && y < start - 5).length).toBeGreaterThan(2);
  await next.scrollIntoViewIfNeeded();
  const currentScroll = await page.evaluate(() => window.scrollY);
  await next.click();
  await expect(next).toHaveAttribute("aria-current", "page");
  expect(await page.evaluate(() => window.scrollY)).toBe(currentScroll);
  expect(pending.count()).toBe(1);
  expect(await entranceCount(page, "results-entrance", "/products")).toBe(1);
  expect(await page.evaluate(() => window.catalogScrolls.length)).toBe(1);
});

test("Best Sellers desktop pagination scrolls once to the filter and grid edge after rapid navigation", async ({ page }) => {
  await recordCatalogScroll(page);
  const pending = holdPage(page, "/api/v1/products", "4");
  await pending.register();
  await page.goto("/products?collection=best_sellers&page=3");
  const catalog = page.locator(".catalog-results");
  const pager = catalog.getByRole("navigation", { name: "Pagination" });
  const cards = catalog.locator(".product-card");
  await expect(cards.first()).toBeVisible();
  try {
    await pager.getByRole("button", { name: "Next page" }).click();
    await expect(page).toHaveURL(/collection=best_sellers&page=4$/);
    await expect.poll(pending.count).toBe(1);
    await pager.getByRole("button", { name: "Page 5", exact: true }).click();
    await expect(page).toHaveURL(/collection=best_sellers&page=5$/);
    await expect(cards).toHaveCount(12);
    await expectCatalogAligned(page);
    const edges = await page.locator(".catalog-layout").evaluate((layout) => [
      layout.querySelector("aside").getBoundingClientRect().top,
      layout.querySelector(".product-grid").getBoundingClientRect().top,
    ]);
    for (const edge of edges) expect(Math.abs(edge)).toBeLessThanOrEqual(2);
  } finally {
    pending.release();
  }
  expect(await page.evaluate(() => window.catalogScrolls.map(({ page }) => page))).toEqual(["5"]);
  await pager.getByRole("button", { name: "Previous page" }).click();
  await expect(page).toHaveURL(/collection=best_sellers&page=4$/);
  await expectCatalogAligned(page);
  expect(await page.evaluate(() => window.catalogScrolls.map(({ page }) => page))).toEqual(["5", "4"]);

  await page.goBack();
  await expect(page).toHaveURL(/collection=best_sellers&page=5$/);
  await expect(cards.first()).toBeVisible();
  expect(await page.evaluate(() => window.catalogScrolls.length)).toBe(2);
});

test("Catalog releases the reserved grid height when the requested page disappears", async ({ page }) => {
  await recordCatalogScroll(page);
  await page.route(
    (url) => url.pathname === "/api/v1/products" && url.searchParams.get("page") === "2",
    async (route) => {
      const response = await route.fetch();
      const data = await response.json();
      await route.fulfill({
        response,
        json: { ...data, data: [], meta: { ...data.meta, totalItems: 12, totalPages: 1 } },
      });
    },
  );
  await page.goto("/products");
  const results = page.locator(".catalog-results .paged-results");
  await expect(results.locator(".product-card").first()).toBeVisible();
  await page.locator(".catalog-results").getByRole("button", { name: "Next page" }).click();
  await expect(results.getByRole("heading", { name: "No products found" })).toBeVisible();
  expect(await results.evaluate((node) => node.style.minBlockSize)).toBe("");
  expect(await page.evaluate(() => window.catalogScrolls)).toEqual([]);
});

test("Admin pagination keeps Orders stable and renders the unfiltered Discount codes list", async ({ page }) => {
  await recordEntrances(page);
  await page.goto("/login");
  await page.getByLabel("Email address").fill("admin@obsidian.local");
  await page.getByLabel("Password", { exact: true }).fill("ObsidianAdmin!2026");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  const pending = holdPage(page, "/api/v1/admin/orders");
  await pending.register();
  await page.locator(".workspace-nav").getByRole("link", { name: "Orders", exact: true }).click();
  const results = page.locator(".workspace-content .paged-results");
  const firstOrder = results.locator("tbody tr a").first();
  await expect(firstOrder).toBeVisible();
  const firstHref = await firstOrder.getAttribute("href");
  const workspaceTop = () =>
    page.locator(".workspace-content").evaluate((node) =>
      Math.abs(node.getBoundingClientRect().top),
    );
  try {
    await page.getByRole("button", { name: "Page 2", exact: true }).click();
    await expect(results).toHaveAttribute("data-page-loading", "page");
    await expect(results.locator("tbody tr")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Pagination" })).toBeVisible();
    await expect.poll(workspaceTop).toBeLessThanOrEqual(2);
  } finally {
    pending.release();
  }
  await expect(firstOrder).not.toHaveAttribute("href", firstHref);
  await expect.poll(() => entranceCount(page, "results-entrance", "/admin/orders")).toBe(1);
  expect(await workspaceTop()).toBeLessThanOrEqual(2);
  expect(pending.count()).toBe(1);

  await firstOrder.click();
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Order details");
  await expect(breadcrumb.getByRole("link", { name: "Overview" })).toHaveAttribute("href", "/admin");
  await breadcrumb.getByRole("link", { name: "Orders" }).click();
  await expect(page).toHaveURL("/admin/orders");

  await page.goto("/admin/coupons");
  await expect(page.getByRole("columnheader", { name: "Code", exact: true })).toBeVisible();
});

test("A delayed session read cannot restart an entrance on the already painted sign-in page", async ({ page }) => {
  await recordEntrances(page);
  const gate = Promise.withResolvers();
  await page.route("**/api/v1/auth/session", async (route) => {
    await gate.promise;
    await route.continue();
  });
  try {
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
    await expect(page.locator("[data-route-content]")).toHaveAttribute("data-session-pending", "true");
    await expect.poll(() => entranceCount(page, "page-entrance", "/login")).toBe(1);
    await page.evaluate(() => Promise.all(document.getAnimations()
      .filter((animation) => animation.id === "page-entrance")
      .map((animation) => animation.finished)));
  } finally {
    gate.resolve();
  }
  await expect(page.locator("[data-route-content]")).toHaveAttribute("data-session-pending", "false");
  expect(await entranceCount(page, "page-entrance", "/login")).toBe(1);
});

for (const reducedMotion of ["no-preference", "reduce"]) {
  test(`Mobile Catalog aligns full and short filtered pages with ${reducedMotion} motion`, async ({ page }) => {
    await recordCatalogScroll(page);
    await page.emulateMedia({ reducedMotion });
    await page.setViewportSize({ width: 390, height: 844 });
    const pending = holdPage(page, "/api/v1/products", "1");
    await pending.register();
    await page.goto("/products?q=Northstar&sort=price_desc&page=2");
    const results = page.locator(".catalog-results .paged-results");
    const products = results.locator(".product-card");
    await expect(products.first()).toBeVisible();
    const shortCount = await products.count();
    expect(shortCount).toBeLessThan(12);
    const shortHeight = await results.evaluate((node) => node.offsetHeight);
    try {
      await page.getByRole("button", { name: "Page 1", exact: true }).click();
      await expect(results).toHaveAttribute("data-page-loading", "page");
      expect(await results.evaluate((node) => node.offsetHeight)).toBe(shortHeight);
      await expect(products).toHaveCount(0);
    } finally {
      pending.release();
    }
    await expect(products).toHaveCount(12);
    await expect(page).toHaveURL(/q=Northstar&sort=price_desc&page=1$/);
    await expectCatalogAligned(page);
    expect(pending.count()).toBe(1);

    const lastPage = page.getByRole("button", { name: "Page 2", exact: true });
    await lastPage.focus();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await lastPage.press("Enter");
    await expect(products).toHaveCount(shortCount);
    await expect(results).toBeFocused();
    await expect(page).toHaveURL(/q=Northstar&sort=price_desc&page=2$/);
    await expectCatalogAligned(page);
    const { calls, positions } = await page.evaluate(() => ({
      calls: window.catalogScrolls, positions: window.catalogScrollPositions,
    }));
    const behavior = reducedMotion === "reduce" ? "instant" : "smooth";
    expect(calls.map((call) => call.behavior)).toEqual([behavior, behavior]);
    const { start, target } = calls[1];
    const intermediate = positions.filter((y) => y > target + 5 && y < start - 5);
    if (reducedMotion === "reduce") {
      expect(intermediate).toHaveLength(0);
      expect(await results.evaluate((node) => node.getAnimations().length)).toBe(0);
    } else {
      expect(intermediate.length).toBeGreaterThan(2);
    }
    await expect.poll(() => results.evaluate((node) => node.style.minBlockSize)).toBe("");
  });
}

test("Home pagination returns to the same collection even when its last page is shorter", async ({ page }) => {
  await page.goto("/");
  const section = page.locator(".collection-section").filter({
    has: page.getByRole("button", { name: "Page 2", exact: true }),
  }).last();
  const heading = section.getByRole("heading", { level: 2 });
  const firstCard = section.locator(".product-card").first();
  await expect(firstCard).toBeVisible();
  const firstHref = await firstCard.getAttribute("href");

  await section.getByRole("button", { name: "Page 2", exact: true }).click();
  await expect(firstCard).toBeVisible();
  await expect(firstCard).not.toHaveAttribute("href", firstHref);
  await expect(heading).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});
