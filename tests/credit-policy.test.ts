import { beforeEach, expect, it, vi } from "vitest";
import type { Conversation } from "../src/lib/types";
import type { Session } from "../src/lib/server/store";

const mocks = vi.hoisted(() => ({ enabled: true, update: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../src/lib/server/config", () => ({ creditGatewayEnabled: () => mocks.enabled }));
vi.mock("../src/lib/server/store", () => ({
  AppError: class extends Error { constructor(message: string, public status = 400, public code?: string) { super(message); } },
  updateConversation: mocks.update,
}));
import { confirmCreditProcessing } from "../src/lib/server/credit-policy";

const owner = { userId: "synthetic-owner", db: null } as Session;
let value: Conversation;
beforeEach(() => {
  mocks.enabled = true;
  value = { id: "synthetic-conversation", title: "Sample", createdAt: "", updatedAt: "", messages: [] };
  mocks.update.mockReset().mockImplementation(async (_owner, _id, change) => { const copy = structuredClone(value); change(copy); return copy; });
});
it("blocks an unconfirmed conversation before sharing it with the credit service", async () => {
  await expect(confirmCreditProcessing(owner, value)).rejects.toMatchObject({ status: 400, code: "credit_confirmation_required" });
  expect(mocks.update).not.toHaveBeenCalled();
});
it("records confirmation on the correct owner's conversation", async () => {
  const result = await confirmCreditProcessing(owner, value, true);
  expect(result.creditDataConfirmed).toBe(true);
  expect(mocks.update).toHaveBeenCalledWith(owner, value.id, expect.any(Function));
});
it("allows later questions in a confirmed conversation", async () => {
  value.creditDataConfirmed = true;
  expect(await confirmCreditProcessing(owner, value)).toBe(value);
  expect(mocks.update).not.toHaveBeenCalled();
});
it("requires fresh confirmation for every new resume even in a confirmed chat", async () => {
  value.creditDataConfirmed = true;
  await expect(confirmCreditProcessing(owner, value, false, true)).rejects.toMatchObject({ status: 400 });
  expect(mocks.update).not.toHaveBeenCalled();
});
it("allows a newly confirmed resume in a previously confirmed chat", async () => {
  value.creditDataConfirmed = true;
  expect(await confirmCreditProcessing(owner, value, true, true)).toBe(value);
});
it("leaves explicitly selected direct-Google workspaces unaffected", async () => {
  mocks.enabled = false;
  expect(await confirmCreditProcessing(owner, value)).toBe(value);
  expect(mocks.update).not.toHaveBeenCalled();
});
