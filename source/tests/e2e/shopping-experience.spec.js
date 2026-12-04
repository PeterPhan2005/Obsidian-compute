import { expect, test } from "@playwright/test";

function productQuery(url, term, pageSize) {
  const parsed = new URL(url);
  return parsed.pathname === "/api/v1/products" &&
    parsed.searchParams.get("q") === term &&
    (pageSize === undefined || parsed.searchParams.get("pageSize") === pageSize);
}

async function expectCatalogResults(page, term, suggestions) {
  await expect(page).toHaveURL((url) =>
    url.pathname === "/products" && url.searchParams.get("q") === term);
  const cards = page.locator(".catalog-results .product-card h3");
  await expect.poll(async () =>
    (await cards.allTextContents()).slice(0, suggestions.length),
  ).toEqual(suggestions);
}

test("Header autocomplete debounces requests, ignores obsolete suggestions and selects via keyboard", async ({ page }) => {
  const queries = [];
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search products" });
  const options = page.getByRole("listbox", { name: "Product suggestions" }).getByRole("option");
  const oldRequest = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route((url) => productQuery(url, "Forma", "6"), async (route) => {
    oldRequest.resolve();
    await release.promise;
    await route.continue().catch(() => {});
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/v1/products" && url.searchParams.get("pageSize") === "6")
      queries.push(url.searchParams.get("q"));
  });
  try {
    await search.fill("Forma");
    await oldRequest.promise;
    await expect(page.getByText("Searching…")).toBeVisible();
    await search.fill("");
    await expect(search).toHaveAttribute("aria-expanded", "false");
    await search.pressSequentially("Northstar", { delay: 28 });
    const first = options.first();
    await expect(first).toContainText("Northstar");
    expect(await options.count()).toBeLessThanOrEqual(6);
    expect(queries).toEqual(["Forma", "Northstar"]);
    const name = await first.locator("span").textContent();
    release.resolve();
    await search.press("ArrowDown");
    await expect(first).toHaveAttribute("aria-selected", "true");
    await search.press("Escape");
    await expect(search).toHaveAttribute("aria-expanded", "false");
    await expect(search).toBeFocused();
    await search.press("ArrowDown");
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
    await search.press("Enter");
    await expect(page.locator(".product-detail h1")).toHaveText(name);
  } finally {
    release.resolve();
  }
});

test("Header View all and ordinary submit continue to Catalog", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search products" });
  await search.fill("Northstar");
  await expect(page.getByRole("option").first()).toContainText("Northstar");
  await page.getByRole("button", { name: "View all results" }).click();
  await expect(page).toHaveURL(/\/products\?q=Northstar$/);
  await expect(page.locator(".catalog-results .product-card h3").first()).toContainText("Northstar");
  await search.fill("Forma");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/products\?q=Forma$/);
  await expect(page.locator(".catalog-results .product-card h3").first()).toContainText("Forma");
});

test("Two-letter and Vietnamese-folded prefixes agree with Catalog results", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("search", { name: "Storefront search" });
  const search = header.getByRole("combobox");
  const options = header.getByRole("option");
  const request = (term) => page.waitForResponse((response) =>
    productQuery(response.url(), term, "6") && response.ok());

  async function suggest(term, enter = () => search.fill(term)) {
    const response = request(term);
    await enter();
    const { data, meta } = await (await response).json();
    const names = data.map((product) => product.name);
    expect(names).toHaveLength(6);
    await expect(options.locator("span")).toHaveText(names);
    return { names, total: meta.totalItems };
  }

  const belowMinimum = [];
  page.on("request", (outgoing) => {
    if (productQuery(outgoing.url(), "n̉ !", "6"))
      belowMinimum.push(outgoing.url());
  });
  await search.fill("n̉ !");
  await page.waitForTimeout(350);
  await expect(search).toHaveAttribute("aria-expanded", "false");
  expect(belowMinimum).toEqual([]);

  await search.fill("");
  const shortPrefix = await suggest("no", () => search.pressSequentially("no"));
  expect(shortPrefix.names.some((name) => name.startsWith("Northstar"))).toBe(true);
  const fullKeyword = await suggest("NORTHSTAR");
  expect(fullKeyword.names.every((name) => name.startsWith("Northstar"))).toBe(true);

  const longerPrefix = await suggest("nor");
  expect(longerPrefix.names.every((name) => name.startsWith("Northstar"))).toBe(true);
  expect(shortPrefix.total).toBeGreaterThan(longerPrefix.total);
  for (const term of ["nOr", "NOR"]) {
    expect(await suggest(term)).toEqual(longerPrefix);
  }
  await header.getByRole("button", { name: "View all results" }).click();
  await expectCatalogResults(page, "NOR", longerPrefix.names);

  await page.goto("/");
  for (const term of ["nỏ".normalize("NFD"), "nỏ"]) {
    expect(await suggest(term)).toEqual(shortPrefix);
  }
  await header.getByRole("button", { name: "View all results" }).click();
  await expectCatalogResults(page, "nỏ", shortPrefix.names);
});

test("Header IME shows suggestions during composition and only a later Enter submits", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("search", { name: "Storefront search" });
  const search = header.getByRole("combobox");
  const suggestions = header.getByRole("listbox", { name: "Product suggestions" });
  const names = suggestions.getByRole("option").locator("span");
  const term = "nỏ";
  const queries = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/v1/products" && url.searchParams.has("q"))
      queries.push(url.searchParams.get("q"));
  });
  await search.focus();
  const cdp = await page.context().newCDPSession(page);
  const response = page.waitForResponse((result) =>
    productQuery(result.url(), term, "6") && result.ok());
  await cdp.send("Input.imeSetComposition", { text: term, selectionStart: 2, selectionEnd: 2 });
  const { data } = await (await response).json();
  const expected = data.map((product) => product.name);
  expect(expected).toHaveLength(6);
  await expect(suggestions).toBeVisible();
  await expect(names).toHaveText(expected);
  await expect(search).toHaveValue(term);
  expect(queries).toEqual([term]);
  await search.evaluate((input) => {
    input.dispatchEvent(new KeyboardEvent("keydown", {
      key: "Enter", isComposing: true, bubbles: true, cancelable: true,
    }));
    input.form.requestSubmit();
  });
  await expect(page).toHaveURL("/");
  await cdp.send("Input.insertText", { text: term });
  await expect(page).toHaveURL("/");
  await expect(search).toHaveValue(term);
  await expect(names).toHaveText(expected);
  expect(queries).toEqual([term]);
  await search.press("Enter");
  await expectCatalogResults(page, term, expected);
  await expect(page.getByRole("combobox", { name: "Search collection" })).toHaveValue(term);
});

test("Catalog keeps its grid while a search or a clear awaits fresh results", async ({ page }) => {
  await page.goto("/products?q=Forma");
  const search = page.getByRole("combobox", { name: "Search collection" });
  const suggestions = page.getByRole("search", { name: "Catalog search" }).getByRole("option");
  const results = page.locator(".catalog-results .paged-results");
  const cards = results.locator(".product-card");
  await expect(cards.first()).toContainText("Forma");

  for (const [draft, previous, next] of [["Northstar", "Forma", "Northstar"], ["", "Northstar", null]]) {
    const urlMatches = (url) =>
      url.pathname === "/api/v1/products" && url.searchParams.get("q") === (draft || null);
    const gate = Promise.withResolvers();
    const waitForRequest = async (route) => {
      await gate.promise;
      await route.continue();
    };
    await page.route(urlMatches, waitForRequest);
    try {
      if (draft) {
        await search.fill(draft);
      } else {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await search.press("ControlOrMeta+a");
        await search.press("Backspace");
      }
      await expect(results).toHaveAttribute("aria-busy", "true");
      await expect(results).toHaveAttribute("inert", "");
      await expect(cards.first()).toContainText(previous);
      await expect(results.locator(".store-skeleton")).toHaveCount(0);
      await expect(suggestions).toHaveCount(0);
      if (!draft) await expect(results).toHaveCSS("opacity", "1");
    } finally {
      gate.resolve();
    }
    await expect(results).toHaveAttribute("aria-busy", "false");
    await expect(results).not.toHaveAttribute("inert");
    if (next) {
      await expect(cards.first()).toContainText(next);
    } else {
      await expect(page).toHaveURL("/products");
      await expect(cards).toHaveCount(12);
      expect(await cards.filter({ hasNotText: "Northstar" }).count()).toBeGreaterThan(0);
    }
    await page.unroute(urlMatches, waitForRequest);
  }
});

test.describe("Shopping on mobile", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });

  test("Catalog mobile search previews Vietnamese composition and reuses its filtered results", async ({ page }) => {
    await page.goto("/products?category=laptop");
    const search = page.getByRole("combobox", { name: "Search collection" });
    await expect(page.locator(".catalog-results .product-card").first()).toBeVisible();
    const terms = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/api/v1/products" && url.searchParams.has("q"))
        terms.push(url.searchParams.get("q"));
    });
    const phrase = "máy test không có 123";
    await search.tap();
    await search.dispatchEvent("compositionstart");
    await search.fill(phrase);
    await expect(page.getByText("No suggestions.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "No products found" })).toBeVisible();
    await expect(page).toHaveURL("/products?category=laptop");
    expect(terms).toEqual([phrase]);
    await search.dispatchEvent("compositionend", { data: phrase });
    await expect(page).toHaveURL((url) => url.searchParams.get("q") === phrase);
    expect(terms).toEqual([phrase]);

    await search.fill("Northstar");
    const options = page.getByRole("listbox", { name: "Product suggestions" }).getByRole("option");
    const first = options.first();
    await expect(first).toContainText("Northstar");
    expect(terms).toEqual([phrase, "Northstar"]);
    expect(await options.count()).toBeLessThanOrEqual(6);
    await page.getByRole("heading", { name: "Find your next upgrade." }).tap();
    await expect(search).toHaveAttribute("aria-expanded", "false");
    await search.tap();
    const name = await first.locator("span").textContent();
    await first.tap();
    await expect(page.locator(".product-detail h1")).toHaveText(name);
    await page.goBack();
    await expect(search).toHaveValue("Northstar");
    expect(new URL(page.url()).searchParams.get("category")).toBe("laptop");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

const quickButton = (scope) => scope.locator(".quick-view-trigger");
const quickDialog = (page) => page.getByRole("dialog", { name: "Product quick view" });
const closeQuick = (dialog) => dialog.getByRole("button", { name: "Close quick view" });

test("Home Quick View opens with real uncached data and restores focus", async ({ page }) => {
  await page.goto("/");
  const trigger = quickButton(page.locator(".collection-section").first()).first();
  const title = await trigger.locator("..").locator("a.product-card h3").textContent();
  await trigger.click();
  const dialog = quickDialog(page);
  await expect(closeQuick(dialog)).toBeFocused();
  await expect(dialog.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "View full details" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /add to bag/i })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL("/");
});

test("Catalog Quick View reuses prefetched details and preserves the filtered page and scroll", async ({ page }) => {
  await page.goto("/products?q=Northstar&sort=name_asc&page=2");
  const trigger = quickButton(page.locator(".catalog-results")).last();
  const card = trigger.locator("..").locator("a.product-card");
  const path = await card.getAttribute("href");
  const title = await card.locator("h3").textContent();
  await card.scrollIntoViewIfNeeded();
  let detailReads = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1" + path) detailReads += 1;
  });
  const prefetched = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1" + path);
  await card.focus();
  expect((await prefetched).ok()).toBe(true);
  await trigger.scrollIntoViewIfNeeded();
  const startingScroll = await page.evaluate(() => scrollY);
  const url = page.url();
  await trigger.click();
  const dialog = quickDialog(page);
  await expect(dialog.getByRole("heading", { name: title, exact: true })).toBeVisible();
  expect(detailReads).toBe(1);
  await closeQuick(dialog).click();
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(startingScroll);
  await expect(page).toHaveURL(url);
  await trigger.click();
  await dialog.getByRole("link", { name: "View full details" }).click();
  await expect(page).toHaveURL(path);
  await page.goBack();
  await expect(trigger).toBeVisible();
  await expect(page).toHaveURL(url);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(startingScroll);
});

test("Quick View ignores an obsolete response after switching products and reports request failure", async ({ page }) => {
  await page.goto("/products");
  const buttons = quickButton(page.locator(".catalog-results"));
  const first = buttons.nth(0);
  const second = buttons.nth(1);
  const third = buttons.nth(2);
  const path = async (button) => await button.locator("..").locator("a.product-card").getAttribute("href");
  const firstPath = await path(first);
  const thirdPath = await path(third);
  const secondName = await second.locator("..").locator("a.product-card h3").textContent();
  const release = Promise.withResolvers();
  await page.route("**/api/v1" + firstPath, async (route) => {
    await release.promise;
    await route.continue().catch(() => {});
  });
  await page.route("**/api/v1" + thirdPath, (route) =>
    route.fulfill({ status: 503, json: { error: { message: "Temporary product error" } } }),
  );
  const dialog = quickDialog(page);
  try {
    await first.click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("status")).toBeVisible();
    await closeQuick(dialog).click();
    await second.click();
    await expect(dialog.getByRole("heading", { name: secondName, exact: true })).toBeVisible();
    release.resolve();
    await expect(dialog.getByRole("heading", { name: secondName, exact: true })).toBeVisible();
    await closeQuick(dialog).click();
    await third.click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(dialog.getByRole("link", { name: "View full details" })).toHaveAttribute("href", thirdPath);
  } finally {
    release.resolve();
  }
});


const bagTrigger = (page) => page.getByRole("button", { name: "Shopping bag", exact: true });
const bagDrawer = (page) => page.getByRole("dialog", { name: "Shopping bag" });

test("The guest drawer shows the authoritative cart and reaches existing Cart and Checkout", async ({ page }) => {
  await page.goto("/");
  const bag = bagTrigger(page);
  const drawer = bagDrawer(page);
  await expect(drawer).toHaveCount(0);
  await page.evaluate(() => scrollTo(0, 420));
  await bag.scrollIntoViewIfNeeded();
  const pageScroll = await page.evaluate(() => scrollY);
  const headerWidth = () => page.locator(".site-header").evaluate((header) => header.getBoundingClientRect().width);
  const widthBefore = await headerWidth();
  await bag.click();
  await expect(drawer.getByRole("button", { name: "Close shopping bag" })).toBeFocused();
  await expect(drawer.getByText("Your bag is empty.", { exact: true })).toBeVisible();
  expect(await headerWidth()).toBe(widthBefore);
  await expect.poll(async () => {
    const box = await drawer.boundingBox();
    return box && Math.round(box.x + box.width);
  }).toBe(page.viewportSize().width);
  await expect(drawer.getByRole("link", { name: "Continue to checkout" })).toHaveCount(0);
  await page.mouse.click(12, 150);
  await expect(drawer).toHaveCount(0);
  await expect(bag).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(pageScroll);

  const product = "/products/forma-slate-14-laptop";
  await page.goto(product);
  const response = page.waitForResponse((event) =>
    new URL(event.url()).pathname === "/api/v1/cart/items" && event.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Add to bag", exact: true }).click();
  const { data: cart } = await (await response).json();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator(".bag-link > span")).toHaveText(String(cart.itemCount));
  await bag.click();
  await expect(drawer.getByText(cart.items[0].name, { exact: true })).toBeVisible();
  await expect(drawer.getByText("Qty " + cart.items[0].quantity, { exact: true })).toBeVisible();
  await expect(drawer.locator(".mini-cart-subtotal")).toContainText(cart.subtotalVnd.toLocaleString("en-US") + "₫");
  await drawer.getByRole("link", { name: "View cart" }).click();
  await expect(page).toHaveURL("/cart");
  await expect(drawer).toHaveCount(0);

  await page.goBack();
  await bag.click();
  await drawer.getByRole("link", { name: "Continue to checkout" }).click();
  await expect(page).toHaveURL("/checkout");
  await expect(drawer).toHaveCount(0);
});

test("A drawer with a failed cart read shows a recoverable error and no checkout shortcut", async ({ page }) => {
  await page.route("**/api/v1/cart", (route) => route.fulfill({
    status: 503, json: { error: { message: "Cart temporarily unavailable" } },
  }));
  await page.goto("/");
  await bagTrigger(page).click();
  const drawer = bagDrawer(page);
  await expect(drawer.getByRole("alert")).toContainText("Cart temporarily unavailable");
  await expect(drawer.locator(".mini-cart-subtotal")).toHaveCount(0);
  await expect(drawer.getByRole("link", { name: "Continue to checkout" })).toHaveCount(0);
  await expect(drawer.getByRole("link", { name: "View cart" })).toBeVisible();
});

test("The mobile drawer closes when identity changes and only shows the new scoped cart", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const privateName = "Customer-only cart item";
  let user = { id: "drawer-user", role: "CUSTOMER", email: "drawer@example.test", fullName: "Drawer User" };
  const release = Promise.withResolvers();
  await context.route("**/api/v1/auth/session", (route) => route.fulfill({ json: { data: { user } } }));
  await context.route("**/api/v1/cart", async (route) => {
    if (user) {
      await release.promise;
      await route.fulfill({ json: { data: {
        id: "private-fixture-cart",
        itemCount: 1,
        subtotalVnd: 750000,
        items: [{ id: "private-fixture", name: privateName, quantity: 1, availableStock: 0, attributes: {}, unitPriceVnd: 750000, lineTotalVnd: 750000 }],
      } } });
    } else {
      await route.fulfill({ json: { data: { id: "guest-fixture-cart", itemCount: 0, subtotalVnd: 0, items: [] } } });
    }
  });
  const drawer = bagDrawer(page);
  try {
    await page.goto("/");
    await expect(page.getByRole("banner").getByRole("link", { name: "Your account", exact: true })).toBeVisible();
    await bagTrigger(page).click();
    await expect(drawer.getByRole("status")).toBeVisible();
    release.resolve();
    await expect(drawer.getByText(privateName)).toBeVisible();
    await expect(drawer.getByRole("link", { name: "Continue to checkout" })).toHaveCount(0);

    const other = await context.newPage();
    await other.goto("/");
    user = null;
    await other.evaluate(() => localStorage.setItem("obsidian-session-changed", "drawer-signout-fixture"));
    await expect(drawer).toHaveCount(0);
    await expect(page.getByText(privateName)).toHaveCount(0);
    await expect(bagTrigger(page)).toBeFocused();
    await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
    await bagTrigger(page).click();
    await expect(drawer.getByText("Your bag is empty.", { exact: true })).toBeVisible();
    await expect(drawer.getByText(privateName)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally {
    release.resolve();
  }
});


test("Clearing Catalog filters also cancels an uncommitted search draft", async ({ page }) => {
  await page.goto("/products?category=laptop");
  await expect(page.locator(".catalog-results .product-card").first()).toBeVisible();
  const search = page.getByRole("combobox", { name: "Search collection" });
  await page.clock.install();
  await search.fill("Northstar");
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await page.clock.runFor(400);
  await expect(page).toHaveURL("/products");
  await expect(search).toHaveValue("");

  await page.goto("/products?category=laptop");
  await expect(page.locator(".catalog-results .product-card").first()).toBeVisible();
  await search.fill("Northstar");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "All products" }).click();
  await page.clock.runFor(400);
  await expect(page).toHaveURL("/products");
  await expect(search).toHaveValue("");
});


test("Quick View and the bag drawer stay usable in light theme at mobile width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/products");
  await page.getByRole("button", { name: "Light mode" }).click();
  const trigger = quickButton(page.locator(".catalog-results")).first();
  await trigger.click();
  const quick = quickDialog(page);
  await expect(quick.locator(".quick-view-description h2")).toBeVisible();
  await expect(quick.getByRole("button", { name: "Open image viewer" })).toHaveCount(0);
  await expect(quick).toHaveCSS("animation-name", "none");
  await expect(quick).toHaveJSProperty("open", true);
  const before = await quick.evaluate((element) => element.scrollWidth);
  expect(before).toBeLessThanOrEqual(390);
  await closeQuick(quick).click();
  await expect(quick).toHaveCount(0);
  await bagTrigger(page).click();
  const drawer = bagDrawer(page);
  await expect(drawer).toBeVisible();
  await expect(drawer).toHaveCSS("animation-name", "none");
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(bagTrigger(page)).toBeFocused();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});


test("Opening a stale cart refreshes the same authoritative snapshot once", async ({ page }) => {
  await page.clock.install();
  let amount = 1000;
  let reads = 0;
  await page.route("**/api/v1/cart", (route) => {
    reads += 1;
    return route.fulfill({ json: { data: {
      id: "drawer-stale-cart",
      itemCount: 1,
      subtotalVnd: amount,
      items: [{ id: "drawer-stale-item", name: "Available fixture", quantity: 1, availableStock: 1, attributes: {}, unitPriceVnd: amount, lineTotalVnd: amount }],
    } } });
  });
  await page.goto("/");
  await expect(page.locator(".bag-link > span")).toHaveText("1");
  expect(reads).toBe(1);
  await page.clock.fastForward(16_000);
  amount = 2000;
  await bagTrigger(page).click();
  const drawer = bagDrawer(page);
  await expect(drawer.locator(".mini-cart-subtotal")).toContainText("2,000₫");
  await expect(drawer.getByRole("link", { name: "Continue to checkout" })).toBeVisible();
  expect(reads).toBe(2);
});


test("Header search resumes a draft after navigating before its debounce", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search products" });
  await search.fill("Northstar");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "All products" }).click();
  await expect(page).toHaveURL("/products");
  await page.clock.runFor(400);
  await expect(search).toHaveValue("Northstar");
  await search.focus();
  await expect(page.getByRole("listbox", { name: "Product suggestions" }).getByRole("option").first()).toContainText("Northstar");
});

