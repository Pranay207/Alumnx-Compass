import { afterEach, expect, it, vi } from "vitest";
import type { Job } from "../src/lib/types";
vi.mock("server-only", () => ({}));
import { enrichJob } from "../src/lib/server/job-details";
const job: Job = {
  id: "test",
  title: "AI Engineer",
  company: "Company not provided",
  url: "https://alumnx.com/jobs/synthetic-1",
  description: "",
  skills: [],
  experienceYears: 2,
  location: "India",
  workMode: "",
  score: null,
  matched: [],
  gaps: [],
  missing: [],
};
afterEach(() => vi.unstubAllGlobals());
function page(title = "AI Engineer") {
  return `<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", url: job.url, title, description: "Application deadline: December 24, 2026.", hiringOrganization: { name: "Synthetic company" } })}</script><p>Required skills: Python, SQL.</p>`;
}
it("adds company and skills only from a matching original portal listing", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      new Response(page(), { headers: { "content-type": "text/html" } }),
    );
  vi.stubGlobal("fetch", fetcher);
  const result = await enrichJob(job);
  expect(result).toMatchObject({
    company: "Synthetic company",
    skills: ["Python", "SQL"],
    detailsSource: job.url,
    applicationDeadline: "December 24, 2026",
  });
  expect(result.url).toBe(job.url);
  expect(fetcher.mock.calls[0][1].headers).toEqual({ accept: "text/html" });
});
it("does not fetch arbitrary hosts or follow redirects to unrelated sites", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect(
    await enrichJob({ ...job, url: "https://example.test/jobs/test" }),
  ).toEqual({ ...job, url: "https://example.test/jobs/test" });
  expect(fetcher).not.toHaveBeenCalled();
});
it("rejects mismatched metadata and keeps MCP results when details are unavailable", async () => {
  const other = { ...job, url: "https://alumnx.com/jobs/synthetic-other" };
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(page("Wrong title")))
      .mockRejectedValueOnce(new Error("Unavailable")),
  );
  expect(await enrichJob(other)).toEqual(other);
  expect(await enrichJob(other)).toEqual(other);
});
