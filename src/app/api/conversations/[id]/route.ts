import { z } from "zod";
import { apiError, assertConversationIdle, conversation, conversations, deleteConversationRecord, sameOrigin, session } from "@/lib/server/store";
import { deleteAttachment } from "@/lib/server/resume";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await sameOrigin(request);
    const id = z.string().uuid().parse((await context.params).id);
    const owner = await session();
    const target = await conversation(owner, id);
    await assertConversationIdle(owner, id);
    const others = (await conversations(owner)).filter(value => value.id !== id);
    const attachments = new Set([
      ...target.messages.flatMap(message => message.attachment ? [message.attachment.id] : []),
      ...(target.profileAttachmentId ? [target.profileAttachmentId] : []),
    ]);
    for (const attachmentId of attachments) {
      const retained = others.some(value => value.profileAttachmentId === attachmentId || value.messages.some(message => message.attachment?.id === attachmentId));
      if (!retained) await deleteAttachment(owner, attachmentId);
    }
    await deleteConversationRecord(owner, id);
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
