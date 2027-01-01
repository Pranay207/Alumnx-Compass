import { describe, it, expect } from "vitest";
import {
  calculateCost,
  rankJobs,
  retrieve,
  isJobRequest,
  isPersonalRecall,
  jobKeyword,
  sumUsage,
} from "../src/lib/domain";
import { analytics } from "../src/lib/analytics";
import {
  emptyProfile,
  type Job,
  type Conversation,
  type Usage,
} from "../src/lib/types";
const job: Job = {
  id: "one",
  title: "AI Engineer",
  company: "Example",
  url: "https://example.com/jobs/one",
  description: "",
  skills: ["Python", "SQL"],
  experienceYears: 2,
  location: "Hyderabad",
  workMode: "Hybrid",
  score: null,
  matched: [],
  gaps: [],
  missing: [],
};
describe("job matching", () => {
  it("does not let identical skills hide a large experience shortfall", () => {
    const result = rankJobs([{ ...job, experienceYears: 5 }], {
      ...emptyProfile, skills: ["Python", "SQL"], experienceYears: 1,
      targetRole: "AI Engineer", location: "Hyderabad", workMode: "Hybrid",
    })[0];
    expect(result.score).toBeLessThan(50);
    expect(result.fit?.experience).toBe("below");
    expect(result.fit?.caveats.join(" ")).toContain("1 year in your profile; 5 years required");
    expect(result.fit?.reasons.join(" ")).toContain("2 of 2 listed skills");
  });
  it("ranks a suitable experience range above an otherwise identical senior opening", () => {
    const results = rankJobs([
      { ...job, id: "senior", url: job.url + "-senior", experienceYears: 5 },
      { ...job, experienceYears: 0, experienceMaxYears: 2 },
    ], { ...emptyProfile, skills: ["Python", "SQL"], experienceYears: 1, targetRole: "AI Engineer" });
    expect(results[0].id).toBe("one");
    expect(results[0].fit?.experience).toBe("meets");
  });
  it("keeps unknown experience unknown, without calling it zero or a skill gap", () => {
    const result = rankJobs([job], { ...emptyProfile, targetRole: "AI Engineer" })[0];
    expect(result.score).toBeLessThan(80);
    expect(result.fit?.experience).toBe("unknown");
    expect(result.missing).toContain("Your experience");
    expect(result.gaps).toEqual([]);
  });
  it("caps sparse evidence and distinguishes roles that only share the word engineer", () => {
    const sparse = rankJobs([{ ...job, skills: [], experienceYears: null }], { ...emptyProfile, targetRole: "AI Engineer" })[0];
    expect(sparse.score).toBeLessThan(65);
    expect(sparse.fit?.coverage).toBe(15);
    const other = rankJobs([{ ...job, title: "Civil Engineer" }], {
      ...emptyProfile, skills: ["Python", "SQL"], experienceYears: 2, targetRole: "AI Engineer",
    })[0];
    expect(other.score).toBeLessThan(60);
    expect(other.fit?.caveats.join(" ")).toContain("differs from your target role");
  });
  it("recognises zero years, repeated skill aliases, and a city followed by a country", () => {
    const result = rankJobs([{ ...job, skills: ["JS", "JavaScript", "Python"], experienceYears: 0, experienceMaxYears: 1 }], {
      ...emptyProfile, skills: ["JavaScript", "Python", "python"], experienceYears: 0,
      targetRole: "AI Engineer", location: "Hyderabad, India", workMode: "Hybrid",
    })[0];
    expect(result.score).toBe(100);
    expect(result.matched).toEqual(["JS", "Python"]);
    expect(result.fit?.experience).toBe("meets");
  });
  it("keeps a country-only location uncertain and lowers fit outside an explicit experience range", () => {
    const results = rankJobs(
      [
        {
          ...job,
          location: "India",
          workMode: "",
          experienceYears: 0,
          experienceMaxYears: 0,
        },
      ],
      {
        ...emptyProfile,
        skills: ["Python", "SQL"],
        experienceYears: 4,
        location: "Hyderabad",
        targetRole: "AI Engineer",
      },
    );
    expect(results).toHaveLength(1);
    expect(results[0].score).toBeLessThan(100);
    expect(results[0].missing).toContain("Specific work location");
  });
  it("deduplicates portal URLs and explains skill gaps", () => {
    const results = rankJobs(
      [job, { ...job, id: "duplicate", url: job.url + "/" }],
      {
        ...emptyProfile,
        skills: ["Python"],
        experienceYears: 2,
        targetRole: "AI Engineer",
      },
    );
    expect(results).toHaveLength(1);
    expect(results[0].matched).toEqual(["Python"]);
    expect(results[0].gaps).toEqual(["SQL"]);
    expect(results[0].score).toBe(72);
  });
  it("does not invent a match score when metadata is unavailable", () => {
    const results = rankJobs(
      [{ ...job, skills: [], experienceYears: null }],
      emptyProfile,
    );
    expect(results[0].score).toBeNull();
    expect(results[0].missing).toContain("Required skills");
  });
  it("applies explicit location and work-mode preferences before scoring", () => {
    expect(
      rankJobs([job], {
        ...emptyProfile,
        location: "Bengaluru",
        workMode: "Remote",
      }),
    ).toHaveLength(0);
  });
  it("keeps program placement questions out of the job search flow", () => {
    expect(isJobRequest("Does this course guarantee jobs?")).toBe(false);
    expect(isJobRequest("Find matching jobs for my resume")).toBe(true);
    expect(isJobRequest("Search for the mentorship fees")).toBe(false);
    expect(isJobRequest("Search for program schedules")).toBe(false);
  });
  it("keeps explicitly remote listings when their location names differ", () => {
    expect(
      rankJobs([{ ...job, location: "India", workMode: "Remote (India)" }], {
        ...emptyProfile,
        location: "Hyderabad",
        workMode: "Remote",
      }),
    ).toHaveLength(1);
  });
  it("sends concise role keywords and keeps vague profile searches out of keyword tools", () => {
    expect(jobKeyword("Find matching jobs for AI Engineer")).toBe(
      "AI Engineer",
    );
    expect(jobKeyword("Search for React developer jobs")).toBe(
      "React developer",
    );
    expect(jobKeyword("Find matching jobs for my resume")).toBe("");
    expect(isPersonalRecall("Recall my experience and target role")).toBe(true);
    expect(isPersonalRecall("What program fits my experience?")).toBe(false);
    expect(isPersonalRecall("Remind me about the program fees")).toBe(false);
  });
});
describe("usage", () => {
  it("counts cached input and thinking output once", () => {
    expect(
      calculateCost(1000, 100, 400, 50, {
        input: 1,
        output: 2,
        cached: 0.1,
        date: "2026-12-30",
      }),
    ).toBeCloseTo(0.00094);
  });
  it("preserves unavailable usage and pricing", () => {
    expect(
      calculateCost(null, 100, 0, 0, {
        input: 1,
        output: 2,
        cached: 0.1,
        date: "2026-12-30",
      }),
    ).toBeNull();
    expect(calculateCost(100, 100, 0, 0, null)).toBeNull();
  });
  it("reports known cost separately when another call has unavailable usage", () => {
    const known: Usage = {
      id: "a",
      stage: "Answer generation",
      model: "test",
      input: 100,
      output: 20,
      cached: 0,
      thinking: 0,
      cost: 0.001,
      duration: 1,
      status: "success",
      rate: null,
    };
    const unknown: Usage = {
      ...known,
      id: "b",
      stage: "Sentiment evaluation",
      input: null,
      output: null,
      cost: null,
      status: "error",
    };
    expect(sumUsage([known, unknown])).toMatchObject({
      cost: null,
      knownCost: 0.001,
      missingCost: 1,
      missingUsage: 1,
      hasKnownUsage: true,
      available: false,
    });
    expect(sumUsage([unknown]).knownCost).toBeNull();
    expect(sumUsage([]).knownCost).toBeNull();
  });
});
describe("feedback reporting", () => {
  it("uses only human ratings in satisfaction and retains separate AI estimates", () => {
    const conv: Conversation = {
      id: "test",
      title: "Test",
      createdAt: "",
      updatedAt: "",
      messages: [
        {
          id: "1",
          role: "assistant",
          text: "",
          createdAt: "",
          feedback: "Not happy",
          sentiment: { value: "Happy", reason: "old estimate" },
        },
        {
          id: "2",
          role: "assistant",
          text: "",
          createdAt: "",
          sentiment: { value: "Happy", reason: "inferred" },
        },
      ],
    };
    const result = analytics([conv]);
    expect(result.satisfaction).toBe(0);
    expect(result.humanCount).toBe(1);
    expect(result.ai.Happy).toBe(1);
    expect(conv.messages[0].sentiment?.value).toBe("Happy");
  });
  it("does not present missing feedback as zero satisfaction", () => {
    expect(analytics([]).satisfaction).toBeNull();
  });
});
describe("retrieval", () => {
  it("finds source sections and returns nothing for unrelated terms", () => {
    const sources = [
      {
        id: "fees",
        title: "Program fees",
        text: "The accelerator fee includes GST.",
        url: "https://example.com",
      },
      {
        id: "founder",
        title: "Founder",
        text: "The company is in Hyderabad.",
        url: "https://example.com",
      },
    ];
    expect(retrieve("program fees", sources)[0].id).toBe("fees");
    expect(retrieve("quantumzebra", sources)).toEqual([]);
  });
});
