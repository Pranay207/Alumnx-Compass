import { z } from "zod";
import { randomUUID } from "node:crypto";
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
export const runtime = "nodejs";
export const maxDuration = 90;
const bodySchema = z.object({
  conversationId: z.string().uuid(),
  requestId: z.string().uuid(),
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
    if (old)
      return Response.json(
        { run: old, conversation: value },
        { status: old.status === "running" ? 202 : 200 },
      );
    run = {
      id: body.requestId,
      conversationId: value.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 120000).toISOString(),
      status: "running",
    };
    const claimed = await claimRun(owner, run);
    if (claimed !== run)
      return Response.json(
        { run: claimed, conversation: await conversation(owner, value.id) },
        { status: claimed.status === "running" ? 202 : 200 },
      );
    const userMessage = {
      id: randomUUID(),
      role: "user" as const,
      text: body.message,
      createdAt: new Date().toISOString(),
    };
    value = await updateConversation(owner, value.id, (current) => {
      current.messages.push(userMessage);
      if (current.messages.length === 1)
        current.title = body.message.slice(0, 55);
    });
    const result = await reply(value, body.message, owner.db, owner, body.jobSearch);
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
