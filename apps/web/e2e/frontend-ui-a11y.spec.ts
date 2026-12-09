import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "/home/gulmaan/.gemini/antigravity/brain/f7788850-7798-439a-a403-0ba3971e7146/screenshots";

const BREAKPOINTS = [
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "laptop-1024", width: 1024, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
];

test.describe("Public UI, Landmarks, and Responsive Layout", () => {
  test("home page renders warm-neutral design with single main landmark and no console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/");

    await expect(page.locator("main")).toHaveCount(1);
    await expect(page.locator("h1")).toContainText(
      "Calm, dependable support for daily memory and connection."
    );
    await expect(
      page.getByRole("heading", { name: /Built around trusted memories/i })
    ).toBeVisible();

    // First Tab stop reaches Skip to main content
    await page.keyboard.press("Tab");
    const skipLink = page.getByRole("link", { name: "Skip to main content" });
    await expect(skipLink).toBeFocused();

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/home-desktop.png`,
      fullPage: true,
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  for (const vp of BREAKPOINTS) {
    test(`public routes have zero horizontal overflow at ${vp.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of ["/", "/login", "/register"]) {
        await page.goto(route);
        await expect(page.locator("main")).toHaveCount(1);

        const overflow = await page.evaluate(() => {
          return (
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth
          );
        });
        expect(
          overflow,
          `Horizontal overflow detected on ${route} at ${vp.name}`
        ).toBe(false);
      }

      if (vp.name === "mobile-390") {
        await page.goto("/");
        await page.screenshot({
          path: `${SCREENSHOT_DIR}/home-mobile-390.png`,
          fullPage: false,
        });
      }
    });
  }

  test("mobile header menu opens and closes cleanly at 390px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const menuButton = page.getByRole("button", { name: "Open navigation menu" });
    await expect(menuButton).toBeVisible();
    await menuButton.click();

    const mobileNav = page.locator("#mobile-nav");
    await expect(mobileNav).toBeVisible();
    await expect(mobileNav.getByRole("link", { name: "Sign In" })).toBeVisible();

    await page.getByRole("button", { name: "Close navigation menu" }).click();
    await expect(mobileNav).toBeHidden();
  });

  test("login password visibility toggle and register role radiogroup are accessible", async ({
    page,
  }) => {
    await page.goto("/login");
    const passwordInput = page.locator("#password");
    await expect(passwordInput).toHaveAttribute("type", "password");

    await page.getByRole("button", { name: "Show password" }).click();
    await expect(passwordInput).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(passwordInput).toHaveAttribute("type", "password");

    await page.goto("/register");
    const caregiverRadio = page.getByRole("radio", { name: /Caregiver/i });
    const elderRadio = page.getByRole("radio", { name: /Elder/i });

    await expect(elderRadio).toHaveAttribute("aria-checked", "true");
    await caregiverRadio.click();
    await expect(caregiverRadio).toHaveAttribute("aria-checked", "true");
    await expect(elderRadio).toHaveAttribute("aria-checked", "false");
  });
});
