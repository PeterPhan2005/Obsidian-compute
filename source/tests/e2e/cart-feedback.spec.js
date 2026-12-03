import { expect, test } from "@playwright/test";

const productPath = "/products/northstar-studio-3600-ram";
const cartItemsRoute = "**/api/v1/cart/items";
const isAddResponse = (response) =>
  new URL(response.url()).pathname === "/api/v1/cart/items" &&
  response.request().method() === "POST";

test("Confirmed additions restart feedback while the button keeps its size", async ({ page }) => {
  await page.addInitScript(() => {
    window.bagAnimations = [];
    document.addEventListener("animationstart", (event) => {
      if (["bag-count-pulse", "bag-icon-pulse", "add-check-enter"].includes(event.animationName)) {
        window.bagAnimations.push(event.animationName);
      }
    });
  });
  await page.goto(productPath);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const add = page.locator(".add-to-bag");
  const badge = page.locator(".bag-link > span");
  const bagLink = page.getByRole("link", { name: "View your bag" });
  await expect(add).toBeEnabled();
  await page.waitForLoadState("networkidle");
  const initialSize = await add.evaluate((button) => [button.offsetWidth, button.offsetHeight]);

  for (const count of [1, 2]) {
    const responseReady = page.waitForResponse(isAddResponse);
    await add.press("Enter");
    const response = await responseReady;
    expect(response.ok()).toBe(true);
    expect((await response.json()).data.itemCount).toBe(count);
    await expect(add).toHaveAccessibleName("Added to your bag");
    await expect(add).toBeEnabled();
    await expect(badge).toHaveText(String(count));
    expect(await add.evaluate((button) => [button.offsetWidth, button.offsetHeight])).toEqual(initialSize);
    await expect.poll(() => page.evaluate(() => window.bagAnimations.length)).toBe(count * 3);
  }
  expect((await page.evaluate(() => window.bagAnimations)).sort()).toEqual([
    "add-check-enter",
    "add-check-enter",
    "bag-count-pulse",
    "bag-count-pulse",
    "bag-icon-pulse",
    "bag-icon-pulse",
  ]);
  await expect(add).toHaveAccessibleName("Add to bag", { timeout: 2500 });
  await expect(bagLink).toBeVisible();
  await expect(add.locator(".add-to-bag-default")).toHaveCSS("opacity", "1");
  await expect(add.locator(".add-to-bag-success")).toHaveCSS("opacity", "0");

  await page.reload();
  await expect(badge).toHaveText("2");
  await expect(badge).toHaveCSS("animation-name", "none");
  expect(await page.evaluate(() => window.bagAnimations)).toEqual([]);
});

test("Pending, rejected and out-of-stock additions never show success", async ({ page }) => {
  await page.goto(productPath);
  const add = page.locator(".add-to-bag");
  const badge = page.locator(".bag-link > span");
  const pendingRequest = Promise.withResolvers();
  const releaseResponse = Promise.withResolvers();
  const message = "The selected option is no longer in stock.";
  await page.route(cartItemsRoute, async (route) => {
    pendingRequest.resolve();
    await releaseResponse.promise;
    await route.fulfill({ status: 409, json: { error: { message } } });
  }, { times: 1 });

  try {
    await add.click();
    await pendingRequest.promise;
    await expect(add).toHaveAccessibleName("Adding…");
    await expect(add).toBeDisabled();
    await expect(badge).toHaveText("");
    await expect(page.getByRole("status").filter({ hasText: "Added to your bag" })).toHaveCount(0);
  } finally {
    releaseResponse.resolve();
  }
  await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
  await expect(add).toBeEnabled();
  await expect(add).toHaveAccessibleName("Add to bag");
  await expect(page.getByRole("link", { name: "View your bag" })).toHaveCount(0);
  await expect(badge).toHaveCSS("animation-name", "none");

  await page.route(cartItemsRoute, (route) =>
    route.fulfill({ status: 202, json: { data: null } }),
  { times: 1 });
  const incompleteResponse = page.waitForResponse(isAddResponse);
  await add.click();
  expect((await incompleteResponse).status()).toBe(202);
  await expect(add).toBeEnabled();
  await expect(add).toHaveAccessibleName("Add to bag");
  await expect(badge).toHaveText("");

  await page.getByRole("button", { name: /sold out/i }).click();
  await expect(page.getByText("Currently out of stock")).toBeVisible();
  await expect(add).toBeDisabled();
  await expect(add).toHaveAccessibleName("Add to bag");
  await expect(page.getByRole("status").filter({ hasText: "Added to your bag" })).toHaveCount(0);
});

test.describe("Touch feedback", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("Light theme and reduced motion keep visible confirmation on mobile", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(productPath);
    await page.getByRole("button", { name: "Light mode" }).tap();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const add = page.locator(".add-to-bag");
    const badge = page.locator(".bag-link > span");
    const responseReady = page.waitForResponse(isAddResponse);
    await add.tap();
    expect((await responseReady).ok()).toBe(true);
    await expect(add).toHaveAccessibleName("Added to your bag");
    await expect(add.locator(".add-to-bag-success")).toHaveCSS("opacity", "1");
    await expect(add.locator(".add-to-bag-success > svg")).toHaveCSS("animation-name", "none");
    await expect(badge).toHaveText("1");
    await expect(badge).toHaveCSS("animation-name", "none");
    await expect(page.locator(".bag-link > svg")).toHaveCSS("animation-name", "none");
    await expect(add).toHaveAccessibleName("Add to bag", { timeout: 2500 });
  });
});
