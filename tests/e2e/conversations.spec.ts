import { test, expect } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

test("the owner can delete a chat, while another session and an invalid origin cannot", async ({ page, browser }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Explore programs/ })).toBeEnabled();
  await page.getByRole("textbox", { name: "Message Compass", exact: true }).fill("hi");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator(".assistant-bubble")).toContainText("Hi! I’m Alumnx Compass.");
  const workspace = await (await page.request.get("/api/workspace")).json();
  const id = workspace.conversations[0].id;
  const other = await browser.newContext();
  await other.request.get("http://127.0.0.1:3001/api/workspace");
  expect((await other.request.delete(`http://127.0.0.1:3001/api/conversations/${id}`, { headers: { origin: "http://127.0.0.1:3001" } })).status()).toBe(404);
  expect((await page.request.delete(`/api/conversations/${id}`, { headers: { origin: "https://example.com" } })).status()).toBe(403);
  await other.close();
  await page.locator(".conversation-row").hover();
  await page.getByRole("button", { name: "Delete conversation: hi", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Delete this conversation?", exact: true });
  await expect(confirm).toContainText("hi");
  await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator(".assistant-bubble")).toBeVisible();
  await page.getByRole("button", { name: "Delete conversation: hi", exact: true }).click();
  await confirm.getByRole("button", { name: "Delete conversation", exact: true }).click();
  await expect(page.getByText("A fresh start.", { exact: true })).toBeVisible();
  await expect(page.locator(".assistant-bubble")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("A fresh start.", { exact: true })).toBeVisible();
  expect((await (await page.request.get("/api/workspace")).json()).conversations).toEqual([]);
});

test("deleting chats retains a shared resume until its last conversation is removed", async ({ request }) => {
  const headers = { origin: "http://127.0.0.1:3001" };
  await request.get("/api/workspace");
  const first = await (await request.post("/api/conversations", { headers, data: {} })).json();
  const second = await (await request.post("/api/conversations", { headers, data: {} })).json();
  const uploaded = await request.post("/api/resume", { headers, multipart: {
    conversationId: first.id,
    file: { name: "synthetic-resume.pdf", mimeType: "application/pdf", buffer: readFileSync(path.join(process.cwd(), "tests/fixtures/synthetic-resume.pdf")) },
  } });
  expect(uploaded.ok()).toBe(true);
  const attachmentId = (await uploaded.json()).profileAttachmentId;
  const shared = await request.post("/api/resume", { headers, data: { conversationId: second.id, attachmentId } });
  expect(shared.ok()).toBe(true);
  const state = await request.storageState();
  const owner = state.cookies.find(cookie => cookie.name === "compass-session")!.value;
  const file = path.join(process.cwd(), ".compass", owner, "uploads", attachmentId + ".bin");
  expect(existsSync(file)).toBe(true);
  expect((await request.delete("/api/conversations/" + first.id, { headers })).ok()).toBe(true);
  expect(existsSync(file)).toBe(true);
  const retained = await (await request.get("/api/workspace")).json();
  expect(retained.conversations).toHaveLength(1);
  expect(retained.conversations[0].profileAttachmentId).toBe(attachmentId);
  expect((await request.delete("/api/conversations/" + second.id, { headers })).ok()).toBe(true);
  expect(existsSync(file)).toBe(false);
  expect((await (await request.get("/api/workspace")).json()).conversations).toEqual([]);
});
