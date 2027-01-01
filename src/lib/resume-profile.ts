import { emptyProfile, type Profile } from "./types";

// This conservative fallback copies explicit text. It does not infer a career
// history, add qualifications, or silently use a second model/provider.
export function explicitResumeProfile(text: string): Profile {
  const known = [
    "Python",
    "JavaScript",
    "TypeScript",
    "React",
    "Next.js",
    "Node.js",
    "SQL",
    "PostgreSQL",
    "FastAPI",
    "Django",
    "Java",
    "C++",
    "AWS",
    "Docker",
    "Kubernetes",
    "Git",
    "GitHub",
    "Machine Learning",
    "PyTorch",
    "TensorFlow",
    "RAG",
    "LangChain",
    "MCP",
    "LLM",
    "HTML",
    "CSS",
    "MongoDB",
    "Supabase",
  ];
  const skills = known.filter((value) => {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, "i").test(
      text,
    );
  });
  const experience = [
    ...text.matchAll(
      /\b(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:(?:professional|total|software|engineering|development|work|relevant|industry|hands[- ]on)\s+){0,5}experience\b/gi,
    ),
    ...text.matchAll(
      /\b(?:total\s+)?experience\s*:\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b/gi,
    ),
  ]
    .filter((match) => {
      const before = text.slice(0, match.index ?? 0).split(/\r?\n/).at(-1) ?? "";
      const after = text.slice((match.index ?? 0) + match[0].length).replace(/^\s*[(\[]\s*/, " ");
      return !/(?:personal|academic|college|university|hobby|coursework|learning|studying|self-study)(?:[ -]+projects?)?\s*$/i.test(before) &&
        !/^\s+(?:in|with|from|through|of)\s+(?:my\s+)?(?:own\s+)?(?:personal|academic|college|university|hobby|coursework|learning|studying|self-study)\b/i.test(after);
    })
    .map((match) => Number(match[1]))
    .filter((value) => value >= 0 && value <= 70);
  const noProfessionalExperience =
    /^\s*(?:(?:i am|i['’]m)\s+(?:a\s+)?)?fresher\b(?:\s*[.!;,|]|\s*$|\s+(?:seeking|looking)\b)/im.test(text) ||
    /\b(?:no|without)\s+(?:(?:prior|previous|professional|work|industry|employment)\s+){1,4}experience(?:\s+yet)?(?=\s*(?:[.!;,\r\n]|$))/i.test(text) ||
    /^\s*(?:(?:professional|work|total)\s+)?experience\s*:\s*(?:none|nil)\s*[.!]?\s*$/im.test(text);
  if (noProfessionalExperience) experience.push(0);
  const years = [...new Set(experience)];
  const qualifications = [
    ...new Set(
      text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(
          (line) =>
            /\b(?:B\.?\s?Tech|M\.?\s?Tech|B\.?E\.?|M\.?E\.?|B\.?Sc|M\.?Sc|Bachelor|Master|Ph\.?D|Diploma|BCA|MCA)\b/i.test(
              line,
            ) && line.length <= 200,
        ),
    ),
  ].slice(0, 20);
  const targetRole =
    /^\s*(?:target(?:ed)? role|seeking|desired role)\s*:\s*(.+)$/im
      .exec(text)?.[1]
      .trim()
      .slice(0, 120) ?? "";
  const location =
    /^\s*(?:preferred location|location preference|location)\s*:\s*(.+)$/im
      .exec(text)?.[1]
      .trim()
      .slice(0, 120) ?? "";
  const mode =
    /^\s*(?:preferred work mode|work mode)\s*:\s*(Remote|Hybrid|Onsite)\b/im
      .exec(text)?.[1]
      .toLowerCase();
  return {
    ...emptyProfile,
    skills,
    experienceYears: years.length === 1 ? years[0] : null,
    qualifications,
    targetRole,
    location,
    workMode: mode ? mode[0].toUpperCase() + mode.slice(1) : "",
  };
}
