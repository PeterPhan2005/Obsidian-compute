import { expect, test } from "@playwright/test";

const laptop = "/products/forma-slate-14-laptop";

async function detail(page, path) {
  const response = await page.request.get("/api/v1" + path);
  expect(response.ok()).toBe(true);
  return (await response.json()).data;
}

test("Technical specifications use the chosen laptop, GPU and SSD variants and keep the description", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [index, path] of [laptop, "/products/northstar-prism-p2-gpu", "/products/obsidian-creator-s2-ssd"].entries()) {
    const product = await detail(page, path);
    await page.goto(path);
    if (index === 1) await page.getByRole("button", { name: "Light mode" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", index === 0 ? "dark" : "light");
    const panel = page.getByRole("region", { name: "Product specifications" });
    await expect(panel.getByRole("listitem")).toHaveText(product.descriptionLines);
    const controls = page.locator(".variant-picker button");
    await expect(controls).toHaveCount(product.variants.length);
    for (const [variantIndex, variant] of product.variants.entries()) {
      await controls.nth(variantIndex).click();
      await expect(panel.locator("dt")).toHaveText(Object.keys(variant.attributes));
      await expect(panel.locator("dd")).toHaveText(Object.values(variant.attributes));
      await expect(panel.getByText("SKU: " + variant.sku)).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
});

test("Specifications tolerate missing attributes and wrap long authoritative values at a narrow width", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const product = await detail(page, laptop);
  const exactValue = "Configuration-" + "X".repeat(106);
  const variants = product.variants.map((variant, index) => ({
    ...variant, attributes: index === 0 ? {} : { configuration: exactValue },
    stock: 1_200, isAvailable: true,
  }));
  await page.route("**/api/v1" + laptop, (route) => route.fulfill({
    json: { data: { ...product, variants } },
  }));
  await page.goto(laptop);
  const panel = page.getByRole("region", { name: "Product specifications" });
  const picker = page.locator(".variant-picker button");
  await picker.first().click();
  await expect(panel.locator("dd")).toHaveCount(0);
  await expect(panel.getByText("SKU: " + variants[0].sku)).toBeVisible();
  await picker.nth(1).click();
  await expect(panel.locator("dd")).toHaveText(exactValue);
  expect(await panel.locator("dd").evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const quantity = page.getByLabel("Quantity", { exact: true });
  await expect(quantity).toHaveAttribute("max", "999");
  await quantity.fill("1000");
  await expect(quantity).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator(".add-to-bag")).toBeDisabled();
});


test("Gallery viewer synchronizes selection, zoom, keyboard navigation, focus and scroll", async ({ page }) => {
  const product = await detail(page, laptop);
  await page.goto(laptop);
  await page.getByRole("button", { name: "View product image 2" }).click();
  const inlineActive = page.locator(".gallery .main-product-image .gallery-image-layer:not([aria-hidden]) img");
  await expect(inlineActive).toHaveAttribute("src", product.images[1]);
  const open = page.getByRole("button", { name: "Open image viewer" });
  await open.scrollIntoViewIfNeeded();
  const previousScroll = await page.evaluate(() => scrollY);
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Product image viewer" });
  const close = dialog.getByRole("button", { name: "Close image viewer" });
  await expect(dialog).toBeVisible();
  await expect(close).toBeFocused();
  await expect(dialog.getByText("Image 2 of " + product.images.length)).toBeVisible();
  await dialog.getByRole("button", { name: "Zoom in" }).click();
  await expect(dialog.getByRole("button", { name: "Zoom out" })).toBeVisible();
  expect(await dialog.locator(".lightbox-viewport").evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);

  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByText("Image 3 of " + product.images.length)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Zoom in" })).toBeVisible();
  await dialog.getByRole("button", { name: "Previous image" }).click();
  await expect(dialog.getByText("Image 2 of " + product.images.length)).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByText("Image 1 of " + product.images.length)).toBeVisible();
  await dialog.getByRole("button", { name: "Previous image" }).click();
  await expect(dialog.getByText("Image 3 of " + product.images.length)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await expect(inlineActive).toHaveAttribute("src", product.images[2]);
  expect(await page.evaluate(() => scrollY)).toBe(previousScroll);
});

test.describe("Product details touch viewport", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });

  test("Gallery touch swipes preserve the previous decoded image on a failed load", async ({ page }) => {
    const product = await detail(page, laptop);
    await page.route("**" + product.images[2], (route) => route.abort("failed"));
    await page.goto(laptop);
    await page.getByRole("button", { name: "Light mode" }).tap();
    await page.getByRole("button", { name: "Open image viewer" }).tap();
    const dialog = page.getByRole("dialog", { name: "Product image viewer" });
    const position = (index) => dialog.getByText("Image " + index + " of " + product.images.length);
    await expect(position(1)).toBeVisible();
    const box = await dialog.locator(".lightbox-viewport").boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const point = (ratio) => ({
      x: Math.round(box.x + box.width * ratio), y: Math.round(box.y + box.height / 2),
    });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(0.8)] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(0.5)] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(0.2)] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(position(2)).toBeVisible();
    const active = dialog.locator(".gallery-image-layer:not([aria-hidden]) img");
    await expect(active).toHaveAttribute("src", product.images[1]);
    await expect(active.locator("..")).toHaveCSS("transition-property", "none");
    await dialog.getByRole("button", { name: "Next image" }).press("Enter");
    await expect(dialog.getByText("Image 3 could not be loaded.")).toBeVisible();
    await expect(dialog.locator(".gallery-image-layer")).toHaveCount(1);
    await expect(position(2)).toBeVisible();
    await expect(active).toHaveAttribute("src", product.images[1]);
    await dialog.getByRole("button", { name: "Close image viewer" }).tap();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "View product image 2" })).toHaveAttribute("aria-pressed", "true");
  });
});


test.describe("Mobile purchase bar", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const purchasePath = "/products/northstar-studio-3600-ram";
  const purchaseBar = (page) => page.getByRole("complementary", { name: "Selected product purchase" });
  const cartPost = (value) =>
    new URL(value.url()).pathname === "/api/v1/cart/items" &&
    (typeof value.method === "function" ? value : value.request()).method() === "POST";

  test("The single purchase action follows the visible controls and cannot submit twice when it moves", async ({ page }) => {
    const product = await detail(page, purchasePath);
    const variant = product.variants.find((option) => option.isAvailable && option.stock >= 2);
    expect(variant).toBeTruthy();
    await page.goto(purchasePath);
    const bar = purchaseBar(page);
    const slot = page.locator(".buy-action-slot");
    const add = page.locator(".add-to-bag");
    await expect(bar).toBeVisible();
    await expect(add).toHaveCount(1);
    await slot.scrollIntoViewIfNeeded();
    await expect(bar).toHaveCount(0);
    await expect(slot.getByRole("button", { name: "Add to bag" })).toBeVisible();
    await page.locator(".variant-picker button").nth(product.variants.indexOf(variant)).tap();
    const quantity = page.getByLabel("Quantity", { exact: true });
    await quantity.fill("2");
    await quantity.blur();
    await page.locator("#reviews").getByRole("heading", { name: "Thoughts, shared." }).scrollIntoViewIfNeeded();
    await expect(bar).toBeVisible();
    await expect(bar).toContainText(variant.priceVnd.toLocaleString("en-US") + "₫");
    await expect(bar).toContainText(Object.values(variant.attributes).join(" / "));
    await expect(bar).toContainText("Qty 2 · " + variant.stock + " in stock");

    const arrived = Promise.withResolvers();
    const release = Promise.withResolvers();
    let requests = 0;
    await page.route("**/api/v1/cart/items", async (route) => {
      if (cartPost(route.request())) {
        requests += 1;
        arrived.resolve(route.request().postDataJSON());
        await release.promise;
      }
      await route.continue();
    });
    const response = page.waitForResponse(cartPost);
    try {
      await bar.getByRole("button", { name: "Add to bag" }).tap();
      expect(await arrived.promise).toEqual({ variantId: variant.id, quantity: 2 });
      await expect(add).toHaveAccessibleName("Adding…");
      await expect(add).toBeDisabled();
      await slot.scrollIntoViewIfNeeded();
      await expect(bar).toHaveCount(0);
      await expect(slot.getByRole("button", { name: "Adding…" })).toBeDisabled();
      await add.evaluate((button) => button.click());
      expect(requests).toBe(1);
    } finally {
      release.resolve();
    }
    expect((await response).ok()).toBe(true);
    await expect(add).toHaveAccessibleName("Added to your bag");
    await expect(page.locator(".bag-link > span")).toHaveText("2");
    expect(requests).toBe(1);
  });

  test("The bar follows quantity validation, sold-out variants, errors and gallery overlays on mobile", async ({ page }) => {
    await page.goto(purchasePath);
    const bar = purchaseBar(page);
    const slot = page.locator(".buy-action-slot");
    const add = page.locator(".add-to-bag");
    await page.getByRole("button", { name: "Light mode" }).tap();
    await expect(bar).toBeVisible();
    await page.getByRole("button", { name: "Open image viewer" }).tap();
    await expect(page.getByRole("dialog", { name: "Product image viewer" })).toBeVisible();
    await expect(bar).not.toBeVisible();
    await page.getByRole("button", { name: "Close image viewer" }).tap();
    await expect(bar).toBeVisible();

    await slot.scrollIntoViewIfNeeded();
    const quantity = page.getByLabel("Quantity", { exact: true });
    await quantity.fill("1.5");
    await expect(quantity).toHaveAttribute("aria-invalid", "true");
    await expect(add).toBeDisabled();
    await quantity.fill("1");
    await quantity.blur();
    const soldOut = page.locator(".variant-picker").getByRole("button", { name: /sold out/i }).first();
    await soldOut.tap();
    await page.locator("#reviews").getByRole("heading", { name: "Thoughts, shared." }).scrollIntoViewIfNeeded();
    await expect(bar).toBeVisible();
    await expect(bar).toContainText("Out of stock");
    await expect(add).toBeDisabled();
    const comment = page.getByLabel("Your comment", { exact: true });
    await comment.focus();
    await expect(bar).toHaveCount(0);
    await comment.blur();
    await expect(bar).toBeVisible();
    await page.locator(".variant-picker button").filter({ hasNotText: "Sold out" }).first().tap();
    await page.locator("#reviews").getByRole("heading", { name: "Thoughts, shared." }).scrollIntoViewIfNeeded();
    await expect(bar).toBeVisible();
    await page.route("**/api/v1/cart/items", (route) => route.fulfill({
      status: 409, json: { error: { message: "The selected option is no longer in stock." } },
    }), { times: 1 });
    const failed = page.waitForResponse(cartPost);
    await bar.getByRole("button", { name: "Add to bag" }).tap();
    expect((await failed).status()).toBe(409);
    await expect(bar.getByRole("alert")).toContainText("The selected option is no longer in stock.");
    await expect(add).toHaveAccessibleName("Add to bag");
    await expect(page.locator(".bag-link > span")).toHaveText("");
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(bar).toHaveCount(0);
    await expect(slot.locator(".add-to-bag")).toHaveCount(1);
  });
});

