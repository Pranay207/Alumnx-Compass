import { beforeEach, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { Conversation } from "../src/lib/types";

const mocks = vi.hoisted(() => ({ session: vi.fn(), conversation: vi.fn(), getRun: vi.fn(), claimRun: vi.fn(), reply: vi.fn(), analyze: vi.fn(), update: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../src/lib/server/config", () => ({ creditGatewayEnabled: () => true }));
vi.mock("../src/lib/server/agent", () => ({ reply: mocks.reply }));
vi.mock("../src/lib/server/resume", () => ({ analyzeResume: mocks.analyze, saveLocalUpload: vi.fn() }));
vi.mock("../src/lib/server/store", () => ({
  session: mocks.session, conversation: mocks.conversation, getRun: mocks.getRun, claimRun: mocks.claimRun,
  updateConversation: mocks.update, saveRun: vi.fn(), sameOrigin: vi.fn(),
  AppError: class extends Error { constructor(message: string, public status = 400, public code?: string) { super(message); } },
  apiError: (error: { message?: string; status?: number; code?: string }) => Response.json({ error: error.message, code: error.code }, { status: error.status ?? 500 }),
}));
import { POST as chat } from "../src/app/api/chat/route";
import { POST as resume } from "../src/app/api/resume/route";

let value: Conversation;
beforeEach(() => {
  vi.resetAllMocks();
  value = { id: randomUUID(), title: "Synthetic conversation", createdAt: "", updatedAt: "", messages: [] };
  mocks.session.mockResolvedValue({ userId: "synthetic-owner", db: null });
  mocks.conversation.mockImplementation(async () => value);
  mocks.getRun.mockResolvedValue(undefined);
});
it("rejects an unconfirmed chat at the HTTP boundary before any AI call", async () => {
  const response = await chat(new Request("http://localhost/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: value.id, requestId: randomUUID(), message: "A synthetic question" }) }));
  expect(response.status).toBe(400);
  expect((await response.json()).code).toBe("credit_confirmation_required");
  expect(mocks.reply).not.toHaveBeenCalled();
  expect(mocks.claimRun).not.toHaveBeenCalled();
});
it("rejects an unconfirmed new resume even when the chat was previously confirmed", async () => {
  value.creditDataConfirmed = true;
  const response = await resume(new Request("http://localhost/api/resume", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: value.id, attachmentId: randomUUID() }) }));
  expect(response.status).toBe(400);
  expect((await response.json()).code).toBe("credit_confirmation_required");
  expect(mocks.analyze).not.toHaveBeenCalled();
});
it("recovers an already saved response without another provider call or disclosure", async () => {
  const requestId = randomUUID();
  const answer = { id: randomUUID(), role: "assistant" as const, text: "Previously saved synthetic answer", createdAt: "" };
  value.messages.push(answer);
  mocks.getRun.mockResolvedValue({ id: requestId, conversationId: value.id, status: "complete", question: "A synthetic question", userMessageId: randomUUID(), result: answer });
  const response = await chat(new Request("http://localhost/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: value.id, requestId, message: "A synthetic question" }) }));
  expect(response.status).toBe(200);
  expect(mocks.reply).not.toHaveBeenCalled();
  expect(mocks.claimRun).not.toHaveBeenCalled();
});
