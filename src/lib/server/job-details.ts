import "server-only";
import type { Job } from "../types";
const publicDetails = new Map<
  string,
  { expires: number; values: Partial<Job> }
>();

function plain(value: string) {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Read only the original public Alumnx listing. No MCP credential is sent. */
export async function enrichJob(job: Job): Promise<Job> {
  try {
    const url = new URL(job.url);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "alumnx.com" ||
      !/^\/jobs\/[a-zA-Z0-9-]+\/?$/.test(url.pathname)
    )
      return job;
    const cacheKey = job.url + "|" + job.title;
    const cached = publicDetails.get(cacheKey);
    if (cached && cached.expires > Date.now())
      return { ...job, ...cached.values };
    const response = await fetch(new URL(url.pathname, "https://alumnx.com"), {
      redirect: "error",
      signal: AbortSignal.timeout(6000),
      headers: { accept: "text/html" },
      cache: "no-store",
    });
    if (
      !response.ok ||
      Number(response.headers.get("content-length") ?? 0) > 500000
    )
      return job;
    const html = await response.text();
    if (html.length > 500000) return job;
    let posting: Record<string, unknown> | undefined;
    for (const match of html.matchAll(
      /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    )) {
      try {
        const candidate = JSON.parse(match[1]) as Record<string, unknown>;
        if (
          candidate["@type"] === "JobPosting" &&
          candidate.url ===
            "https://alumnx.com" + url.pathname.replace(/\/$/, "") &&
          typeof candidate.title === "string" &&
          candidate.title.trim().toLowerCase() === job.title.toLowerCase()
        )
          posting = candidate;
      } catch {
        /* A malformed unrelated JSON-LD block is not listing evidence. */
      }
    }
    if (!posting) return job;
    const organisation = posting.hiringOrganization as
      { name?: unknown } | undefined;
    const description =
      typeof posting.description === "string"
        ? plain(posting.description)
        : job.description;
    const listedSkills = /<p[^>]*>\s*Required skills:\s*([\s\S]*?)<\/p>/i.exec(
      html,
    )?.[1];
    const skills = job.skills.length
      ? job.skills
      : listedSkills
        ? plain(listedSkills)
            .split(/[,;|]/)
            .map((item) => item.trim().replace(/\.$/, ""))
            .filter(Boolean)
            .slice(0, 70)
        : [];
    const deadline =
      typeof posting.validThrough === "string"
        ? posting.validThrough
        : /Application deadline:\s*([A-Z][a-z]+\s+\d{1,2},\s+\d{4})/i.exec(
            description,
          )?.[1];
    const deadlineTime = deadline ? Date.parse(deadline) : NaN;
    const enriched: Job = {
      ...job,
      company:
        job.company === "Company not provided" &&
        typeof organisation?.name === "string"
          ? organisation.name
          : job.company,
      description,
      skills,
      detailsSource: job.url,
      workMode:
        job.workMode ||
        (posting.jobLocationType === "TELECOMMUTE" ? "Remote" : ""),
      ...(deadline ? { applicationDeadline: deadline } : {}),
      ...(Number.isFinite(deadlineTime) &&
      deadlineTime + 2 * 86400000 < Date.now()
        ? {
            availabilityNote:
              "This listing shows a past application deadline. Confirm availability on the original portal.",
          }
        : {}),
    };
    publicDetails.set(cacheKey, {
      expires: Date.now() + 600000,
      values: {
        company: enriched.company,
        description: enriched.description,
        skills: enriched.skills,
        detailsSource: enriched.detailsSource,
        workMode: enriched.workMode,
        applicationDeadline: enriched.applicationDeadline,
        availabilityNote: enriched.availabilityNote,
      },
    });
    if (publicDetails.size > 200)
      publicDetails.delete(publicDetails.keys().next().value!);
    return enriched;
  } catch {
    return job;
  }
}

export async function enrichJobs(jobs: Job[]) {
  const unique = [...new Map(jobs.map((job) => [job.url, job])).values()].slice(
    0,
    12,
  );
  const results: Job[] = [];
  for (let index = 0; index < unique.length; index += 4)
    results.push(
      ...(await Promise.all(unique.slice(index, index + 4).map(enrichJob))),
    );
  return results;
}
