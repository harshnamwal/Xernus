import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const SAMPLE_QUERY =
  "/results?exam=JEE_MAIN&rank=15000&category=OBC-NCL&pwd=false&gender=MALE&domicileState=Haryana&year=2025&round=ALL&instituteTypes=NIT,IIIT,GFTI";

test.describe("JoSAA Finder end-to-end flows", () => {
  test("home page submits rank query and results show OS non-Haryana NIT and no non-Haryana HS rows", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      page.getByText(/Not affiliated with JoSAA, NTA, or any institute/i).first()
    ).toBeVisible();

    await page.getByLabel("CRL (JEE Main)").fill("15000");
    await page.getByLabel("Category").selectOption("OBC-NCL");
    await page.getByLabel("Gender").selectOption("MALE");
    await page.getByLabel("Home State / Domicile (Class 12th Board State)").selectOption("Haryana");
    await page.getByLabel("Counselling Year").selectOption("2025");
    await page.getByLabel("Counselling Round").selectOption("ALL");
    await page.getByRole("button", { name: /Find Eligible Colleges/i }).click();

    await page.waitForURL(/\/results\?/);
    await expect(page.getByText(/Eligible College & Program Matches/i)).toBeVisible();

    // Verify via /api/eligible with the exact scenario from Section 10
    const apiRes = await page.request.get(
      "/api/eligible?exam=JEE_MAIN&rank=15000&category=OBC-NCL&pwd=false&gender=MALE&domicileState=Haryana&year=2025&round=ALL&instituteTypes=NIT,IIIT,GFTI"
    );
    expect(apiRes.status()).toBe(200);
    const data = await apiRes.json();
    expect(data.matches.length).toBeGreaterThan(0);

    const hasNonHaryanaOsNit = data.matches.some(
      (m: { institute: { type: string; state: string }; quota: string }) =>
        m.institute.type === "NIT" &&
        m.institute.state !== "Haryana" &&
        m.quota === "OS"
    );
    expect(hasNonHaryanaOsNit).toBe(true);

    const hasInvalidOtherStateHs = data.matches.some(
      (m: { institute: { state: string }; quota: string }) =>
        m.institute.state !== "Haryana" && m.quota === "HS"
    );
    expect(hasInvalidOtherStateHs).toBe(false);

    // Reloading results URL preserves state
    const currentUrl = page.url();
    await page.reload();
    expect(page.url()).toBe(currentUrl);
    await expect(page.getByText(/15,000/)).toBeVisible();
  });

  test("female candidate sees F-gender rows", async ({ page }) => {
    const apiRes = await page.request.get(
      "/api/eligible?exam=JEE_MAIN&rank=15000&category=OBC-NCL&pwd=false&gender=FEMALE&domicileState=Haryana&year=2025&round=ALL"
    );
    expect(apiRes.status()).toBe(200);
    const data = await apiRes.json();
    const hasFemaleRows = data.matches.some(
      (m: { gender: string }) => m.gender === "F"
    );
    expect(hasFemaleRows).toBe(true);

    await page.goto(
      "/results?exam=JEE_MAIN&rank=15000&category=OBC-NCL&pwd=false&gender=FEMALE&domicileState=Haryana&year=2025&round=ALL"
    );
    await expect(page.getByText("F", { exact: true }).first()).toBeVisible();
  });

  test("CSV export downloads and institute detail + about pages load", async ({
    page,
  }) => {
    await page.goto(SAMPLE_QUERY);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /Export CSV/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/josaa-eligible-2025-rALL\.csv/);

    // Navigate to first institute detail page from results
    const firstCollegeLink = page.locator("table tbody a").first();
    await firstCollegeLink.click();
    await page.waitForURL(/\/colleges\//);
    await expect(page.getByText(/Academic Programs Offered/i)).toBeVisible();
    await expect(page.getByText(/Official Cutoff Rows/i)).toBeVisible();

    // About page loads with disclaimer and official link
    await page.goto("/about");
    await expect(
      page.getByRole("heading", { name: /Methodology, Data Provenance/i })
    ).toBeVisible();
    await expect(
      page.getByText(/Not affiliated with JoSAA, NTA, or any institute/i).first()
    ).toBeVisible();
  });

  test("mobile 375px viewport renders cards cleanly without horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(SAMPLE_QUERY);
    await expect(
      page.locator('[data-testid^="mobile-cards-"]').first()
    ).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);
  });

  test("axe-core reports zero serious or critical accessibility violations across main pages", async ({
    page,
  }) => {
    const pagesToAudit = ["/", SAMPLE_QUERY, "/about"];
    for (const target of pagesToAudit) {
      await page.goto(target);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      const seriousOrCritical = results.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical"
      );
      expect(
        seriousOrCritical,
        `Accessibility violations on ${target}: ${JSON.stringify(seriousOrCritical, null, 2)}`
      ).toEqual([]);
    }
  });
});
