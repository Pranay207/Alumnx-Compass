import { expect, it } from "vitest";
import { analytics, conversationsInPeriod } from "../src/lib/analytics";
import type { Conversation } from "../src/lib/types";
it("limits date ranges by message time rather than importing an old conversation's whole history", () => {
  const now = Date.parse("2027-01-01T12:00:00Z");
  const conversation: Conversation = {
    id: "test",
    title: "Test",
    createdAt: "2026-11-01T12:00:00Z",
    updatedAt: new Date(now).toISOString(),
    messages: [
      {
        id: "old",
        role: "user",
        text: "Old question",
        createdAt: "2026-11-01T12:00:00Z",
      },
      {
        id: "old-answer",
        role: "assistant",
        text: "",
        createdAt: "2026-11-01T12:00:01Z",
        feedback: "Not happy",
      },
      {
        id: "new",
        role: "user",
        text: "New question",
        createdAt: "2026-12-31T12:00:00Z",
      },
      {
        id: "new-answer",
        role: "assistant",
        text: "",
        createdAt: "2026-12-31T12:00:01Z",
        feedback: "Happy",
      },
    ],
  };
  const filtered = conversationsInPeriod([conversation], 7, now);
  expect(analytics(filtered)).toMatchObject({
    queries: 1,
    humanCount: 1,
    satisfaction: 100,
  });
  expect(
    analytics(conversationsInPeriod([conversation], null, now)),
  ).toMatchObject({ queries: 2, humanCount: 2, satisfaction: 50 });
  expect(conversation.messages).toHaveLength(4);
});
