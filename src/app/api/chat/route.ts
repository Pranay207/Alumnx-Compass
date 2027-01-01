import { z } from "zod";
import {
  session,
  conversation,
  updateConversation,
  claimRun,
  getRun,
  saveRun,
  apiError,
  sameOrigin,
  AppError,
  type Session,
} from "@/lib/server/store";
import { reply } from "@/lib/server/agent";
import type { Run } from "@/lib/types";
import { canRetryAnswer, recoverRunResult } from "@/lib/conversation";
import { confirmCreditProcessing } from "@/lib/server/credit-policy";
export const runtime = "nodejs";
export const maxDuration = 90;
const bodySchema = z.object({
  conversationId: z.string().uuid(),
  requestId: z.string().uuid(),
  retryOf: z.string().uuid().optional(),
  confirmCreditData: z.boolean().optional(),
  message: z.string().trim().min(1).max(6000),
  jobSearch: z
    .object({
      keyword: z.string().trim().min(1).max(120),
      location: z.string().trim().max(120).optional(),
    })
    .optional(),
});
export async function POST(request: Request) {
  let owner: Session | undefined, run: Run | undefined;
  try {
    await sameOrigin(request);
    const body = bodySchema.parse(await request.json());
    owner = await session();
    let value = await conversation(owner, body.conversationId);
    const old = await getRun(owner, body.requestId);
    if (old) {
      if (old.conversationId !== value.id ||
        (old.question !== undefined && (old.question !== body.message ||
          JSON.stringify(old.jobSearch) !== JSON.stringify(body.jobSearch) || old.retryOf !== body.retryOf)))
        throw new AppError("This request ID belongs to a different question.", 409);
      if (old.result && old.userMessageId && !value.messages.some((message) => message.id === old.result!.id)) {
        value = await updateConversation(owner, value.id, (current) => recoverRunResult(current, old));
        if (value.messages.some((message) => message.id === old.result!.id)) {
          old.status = old.result.error ? "error" : "complete";
          await saveRun(owner, old);
        }
      }
      return Response.json(
        { run: old, conversation: value },
        { status: old.status === "running" ? 202 : 200 },
      );
    }
    const previous = body.retryOf ? await getRun(owner, body.retryOf) : undefined;
    if (body.retryOf && (!previous || previous.conversationId !== value.id ||
      !previous.userMessageId || previous.question !== body.message || previous.status === "running" ||
      !(previous.status === "error" || (previous.result && canRetryAnswer(previous.result)))))
      throw new AppError("Only a failed request in this conversation can be retried.", 409);
    value = await confirmCreditProcessing(owner, value, body.confirmCreditData);
    run = {
      id: body.requestId,
      conversationId: value.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 120000).toISOString(),
      status: "running",
      userMessageId: previous?.userMessageId ?? body.requestId,
      question: previous?.question ?? body.message,
      jobSearch: previous ? previous.jobSearch : body.jobSearch,
      retryOf: body.retryOf,
    };
    const claimed = await claimRun(owner, run);
    if (claimed !== run) {
      if (claimed.conversationId !== value.id || claimed.question !== body.message || claimed.retryOf !== body.retryOf)
        throw new AppError("This request ID belongs to a different question.", 409);
      return Response.json(
        { run: claimed, conversation: await conversation(owner, value.id) },
        { status: claimed.status === "running" ? 202 : 200 },
      );
    }
    const userMessage = {
      id: run.userMessageId!,
      role: "user" as const,
      text: body.message,
      createdAt: new Date().toISOString(),
      requestId: run.id,
      ...(body.jobSearch ? { jobSearch: body.jobSearch } : {}),
    };
    value = await updateConversation(owner, value.id, (current) => {
      if (previous) {
        const last = current.messages.at(-1);
        const original = current.messages.find((message) => message.id === previous.userMessageId);
        if (!original && (!last || last.createdAt <= previous.createdAt))
          current.messages.push(userMessage);
        else if (!original || (last?.id !== previous.result?.id && last?.id !== previous.userMessageId))
          throw new AppError("A newer message is already saved. Retry is no longer available for this answer.", 409);
      } else if (!current.messages.some((message) => message.id === userMessage.id))
        current.messages.push(userMessage);
      if (current.messages.length === 1)
        current.title = body.message.slice(0, 55);
    });
    const result = await reply(value, run.question!, owner.db, owner, run.jobSearch);
    result.requestId = run.id;
    result.replyTo = run.userMessageId;
    run.result = result;
    const completed = await updateConversation(owner, value.id, (current) => {
      if (!current.messages.some((message) => message.id === result.id))
        current.messages.push(result);
      if ((value.memoryThrough ?? 0) > (current.memoryThrough ?? 0)) {
        current.summary = value.summary;
        current.memoryThrough = value.memoryThrough;
        current.memorySource = value.memorySource;
      }
    });
    run.status = result.error ? "error" : "complete";
    await saveRun(owner, run);
    return Response.json({ conversation: completed, run });
  } catch (error) {
    if (owner && run?.status === "running") {
      run.status = "error";
      run.error =
        error instanceof AppError
          ? error.message
          : "This request could not be saved. Please retry.";
      await saveRun(owner, run).catch(() => {});
    }
    return apiError(error);
  }
}
