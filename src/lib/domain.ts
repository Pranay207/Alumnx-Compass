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
function years(value: number) { return `${value} year${value === 1 ? "" : "s"}`; }
export function uniqueSkills(values: string[]) {
  const seen = new Set<string>();
  return values.map((value) => value.trim()).filter((value) => {
    const key = skill(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function locationMatches(preferred: string, listed: string) {
  const city = preferred.toLowerCase().split(",")[0].trim();
  return Boolean(city && listed.toLowerCase().includes(city));
}
function roleTerms(value: string) {
  const terms = words(value.toLowerCase()
    .replace(/full[ -]?stack/g, "fullstack")
    .replace(/front[ -]?end/g, "frontend")
    .replace(/back[ -]?end/g, "backend"))
    .filter((term) => !/^(senior|junior|entry|level|intern|internship|lead|principal|staff|sr|jr|ii|iii)$/.test(term));
  const specific = terms.filter((term) => !/^(engineer|developer|software)$/.test(term));
  return specific.length ? specific : terms;
}
function broadLocation(value: string) {
  return /^(?:india|united states|usa|uk|united kingdom|worldwide|anywhere|remote)$/i.test(
    value.trim(),
  );
}
export function rankJobs(jobs: Job[], profile: Profile, roleSource: "profile" | "search" = "profile") {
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
        !locationMatches(profile.location, job.location) &&
        !job.workMode.toLowerCase().includes("remote")
      )
        return false;
      return true;
    })
    .map((job) => {
      const known = new Set(profile.skills.map(skill));
      const required = uniqueSkills(job.skills);
      const matched = required.filter((s) => known.has(skill(s)));
      const gaps = profile.skills.length ? required.filter((s) => !known.has(skill(s))) : [];
      const criteria: { weight: number; value: number }[] = [];
      const missing: string[] = [];
      const reasons: string[] = [], caveats: string[] = [];
      let experience: NonNullable<Job["fit"]>["experience"] = "unknown";
      let ceiling = 100;
      if (required.length && profile.skills.length) {
        criteria.push({
          weight: 50,
          value: matched.length / required.length,
        });
        reasons.push(`${matched.length} of ${required.length} listed skills match your profile.`);
      } else if (!required.length) missing.push("Required skills");
      else missing.push("Your skills");
      if (job.experienceYears !== null && profile.experienceYears !== null) {
        const minimum = job.experienceYears, actual = profile.experienceYears;
        const maximum = job.experienceMaxYears;
        const below = actual < minimum;
        const above = maximum !== undefined && maximum !== null && actual > maximum;
        experience = below ? "below" : above ? "above" : "meets";
        criteria.push({
          weight: 25,
          value: below ? actual / minimum : above ? maximum! / actual : 1,
        });
        if (below) {
          const gap = minimum - actual;
          ceiling = Math.min(ceiling, gap >= 3 || actual / minimum < 0.5 ? 49 : gap >= 1 ? 64 : 74);
          caveats.push(`Below the listed minimum: ${years(actual)} in your profile; ${years(minimum)} required.`);
        } else if (above) {
          ceiling = Math.min(ceiling, 69);
          caveats.push(`Above the listed range: ${years(actual)} in your profile; maximum ${years(maximum!)} listed. Check the role's seniority.`);
        } else reasons.push(`Your ${years(actual)} of experience meet the listed requirement.`);
      }
      else if (job.experienceYears === null)
        missing.push("Experience requirements");
      else missing.push("Your experience");
      if (profile.targetRole && job.title) {
        const roleLabel = roleSource === "search" ? "search role" : "target role";
        const target = roleTerms(profile.targetRole), title = roleTerms(job.title);
        if (target.length) {
          const overlap = target.filter((term) => title.includes(term)).length / target.length;
          criteria.push({
            weight: 15,
            value: overlap,
          });
          if (overlap === 1) reasons.push(`The title aligns with your ${roleLabel}: ${profile.targetRole}.`);
          else {
            caveats.push(`The title ${overlap ? "partly aligns with" : "differs from"} your ${roleLabel}: ${profile.targetRole}.`);
            if (!overlap) ceiling = Math.min(ceiling, 59);
          }
        }
      } else if (!profile.targetRole) missing.push("Your target role");
      if (profile.location && job.location && !broadLocation(job.location) && locationMatches(profile.location, job.location)) {
        criteria.push({ weight: 5, value: 1 });
        reasons.push(`The listed location matches ${profile.location}.`);
      }
      if (profile.workMode && job.workMode) {
        criteria.push({ weight: 5, value: 1 });
        reasons.push(`The listed work mode matches ${profile.workMode}.`);
      }
      if (!job.location) missing.push("Location");
      else if (profile.location && broadLocation(job.location))
        missing.push("Specific work location");
      if (!job.workMode) missing.push("Work mode");
      const weight = criteria.reduce((sum, c) => sum + c.weight, 0);
      ceiling = Math.min(ceiling, weight <= 25 ? 64 : weight < 60 ? 79 : weight < 90 ? 89 : 100);
      return {
        ...job,
        matched,
        gaps,
        missing,
        fit: { coverage: weight, experience, reasons, caveats },
        score: weight
          ? Math.min(ceiling, Math.round(
              (criteria.reduce((sum, c) => sum + c.weight * c.value, 0) /
                weight) *
                100,
            ))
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
