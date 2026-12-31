import {
  session,
  getRun,
  conversation,
  apiError,
  AppError,
} from "@/lib/server/store";
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const owner = await session(),
      { id } = await context.params,
      run = await getRun(owner, id);
    if (!run) throw new AppError("Request not found.", 404);
    return Response.json(
      { run, conversation: await conversation(owner, run.conversationId) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
