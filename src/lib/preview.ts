import type { Source } from "./types";
import { words } from "./domain";
export function previewAnswer(
  query: string,
  selected: Source[],
  connected = false,
): { text: string; sources: Source[] } {
  if (!selected.length)
    return {
      text: "I couldn’t find that information in the supplied Alumnx knowledge base. You can contact support@alumnx.com for confirmation.",
      sources: [],
    };
  const policyQuery = /refund|cancellation|cancel(?:lation)? policy/i.test(
    query,
  );
  if (
    policyQuery &&
    !selected.some((source) => /refund|cancellation/i.test(source.text))
  ) {
    return {
      text: "I couldn’t find the requested policy in the supplied Alumnx knowledge base. You can contact support@alumnx.com for confirmation.",
      sources: [],
    };
  }
  const timeline = selected.find((source) => source.id === "BRIEF-TIMELINE");
  if (
    timeline &&
    !policyQuery &&
    /talent hunt|competition|challenge|result|winner|submission/i.test(query)
  ) {
    return {
      text: `According to the official Talent Hunt brief:\n\n${timeline.text}\n\n*This is a direct source preview.*`,
      sources: [
        timeline,
        ...selected
          .filter(
            (source) =>
              /FDE Talent Hunt/i.test(source.title) &&
              source.id !== timeline.id,
          )
          .slice(0, 1),
      ],
    };
  }
  const terms = words(query),
    feeQuery = /fee|price|cost|₹/i.test(query);
  const source = feeQuery
    ? (selected.find((item) => /₹|\bfees?\b/i.test(item.text)) ?? selected[0])
    : selected[0];
  if (feeQuery) {
    const standard =
      /AI FDE Accelerator \(Standard\)[\s\S]{0,350}?(₹[\d,]+)/.exec(
        source.text,
      )?.[1];
    const placement =
      /AI FDE Accelerator with Placement Support[\s\S]{0,400}?(₹[\d,]+)/.exec(
        source.text,
      )?.[1];
    const mentorship =
      /Personalised AI Mentorship\s*\r?\n[\s\S]{0,200}?(₹[\d,]+)/.exec(
        source.text,
      )?.[1];
    if (standard && placement && mentorship)
      return {
        text: `The Alumnx knowledge base lists these program fees:\n\n- **AI FDE Accelerator — Standard:** ${standard}, including GST.\n- **AI FDE Accelerator — With Placement Support:** ${placement}, including GST.\n- **Personalised AI Mentorship:** ${mentorship}.\n\nThe placement plan adds placement training, mock interviews and placement support for deserving candidates.\n\n*${connected ? "Direct source preview." : "Source preview · Connect Gemini for conversational answers and follow-up questions."}*`,
        sources: [source],
      };
  }
  const scheduleQuery =
    /teaching|weekday|evening|class|session|schedule|timing/i.test(query);
  const ranked = (feeQuery ? [source] : selected)
    .flatMap((item) => {
      const lines = item.text.split(/\r?\n/);
      const windows = scheduleQuery
        ? lines.flatMap((line, index) =>
            /live|class|teach/i.test(line)
              ? [lines.slice(Math.max(0, index - 1), index + 1).join("\n")]
              : [],
          )
        : [];
      return (windows.length ? windows : item.text.split(/\n\s*\n/))
        .filter((p) => p.trim())
        .map((p) => {
          const paragraphWords = new Set(words(p));
          let score = terms.reduce(
            (total, term) => total + (paragraphWords.has(term) ? 1 : 0),
            0,
          );
          if (
            scheduleQuery &&
            /live|class|session|teaching/i.test(p) &&
            /\b(?:Monday|Friday|Mon\b|Fri\b)|\d{1,2}\s*(?::\d{2})?\s*(?:AM|PM)\b/i.test(
              p,
            )
          )
            score += 8;
          if (
            /weekday/i.test(query) &&
            /Monday|Friday|Mon\s*(?:to|[-–])\s*Fri|weekdays?/i.test(p)
          )
            score += 12;
          if (policyQuery && /refund|cancellation/i.test(p)) score += 20;
          return { source: item, p: p.trim(), score };
        });
    })
    .sort((a, b) => b.score - a.score);
  const passages = ranked.filter(item => item.score > 0).slice(0, scheduleQuery ? 1 : 2);
  if (!passages.length) return {
    text: "I couldn’t find a relevant source passage for that question. Try asking about Alumnx programs, fees, schedules, careers or jobs.",
    sources: [],
  };
  const evidence = [
    ...new Map(passages.map((item) => [item.source.id, item.source])).values(),
  ];
  const passage = passages
    .map((item) => `**${item.source.title}**\n\n${item.p}`)
    .join("\n\n")
    .slice(0, 2600);
  return {
    text: `Here are the relevant source passages:\n\n${passage}\n\n*${connected ? "Direct source excerpt." : "This is a direct knowledge-base preview. Connect Gemini for conversational answers."}*`,
    sources: evidence,
  };
}
