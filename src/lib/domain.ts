import type { Category, Job, Profile, Source, Usage } from "./types";

const stop = new Set(
  "a an the is are was were what which how who when where can i me my to of for in on and or with about do does it this that please tell want know you your we our more those their they also have has".split(
    " ",
  ),
);
export function words(text: string) {
  return (text.toLowerCase().match(/[a-z0-9+#.]+/g) ?? []).filter(
    (w) => w.length > 1 && !stop.has(w),
  );
}
export function classify(text: string): Category {
  if (/fees?|cost|price|₹|payment/i.test(text)) return "Fees";
  if (/schedule|time|start|date|duration|week|cohort/i.test(text))
    return "Schedules";
  if (/job|hiring|vacanc|resume|opportunit/i.test(text)) return "Jobs";
  if (
    /career|roadmap|interview|role|fde|engineer/i.test(text) &&
    !/program|course|accelerator/i.test(text)
  )
    return "Careers";
  if (/program|course|curriculum|mentorship|accelerator|learn/i.test(text))
    return "Programs";
  return "Other";
}
export function isJobRequest(text: string) {
  return (
    /find.*(?:jobs?|roles?|opportunit)|(?:search|show|recommend|matching|relevant).*(?:jobs?|vacanc|openings)|^jobs?\b|hire me/i.test(
      text,
    ) && !/course|curriculum|guarantee|placement support/i.test(text)
  );
}
export function jobKeyword(text: string) {
  let value = text.trim().replace(/^please\s+/i, "");
  value = value
    .replace(/^(?:find|show(?:\s+me)?|search(?:\s+for)?|recommend)\s+/i, "")
    .replace(/^(?:matching|relevant|suitable)\s+/i, "")
    .replace(/^(?:jobs?|roles?|openings|opportunities)\s*(?:for\s+)?/i, "")
    .replace(
      /\s+(?:jobs?|roles?|openings|opportunities)(?:\s+please)?[?.!]*$/i,
      "",
    )
    .replace(/[?.!]+$/g, "")
    .trim();
  if (
    /^(?:my\s+)?(?:resume|profile|cv|me|hire me|jobs?|roles?|openings|opportunities)$/i.test(
      value,
    )
  )
    return "";
  return value.slice(0, 200);
}
export function isPersonalRecall(text: string) {
  return /^(?:can you\s+)?(?:recall my\b|remind me of my\b|remember my\b|what (?:did|have) i (?:say|tell|mention)\b|do you remember (?:my|what i)\b)/i.test(
    text.trim(),
  );
}
export function retrieve(query: string, sources: Source[], history = "") {
  const aliases: Record<string, string> = {
    fees: "fee",
    pricing: "fee",
    price: "fee",
    cost: "fee",
    prices: "fee",
    timings: "time",
    included: "include",
    includes: "include",
    qualifications: "qualification",
    founders: "founder",
    founded: "founder",
  };
  const normal = (word: string) =>
    Object.hasOwn(aliases, word)
      ? aliases[word]
      : word.length > 4 && word.endsWith("ies")
        ? word.slice(0, -3) + "y"
        : word.length > 4 && word.endsWith("s") && !word.endsWith("ss")
          ? word.slice(0, -1)
          : word;
  const current = [...new Set(words(query).map(normal))];
  const previous = [...new Set(words(history).map(normal))].filter(
    (w) => !current.includes(w),
  );
  const tokens = [
    ...current.map((token) => ({ token, weight: 1 })),
    ...previous.map((token) => ({ token, weight: 0.25 })),
  ];
  const indexed = sources.map((source) => ({
    source,
    title: words(source.title).map(normal),
    body: words(source.text).map(normal),
  }));
  const ranked = indexed
    .map(({ source, title, body }) => {
      const score = tokens.reduce((sum, { token, weight }) => {
        const frequency = indexed.filter(
          (item) => item.title.includes(token) || item.body.includes(token),
        ).length;
        const importance = Math.log(1 + sources.length / (1 + frequency));
        return (
          sum +
          weight *
            importance *
            ((title.includes(token) ? 3 : 0) +
              Math.min(body.filter((word) => word === token).length, 4))
        );
      }, 0);
      return { source, score };
    })
    .sort((a, b) => b.score - a.score);
  return ranked
    .filter((item) => item.score >= 2)
    .slice(0, 5)
    .map((item) => item.source);
}
const aliases: Record<string, string> = {
  js: "javascript",
  ts: "typescript",
  "react.js": "react",
  reactjs: "react",
  "node.js": "node",
  nodejs: "node",
  postgresql: "postgres",
  "scikit-learn": "sklearn",
  llms: "llm",
};
function skill(value: string) {
  const key = value.toLowerCase().trim();
  return aliases[key] ?? key;
}
function broadLocation(value: string) {
  return /^(?:india|united states|usa|uk|united kingdom|worldwide|anywhere|remote)$/i.test(
    value.trim(),
  );
}
export function rankJobs(jobs: Job[], profile: Profile) {
  const unique = [
    ...new Map(
      jobs.map((job) => [job.url.replace(/\/$/, "").split("#")[0], job]),
    ).values(),
  ];
  return unique
    .filter((job) => {
      if (
        profile.workMode &&
        job.workMode &&
        !job.workMode.toLowerCase().includes(profile.workMode.toLowerCase())
      )
        return false;
      if (
        profile.location &&
        job.location &&
        !broadLocation(job.location) &&
        !job.location.toLowerCase().includes(profile.location.toLowerCase()) &&
        !job.workMode.toLowerCase().includes("remote")
      )
        return false;
      return true;
    })
    .map((job) => {
      const known = new Set(profile.skills.map(skill));
      const matched = job.skills.filter((s) => known.has(skill(s)));
      const gaps = job.skills.filter((s) => !known.has(skill(s)));
      const criteria: { weight: number; value: number }[] = [];
      const missing: string[] = [];
      if (job.skills.length && profile.skills.length)
        criteria.push({
          weight: 50,
          value: matched.length / job.skills.length,
        });
      else if (!job.skills.length) missing.push("Required skills");
      if (job.experienceYears !== null && profile.experienceYears !== null)
        criteria.push({
          weight: 25,
          value: Math.min(
            1,
            job.experienceMaxYears !== undefined &&
              job.experienceMaxYears !== null &&
              profile.experienceYears > job.experienceMaxYears
              ? (job.experienceMaxYears + 1) / (profile.experienceYears + 1)
              : (profile.experienceYears + 1) / (job.experienceYears + 1),
          ),
        });
      else if (job.experienceYears === null)
        missing.push("Experience requirements");
      if (profile.targetRole && job.title) {
        const target = words(profile.targetRole);
        if (target.length)
          criteria.push({
            weight: 15,
            value:
              target.filter((w) => job.title.toLowerCase().includes(w)).length /
              target.length,
          });
      }
      if (
        (profile.location &&
          job.location
            .toLowerCase()
            .includes(profile.location.toLowerCase())) ||
        (profile.workMode && job.workMode)
      )
        criteria.push({ weight: 10, value: 1 });
      if (!job.location) missing.push("Location");
      else if (profile.location && broadLocation(job.location))
        missing.push("Specific work location");
      if (!job.workMode) missing.push("Work mode");
      const weight = criteria.reduce((sum, c) => sum + c.weight, 0);
      return {
        ...job,
        matched,
        gaps,
        missing,
        score: weight
          ? Math.round(
              (criteria.reduce((sum, c) => sum + c.weight * c.value, 0) /
                weight) *
                100,
            )
          : null,
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
export function calculateCost(
  input: number | null,
  output: number | null,
  cached: number,
  thinking: number,
  rate: Usage["rate"],
) {
  if (!rate || input === null || output === null) return null;
  return (
    (Math.max(0, input - cached) * rate.input +
      cached * rate.cached +
      (output + thinking) * rate.output) /
    1_000_000
  );
}
export function sumUsage(usage: Usage[]) {
  const priced = usage.filter((row) => row.cost !== null);
  return {
    input: usage.reduce((sum, row) => sum + (row.input ?? 0), 0),
    output: usage.reduce(
      (sum, row) => sum + (row.output ?? 0) + row.thinking,
      0,
    ),
    cost:
      usage.length && usage.every((row) => row.cost !== null)
        ? usage.reduce((sum, row) => sum + row.cost!, 0)
        : null,
    knownCost: priced.length
      ? priced.reduce((sum, row) => sum + row.cost!, 0)
      : null,
    missingCost: usage.filter((row) => row.cost === null).length,
    hasKnownUsage: usage.some(
      (row) => row.input !== null || row.output !== null || row.thinking > 0,
    ),
    missingUsage: usage.filter(
      (row) => row.input === null || row.output === null,
    ).length,
    available:
      usage.length > 0 &&
      usage.every((row) => row.input !== null && row.output !== null),
  };
}
export function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const original = value.trim(),
      url = new URL(original);
    return ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? original
      : null;
  } catch {
    return null;
  }
}
