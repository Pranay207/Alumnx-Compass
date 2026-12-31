import { test, expect } from "@playwright/test";
import path from "node:path";

test.describe("touch workspace", () => {
  test.use({
    viewport: { width: 393, height: 720 },
    isMobile: true,
    hasTouch: true,
  });

  test("navigation keeps focus inside the menu and returns it on close", async ({ page }) => {
    await page.goto("/");
    const opener = page.getByRole("button", { name: "Open conversations", exact: true });
    const menu = page.getByRole("dialog", { name: "Navigation", exact: true });
    await expect(page.locator("#workspace-sidebar")).toHaveAttribute("inert", "");
    await opener.tap();
    await expect(menu).toBeVisible();
    await expect(page.locator(".main-workspace")).toHaveAttribute("inert", "");
    const close = menu.getByRole("button", { name: "Close conversations", exact: true });
    await expect(close).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(menu.getByRole("link", { name: "Explore Alumnx" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(opener).toBeFocused();
    await opener.tap();
    await page.locator(".sidebar-scrim").tap({ position: { x: 385, y: 160 } });
    await expect(menu).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("the composer stays reachable at keyboard height and Enter adds a line", async ({ page }) => {
    let sent = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().endsWith("/api/chat")) sent += 1;
    });
    await page.goto("/");
    const field = page.getByRole("textbox", { name: "Message Compass", exact: true });
    await expect(page.getByRole("button", { name: /Explore programs/ })).toBeEnabled();
    await field.fill("What are the program fees?");
    await field.press("Enter");
    await expect(field).toHaveValue("What are the program fees?\n");
    expect(sent).toBe(0);
    await field.fill("What are the program fees?\nPlease include the total.");
    await page.setViewportSize({ width: 393, height: 360 });
    await expect.poll(async () => page.locator(".composer").evaluate((element) =>
      element.getBoundingClientRect().bottom <= (window.visualViewport?.height ?? innerHeight),
    )).toBe(true);
    await expect(field).toBeFocused();
    await page.setViewportSize({ width: 393, height: 720 });
    await page.evaluate(() => {
      Object.defineProperty(window.visualViewport, "height", { configurable: true, value: 360 });
      window.visualViewport!.dispatchEvent(new Event("resize"));
    });
    await expect.poll(async () => page.locator(".composer").evaluate((element) =>
      element.getBoundingClientRect().bottom <= 360,
    )).toBe(true);
    expect(await page.evaluate(() => innerHeight)).toBe(720);
    await page.getByRole("button", { name: "Send message", exact: true }).tap();
    await expect(page.locator(".assistant-bubble")).toContainText("₹20,060");
    expect(sent).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("resume editing remains usable in a short viewport and job search returns to chat", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Upload resume", exact: true })).toBeEnabled();
    await page.locator('input[type="file"]').setInputFiles(
      path.join(process.cwd(), "tests/fixtures/synthetic-resume.pdf"),
    );
    const profile = page.getByRole("dialog", { name: "Career profile", exact: true });
    await expect(profile).toBeVisible();
    await expect(page.locator(".chat-panel")).toHaveAttribute("inert", "");
    await profile.getByRole("button", { name: "Edit", exact: true }).tap();
    await profile.getByLabel("Target role", { exact: true }).fill("AI Engineer");
    const location = profile.getByLabel("Preferred location", { exact: true });
    await location.fill("Hyderabad");
    await page.setViewportSize({ width: 393, height: 360 });
    await expect.poll(async () => profile.evaluate((element) =>
      element.getBoundingClientRect().bottom <= (window.visualViewport?.height ?? innerHeight),
    )).toBe(true);
    await expect(location).toBeInViewport();
    await profile.getByRole("button", { name: "Save profile", exact: true }).tap();
    await expect(profile.locator(".profile-details")).toContainText("Hyderabad");
    await page.setViewportSize({ width: 393, height: 720 });
    await page.reload();
    await expect(page.getByRole("button", { name: "Upload resume", exact: true })).toBeEnabled();
    await expect(profile).toHaveCount(0);
    await page.getByRole("button", { name: "Toggle career profile", exact: true }).tap();
    await expect(profile.locator(".profile-details")).toContainText("Hyderabad");
    await profile.getByRole("button", { name: "Find matching jobs", exact: true }).tap();
    await expect(profile).toHaveCount(0);
    await expect(page.locator(".assistant-bubble").last()).toContainText(/job|live/i);
    await page.getByRole("button", { name: "Delete uploaded resume", exact: true }).tap();
    await expect(page.locator(".attachment-card")).toHaveCount(0);
  });
});

test("desktop Enter submits after text composition has finished", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Explore programs/ })).toBeEnabled();
  const field = page.getByRole("textbox", { name: "Message Compass", exact: true });
  await field.fill("What are the program fees?");
  let sent = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/chat")) sent += 1;
  });
  await field.dispatchEvent("keydown", { key: "Enter", code: "Enter", isComposing: true });
  await expect(field).toHaveValue("What are the program fees?");
  expect(sent).toBe(0);
  await field.press("Enter");
  await expect(page.locator(".assistant-bubble")).toContainText("₹20,060");
  expect(sent).toBe(1);
});
