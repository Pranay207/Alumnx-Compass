import { beforeEach, expect, it, vi } from "vitest";
import { emptyProfile } from "../src/lib/types";
vi.mock("server-only", () => ({}));
const mcp = vi.hoisted(() => ({
  connect: vi.fn(),
  listTools: vi.fn(),
  callTool: vi.fn(),
  close: vi.fn(),
}));
vi.mock("@modelcontextprotocol/sdk/client/index.js", () => ({
  Client: class {
    connect = mcp.connect;
    listTools = mcp.listTools;
    callTool = mcp.callTool;
    close = mcp.close;
  },
}));
vi.mock("@modelcontextprotocol/sdk/client/streamableHttp.js", () => ({
  StreamableHTTPClientTransport: class {},
}));
vi.mock("@modelcontextprotocol/sdk/client/sse.js", () => ({
  SSEClientTransport: class {},
}));
vi.mock("../src/lib/server/store", () => ({
  AppError: class extends Error {
    constructor(
      message: string,
      public status = 400,
    ) {
      super(message);
    }
  },
}));
import {
  searchJobs,
  buildToolArguments,
  profileResumeText,
} from "../src/lib/server/jobs";

const url = "https://jobs.example/listing/42?source=Alumnx&x=1%2f2";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ALUMNX_MCP_URL", "https://api.example.test/mcp/synthetic-test");
  mcp.connect.mockResolvedValue(undefined);
  mcp.close.mockResolvedValue(undefined);
  mcp.listTools.mockResolvedValue({
    tools: [
      { name: "post_job", inputSchema: { properties: {} } },
      {
        name: "search_jobs_by_keyword",
        inputSchema: {
          properties: {
            keyword: { type: "string" },
            limit: { type: "integer" },
          },
          required: ["keyword"],
        },
      },
      {
        name: "search_jobs_by_resume",
        inputSchema: {
          properties: { resume: { type: "string" } },
          required: ["resume"],
        },
      },
    ],
  });
  mcp.callTool.mockResolvedValue({
    structuredContent: {
      jobs: [
        {
          id: "unrelated",
          title: "AI Engineer",
          company: "Example",
          job_url: "https://jobs.example/unrelated",
          skills: ["Java"],
          min_experience: 8,
        },
        {
          id: "match",
          title: "AI Engineer",
          company: { name: "Test Company" },
          job_url: url,
          skills: [{ name: "Python" }, { skill: "SQL" }],
          experience: "2–5 years",
          work_mode: "Remote (India)",
        },
      ],
    },
    content: [],
  });
});
it("selects only the keyword search tool and sends a concise query", async () => {
  const result = await searchJobs("Search for AI Engineer jobs");
  expect(mcp.callTool.mock.calls[0][0]).toEqual({
    name: "search_jobs_by_keyword",
    arguments: { keyword: "AI Engineer", limit: 12 },
  });
  expect(result.find((job) => job.id === "match")?.url).toBe(url);
  expect(mcp.close).toHaveBeenCalledOnce();
});
it("calls resume search and reranks its results using explicit profile evidence", async () => {
  const profile = {
    ...emptyProfile,
    skills: ["Python", "SQL"],
    experienceYears: 3,
    targetRole: "AI Engineer",
  };
  const result = await searchJobs("Find matching jobs for my resume", profile);
  expect(mcp.callTool.mock.calls[0][0]).toEqual({
    name: "search_jobs_by_resume",
    arguments: { resume: profileResumeText(profile) },
  });
  expect(result[0]).toMatchObject({
    id: "match",
    company: "Test Company",
    experienceYears: 2,
    matched: ["Python", "SQL"],
    url,
  });
  expect(result[0].score).toBeGreaterThan(result[1].score!);
});
it("parses JSON text responses while dropping unsafe links and duplicates", async () => {
  mcp.callTool.mockResolvedValueOnce({
    content: [
      {
        type: "text",
        text: JSON.stringify({
          jobs: [
            { title: "A", url },
            { title: "A duplicate", url },
            { title: "Unsafe", url: "javascript:alert(1)" },
          ],
        }),
      },
    ],
  });
  const result = await searchJobs("Find AI Engineer jobs");
  expect(result).toHaveLength(1);
  expect(result[0].url).toBe(url);
});
it("refuses a server that provides only a job-posting tool", async () => {
  mcp.listTools.mockResolvedValueOnce({
    tools: [{ name: "post_job", inputSchema: {} }],
  });
  await expect(searchJobs("Find AI Engineer jobs")).rejects.toThrow(
    "expected search tool",
  );
  expect(mcp.callTool).not.toHaveBeenCalled();
});
it("does not leak personal MCP URLs through errors and always closes the session", async () => {
  mcp.callTool.mockRejectedValueOnce(
    new Error("private endpoint https://api.example.test/mcp/synthetic-test"),
  );
  await expect(searchJobs("Find AI Engineer jobs")).rejects.toThrow(
    /^The Alumnx Jobs portal is unavailable\./,
  );
  expect(mcp.close).toHaveBeenCalled();
});
it("does not guess unknown required schema fields or search without a role", async () => {
  expect(() =>
    buildToolArguments(
      {
        properties: { unsupported: { type: "string" } },
        required: ["unsupported"],
      },
      "Engineer",
    ),
  ).toThrow("unsupported input");
  await expect(searchJobs("Find matching jobs for my resume")).rejects.toThrow(
    "Tell me the role",
  );
  expect(mcp.connect).not.toHaveBeenCalled();
});

it("reads the portal's real Markdown resume format and company headings", async () => {
  mcp.callTool.mockResolvedValueOnce({
    content: [
      {
        type: "text",
        text: "Here are jobs matching your resume:\n\n1. **AI Engineer Intern** at Test Company\n   Experience: Fresher | Location: India | Skills: Python, SQL\n   Apply: https://example.test/jobs/intern\n\n2. **AI Engineer** at Another Company\n   Experience: 2-5 yrs | Location: India | Skills: TypeScript, SQL\n   Apply: https://example.test/jobs/engineer",
      },
    ],
  });
  const results = await searchJobs("Find jobs for my resume", {
    ...emptyProfile,
    skills: ["TypeScript", "SQL"],
    experienceYears: 3,
    targetRole: "AI Engineer",
  });
  expect(results).toHaveLength(2);
  expect(results[0]).toMatchObject({
    title: "AI Engineer",
    company: "Another Company",
    experienceYears: 2,
    experienceMaxYears: 5,
    matched: ["TypeScript", "SQL"],
  });
  expect(results[1].experienceMaxYears).toBe(0);
});

it("maps resumeText and topN to the exact live schema", () => {
  const profile = { ...emptyProfile, skills: ["Python"] };
  const args = buildToolArguments(
    {
      properties: { resumeText: { type: "string" }, topN: { type: "number" } },
      required: ["resumeText"],
    },
    "Engineer",
    profile,
    "Full original extracted resume text.",
  );
  expect(args.topN).toBe(12);
  expect(args.resumeText).toContain("Full original extracted resume text.");
  expect(args.resumeText).toContain("Skills: Python");
});

it("does not invent personal scores or skill gaps for keyword-only visitors", async () => {
  const results = await searchJobs("Find AI Engineer jobs");
  expect(results.every((job) => job.score === null)).toBe(true);
  expect(results.every((job) => job.gaps.length === 0 && job.matched.length === 0)).toBe(true);
  expect(results.some((job) => job.skills.length > 0)).toBe(true);
});

it("uses the selected keyword and location instead of a saved resume search", async () => {
  mcp.callTool.mockResolvedValueOnce({ structuredContent: { jobs: [
    { title: "Python Engineer", job_url: "https://jobs.example/hyderabad", location: "Hyderabad", skills: ["Python"] },
    { title: "Python Engineer", job_url: "https://jobs.example/bengaluru", location: "Bengaluru", skills: ["Python"] },
  ] }, content: [] });
  const result = await searchJobs("Find Python jobs in Hyderabad.", {
    ...emptyProfile, targetRole: "React Developer", location: "Bengaluru", skills: ["Python"],
  }, "Private original resume text.", { keyword: "Python", location: "Hyderabad" });
  expect(mcp.callTool.mock.calls[0][0]).toEqual({
    name: "search_jobs_by_keyword", arguments: { keyword: "Python", limit: 12 },
  });
  expect(result.map((job) => job.url)).toEqual(["https://jobs.example/hyderabad"]);
  expect(result[0].fit?.reasons.join(" ")).toContain("your search role: Python");
});

it("applies a location without inventing a personal score for a new visitor", async () => {
  mcp.callTool.mockResolvedValueOnce({ structuredContent: { jobs: [
    { title: "AI Engineer", job_url: "https://jobs.example/local", location: "Hyderabad" },
    { title: "AI Engineer", job_url: "https://jobs.example/other", location: "Bengaluru" },
  ] }, content: [] });
  const result = await searchJobs("Find AI Engineer jobs in Hyderabad.", undefined, undefined, {
    keyword: "AI Engineer", location: "Hyderabad",
  });
  expect(result).toHaveLength(1);
  expect(result[0].score).toBeNull();
});

it("treats Remote as a work preference rather than a city name", async () => {
  mcp.callTool.mockResolvedValueOnce({ structuredContent: { jobs: [
    { title: "AI Engineer", job_url: "https://jobs.example/remote", work_mode: "Remote", location: "India" },
    { title: "AI Engineer", job_url: "https://jobs.example/office", work_mode: "Onsite", location: "India" },
  ] }, content: [] });
  const result = await searchJobs("Find AI Engineer jobs in Remote.", undefined, undefined, {
    keyword: "AI Engineer", location: "Remote",
  });
  expect(result.map((job) => job.url)).toEqual(["https://jobs.example/remote"]);
  expect(result[0].score).toBeNull();
});

it("recognises a valid empty result without mistaking an unreadable response for no matches", async () => {
  mcp.callTool.mockResolvedValueOnce({
    structuredContent: { jobs: [] },
    content: [],
  });
  expect(await searchJobs("Find AI Engineer jobs")).toEqual([]);
  mcp.callTool.mockResolvedValueOnce({
    content: [{ type: "text", text: "Unexpected upstream data." }],
  });
  await expect(searchJobs("Find AI Engineer jobs")).rejects.toThrow(
    "format Compass could not read",
  );
});
