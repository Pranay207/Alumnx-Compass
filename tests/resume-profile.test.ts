import { expect, it } from "vitest";
import { explicitResumeProfile } from "../src/lib/resume-profile";
import { profileSchema } from "../src/lib/profile";
import { emptyProfile } from "../src/lib/types";
it("removes duplicate skills and qualifications while preserving explicit unknown experience", () => {
  const profile = profileSchema.parse({ ...emptyProfile,
    skills: [" Python ", "Python", "python", "React", "React.js", "SQL"],
    qualifications: [" B.Tech ", "b.tech", "MCA"], targetRole: " AI Engineer ",
  });
  expect(profile.skills).toEqual(["Python", "React", "SQL"]);
  expect(profile.qualifications).toHaveLength(2);
  expect(profile.experienceYears).toBeNull();
  expect(profile.targetRole).toBe("AI Engineer");
  expect(profileSchema.parse({ ...profile, experienceYears: 0 }).experienceYears).toBe(0);
});
it("copies explicit facts without expanding overlapping skill names", () => {
  const profile = explicitResumeProfile(
    "I have 3 years of professional software engineering experience.\nJavaScript, TypeScript, GitHub, PostgreSQL, C++\nB.Tech in Computer Science\nTarget role: AI Engineer\nLocation: Hyderabad\nWork mode: Remote",
  );
  expect(profile).toMatchObject({
    experienceYears: 3,
    targetRole: "AI Engineer",
    location: "Hyderabad",
    workMode: "Remote",
    qualifications: ["B.Tech in Computer Science"],
  });
  expect(profile.skills).toEqual([
    "JavaScript",
    "TypeScript",
    "PostgreSQL",
    "C++",
    "GitHub",
  ]);
  expect(profile.skills).not.toContain("Java");
  expect(profile.skills).not.toContain("Git");
  expect(profile.skills).not.toContain("SQL");
});
it("does not convert graduation dates or vague experience into invented years", () => {
  expect(
    explicitResumeProfile(
      "Graduated 2023. Experienced developer. I enjoy Python.",
    ).experienceYears,
  ).toBeNull();
  expect(
    explicitResumeProfile("3 years of experience. Experience: 5 years.")
      .experienceYears,
  ).toBeNull();
});
it.each([
  "Fresher.\nB.Tech, four-year degree, 2022–2026.\nAcademic React projects.",
  "No professional work experience yet.\nSkills: Python, SQL.",
  "Experience: None\nTarget role: AI Engineer",
])("preserves explicitly stated zero professional experience in the fallback: %s", (text) => {
  expect(explicitResumeProfile(text).experienceYears).toBe(0);
});
it("does not convert project years or AI-specific inexperience into professional experience totals", () => {
  expect(explicitResumeProfile("4 years of experience in personal projects.\nB.Tech, 2022–2026.").experienceYears).toBeNull();
  expect(explicitResumeProfile("4 years of professional software engineering experience. No prior AI experience.").experienceYears).toBe(4);
  expect(explicitResumeProfile("4 years of professional software engineering experience. No professional experience in AI.").experienceYears).toBe(4);
});
it("leaves conflicting fresher and positive work-experience claims unresolved", () => {
  expect(explicitResumeProfile("Fresher.\nExperience: 4 years.").experienceYears).toBeNull();
});
it.each([
  "Personal project experience: 4 years.\nB.Tech, 2022–2026.",
  "Experience: 4 years (of personal projects).\nB.Tech, 2022–2026.",
])("does not count explicitly labelled personal-project duration: %s", (text) => {
  expect(explicitResumeProfile(text).experienceYears).toBeNull();
});
