import { expect, it } from "vitest";
import { recoverRunResult, canRetryAnswer } from "../src/lib/conversation";
import type { Conversation, Run, Message } from "../src/lib/types";

it("recovers a generated result after a storage failure without duplicating it or replacing newer feedback", () => {
  const question: Message = { id: "question", role: "user", text: "Original question", createdAt: "" };
  const answer: Message = { id: "answer", role: "assistant", text: "Saved result", createdAt: "", requestId: "run", replyTo: question.id };
  const run: Run = { id: "run", conversationId: "conversation", status: "error", createdAt: "", expiresAt: "", userMessageId: question.id, result: answer };
  const conversation: Conversation = { id: "conversation", title: "Test", createdAt: "", updatedAt: "", messages: [question, { ...question, id: "newer-question" }] };
  recoverRunResult(conversation, run);
  expect(conversation.messages.map(message => message.id)).toEqual(["question", "answer", "newer-question"]);
  conversation.messages[1] = { ...answer, feedback: "Happy" };
  recoverRunResult(conversation, run);
  expect(conversation.messages).toHaveLength(3);
  expect(conversation.messages[1].feedback).toBe("Happy");
  expect(canRetryAnswer(answer)).toBe(false);
  expect(canRetryAnswer({ ...answer, error: true })).toBe(true);
});
