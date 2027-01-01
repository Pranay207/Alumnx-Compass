import { test, expect } from "@playwright/test";
import type { Conversation, Message } from "../../src/lib/types";
import { emptyProfile } from "../../src/lib/types";

const origin = "http://127.0.0.1:3001";
const headers = { origin };

test("a lost response retries the same request without duplicating the question", async ({ page }) => {
  let first = true;
  const ids: string[] = [];
  await page.route("**/api/chat", async (route) => {
    ids.push(route.request().postDataJSON().requestId);
    if (first) {
      first = false;
      await route.fetch(); // The server completes, but the browser loses the response.
      await route.abort("connectionreset");
    } else await route.continue();
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Explore programs/ })).toBeEnabled();
  await page.getByRole("textbox", { name: "Message Compass", exact: true }).fill("Who founded Alumnx?");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator(".request-recovery")).toContainText("Who founded Alumnx?");
  await page.getByRole("button", { name: "Retry request", exact: true }).click();
  await expect(page.locator(".request-recovery")).toHaveCount(0);
  await expect(page.locator(".user-bubble")).toHaveCount(1);
  await expect(page.locator(".assistant-bubble")).toHaveCount(1);
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
  await page.reload();
  await expect(page.locator(".user-bubble")).toHaveCount(1);
  await expect(page.locator(".assistant-bubble")).toHaveCount(1);
});

test("an explicit retry keeps one user question and rejects stale or foreign requests", async ({ page, browser }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Explore programs/ })).toBeEnabled();
  const field = page.getByRole("textbox", { name: "Message Compass", exact: true });
  await field.fill("Find matching jobs for AI Engineer");
  const firstResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/chat");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const initial = await (await firstResponse).json();
  await expect(page.getByRole("button", { name: "Retry answer", exact: true })).toBeVisible();
  const retried = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/chat");
  await page.getByRole("button", { name: "Retry answer", exact: true }).click();
  const result = await (await retried).json();
  expect(result.run.retryOf).toBe(initial.run.id);
  expect(result.run.userMessageId).toBe(initial.run.userMessageId);
  await expect(page.locator(".user-bubble")).toHaveCount(1);
  await expect(page.locator(".assistant-bubble")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Retry answer", exact: true })).toHaveCount(1);
  const duplicate = await page.request.post("/api/chat", { headers, data: {
    conversationId: initial.conversation.id, requestId: result.run.id,
    message: result.run.question, retryOf: initial.run.id,
  } });
  expect((await duplicate.json()).conversation.messages).toHaveLength(3);
  const stale = await page.request.post("/api/chat", { headers, data: {
    conversationId: initial.conversation.id, requestId: crypto.randomUUID(),
    message: initial.run.question, retryOf: initial.run.id,
  } });
  expect(stale.status()).toBe(409);
  const other = await browser.newContext();
  await other.request.get(origin + "/api/workspace");
  expect((await other.request.post(origin + "/api/chat", { headers, data: {
    conversationId: initial.conversation.id, requestId: crypto.randomUUID(),
    message: initial.run.question, retryOf: initial.run.id,
  } })).status()).toBe(404);
  await other.close();
  const altered = await page.request.post("/api/chat", { headers, data: {
    conversationId: initial.conversation.id, requestId: result.run.id, message: "A different question",
  } });
  expect(altered.status()).toBe(409);
});

test("search progress describes the requested operation while it is actually pending", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/chat", async (route) => { await gate; await route.continue(); });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: /Find jobs/ }).click();
    await page.getByRole("textbox", { name: "Role or keyword", exact: true }).fill("Python");
    await page.getByRole("button", { name: "Search jobs", exact: true }).click();
    await expect(page.locator(".operation-status")).toHaveText("Searching the Alumnx job portal…");
    await expect(page.getByRole("button", { name: "Send message", exact: true })).toBeDisabled();
  } finally { release(); }
  await expect(page.locator(".operation-status")).toHaveCount(0);
});

for (const width of [1440, 393, 320]) {
  test(`program comparisons and profile gaps are readable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const now = new Date().toISOString();
    const answer: Message = { id: crypto.randomUUID(), role: "assistant", createdAt: now, category: "Programs", text:
      "| Program | Best suited to | Fee | What is included |\n| --- | --- | --- | --- |\n| AI FDE Accelerator (Standard) | Engineers moving into AI | ₹20,060 incl. GST | Live learning and projects |\n| AI FDE Accelerator with Placement Support | Engineers seeking placement support | ₹25,000 incl. GST | Standard plus placement training |",
      sources: [{ id: "programs", title: "Our programs and curriculum", text: "AI FDE Accelerator (Standard): ₹20,060 incl. GST.", url: "https://docs.google.com/document/d/1XV5_rqBboCG7tc4SBrIL7GI1VSVTtpEV2TO4MlVrtyk/edit" }],
    };
    const conversation: Conversation = { id: crypto.randomUUID(), title: "Compare programs", createdAt: now, updatedAt: now,
      profile: { ...emptyProfile, skills: ["Python", "python", "React", "React.js"], targetRole: "AI Engineer" },
      messages: [{ id: crypto.randomUUID(), role: "user", createdAt: now, text: "Compare programs" }, answer],
    };
    await page.route("**/api/workspace", (route) => route.fulfill({ json: {
      conversations: [conversation], status: { ai: true, storage: "supabase", jobs: true, pricing: true },
    } }));
    await page.goto("/");
    await expect(page.locator(".assistant-bubble")).toBeVisible();
    if (width === 1440) {
      await expect(page.getByRole("table")).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Fee", exact: true })).toBeVisible();
      await expect(page.locator(".answer-comparison-cards")).toBeHidden();
      expect(await page.locator(".answer-table-scroll td:nth-child(3)").evaluateAll((cells) => cells.every((cell) => {
        const node = cell.firstChild;
        const match = node?.textContent?.match(/₹[\d,]+/);
        if (!node || !match || match.index === undefined) return false;
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const tops = Array.from(range.getClientRects(), (rect) => rect.top);
        return tops.length > 0 && Math.max(...tops) - Math.min(...tops) < 8;
      }))).toBe(true);
    } else {
      await expect(page.getByRole("table")).toBeHidden();
      await expect(page.locator(".answer-comparison-cards article")).toHaveCount(2);
      await expect(page.locator(".answer-comparison-cards")).toContainText("₹20,060 incl. GST");
      await expect(page.locator(".answer-comparison-cards")).toContainText("₹25,000 incl. GST");
    }
    await expect(page.locator(".source-cards button")).toBeVisible();
    await expect(page.getByRole("button", { name: "Help me choose", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Check schedules", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width !== 1440) await page.getByRole("button", { name: "Toggle career profile", exact: true }).click();
    const profile = page.locator(".profile-panel");
    await expect(profile.locator(".skill")).toHaveCount(2);
    await expect(profile.locator(".profile-completeness")).toContainText("Experience is missing");
    await profile.getByRole("button", { name: "Add experience", exact: true }).click();
    await expect(profile.getByRole("spinbutton", { name: "Years of experience", exact: true })).toHaveValue("");
    await expect(profile.locator("#experience-help")).toContainText("Enter 0");
    await profile.getByRole("textbox", { name: "Target role", exact: true }).fill("Unsaved role");
    await profile.getByRole("spinbutton", { name: "Years of experience", exact: true }).fill("5");
    await profile.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(profile.locator(".profile-details")).toContainText("AI Engineer");
    await expect(profile.locator(".profile-details")).not.toContainText("Unsaved role");
    await expect(profile.locator(".profile-completeness")).toContainText("Experience is missing");
    await profile.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(profile.getByRole("textbox", { name: "Target role", exact: true })).toHaveValue("AI Engineer");
    await expect(profile.getByRole("spinbutton", { name: "Years of experience", exact: true })).toHaveValue("");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
