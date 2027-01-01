import { test, expect } from "@playwright/test";
import path from "node:path";

test("the resume action uploads a file and opens its career profile", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Explore programs/ })).toBeEnabled();
  await expect(page.locator(".starter-card")).toHaveCount(3);
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Review my resume/ }).click();
  await (await chooserPromise).setFiles(path.join(process.cwd(), "tests/fixtures/synthetic-resume.pdf"));
  await expect(page.locator(".skill-list")).toContainText("Python");
  await page.getByRole("button", { name: "Delete uploaded resume", exact: true }).click();
  await expect(page.locator(".attachment-card")).toHaveCount(0);
});

test("the job form sends the entered keyword and location to the search path", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Find jobs/ }).click();
  const dialog = page.getByRole("dialog", { name: "Find jobs", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Search jobs", exact: true })).toBeDisabled();
  await dialog.getByLabel("Role or keyword", { exact: true }).fill("AI Engineer");
  await dialog.getByLabel("Preferred location (optional)", { exact: true }).fill("Hyderabad");
  const sent = page.waitForRequest(request => new URL(request.url()).pathname === "/api/chat" && request.method() === "POST");
  await dialog.getByRole("button", { name: "Search jobs", exact: true }).click();
  expect((await sent).postDataJSON()).toMatchObject({
    message: "Find AI Engineer jobs in Hyderabad.",
    jobSearch: { keyword: "AI Engineer", location: "Hyderabad" },
  });
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".user-bubble")).toContainText("Find AI Engineer jobs in Hyderabad.");
  await expect(page.locator(".assistant-bubble")).toContainText("Live job search is not available yet");
});

test("analytics shows loading before real data and never flashes preview metrics", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/workspace", async route => {
    await gate;
    await route.fulfill({ json: { conversations: [], status: { ai: true, jobs: true, storage: "supabase", pricing: true } } });
  });
  try {
    await page.goto("/analytics");
    await expect(page.locator(".analytics-page").getByRole("status")).toHaveText("Loading workspace insights…");
    await expect(page.getByRole("button", { name: "Loading…", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Preview", exact: true })).toHaveCount(0);
    await expect(page.locator(".analytics-loading .metric-card")).toHaveCount(4);
    await expect(page.getByText("0 questions asked", { exact: true })).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByRole("button", { name: "AI enabled", exact: true })).toBeEnabled();
  await expect(page.locator(".analytics-loading")).toHaveCount(0);
  await expect(page.getByText("0 questions asked", { exact: true })).toBeVisible();
});

test("a failed workspace load shows unavailable insights rather than empty statistics", async ({ page }) => {
  await page.route("**/api/workspace", route => route.fulfill({ status: 503, json: { error: "Workspace unavailable. Please retry." } }));
  await page.goto("/analytics");
  await expect(page.getByRole("heading", { name: "Insights are unavailable", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Unavailable", exact: true })).toBeDisabled();
  await expect(page.locator(".metric-card")).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Unavailable", exact: true })).toBeDisabled();
  expect(await page.locator(".workspace-header-actions").evaluate(element => element.getBoundingClientRect().right <= innerWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test.describe("tablet career overlay", () => {
  test.use({ viewport: { width: 1024, height: 768 } });
  test("opening the panel preserves chat width and closing restores keyboard focus", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: /Explore programs/ })).toBeEnabled();
    const width = await page.locator(".chat-panel").evaluate(element => element.clientWidth);
    const trigger = page.getByRole("button", { name: "Toggle career profile", exact: true });
    await expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    await trigger.click();
    const panel = page.getByRole("dialog", { name: "Career profile", exact: true });
    await expect(panel).toBeVisible();
    await expect(page.locator(".chat-panel")).toHaveAttribute("inert", "");
    expect(await page.locator(".chat-panel").evaluate(element => element.clientWidth)).toBe(width);
    await expect(panel.getByRole("button", { name: "Close profile", exact: true })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(panel.getByRole("button", { name: "Upload your resume", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.click();
    await page.locator(".profile-scrim").click({ position: { x: 100, y: 200 } });
    await expect(panel).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect.poll(async () => {
      const cards = await page.locator(".starter-card").all();
      const first = await cards[0].boundingBox();
      const second = await cards[1].boundingBox();
      return Boolean(first && second && second.y >= first.y + first.height);
    }).toBe(true);
  });
});

test.describe("mobile search target", () => {
  test.use({ viewport: { width: 393, height: 720 }, isMobile: true, hasTouch: true });
  test("the job form remains usable when the phone keyboard reduces its height", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Find jobs/ }).tap();
    const dialog = page.getByRole("dialog", { name: "Find jobs", exact: true });
    await dialog.getByLabel("Role or keyword", { exact: true }).fill("Python");
    const location = dialog.getByLabel("Preferred location (optional)", { exact: true });
    await location.fill("Remote");
    await page.setViewportSize({ width: 393, height: 360 });
    await expect(location).toBeFocused();
    await expect(location).toBeInViewport();
    await location.press("Tab");
    const search = dialog.getByRole("button", { name: "Search jobs", exact: true });
    await expect(search).toBeFocused();
    await expect(search).toBeInViewport();
    await search.tap();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".user-bubble")).toContainText("Find Python jobs in Remote.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
  test("tapping the search field padding focuses a full-height input", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open conversations", exact: true }).tap();
    await page.locator(".search-field").tap({ position: { x: 4, y: 4 } });
    const input = page.getByRole("textbox", { name: "Search conversations", exact: true });
    await expect(input).toBeFocused();
    expect(await input.evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    await input.fill("fees");
    await expect(input).toHaveValue("fees");
  });
});

for (const [platform, agent, shortcut, keys] of [
  ["Windows", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/144.0.0.0 Safari/537.36", "Ctrl+K", "Control+K"],
  ["Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/144.0.0.0 Safari/537.36", "⌘K", "Meta+K"],
]) {
  test.describe(`${platform} navigation`, () => {
    test.use({ userAgent: agent });
    test("the shortcut matches the platform and the guest icon has no invented initial", async ({ page }) => {
      await page.goto("/");
      await expect(page.locator(".new-chat > span")).toHaveText(shortcut);
      await expect(page.locator(".new-chat")).toHaveAttribute("aria-keyshortcuts", keys);
      await expect(page.getByRole("img", { name: "Guest workspace", exact: true })).toBeVisible();
      await expect(page.locator(".user-avatar")).toHaveText("");
    });
  });
}
