import { it, expect } from "vitest";
import { publishedRate, formatUsd } from "../src/lib/pricing";
import { calculateCost } from "../src/lib/domain";
it("uses the verified December rates before the published change", () => {
  expect(
    publishedRate("gemini-3.8-flash", new Date("2026-12-31T23:59:59Z")),
  ).toEqual({ input: 0.75, output: 3.75, cached: 0.075, date: "2026-12-30" });
});
it("switches to the published January rates at the boundary", () => {
  const rate = publishedRate(
    "gemini-3.8-flash",
    new Date("2027-01-01T00:00:00Z"),
  );
  expect(rate).toEqual({
    input: 1.5,
    output: 7.5,
    cached: 0.15,
    date: "2027-01-01",
  });
  expect(calculateCost(1000, 100, 0, 0, rate)).toBeCloseTo(0.00225);
});
it("keeps prices unavailable for an unverified model or alias", () => {
  expect(publishedRate("gemini-flash-latest")).toBeNull();
});
it("uses the verified Flash-Lite text price", () => {
  const rate = publishedRate("gemini-3.1-flash-lite");
  expect(rate).toEqual({
    input: 0.25,
    output: 1.5,
    cached: 0.025,
    date: "2026-12-30",
  });
  expect(calculateCost(1000, 100, 200, 50, rate)).toBeCloseTo(0.00043);
});
it("charges embedding input without charging vector dimensions as output tokens", () => {
  const rate = publishedRate("gemini-embedding-001");
  expect(calculateCost(20, 0, 0, 0, rate)).toBeCloseTo(0.000003, 10);
});
it("keeps a small real embedding charge visible instead of rounding it to zero", () => {
  const cost = calculateCost(
    17,
    0,
    0,
    0,
    publishedRate("gemini-embedding-001"),
  );
  const shown = formatUsd(cost);
  expect(Number(shown.slice(1))).toBeGreaterThan(0);
  expect(Number(shown.slice(1))).toBeCloseTo(cost!, 9);
  expect(formatUsd(null)).toBe("Cost unavailable");
});
