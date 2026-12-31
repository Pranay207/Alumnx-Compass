import { z } from "zod";
import {
  session,
  updateConversation,
  apiError,
  sameOrigin,
} from "@/lib/server/store";
import { profileSchema } from "@/lib/profile";
export async function POST(request: Request) {
  try {
    await sameOrigin(request);
    const body = z
      .object({ conversationId: z.string().uuid(), profile: profileSchema })
      .parse(await request.json());
    const owner = await session();
    const value = await updateConversation(
      owner,
      body.conversationId,
      (current) => {
        current.profile = body.profile;
      },
    );
    return Response.json(value);
  } catch (error) {
    return apiError(error);
  }
}
