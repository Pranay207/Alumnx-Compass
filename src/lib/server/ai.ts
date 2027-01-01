import "server-only";
import { ThinkingLevel } from "@google/genai";
import { randomUUID } from "node:crypto";
import type { Usage } from "../types";
import { calculateCost } from "../domain";
import { priceRate } from "./config";
import { AppError } from "./store";
import { assertGeminiRequestSize, geminiClient } from "./gemini-client";

class TemporaryModelError extends AppError {}

export async function generate<T>(
  stage: string,
  system: string,
  input: string,
  usage: Usage[],
  deadline?: number,
): Promise<T> {
  assertGeminiRequestSize({ systemInstruction: system, contents: input });
  const budget =
    stage === "Conversation memory"
      ? 18000
      : stage === "Sentiment evaluation"
        ? 15000
        : stage === "Resume extraction"
          ? 30000
          : 35000;
  const endsAt = Math.min(Date.now() + budget, deadline ?? Infinity);
  function attempt() {
    const timeout = endsAt - Date.now();
    if (timeout < 500)
      throw new AppError(
        "This reply reached its time limit. Your conversation is saved; please retry.",
        504,
        "model_unavailable",
      );
    return generateAttempt<T>(stage, system, input, usage, timeout);
  }
  try {
    return await attempt();
  } catch (error) {
    if (!(error instanceof TemporaryModelError) || endsAt - Date.now() < 1000)
      throw error;
    await new Promise((resolve) => setTimeout(resolve, 250));
    return attempt();
  }
}

async function generateAttempt<T>(
  stage: string,
  system: string,
  input: string,
  usage: Usage[],
  timeout: number,
): Promise<T> {
  const model = process.env.GEMINI_MODEL!;
  const ai = geminiClient();
  const started = Date.now();
  let finishReason: string | undefined;
  const row: Usage = {
    id: randomUUID(),
    stage,
    model,
    input: null,
    output: null,
    cached: 0,
    thinking: 0,
    cost: null,
    duration: 0,
    status: "error",
    rate: priceRate(),
  };
  try {
    const response = await ai.models.generateContent({
      model,
      contents: input,
      config: {
        systemInstruction: system,
        responseMimeType: "application/json",
        temperature: 0.2,
        maxOutputTokens:
          stage === "Sentiment evaluation" || stage === "Conversation memory"
            ? 768
            : 3500,
        ...(model.startsWith("gemini-3")
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        httpOptions: { timeout, retryOptions: { attempts: 1 } },
      },
    });
    const meta = response.usageMetadata;
    finishReason = response.candidates?.[0]?.finishReason;
    row.model = response.modelVersion ?? model;
    row.input = meta?.promptTokenCount ?? null;
    row.output = meta?.candidatesTokenCount ?? null;
    row.cached = meta?.cachedContentTokenCount ?? 0;
    row.thinking = meta?.thoughtsTokenCount ?? 0;
    row.cost = calculateCost(
      row.input,
      row.output,
      row.cached,
      row.thinking,
      row.rate,
    );
    if (!response.text) throw new Error("EmptyProviderResponse");
    const result = JSON.parse(response.text) as T;
    row.status = "success";
    return result;
  } catch (error) {
    const status = (error as { status?: number }).status;
    console.warn("Compass model call failed", {
      stage,
      model,
      status: typeof status === "number" ? status : null,
      errorType: error instanceof Error ? error.name : "UnknownError",
      finishReason,
      inputTokens: row.input,
      outputTokens: row.output,
    });
    if (typeof status === "number" && [500, 502, 503, 504].includes(status))
      throw new TemporaryModelError(
        "Gemini is temporarily unavailable. Your conversation is saved; please retry.",
        502,
        "model_unavailable",
      );
    if (
      status === 504 ||
      (error instanceof Error &&
        /timeout|deadline|abort/i.test(error.name + " " + error.message))
    ) {
      throw new AppError(
        "Gemini took too long to respond. Your conversation is saved; please try again.",
        504,
        "model_unavailable",
      );
    }
    if (status === 429)
      throw new AppError(
        "Gemini’s quota or rate limit was reached. Wait a moment and try again, or check the project quota.",
        429,
        "model_unavailable",
      );
    if (status === 401 || status === 403)
      throw new AppError(
        "Gemini could not authorize this request. Check the API key and project permissions.",
        502,
        "model_unavailable",
      );
    if (error instanceof SyntaxError)
      throw new AppError(
        "The model returned an incomplete response. Your conversation is saved; please retry.",
        502,
        "model_unavailable",
      );
    throw new AppError(
      "Gemini could not complete this step. Check the model, API key and quota, then try again.",
      502,
      "model_unavailable",
    );
  } finally {
    row.duration = Date.now() - started;
    usage.push(row);
  }
}
