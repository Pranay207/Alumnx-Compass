import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { searchJobs } from "../src/lib/server/jobs";
import { extractText } from "../src/lib/server/resume";
import { explicitResumeProfile } from "../src/lib/resume-profile";
import { AppError } from "../src/lib/server/store";
async function main() {
  let phase = "keyword_search";
  try {
    const keyword = await searchJobs("Search for React jobs");
    phase = "synthetic_resume_text";
    const bytes = await readFile(
      path.join(process.cwd(), "tests/fixtures/synthetic-resume.docx"),
    );
    const text = await extractText(bytes, "docx");
    const profile = explicitResumeProfile(text);
    phase = "resume_search";
    const resume = await searchJobs(
      "Find matching jobs for my resume",
      { ...profile, location: "", workMode: "" },
      text,
    );
    const checks = {
      keywordReturnsJobs: keyword.length > 0,
      keywordLinksAreOriginalPortalUrls: keyword.every((job) =>
        job.url.startsWith("https://alumnx.com/jobs/"),
      ),
      resumeReturnsJobs: resume.length > 0,
      resumeLinksAreOriginalPortalUrls: resume.every((job) =>
        job.url.startsWith("https://alumnx.com/jobs/"),
      ),
      rankedByKnownCriteria: resume.every(
        (job, index) =>
          !index || (resume[index - 1].score ?? -1) >= (job.score ?? -1),
      ),
      missingSkillsAreExplicit: [...keyword, ...resume].every(
        (job) =>
          job.skills.length > 0 || job.missing.includes("Required skills"),
      ),
    };
    const report = {
      testedAt: new Date().toISOString(),
      passed: Object.values(checks).every(Boolean),
      checks,
      keywordJobs: keyword.map((job) => ({
        company: job.company,
        skillCount: job.skills.length,
        detailsSource: job.detailsSource,
        title: job.title,
        url: job.url,
        score: job.score,
        experience: job.experienceLabel,
        workMode: job.workMode,
        missing: job.missing,
      })),
      resumeJobs: resume.map((job) => ({
        company: job.company,
        skillCount: job.skills.length,
        detailsSource: job.detailsSource,
        title: job.title,
        url: job.url,
        score: job.score,
        experience: job.experienceLabel,
        workMode: job.workMode,
        missing: job.missing,
      })),
    };
    console.log(JSON.stringify(report, null, 2));
    if (process.env.COMPASS_JOBS_REPORT)
      await writeFile(
        process.env.COMPASS_JOBS_REPORT,
        JSON.stringify(report, null, 2),
      );
    if (!report.passed) process.exitCode = 1;
  } catch (error) {
    console.log(
      JSON.stringify({
        passed: false,
        errorType: error instanceof Error ? error.name : "UnknownError",
        reason:
          error instanceof AppError
            ? error.message
            : "Jobs verification could not finish",
        failedStep: phase,
      }),
    );
    process.exitCode = 1;
  }
}
void main();
