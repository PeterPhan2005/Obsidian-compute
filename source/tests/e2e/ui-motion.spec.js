import { test, expect } from "@playwright/test";

function readTransformComponent(locator, component) {
  return locator.evaluate((element, key) => {
    const transform = getComputedStyle(element).transform;
    const matrix =
      transform === "none"
        ? new DOMMatrixReadOnly()
        : new DOMMatrixReadOnly(transform);
    return matrix[key];
  }, component);
}

test("Storefront responds to desktop input and animates only a confirmed add", async ({
  page,
}) => {
  await page.goto("/products?category=ram");
  const card = page
    .locator(".product-card")
    .filter({ hasNotText: "Sold out" })
    .first();
  const image = card.locator(".product-image > img");
  await expect(card).toBeVisible();
  await expect(card).toHaveCSS("transform", "none");
  await expect(image).toHaveCSS("transform", "none");
  await card.hover();
  await expect.poll(() => readTransformComponent(card, "m42")).toBeLessThan(-1);
  await expect
    .poll(() => readTransformComponent(image, "m11"))
    .toBeGreaterThan(1.02);

  const aiToggle = page.getByRole("button", {
    name: "AI product recommendations",
  });
  const idleBackground = await aiToggle.evaluate(
    (button) => getComputedStyle(button).backgroundColor,
  );
  await aiToggle.hover();
  await expect(aiToggle).not.toHaveCSS("background-color", idleBackground);
  await page.mouse.down();
  try {
    await expect
      .poll(() => readTransformComponent(aiToggle, "m11"))
      .toBeLessThan(0.99);
  } finally {
    await page.mouse.up();
  }
  await expect(aiToggle).toHaveAttribute("aria-expanded", "true");
  await aiToggle.click();
  await page.keyboard.press("Tab");
  const search = page.getByRole("combobox", { name: "Search collection" });
  await expect(search).toBeFocused();
  await expect(search).toHaveCSS("outline-offset", "0px");
  await expect(search).toHaveCSS("box-shadow", "none");

  await card.click();
  const gallery = page.locator(".main-product-image");
  await gallery.hover();
  await expect
    .poll(() => readTransformComponent(gallery.locator("img"), "m11"))
    .toBeGreaterThan(1.02);
  await page.getByRole("button", { name: "Add to bag", exact: true }).click();
  const added = page.getByRole("button", { name: "Added to your bag" });
  const confirmation = page
    .getByRole("status")
    .filter({ hasText: "Added to your bag" });
  await expect(added).toBeVisible();
  await expect(confirmation).toHaveCount(1);
  const badge = page.locator(".bag-link > span");
  await expect(badge).toHaveText("1");

  const rejection = "The selected option is no longer in stock.";
  await page.route("**/api/v1/cart/items", (route) =>
    route.fulfill({ status: 409, json: { error: { message: rejection } } }),
  );
  await added.click();
  await expect(
    page.getByRole("alert").filter({ hasText: rejection }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add to bag", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".add-confirmed")).toHaveCount(0);
  await expect(confirmation).toHaveCount(0);
  await expect(badge).toHaveText("1");
});

test.describe("Touch viewport", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("Mobile disclosures open by touch and return focus when dismissed", async ({
    page,
  }) => {
    await page.goto("/products");
    const navToggle = page.getByRole("button", { name: /^(Open|Close) menu$/ });
    const nav = page.locator(".main-nav");
    const allProducts = nav.getByRole("link", { name: "All products" });
    await expect(navToggle).toHaveAttribute("aria-expanded", "false");
    await expect(allProducts).toHaveCount(0);
    await navToggle.tap();
    await expect(navToggle).toHaveAttribute("aria-expanded", "true");
    await allProducts.focus();
    await expect(allProducts).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(navToggle).toHaveAttribute("aria-expanded", "false");
    await expect(navToggle).toBeFocused();
    await expect(allProducts).toHaveCount(0);

    const filterToggle = page.getByRole("button", {
      name: "Filters",
      exact: true,
    });
    const category = page.locator("#catalog-filters").getByRole("combobox", {
      name: "Category",
      exact: true,
    });
    await expect(category).toHaveCount(0);
    await filterToggle.tap();
    await expect(filterToggle).toHaveAttribute("aria-expanded", "true");
    await category.focus();
    await expect(category).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(filterToggle).toHaveAttribute("aria-expanded", "false");
    await expect(filterToggle).toBeFocused();
    await expect(category).toHaveCount(0);
  });
});

test("Initial catalog loading announces progress and follows the real response", async ({
  page,
}) => {
  const gate = Promise.withResolvers();
  await page.route(/\/api\/v1\/products(?:\?.*)?$/, async (route) => {
    await gate.promise;
    await route.continue();
  });
  const catalog = page.locator(".catalog-results");
  const skeleton = catalog.locator(".store-skeleton");
  try {
    await page.goto("/products?category=ram");
    await expect(skeleton).toBeVisible();
    await expect(skeleton).toHaveAttribute("aria-hidden", "true");
    await expect(catalog.getByRole("status")).toHaveText(
      "Loading your next setup…",
    );
    await expect(catalog.locator(".product-card")).toHaveCount(0);
  } finally {
    gate.resolve();
  }
  await expect(catalog.locator(".product-card").first()).toBeVisible();
  await expect(skeleton).toHaveCount(0);
});

test("Reduced motion keeps entrance, hover movement and control transitions off", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".hero-copy")).toHaveCSS("animation-name", "none");
  await page.locator(".hero-copy .button").click();
  const card = page.locator(".product-card").first();
  await card.hover();
  await expect(card).toHaveCSS("transform", "none");
  await expect(card.locator(".product-image > img")).toHaveCSS(
    "transform",
    "none",
  );
  await expect(
    page.getByRole("button", { name: "AI product recommendations" }),
  ).toHaveCSS("transition-property", "none");
});
