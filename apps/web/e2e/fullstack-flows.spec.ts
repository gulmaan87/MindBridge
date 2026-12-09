import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  "/home/gulmaan/.gemini/antigravity/brain/f7788850-7798-439a-a403-0ba3971e7146/screenshots";

test.describe("Patient-First 3-Action UI, Caregiver Workspace, and RBAC Flows", () => {
  test("patient 3-action home, talk, games, memories, help, focus settings, and caregiver verification work end-to-end", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const suffix = `${Date.now()}`;
    const elderEmail = `pw-elder-${suffix}@example.com`;
    const caregiverEmail = `pw-cg-${suffix}@example.com`;
    const password = "StrongPassword123!";

    // 1. Register Caregiver
    await page.goto("/register");
    await page.getByLabel("Display Name").fill("Clara Caregiver");
    await page.getByRole("radio", { name: /Caregiver/i }).click();
    await page.getByLabel("Email Address").fill(caregiverEmail);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "Create Account" }).click();

    await expect(page).toHaveURL(/\/caregiver/, { timeout: 20_000 });
    const cgIdSpan = page
      .locator("div")
      .filter({ hasText: /^Your Caregiver User ID$/ })
      .locator("..")
      .locator("span.font-mono");
    const caregiverId = (await cgIdSpan.textContent())?.trim() ?? "";
    expect(caregiverId.length).toBeGreaterThan(10);

    // 2. Register Elder in fresh browser context
    const elderCtx = await browser.newContext();
    const elderPage = await elderCtx.newPage();

    await elderPage.goto("/register");
    await elderPage.getByLabel("Display Name").fill("Arthur Elder");
    await elderPage.getByRole("radio", { name: /Elder/i }).click();
    await elderPage.getByLabel("Email Address").fill(elderEmail);
    await elderPage.locator("#password").fill(password);
    await elderPage.getByRole("button", { name: "Create Account" }).click();

    await expect(elderPage).toHaveURL(/\/elder/, { timeout: 20_000 });
    await expect(
      elderPage.getByRole("heading", { name: "Hello, Arthur!" })
    ).toBeVisible();

    // Minimal Patient Header: NO email address, NO prominent Sign Out, NO Research/Caregiver nav
    await expect(elderPage.locator("header")).not.toContainText(elderEmail);
    await expect(
      elderPage.locator("header").getByRole("button", { name: "Sign Out" })
    ).toHaveCount(0);
    await expect(elderPage.getByText(/SLM Engine|pgvector|latency/i)).toHaveCount(0);

    // Turn on essentials cleanly
    const turnOnBtn = elderPage.getByRole("button", { name: "Turn On" });
    if (await turnOnBtn.isVisible()) {
      await turnOnBtn.click();
      await expect(
        elderPage.getByText(/Talk to Me and Memory Saving are now ready/i)
      ).toBeVisible();
    }

    // Verify ONLY THREE PRIMARY ACTIONS + Help on Patient Homepage
    await expect(
      elderPage.getByRole("button", { name: /Talk to Me/i })
    ).toBeVisible();
    await expect(
      elderPage.getByRole("heading", { name: "Play a Game" })
    ).toBeVisible();
    await expect(
      elderPage.getByRole("heading", { name: "My Memories" })
    ).toBeVisible();
    await expect(
      elderPage.getByRole("link", { name: "I need help." })
    ).toBeVisible();

    await elderPage.screenshot({
      path: `${SCREENSHOT_DIR}/patient-home.png`,
      fullPage: true,
    });

    // 3. Mobile 390px Patient Homepage check
    await elderPage.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await elderPage.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(mobileOverflow).toBe(false);
    await elderPage.screenshot({
      path: `${SCREENSHOT_DIR}/patient-home-mobile-390.png`,
      fullPage: true,
    });
    await elderPage.setViewportSize({ width: 1440, height: 900 });

    // 4. Open Conversation screen (?view=talk): verify max 2 suggested questions + Back Home
    await elderPage.getByRole("link", { name: /Open full conversation screen/i }).click();
    await expect(elderPage).toHaveURL(/\/elder\?view=talk/);
    await expect(
      elderPage.getByRole("link", { name: "Back Home" })
    ).toBeVisible();
    const suggestionButtons = elderPage
      .locator("section")
      .first()
      .locator("div.grid button");
    expect(await suggestionButtons.count()).toBeLessThanOrEqual(2);
    await elderPage.screenshot({
      path: `${SCREENSHOT_DIR}/patient-talk.png`,
      fullPage: true,
    });

    // Return Home cleanly
    await elderPage.getByRole("link", { name: "Back Home" }).click();
    await expect(elderPage).toHaveURL(/\/elder$/);

    // 5. "I need help." flow -> connect Caregiver
    await elderPage.getByRole("link", { name: "I need help." }).click();
    await expect(elderPage).toHaveURL(/\/elder\?view=help/);
    await elderPage.getByLabel("Connect a Caregiver by ID").fill(caregiverId);
    await elderPage.getByRole("button", { name: "Connect Caregiver" }).click();
    await expect(elderPage.getByText("Caregiver connected.")).toBeVisible();
    await elderPage.screenshot({
      path: `${SCREENSHOT_DIR}/patient-help.png`,
      fullPage: true,
    });

    // 6. Profile Menu -> Comfort & Settings -> ADHD Focus Mode + Extra Large + High Contrast persistence
    await elderPage
      .getByRole("button", { name: "Profile and comfort menu" })
      .click();
    await elderPage
      .getByRole("menuitem", { name: /Comfort & Settings/i })
      .click();
    await expect(elderPage).toHaveURL(/\/elder\?view=settings/);

    await elderPage.getByRole("button", { name: "Extra Large" }).click();
    await elderPage.getByRole("switch", { name: /Calm Focus Mode/i }).click();
    await elderPage.getByRole("switch", { name: /Easy-Read Spacing/i }).click();
    await elderPage.reload();
    await expect(
      elderPage.getByRole("switch", { name: /Calm Focus Mode/i })
    ).toHaveAttribute("aria-checked", "true");
    await elderPage.screenshot({
      path: `${SCREENSHOT_DIR}/patient-settings.png`,
      fullPage: true,
    });

    // 7. My Memories -> Add Memory Note & check Pending Review card
    await elderPage.getByRole("link", { name: "Back Home" }).click();
    await elderPage.getByRole("link", { name: "Open My Memories" }).click();
    await expect(elderPage).toHaveURL(/\/elder\?view=memories/);

    await elderPage.getByRole("button", { name: "Add a New Memory" }).click();
    await elderPage.getByLabel("Memory Title").fill("Sunday Roses");
    await elderPage
      .getByLabel("What happened?")
      .fill("Arthur waters red roses every Sunday morning.");
    await elderPage.getByRole("button", { name: "Save Memory Note" }).click();

    await expect(elderPage.getByRole("status")).toContainText(/Memory saved/i, {
      timeout: 45_000,
    });
    await expect(
      elderPage.getByText(/Arthur waters red roses every Sunday morning/i)
    ).toBeVisible();
    await expect(elderPage.getByText("Pending Review").first()).toBeVisible();
    await elderPage.screenshot({
      path: `${SCREENSHOT_DIR}/patient-memories.png`,
      fullPage: true,
    });

    // 8. Caregiver verifies the memory
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(
      page.getByText(/submitted memory note\(s\) need caregiver review/i)
    ).toBeVisible();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/caregiver-earth-overview.png`,
      fullPage: true,
    });
    await page.getByRole("link", { name: "Review Queue" }).click();
    await page.getByRole("tab", { name: /Needs Review/i }).click();
    await page.getByRole("button", { name: "Verify" }).first().click();
    await expect(page.getByText("Memory updated to VERIFIED.")).toBeVisible();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/caregiver-earth-verification.png`,
      fullPage: true,
    });

    // 9. Elder Play a Game -> calm illustrated cards + start & exit
    await elderPage.getByRole("link", { name: "Back Home" }).click();
    await elderPage
      .getByRole("region", { name: "Play a Game" })
      .getByRole("link", { name: "Start" })
      .click();
    await expect(elderPage).toHaveURL(/\/games/);
    await expect(
      elderPage.getByRole("heading", { name: "Play a Game" })
    ).toBeVisible();
    await elderPage.screenshot({
      path: `${SCREENSHOT_DIR}/patient-games.png`,
      fullPage: true,
    });

    await elderPage.getByRole("button", { name: "Start" }).first().click();
    await expect(elderPage.getByRole("button", { name: "Exit" })).toBeVisible();

    await elderCtx.close();
  });

  test("caregiver creates passwordless patient profile, device pairs via 6-digit code, and session silently refreshes", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const caregiverEmail = `pw-pair-cg-${Date.now()}@example.com`;
    const password = "StrongPassword123!";

    // 1. Register Caregiver -> land on Overview with Patient Onboarding & Pairing Card
    await page.goto("/register");
    await page.getByLabel("Display Name").fill("Clara Caregiver");
    await page.getByRole("radio", { name: /Caregiver/i }).click();
    await page.getByLabel("Email Address").fill(caregiverEmail);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "Create Account" }).click();
    await expect(page).toHaveURL(/\/caregiver/, { timeout: 20_000 });

    // 2. Create passwordless Elder profile ("Harold") & capture 6-digit pairing code
    await page.getByLabel("Patient Display Name").fill("Harold Managed");
    await page.getByRole("button", { name: /Create Patient & Get Code/i }).click();

    const codeLocator = page.getByTestId("pairing-code-value");
    await expect(codeLocator).toBeVisible();
    const pairingCode = (await codeLocator.textContent())?.trim() ?? "";
    expect(pairingCode).toMatch(/^\d{6}$/);

    // 3. Unauthenticated tablet browser visits /login -> clicks Family Code -> pairs on /pair
    const tabletCtx = await browser.newContext();
    const tabletPage = await tabletCtx.newPage();

    await tabletPage.goto("/login");
    await tabletPage
      .getByRole("link", { name: /Connect with a 6-Digit Family Code/i })
      .click();
    await expect(tabletPage).toHaveURL(/\/pair/);

    await tabletPage.getByLabel("6-Digit Family Code").fill(pairingCode);
    await tabletPage.getByRole("button", { name: "Connect Device" }).click();

    await expect(tabletPage).toHaveURL(/\/elder/, { timeout: 20_000 });
    await expect(
      tabletPage.getByRole("heading", { name: "Hello, Harold!" })
    ).toBeVisible();

    // Verify default permissions were provisioned during caregiver setup (no Turn On banner!)
    await expect(
      tabletPage.getByRole("button", { name: "Turn On" })
    ).toHaveCount(0);

    await tabletPage.screenshot({
      path: `${SCREENSHOT_DIR}/patient-paired-harold.png`,
      fullPage: true,
    });

    // 4. Simulate expired/missing short-lived access token while keeping 7-day refresh token
    const cookiesBefore = await tabletCtx.cookies();
    const refreshCookie = cookiesBefore.find((c) => c.name === "mb_refresh_token");
    expect(refreshCookie).toBeTruthy();

    await tabletCtx.clearCookies();
    await tabletCtx.addCookies([refreshCookie!]);

    // Reload /elder -> Next.js middleware must silently refresh tokens & stay on /elder (never kick to /login!)
    await tabletPage.reload();
    await expect(tabletPage).toHaveURL(/\/elder/);
    await expect(
      tabletPage.getByRole("heading", { name: "Hello, Harold!" })
    ).toBeVisible();

    const cookiesAfter = await tabletCtx.cookies();
    expect(
      cookiesAfter.some((c) => c.name === "mb_access_token")
    ).toBe(true);

    await tabletCtx.close();
  });
});
