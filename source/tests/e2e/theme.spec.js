import { expect, test } from "@playwright/test";

test("Theme switching preserves an open AI draft and restores the preference before React loads", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("obsidian-theme")) {
      localStorage.setItem("obsidian-theme", "invalid");
    }
  });
  await page.goto("/products");
  const root = page.locator("html");
  const themeToggle = page.getByRole("button", { name: "Light mode" });
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(themeToggle).toHaveAttribute("aria-pressed", "false");

  await page.getByRole("button", { name: "AI product recommendations" }).click();
  const draft = page.getByLabel("What will you use it for?");
  const draftText = "A laptop for photo editing";
  await draft.fill(draftText);
  const originalInput = await draft.elementHandle();
  await themeToggle.press("Space");
  await expect(themeToggle).toHaveAttribute("aria-pressed", "true");
  await expect(root).toHaveCSS("color-scheme", "light");
  await expect(root).toHaveCSS("background-color", "rgb(246, 246, 247)");
  await expect(draft).toHaveValue(draftText);
  expect(
    await draft.evaluate((input, original) => input === original, originalInput),
  ).toBe(true);
  await expect(page).toHaveURL(/\/products$/);

  await page.getByRole("link", { name: "Obsidian Compute home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(themeToggle).toHaveAttribute("aria-pressed", "true");
  let release, started;
  const bundleMayLoad = new Promise((resolve) => { release = resolve; });
  const bundleRequested = new Promise((resolve) => { started = resolve; });
  await page.route(/\/(?:src\/main\.jsx|assets\/index-[^/]+\.js)(?:\?|$)/, async (route) => {
    started();
    await bundleMayLoad;
    await route.continue();
  }, { times: 1 });

  try {
    await page.reload({ waitUntil: "commit" });
    await bundleRequested;
    await expect(root).toHaveAttribute("data-theme", "light");
    await expect(page.locator(".site-header")).toHaveCount(0);
  } finally {
    release();
  }
  await expect(themeToggle).toHaveAttribute("aria-pressed", "true");
  await themeToggle.click();
  await expect(root).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate(() => localStorage.getItem("obsidian-theme"))).toBe("dark");
});

test("Theme remains selectable with inaccessible storage and reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() { throw new DOMException("Unavailable", "SecurityError"); },
    });
  });
  await page.goto("/login");
  const root = page.locator("html");
  const themeToggle = page.getByRole("button", { name: "Light mode" });
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.getByLabel("Email address").fill("alex@example.com");
  await themeToggle.click();
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(root).toHaveCSS("transition-property", "none");
  await expect(page.getByLabel("Email address")).toHaveValue("alex@example.com");
  await page.reload();
  await expect(themeToggle).toHaveAttribute("aria-pressed", "false");
});
