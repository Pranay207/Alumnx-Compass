import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { apiError, AppError } from "../src/lib/server/store";

it("serializes the safe error code needed for explicit credit confirmation", async () => {
  const response = apiError(new AppError("Confirm sample data.", 400, "credit_confirmation_required"));
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "Confirm sample data.", code: "credit_confirmation_required" });
});
it("keeps unexpected provider error details out of the API response", async () => {
  const warning = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const response = apiError(new Error("Synthetic provider detail that must remain internal"));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("Synthetic provider detail");
  } finally { warning.mockRestore(); }
});
