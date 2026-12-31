import type { Usage } from "./types";

export function formatUsd(value: number | null) {
  if (value === null || !Number.isFinite(value) || value < 0)
    return "Cost unavailable";
  if (value > 0 && value < 0.00001) {
    const amount = value.toFixed(9).replace(/0+$/, "");
    return Number(amount) > 0 ? "$" + amount : "<$0.000000001";
  }
  return "$" + value.toFixed(value < 0.01 ? 5 : 3);
}

// Standard text pricing, before free-tier allowances or credits.
// Verified: https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash#pricing
// The published rate changes on January 1, during the submission window.
export function publishedRate(model: string, date = new Date()): Usage["rate"] {
  // https://ai.google.dev/gemini-api/docs/models/gemini-embedding-001#pricing
  if (model === "gemini-embedding-001")
    return { input: 0.15, output: 0, cached: 0, date: "2026-12-30" };
  // Verified: https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite#pricing
  if (model === "gemini-3.1-flash-lite")
    return { input: 0.25, output: 1.5, cached: 0.025, date: "2026-12-30" };
  if (model !== "gemini-3.8-flash") return null;
  if (date.getTime() >= Date.parse("2027-01-01T00:00:00Z")) {
    return { input: 1.5, output: 7.5, cached: 0.15, date: "2027-01-01" };
  }
  return { input: 0.75, output: 3.75, cached: 0.075, date: "2026-12-30" };
}
