import { z } from "zod";
import { session, apiError, sameOrigin } from "@/lib/server/store";
import { signUpload } from "@/lib/server/resume";
export async function POST(request: Request) {
  try {
    await sameOrigin(request);
    const body = z
      .object({ name: z.string().max(180), size: z.number().positive() })
      .parse(await request.json());
    return Response.json(
      await signUpload(await session(), body.name, body.size),
    );
  } catch (error) {
    return apiError(error);
  }
}
