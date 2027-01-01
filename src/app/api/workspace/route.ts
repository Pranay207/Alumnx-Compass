import { session, conversations, apiError } from "@/lib/server/store";
import { aiConfigured, jobsConfigured, priceRate, creditGatewayEnabled } from "@/lib/server/config";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const owner = await session();
    return Response.json(
      {
        conversations: await conversations(owner),
        status: {
          storage: owner.db ? "supabase" : "local",
          ai: aiConfigured(),
          jobs: jobsConfigured(),
          pricing: Boolean(priceRate()),
          creditGateway: creditGatewayEnabled(),
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
