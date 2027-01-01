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
