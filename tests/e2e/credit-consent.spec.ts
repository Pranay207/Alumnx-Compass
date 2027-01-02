import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import type { Conversation } from "../../src/lib/types";

async function creditWorkspace(page: Page, withHistory = true, creditInitiallyEnabled = true) {
  const now = new Date().toISOString();
  let value: Conversation | null = withHistory ? { id: crypto.randomUUID(), title: "Synthetic earlier conversation", createdAt: now, updatedAt: now, messages: [{ id: crypto.randomUUID(), role: "user", text: "Synthetic earlier context", createdAt: now }] } : null;
  const requests: Array<{ message: string; confirmCreditData?: boolean; requestId: string }> = [];
  const resumeRequests: Array<{ attachmentId: string; confirmCreditData?: boolean }> = [];
  const counts = { conversations: 0, uploadSigns: 0, uploadTransfers: 0, attachmentDeletes: 0 };
  let advertisedCredit = creditInitiallyEnabled;
  const attachmentId = crypto.randomUUID();
  await page.route("**/api/**", async route => {
    const endpoint = new URL(route.request().url()).pathname;
    if (endpoint === "/api/workspace") return route.fulfill({ json: { conversations: value ? [value] : [], status: { ai: true, jobs: true, pricing: true, storage: "supabase", creditGateway: advertisedCredit } } });
    if (endpoint === "/api/conversations") {
      counts.conversations++;
      value = { id: crypto.randomUUID(), title: "Synthetic credit conversation", createdAt: now, updatedAt: now, messages: [] };
      return route.fulfill({ json: value });
    }
    if (endpoint === "/api/chat") {
      const body = route.request().postDataJSON();
      requests.push(body);
      if (!value || body.confirmCreditData !== true) {
        advertisedCredit = true;
        return route.fulfill({ status: 400, json: { error: "Credit confirmation missing", code: "credit_confirmation_required" } });
      }
      value.creditDataConfirmed = true;
      const answer = { id: crypto.randomUUID(), role: "assistant" as const, category: "Fees" as const, text: "Synthetic provider response", createdAt: now, usage: [] };
      value.messages.push({ id: body.requestId, role: "user", text: body.message, createdAt: now }, answer);
      return route.fulfill({ json: { conversation: value, run: { id: body.requestId, conversationId: value.id, status: "complete", result: answer, userMessageId: body.requestId, question: body.message, createdAt: now, expiresAt: now } } });
    }
    if (endpoint === "/api/uploads/sign") {
      counts.uploadSigns++;
      return route.fulfill({ json: { id: attachmentId, signedUrl: new URL("/api/test-upload", route.request().url()).href } });
    }
    if (endpoint === "/api/test-upload") { counts.uploadTransfers++; return route.fulfill({ json: {} }); }
    if (endpoint.startsWith("/api/attachments/") && route.request().method() === "DELETE") {
      counts.attachmentDeletes++; return route.fulfill({ json: {} });
    }
    if (endpoint === "/api/resume") {
      const body = route.request().postDataJSON();
      resumeRequests.push(body);
      if (!value || !body.confirmCreditData) {
        advertisedCredit = true;
        return route.fulfill({ status: 400, json: { error: "Credit confirmation missing", code: "credit_confirmation_required" } });
      }
      value.creditDataConfirmed = true;
      value.profile = {
        skills: ["Python", "React"], experienceYears: 3,
        qualifications: ["B.Tech in Computer Science"],
        targetRole: "Full-Stack Developer", location: "", workMode: "",
      };
      value.profileAttachmentId = attachmentId;
      return route.fulfill({ json: value });
    }
    return route.fulfill({ status: 400, json: { error: "Unexpected request in consent test" } });
  });
  return { requests, resumeRequests, counts };
}

for (const [width, height] of [[1440, 900], [393, 852], [320, 568], [393, 360]]) {
  test.describe(`credit disclosure at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, isMobile: width < 761, hasTouch: width < 761 });
    test("requires confirmation, preserves a cancelled draft and rechecks each resume", async ({ page }) => {
      const state = await creditWorkspace(page);
      await page.goto("/");
      await expect(page.getByRole("button", { name: "AI enabled", exact: true })).toBeVisible();
      const field = page.getByRole("textbox", { name: "Message Compass", exact: true });
      await field.fill("Compare program fees");
      await page.getByRole("button", { name: "Send message", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Before using the AI credit service", exact: true });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("messages and profile already saved");
      if (process.env.COMPASS_UI_SCREENSHOTS)
        await page.screenshot({ path: path.join(process.env.COMPASS_UI_SCREENSHOTS, `credit-disclosure-${width}x${height}.png`), fullPage: true });
      await expect(dialog.getByRole("button", { name: "Continue with sample data", exact: true })).toBeDisabled();
      expect(state.requests).toHaveLength(0);
      expect(await dialog.evaluate(element => { const r = element.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && element.scrollWidth <= element.clientWidth + 1; })).toBe(true);
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(field).toHaveValue("Compare program fees");
      expect(state.requests).toHaveLength(0);
      await page.getByRole("button", { name: "Send message", exact: true }).click();
      await dialog.getByRole("checkbox").check();
      await dialog.getByRole("button", { name: "Continue with sample data", exact: true }).click();
      await expect(page.locator(".assistant-bubble").last()).toContainText("Synthetic provider response");
      expect(state.requests).toHaveLength(1);
      expect(state.requests[0].confirmCreditData).toBe(true);
      await field.fill("What about schedules?");
      await page.getByRole("button", { name: "Send message", exact: true }).click();
      await expect(page.locator(".assistant-bubble")).toHaveCount(2);
      expect(state.requests).toHaveLength(2);
      await expect(dialog).toHaveCount(0);
      await page.locator('input[type="file"]').setInputFiles(path.join(process.cwd(), "tests/fixtures/synthetic-resume.pdf"));
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("checkbox")).not.toBeChecked();
      expect(state.counts.uploadSigns).toBe(0);
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(dialog).toHaveCount(0);
      expect(state.counts.uploadSigns).toBe(0);
      expect(state.requests).toHaveLength(2);
    });
  });
}

test("declining credit processing creates no empty cloud conversation", async ({ page }) => {
  const state = await creditWorkspace(page, false);
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Explore programs/ })).toBeEnabled();
  await page.getByRole("textbox", { name: "Message Compass", exact: true }).fill("A synthetic question");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Message Compass", exact: true })).toHaveValue("A synthetic question");
  expect(state.counts.conversations).toBe(0);
  expect(state.requests).toHaveLength(0);
});

for (const width of [1440, 393]) {
  test.describe(`changed credit configuration at ${width}px`, () => {
    test.use({ viewport: { width, height: 852 }, isMobile: width < 761, hasTouch: width < 761 });
    test("opens confirmation when the server enables credit after the tab loaded", async ({ page }) => {
      const state = await creditWorkspace(page, true, false);
      await page.goto("/");
      await expect(page.getByRole("button", { name: "AI enabled", exact: true })).toBeVisible();
      await page.getByRole("textbox", { name: "Message Compass", exact: true }).fill("Compare program fees");
      await page.getByRole("button", { name: "Send message", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Before using the AI credit service", exact: true });
      await expect(dialog).toBeVisible();
      expect(state.requests).toHaveLength(1);
      expect(state.requests[0].confirmCreditData).not.toBe(true);
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator(".assistant-bubble")).toHaveCount(0);
      expect(state.requests).toHaveLength(1);
      await page.getByRole("button", { name: "Retry request", exact: true }).click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole("checkbox").check();
      await dialog.getByRole("button", { name: "Continue with sample data", exact: true }).click();
      await expect(page.locator(".assistant-bubble")).toContainText("Synthetic provider response");
      expect(state.requests).toHaveLength(2);
      expect(state.requests[1].confirmCreditData).toBe(true);
      expect(state.requests[1].requestId).toBe(state.requests[0].requestId);
      await expect(page.getByText("Alumnx can view AI requests. Use sample data only.", { exact: true })).toBeVisible();
    });
    test("confirms a resume after a configuration change without uploading it twice", async ({ page }) => {
      const state = await creditWorkspace(page, true, false);
      await page.goto("/");
      await expect(page.getByRole("button", { name: "Upload resume", exact: true })).toBeEnabled();
      await page.locator('input[type="file"]').setInputFiles(path.join(process.cwd(), "tests/fixtures/synthetic-resume.pdf"));
      const dialog = page.getByRole("dialog", { name: "Before using the AI credit service", exact: true });
      await expect(dialog).toBeVisible();
      expect(state.resumeRequests).toHaveLength(1);
      await dialog.getByRole("checkbox").check();
      await dialog.getByRole("button", { name: "Continue with sample data", exact: true }).click();
      await expect(page.locator(".profile-panel")).toBeVisible();
      await expect(page.locator(".profile-panel")).toContainText("3 years");
      expect(state.counts.uploadSigns).toBe(1);
      expect(state.counts.uploadTransfers).toBe(1);
      expect(state.resumeRequests).toHaveLength(2);
      expect(state.resumeRequests[1].attachmentId).toBe(state.resumeRequests[0].attachmentId);
      expect(state.resumeRequests[1].confirmCreditData).toBe(true);
    });
  });
}
