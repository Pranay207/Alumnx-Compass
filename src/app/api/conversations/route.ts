import { randomUUID } from "node:crypto";
import {
  session,
  saveConversation,
  apiError,
  sameOrigin,
} from "@/lib/server/store";
import type { Conversation } from "@/lib/types";
export async function POST(request: Request) {
  try {
    await sameOrigin(request);
    const owner = await session(),
      now = new Date().toISOString();
    const value: Conversation = {
      id: randomUUID(),
      title: "New conversation",
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    await saveConversation(owner, value);
    return Response.json(value);
  } catch (error) {
    return apiError(error);
  }
}
