import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { geminiConnection, usesCreditGateway } from "../src/lib/gemini-connection.ts";

// Credentials come from --env-file; never print provider error bodies or keys.
if (!process.env.GEMINI_API_KEY && !process.env.GEMINI_FDE_TALENT_HUNT_KEY) {
  console.log(JSON.stringify({ ok: false, reason: "missing_key" }));
  process.exit(1);
}
const client = new GoogleGenAI(geminiConnection(process.env));
try {
  if (process.argv.includes("--generate") || usesCreditGateway(process.env)) {
    const response = await client.models.generateContent({
      model: process.env.GEMINI_MODEL,
      contents: 'Return JSON only: {"ok":true}',
      config: {
        responseMimeType: "application/json",
        maxOutputTokens: 2000,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        httpOptions: { timeout: 30000, retryOptions: { attempts: 1 } },
      },
    });
    console.log(
      JSON.stringify({
        ok: true,
        model: response.modelVersion,
        response: response.text,
        usage: response.usageMetadata,
      }),
    );
    process.exit(0);
  }
  const pager = await client.models.list({
    config: {
      pageSize: 100,
      httpOptions: { timeout: 15000, retryOptions: { attempts: 1 } },
    },
  });
  const models = [];
  for await (const model of pager) {
    if (
      model.name &&
      (!model.supportedActions ||
        model.supportedActions.includes("generateContent"))
    )
      models.push(model.name.replace(/^models\//, ""));
    if (models.length >= 100) break;
  }
  console.log(
    JSON.stringify({
      ok: true,
      configuredModel: process.env.GEMINI_MODEL,
      models,
    }),
  );
} catch (error) {
  const status = typeof error.status === "number" ? error.status : null;
  const message = String(error.message ?? "").toLowerCase();
  const reason = message.includes("leaked")
    ? "key_flagged_as_leaked"
    : message.includes("api key not valid") ||
        message.includes("invalid api key")
      ? "invalid_key"
      : status === 504 || message.includes("deadline")
        ? "provider_timeout"
        : /key.{0,40}expired/.test(message)
          ? "expired_key"
          : status === 401
            ? "unauthenticated"
            : status === 403
              ? "permission_denied"
              : status === 429
                ? "quota_or_rate_limit"
                : "provider_request_failed";
  const safeMessage = String(error.message ?? "")
    .replaceAll(process.env.GEMINI_API_KEY || "__unused_direct_key__", "[redacted]")
    .replaceAll(process.env.GEMINI_FDE_TALENT_HUNT_KEY || "__unused_credit_key__", "[redacted]")
    .replace(/AQ\.[A-Za-z0-9_-]+/g, "[redacted]")
    .slice(0, 1100);
  console.log(
    JSON.stringify({ ok: false, status, reason, detail: safeMessage }),
  );
  process.exitCode = 1;
}
