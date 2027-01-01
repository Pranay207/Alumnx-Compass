import { expect, it } from "vitest";
import { geminiConnection, TALENT_HUNT_GEMINI_URL } from "../src/lib/gemini-connection";

it("uses the organizer key and required endpoint when both keys are configured", () => {
  expect(geminiConnection({ GEMINI_FDE_TALENT_HUNT_KEY: " sample-credit-key ", GEMINI_API_KEY: "sample-direct-key" })).toEqual({
    apiKey: "sample-credit-key", httpOptions: { baseUrl: TALENT_HUNT_GEMINI_URL },
  });
});
it("normalizes the documented trailing slash", () => {
  expect(geminiConnection({ GEMINI_FDE_TALENT_HUNT_KEY: "sample-credit-key", GEMINI_BASE_URL: TALENT_HUNT_GEMINI_URL + "/" }).httpOptions?.baseUrl).toBe(TALENT_HUNT_GEMINI_URL);
});
it.each([
  "http://fde-talent-hunt-geminikeys.onrender.com",
  "https://example.com",
  TALENT_HUNT_GEMINI_URL + "/another-path",
  TALENT_HUNT_GEMINI_URL + "?redirect=elsewhere",
  "https://user@fde-talent-hunt-geminikeys.onrender.com",
])("refuses to send an organizer credential to %s", endpoint => {
  expect(() => geminiConnection({ GEMINI_FDE_TALENT_HUNT_KEY: "sample-credit-key", GEMINI_BASE_URL: endpoint, GEMINI_API_KEY: "sample-direct-key" })).toThrow();
});
it("keeps the existing direct connection available when explicitly configured alone", () => {
  expect(geminiConnection({ GEMINI_API_KEY: "sample-direct-key" })).toEqual({ apiKey: "sample-direct-key" });
});
it("does not combine the credit endpoint with a direct Google key", () => {
  expect(() => geminiConnection({ GEMINI_BASE_URL: TALENT_HUNT_GEMINI_URL, GEMINI_API_KEY: "sample-direct-key" })).toThrow();
});
it("rejects missing credentials", () => {
  expect(() => geminiConnection({})).toThrow();
});
