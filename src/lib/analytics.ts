import type { Conversation, Rating } from "./types";
import { classify, sumUsage } from "./domain";
export function conversationsInPeriod(
  conversations: Conversation[],
  days: number | null,
  now = Date.now(),
) {
  if (days === null) return conversations;
  const cutoff = now - days * 86400000;
  return conversations
    .map((conversation) => ({
      ...conversation,
      messages: conversation.messages.filter((message) => {
        const time = new Date(message.createdAt).getTime();
        return time >= cutoff && time <= now;
      }),
    }))
    .filter((conversation) => conversation.messages.length > 0);
}
export function analytics(conversations: Conversation[]) {
  const answers = conversations.flatMap((c) =>
    c.messages.filter((m) => m.role === "assistant"),
  );
  const human = { Happy: 0, Neutral: 0, "Not happy": 0 };
  const ai = { Happy: 0, Neutral: 0, "Not happy": 0, Unknown: 0 };
  const categories = {
    Programs: 0,
    Fees: 0,
    Schedules: 0,
    Careers: 0,
    Jobs: 0,
    Other: 0,
  };
  // Topics describe user questions; attempts, feedback and billed usage remain
  // response-level records. A retry can update a topic without adding a question.
  for (const conversation of conversations) {
    const topics = new Map(conversation.messages
      .filter((message) => message.role === "user")
      .map((message) => [message.id, classify(message.text)]));
    let latestQuestion: string | undefined;
    for (const message of conversation.messages) {
      if (message.role === "user") latestQuestion = message.id;
      else if (message.category) {
        const question = message.replyTo ?? latestQuestion;
        if (question && topics.has(question)) topics.set(question, message.category);
      }
    }
    for (const topic of topics.values()) categories[topic]++;
  }
  for (const message of answers) {
    if (message.feedback) human[message.feedback]++;
    else if (message.sentiment) ai[message.sentiment.value]++;
  }
  const humanCount = Object.values(human).reduce((a, b) => a + b, 0);
  const usage = answers.flatMap((m) => m.usage ?? []);
  return {
    conversations: conversations.length,
    queries: conversations.flatMap((c) =>
      c.messages.filter((m) => m.role === "user"),
    ).length,
    human,
    ai,
    humanCount,
    satisfaction: humanCount
      ? Math.round((human.Happy / humanCount) * 100)
      : null,
    categories: Object.entries(categories).map(([name, value]) => ({
      name,
      value,
    })),
    usage,
    totals: sumUsage(usage),
    distribution: (Object.entries(human) as [Rating, number][]).map(
      ([name, value]) => ({ name, value }),
    ),
  };
}
