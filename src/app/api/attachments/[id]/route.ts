import {
  session,
  conversations,
  updateConversation,
  apiError,
  sameOrigin,
} from "@/lib/server/store";
import { deleteAttachment } from "@/lib/server/resume";
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await sameOrigin(request);
    const { id } = await context.params,
      owner = await session();
    await deleteAttachment(owner, id);
    for (const value of await conversations(owner)) {
      if (value.messages.some((message) => message.attachment?.id === id)) {
        await updateConversation(owner, value.id, (current) => {
          if (
            !current.messages.some((message) => message.attachment?.id === id)
          )
            return;
          if (
            !current.profileAttachmentId ||
            current.profileAttachmentId === id
          ) {
            current.profile = undefined;
            current.profileAttachmentId = undefined;
          }
          current.messages = current.messages.map((message) =>
            message.attachment?.id === id
              ? { ...message, text: "Resume removed", attachment: undefined }
              : message,
          );
        });
      }
    }
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
