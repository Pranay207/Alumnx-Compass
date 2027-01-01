import { z } from "zod";
import { randomUUID } from "node:crypto";
import {
  session,
  conversation,
  updateConversation,
  apiError,
  sameOrigin,
  AppError,
} from "@/lib/server/store";
import { saveLocalUpload, analyzeResume } from "@/lib/server/resume";
import type { Message, Usage } from "@/lib/types";
import { confirmCreditProcessing } from "@/lib/server/credit-policy";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  try {
    await sameOrigin(request);
    const owner = await session();
    let conversationId: string, attachmentId: string;
    let creditConfirmed = false;
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      if (owner.db)
        throw new AppError("Use the private upload path for this workspace.");
      const length = Number(request.headers.get("content-length") ?? 0);
      if (length > 6 * 1024 * 1024)
        throw new AppError("Choose a resume smaller than 5 MB.");
      const form = await request.formData();
      conversationId = z.string().uuid().parse(form.get("conversationId"));
      creditConfirmed = form.get("confirmCreditData") === "true";
      await confirmCreditProcessing(owner, await conversation(owner, conversationId), creditConfirmed, true);
      const file = form.get("file");
      if (!(file instanceof File)) throw new AppError("Choose a resume first.");
      attachmentId = (await saveLocalUpload(owner, file)).id;
    } else {
      const body = z
        .object({
          conversationId: z.string().uuid(),
          attachmentId: z.string().uuid(),
          confirmCreditData: z.boolean().optional(),
        })
        .parse(await request.json());
      conversationId = body.conversationId;
      attachmentId = body.attachmentId;
      creditConfirmed = body.confirmCreditData === true;
    }
    await confirmCreditProcessing(owner, await conversation(owner, conversationId), creditConfirmed, true);
    const usage: Usage[] = [];
    let result;
    try {
      result = await analyzeResume(owner, attachmentId, usage);
    } catch (error) {
      if (usage.length) {
        const failed: Message = {
          id: randomUUID(),
          role: "assistant",
          text:
            error instanceof AppError
              ? error.message
              : "The resume analysis could not be completed. Please retry.",
          createdAt: new Date().toISOString(),
          category: "Jobs",
          error: true,
          usage,
        };
        await updateConversation(owner, conversationId, (current) => {
          current.messages.push(failed);
        });
      }
      throw error;
    }
    const uploaded: Message = {
      id: randomUUID(),
      role: "user",
      text: "Review my resume and help me find suitable jobs.",
      createdAt: new Date().toISOString(),
      attachment: { id: result.attachment.id, name: result.attachment.name },
    };
    const reviewed: Message = {
      id: randomUUID(),
      role: "assistant",
      text: result.preview
        ? "The AI analysis is unavailable, so I’ve copied only details I can identify explicitly in your resume. Review the skills, experience and qualifications, and fill in any missing fields before searching."
        : "I’ve reviewed your resume. Check your extracted profile, add your preferred role and location, then search for matching jobs.",
      createdAt: new Date().toISOString(),
      category: "Jobs",
      preview: result.preview,
      usage,
      sentiment: {
        value: "Unknown",
        reason: "No sentiment evidence in a resume upload.",
      },
    };
    const value = await updateConversation(owner, conversationId, (current) => {
      current.profile = result.profile;
      current.profileAttachmentId = result.attachment.id;
      current.messages.push(uploaded, reviewed);
      if (current.title === "New conversation")
        current.title = "Resume & career opportunities";
    });
    return Response.json(value);
  } catch (error) {
    return apiError(error);
  }
}
