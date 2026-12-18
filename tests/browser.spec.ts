import { test, expect } from "@playwright/test";
for (const scenario of ["missing", "pending", "enrolment", "healthy", "late"])
  test(scenario, async ({ page }) => {
    if (scenario === "missing")
      await page.setViewportSize({ width: 390, height: 840 });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true }).first();
    await page.goto("/");
    if (scenario !== "late")
      await page.getByLabel("Checkout scenario").selectOption(scenario);
    await expect(page.locator("body")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
    await button("Enrol now").click();
    await button("Simulate payment").click();
    if (scenario !== "healthy") {
      if (scenario === "missing") {
        const receipt = await page
          .getByRole("link", { name: "Sample receipt" })
          .getAttribute("href");
        const png = await page.request.get(receipt!);
        expect(png.ok()).toBeTruthy();
        await page
          .getByLabel("Upload sample receipt")
          .setInputFiles({
            name: "receipt.png",
            mimeType: "image/png",
            buffer: await png.body(),
          });
      } else await button("Get help").click();
      await expect(page.getByText("Waiting for staff approval")).toBeVisible({
        timeout: 8000,
      });
      await button("Review as staff").click();
      await page.getByText("Simulate an interruption").click();
      if (scenario === "late") await button("Delayed success").click();
      else {
        if (scenario === "enrolment")
          await page.getByLabel("Enrolment response").selectOption("lost");
        await button("Approve complete plan").click();
      }
      await expect(
        page.getByText("1 payment · 1 order · 1 enrolment"),
      ).toBeVisible({ timeout: 8000 });
      await button("Student").click();
      await expect(button("Open course")).toBeVisible();
    }
    await page.reload();
    await button("Open course").click();
    await expect(
      page.getByText("Welcome, Alex. Your enrolment is active."),
    ).toBeVisible();
  });
test("published benchmarks and trial drill down", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Benchmarks" }).click();
  await expect(page.getByText("Decision quality")).toBeVisible();
  await page.getByLabel("Dataset").selectOption("holdout");
  await page.getByLabel("Scenario", { exact: true }).selectOption("missing");
  await page.getByLabel("Result", { exact: true }).selectOption("All results");
  await page.locator("summary").first().click();
  await expect(page.locator("pre").first()).toContainText("checkout");
});
