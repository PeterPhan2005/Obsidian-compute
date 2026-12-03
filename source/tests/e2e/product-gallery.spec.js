import { expect, test } from "@playwright/test";

const productPath = "/products/forma-slate-14-laptop";
const photo = (number) => `/media/catalog/laptop-${number}.webp`;

async function openGallery(page) {
  await page.goto(productPath, { waitUntil: "domcontentloaded" });
  const gallery = page.locator(".gallery .main-product-image");
  const layers = gallery.locator(".gallery-image-layer");
  const activeImage = gallery.locator(".gallery-image-layer:not([aria-hidden]) img");
  const thumbnail = (number) =>
    page.getByRole("button", { name: `View product image ${number}` });
  await expect(activeImage).toHaveAttribute("src", photo(1));
  await expect.poll(() => activeImage.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  return { gallery, layers, activeImage, thumbnail };
}

async function measureFade(gallery) {
  return gallery.evaluate(async (element) => {
    for (let frame = 0; frame < 90; frame += 1) {
      const [base, incoming] = element.querySelectorAll(".gallery-image-layer");
      if (incoming) {
        const style = getComputedStyle(incoming);
        const opacity = Number(style.opacity);
        if (opacity > 0 && opacity < 1) {
          return {
            baseOpacity: getComputedStyle(base).opacity,
            background: style.backgroundColor,
            duration: style.transitionDuration,
            easing: style.transitionTimingFunction,
            decoded: incoming.querySelector("img").naturalWidth > 0,
          };
        }
      }
      await new Promise(requestAnimationFrame);
    }
    return null;
  });
}

function galleryBounds(gallery) {
  return gallery.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x: x + window.scrollX, y: y + window.scrollY, width, height };
  });
}

test("Gallery crossfades loaded photos without shifting or losing zoom", async ({ page }) => {
  const { gallery, layers, activeImage, thumbnail } = await openGallery(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await gallery.hover();
  await expect(activeImage).toHaveCSS("transform", "matrix(1.065, 0, 0, 1.065, 0, 0)");

  await page.getByRole("button", { name: "Light mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const bounds = await galleryBounds(gallery);
  const fade = measureFade(gallery);
  await thumbnail(2).click();
  expect(await fade).toEqual({
    baseOpacity: "1",
    background: "rgb(233, 233, 233)",
    duration: "0.45s",
    easing: "cubic-bezier(0.2, 0.65, 0.35, 1)",
    decoded: true,
  });
  await expect(thumbnail(2)).toHaveAttribute("aria-pressed", "true");
  await expect(layers).toHaveCount(1);
  await expect(activeImage).toHaveAttribute("src", photo(2));
  expect(await galleryBounds(gallery)).toEqual(bounds);

  await thumbnail(2).press("Enter");
  await expect(layers).toHaveCount(1);
  await expect(activeImage).toHaveAttribute("src", photo(2));

  await thumbnail(1).press("Space");
  await expect(layers).toHaveCount(2);
  await thumbnail(2).press("Enter");
  await thumbnail(3).press("Enter");
  await expect(layers).toHaveCount(1);
  await expect(activeImage).toHaveAttribute("src", photo(3));
  await expect(thumbnail(3)).toHaveAttribute("aria-pressed", "true");
  expect(await galleryBounds(gallery)).toEqual(bounds);
});

for (const superseded of [false, true]) {
  test(`Gallery ${superseded ? "ignores a superseded" : "waits for an"} uncached photo`, async ({ page }) => {
    const responseGate = Promise.withResolvers();
    let requests = 0;
    await page.route(`**${photo(2)}`, async (route) => {
      requests += 1;
      await responseGate.promise;
      await route.continue();
    });
    try {
      const { gallery, layers, activeImage, thumbnail } = await openGallery(page);
      await thumbnail(2).click();
      await expect(gallery.locator("[data-loading]")).toHaveCSS("opacity", "0");
      await expect(activeImage).toHaveAttribute("src", photo(1));

      if (superseded) {
        await thumbnail(3).click();
        await expect(activeImage).toHaveAttribute("src", photo(3));
        responseGate.resolve();
        await expect.poll(() => thumbnail(2).locator("img").evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
      } else {
        const fade = measureFade(gallery);
        responseGate.resolve();
        expect(await fade).toMatchObject({ baseOpacity: "1", decoded: true });
      }

      await expect(layers).toHaveCount(1);
      await expect(activeImage).toHaveAttribute("src", photo(superseded ? 3 : 2));
      expect(requests).toBe(1);
    } finally {
      responseGate.resolve();
    }
  });
}

test.describe("Gallery on a touch viewport", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("Keeps its mobile aspect ratio and respects reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const { gallery, layers, activeImage, thumbnail } = await openGallery(page);
    const bounds = await galleryBounds(gallery);
    expect(bounds.width / bounds.height).toBeCloseTo(1.2, 2);
    await thumbnail(2).tap();
    await expect(activeImage).toHaveAttribute("src", photo(2));
    await expect(layers).toHaveCount(1);
    await expect(layers).toHaveCSS("transition-property", "none");
    expect(await galleryBounds(gallery)).toEqual(bounds);
  });
});
