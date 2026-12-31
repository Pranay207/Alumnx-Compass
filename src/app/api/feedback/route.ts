import { z } from "zod";
import {
  session,
  updateConversation,
  apiError,
  sameOrigin,
  AppError,
} from "@/lib/server/store";
export async function POST(request: Request) {
  try {
    await sameOrigin(request);
    const body = z
      .object({
        conversationId: z.string().uuid(),
        messageId: z.string().uuid(),
        rating: z.enum(["Happy", "Neutral", "Not happy"]),
      })
      .parse(await request.json());
    const owner = await session();
    const value = await updateConversation(
      owner,
      body.conversationId,
      (current) => {
        const message = current.messages.find(
          (m) => m.id === body.messageId && m.role === "assistant",
        );
        if (!message) throw new AppError("Response not found.", 404);
        message.feedback = body.rating;
      },
    );
    return Response.json(value);
  } catch (error) {
    return apiError(error);
  }
}
