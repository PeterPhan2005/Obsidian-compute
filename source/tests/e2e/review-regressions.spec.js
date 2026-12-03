import { expect, test } from "@playwright/test";

const customer = {
  id: "review-fixture-customer",
  role: "CUSTOMER",
  fullName: "Review Customer",
  email: "review@example.test",
};
const emptyCart = { id: "review-fixture-cart", items: [], itemCount: 0, subtotalVnd: 0 };

async function mockCustomer(page, cart = emptyCart) {
  await Promise.all([
    page.route("**/api/v1/auth/session", (route) =>
      route.fulfill({ json: { data: { user: customer } } }),
    ),
    page.route("**/api/v1/auth/csrf", (route) =>
      route.fulfill({ json: { data: { csrfToken: "review-fixture-token" } } }),
    ),
    page.route("**/api/v1/cart", (route) =>
      route.fulfill({ json: { data: cart } }),
    ),
  ]);
}

test("Rating prevents overlapping writes and keeps saved feedback scoped to its product", async ({ page }) => {
  await mockCustomer(page);
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  const ratings = [];
  await page.route("**/api/v1/products/*/rating", async (route) => {
    const { stars } = route.request().postDataJSON();
    ratings.push(stars);
    await (stars === 4 ? first.promise : second.promise);
    await route.fulfill({ json: { data: { stars } } });
  });
  const rating = (stars) => page.getByRole("button", { name: `Rate ${stars} stars` });
  const ratingPath = "/api/v1/products/forma-slate-14-laptop/rating";

  try {
    await page.goto("/products/forma-slate-14-laptop");
    await rating(4).click();
    await expect.poll(() => ratings).toEqual([4]);
    await expect(rating(1)).toBeDisabled();
    await expect(rating(5)).toBeDisabled();
    first.resolve();
    await expect(page.getByText("Your 4-star rating is saved.")).toBeVisible();

    await rating(5).click();
    await expect.poll(() => ratings).toEqual([4, 5]);
    await page.getByRole("combobox", { name: "Search products" }).fill("Northstar Prism");
    await page.getByRole("option", { name: /Northstar Prism P2/ }).click();
    await expect(page).toHaveURL("/products/northstar-prism-p2-gpu");
    await expect(rating(5)).toBeEnabled();
    await expect(page.getByText(/Your [1-5]-star rating is saved/)).toHaveCount(0);

    const oldResponse = page.waitForResponse((response) =>
      response.url().endsWith(ratingPath) && response.request().method() === "PUT",
    );
    second.resolve();
    expect((await oldResponse).ok()).toBe(true);
    await expect(page.getByText(/Your [1-5]-star rating is saved/)).toHaveCount(0);
    expect(ratings).toEqual([4, 5]);
  } finally {
    first.resolve();
    second.resolve();
  }
});

test("Checkout retains a manual edit when default addresses arrive late", async ({ page }) => {
  const cart = {
    ...emptyCart,
    itemCount: 1,
    subtotalVnd: 250000,
    items: [{
      id: "line-one",
      variantId: "variant-one",
      name: "Fixture product",
      sku: "FIXTURE",
      attributes: {},
      quantity: 1,
      availableStock: 2,
      unitPriceVnd: 250000,
      lineTotalVnd: 250000,
    }],
  };
  const preset = {
    id: "default-address",
    isDefault: true,
    recipientName: "Default Recipient",
    phone: "0901234567",
    line1: "12 Nguyen Hue",
    ward: "Ben Nghe",
    district: "District 1",
    city: "Ho Chi Minh City",
    country: "VN",
  };
  await mockCustomer(page, cart);
  await page.route("**/api/v1/checkout/quote", (route) => route.fulfill({
    json: { data: { cart, totalVnd: 280000, estimatedEarnedPoints: 2 } },
  }));
  const addresses = Promise.withResolvers();
  await page.route("**/api/v1/me/addresses", async (route) => {
    await addresses.promise;
    await route.fulfill({ json: { data: [preset] } });
  });

  try {
    await page.goto("/checkout");
    await page.getByRole("button", { name: "Continue to delivery" }).click();
    const street = page.getByLabel("Street address", { exact: true });
    const recipient = page.getByLabel("Recipient name", { exact: true });
    const saved = page.getByLabel("Saved delivery address");
    await street.fill("29 Le Loi");
    addresses.resolve();
    await expect(saved.getByRole("option", { name: /12 Nguyen Hue/ })).toBeAttached();
    await expect(street).toHaveValue("29 Le Loi");
    await expect(recipient).toHaveValue("");
    await saved.selectOption(preset.id);
    await expect(street).toHaveValue(preset.line1);
    await expect(recipient).toHaveValue(preset.recipientName);
  } finally {
    addresses.resolve();
  }
});
