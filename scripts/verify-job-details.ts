import { enrichJob } from "../src/lib/server/job-details";
async function main() {
  const result = await enrichJob({
    id: "check",
    title: "Associate AI Engineer",
    company: "Company not provided",
    url: "https://alumnx.com/jobs/cb910800",
    description: "",
    skills: [],
    experienceYears: 0,
    location: "Hyderabad, India",
    workMode: "Onsite",
    score: null,
    matched: [],
    gaps: [],
    missing: [],
  });
  console.log(
    JSON.stringify(
      {
        detailsFound: Boolean(result.detailsSource),
        company: result.company,
        skills: result.skills,
        deadline: result.applicationDeadline,
        availabilityNote: result.availabilityNote,
      },
      null,
      2,
    ),
  );
  if (!result.detailsSource || !result.skills.length) process.exitCode = 1;
}
void main();
