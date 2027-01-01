import "server-only";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { emptyProfile, type Job, type Profile, type JobSearch } from "../types";
import { jobKeyword, rankJobs, safeUrl } from "../domain";
import { AppError } from "./store";
import { jobsConfigured } from "./config";
import { enrichJobs } from "./job-details";

const allowed = new Set(["search_jobs_by_resume", "search_jobs_by_keyword"]);
function experienceRange(value: unknown) {
  if (
    typeof value === "string" &&
    /^(?:fresher|entry level|no experience)$/i.test(value.trim())
  )
    return { min: 0, max: 0 };
  const match =
    typeof value === "string"
      ? /^\s*(\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(\d+(?:\.\d+)?))?\s*\+?\s*(?:years?|yrs?)?\s*$/i.exec(
          value,
        )
      : null;
  return {
    min:
      typeof value === "number" && Number.isFinite(value) && value >= 0
        ? value
        : match
          ? Number(match[1])
          : null,
    max: match?.[2] ? Number(match[2]) : null,
  };
}
function textJobs(text: string): Job[] {
  const jobs: Job[] = [];
  for (const match of text.matchAll(
    /(?:^|\n)\s*\d+\.\s+\*\*([^\n]+?)\*\*[^\S\n]*(?:at\s+([^\n]+))?\n([\s\S]*?)(?=\n\s*\d+\.\s+\*\*|$)/g,
  )) {
    const [, title, headingCompany, body] = match;
    const url = safeUrl(/\bApply:\s*(https?:\/\/\S+)/i.exec(body)?.[1]);
    if (!url) continue;
    const label = /\bExperience:\s*([^|\n]+)/i.exec(body)?.[1].trim() ?? "";
    const experience = experienceRange(label);
    const mode = /\bMode:\s*([^|\n]+)/i.exec(body)?.[1].trim() ?? "";
    jobs.push({
      id: url,
      title: title.trim(),
      url,
      company:
        headingCompany?.trim() ??
        /\bCompany:\s*([^|\n]+)/i.exec(body)?.[1].trim() ??
        "Company not provided",
      description: "",
      skills: (/\bSkills:\s*([^|\n]+)/i.exec(body)?.[1] ?? "")
        .split(/[,;]/)
        .map((value) => value.trim())
        .filter(Boolean),
      experienceYears: experience.min,
      experienceMaxYears: experience.max,
      experienceLabel: label,
      location: /\bLocation:\s*([^|\n]+)/i.exec(body)?.[1].trim() ?? "",
      workMode: /^office|onsite$/i.test(mode)
        ? "Onsite"
        : /^remote$/i.test(mode)
          ? "Remote"
          : /^hybrid$/i.test(mode)
            ? "Hybrid"
            : mode,
      score: null,
      matched: [],
      gaps: [],
      missing: [],
    });
  }
  return jobs;
}
export function profileResumeText(profile: Profile) {
  return [
    "User-confirmed career profile",
    `Skills: ${profile.skills.join(", ")}`,
    profile.experienceYears !== null
      ? `Total experience: ${profile.experienceYears} years`
      : "Experience not provided",
    ...profile.qualifications.map((item) => `Qualification: ${item}`),
    profile.targetRole ? `Target role: ${profile.targetRole}` : "",
    profile.location ? `Preferred location: ${profile.location}` : "",
    profile.workMode ? `Preferred work mode: ${profile.workMode}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
function explicitEmptyResults(value: unknown): boolean {
  if (typeof value === "string") {
    try {
      return explicitEmptyResults(JSON.parse(value));
    } catch {
      return /no\s+(?:(?:active|matching|relevant|suitable)\s+)*(?:jobs?|matches|openings)|(?:could not|couldn't|did not) find/i.test(
        value,
      );
    }
  }
  if (Array.isArray(value)) return value.some(explicitEmptyResults);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(
    ([key, child]) =>
      (/^(?:jobs|results|matches|data)$/.test(key) &&
        Array.isArray(child) &&
        child.length === 0) ||
      explicitEmptyResults(child),
  );
}
function normalize(value: unknown): Job[] {
  if (typeof value === "string") {
    try {
      return normalize(JSON.parse(value));
    } catch {
      return textJobs(value);
    }
  }
  if (Array.isArray(value)) return value.flatMap(normalize);
  if (!value || typeof value !== "object") return [];
  const row = value as Record<string, unknown>;
  const url = safeUrl(
    row.job_url ?? row.url ?? row.link ?? row.application_url ?? row.apply_url,
  );
  const title = row.title ?? row.job_title ?? row.position;
  if (url && typeof title === "string") {
    const skills = Array.isArray(row.skills)
      ? row.skills
          .map((skill) =>
            typeof skill === "string"
              ? skill
              : skill && typeof skill === "object"
                ? String(
                    (skill as Record<string, unknown>).name ??
                      (skill as Record<string, unknown>).skill ??
                      "",
                  )
                : "",
          )
          .filter(Boolean)
      : typeof row.skills === "string"
        ? row.skills
            .split(/[,;|]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const exp = row.experience_years ?? row.min_experience ?? row.experience;
    const company = row.company_name ?? row.company;
    const companyName =
      typeof company === "string"
        ? company
        : company && typeof company === "object"
          ? String(
              (company as Record<string, unknown>).name ??
                "Company not provided",
            )
          : "Company not provided";
    const range = experienceRange(exp);
    return [
      {
        id: String(row.id ?? url),
        title,
        url,
        company: companyName,
        description: String(row.description ?? row.job_description ?? ""),
        skills,
        experienceYears: range.min,
        experienceMaxYears: range.max,
        experienceLabel: typeof exp === "string" ? exp : undefined,
        location: typeof row.location === "string" ? row.location : "",
        workMode: String(row.work_mode ?? row.workMode ?? ""),
        score: null,
        matched: [],
        gaps: [],
        missing: [],
      },
    ];
  }
  return Object.values(row).flatMap(normalize);
}
export function buildToolArguments(
  schema: { properties?: Record<string, unknown>; required?: string[] },
  query: string,
  profile?: Profile,
  resumeText?: string,
) {
  const props = schema.properties ?? {},
    args: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(props)) {
    const spec = raw as { type?: string; default?: unknown; enum?: unknown[] };
    if (/resume|profile|cv/i.test(key))
      args[key] =
        spec.type === "object"
          ? profile
          : [resumeText, profile ? profileResumeText(profile) : query]
              .filter(Boolean)
              .join("\n\n");
    else if (/keyword|query|search|role/i.test(key))
      args[key] = query.slice(0, 200);
    else if (/limit|count|top_k|^top_?n$/i.test(key)) args[key] = 12;
    else if (/location/i.test(key) && profile?.location)
      args[key] = profile.location;
    else if (schema.required?.includes(key)) {
      if (spec.default !== undefined) args[key] = spec.default;
      else
        throw new AppError(
          "The Jobs MCP requires an unsupported input. Update its schema mapping before searching.",
          502,
        );
    }
  }
  return args;
}
export async function searchJobs(
  query: string,
  profile?: Profile,
  resumeText?: string,
  search?: JobSearch,
) {
  const keyword =
    search?.keyword ?? (profile?.targetRole.trim() || jobKeyword(query));
  const remote = /^remote$/i.test(search?.location?.trim() ?? "");
  const preferences = search
    ? {
        ...(profile ?? emptyProfile),
        targetRole: search.keyword,
        location: remote ? "" : search.location?.trim() ?? "",
        workMode: remote ? "Remote" : profile?.workMode ?? "",
      }
    : profile ?? emptyProfile;
  if (!profile && !keyword)
    throw new AppError(
      "Tell me the role you are looking for, or upload your resume first.",
    );
  if (!jobsConfigured())
    throw new AppError(
      "Live job search is not available yet. You can still upload and review your resume profile.",
      503,
    );
  let endpoint: URL;
  try {
    endpoint = new URL(process.env.ALUMNX_MCP_URL!);
  } catch {
    throw new AppError("The configured Jobs MCP link is invalid.", 503);
  }
  if (endpoint.protocol !== "https:")
    throw new AppError("The Jobs MCP link must use HTTPS.", 503);
  let client = new Client({ name: "alumnx-compass", version: "0.1.0" });
  try {
    try {
      await client.connect(new StreamableHTTPClientTransport(endpoint), {
        timeout: 10000,
      });
    } catch (error) {
      await client.close().catch(() => {});
      const code = (error as { code?: number }).code;
      if (code !== 404 && code !== 405) throw error;
      client = new Client({ name: "alumnx-compass", version: "0.1.0" });
      await client.connect(new SSEClientTransport(endpoint), {
        timeout: 10000,
      });
    }
    const tools = await client.listTools({}, { timeout: 10000 });
    const name =
      profile && !search ? "search_jobs_by_resume" : "search_jobs_by_keyword";
    const tool = tools.tools.find(
      (item) => item.name === name && allowed.has(item.name),
    );
    if (!tool || !allowed.has(name))
      throw new AppError(
        "The expected search tool is not available on the Jobs MCP.",
        502,
      );
    const args = buildToolArguments(
      tool.inputSchema,
      keyword,
      search
        ? {
            ...emptyProfile,
            location: preferences.location,
            workMode: preferences.workMode,
          }
        : profile,
      search ? undefined : resumeText,
    );
    const result = await client.callTool({ name, arguments: args }, undefined, {
      timeout: 15000,
    });
    if (result.isError)
      throw new AppError(
        "The jobs portal could not complete this search. Please try again.",
        502,
      );
    const jobs = [
      ...normalize(result.structuredContent),
      ...normalize(result.content),
    ];
    if (!jobs.length && !explicitEmptyResults(result)) {
      throw new AppError(
        "The jobs portal returned a format Compass could not read. Please retry the search.",
        502,
      );
    }
    const ranked = rankJobs(
      await enrichJobs(jobs),
      preferences,
      search ? "search" : "profile",
    ).slice(0, 12);
    return profile
      ? ranked
      : ranked.map((job) => ({ ...job, score: null, matched: [], gaps: [] }));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      "The Alumnx Jobs portal is unavailable. Check your personal MCP link and try again.",
      502,
    );
  } finally {
    await client.close().catch(() => {});
  }
}
