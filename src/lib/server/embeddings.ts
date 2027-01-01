import "server-only";
import { randomUUID } from "node:crypto";
import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
  EMBEDDING_TOKEN_LIMIT,
  normalizeEmbedding,
} from "../knowledge-index";
import { publishedRate } from "../pricing";
import { calculateCost } from "../domain";
import type { Usage } from "../types";
import { assertGeminiRequestSize, geminiClient } from "./gemini-client";
import { usesCreditGateway } from "../gemini-connection";

export async function embedTexts(
  texts: string[],
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY",
  usage: Usage[] = [],
) {
  if (
    !texts.length ||
    texts.length > 100 ||
    texts.some((text) => !text.trim())
  )
    throw new Error("EmbeddingInputUnavailable");
  if (
    process.env.GEMINI_EMBEDDING_MODEL &&
    process.env.GEMINI_EMBEDDING_MODEL !== EMBEDDING_MODEL
  )
    throw new Error("EmbeddingModelMismatch");
  assertGeminiRequestSize({ contents: texts, taskType });
  const ai = geminiClient();
  const started = Date.now();
  const tokenCounts: (number | null)[] = [];
  // Count the exact input with the embedding model; character counts are not token counts.
  for (let offset = 0; !usesCreditGateway(process.env) && offset < texts.length; offset += 4) {
    const counts = await Promise.all(
      texts.slice(offset, offset + 4).map(async (text) => {
        const result = await ai.models.countTokens({
          model: EMBEDDING_MODEL,
          contents: text,
          config: {
            httpOptions: { timeout: 8000, retryOptions: { attempts: 1 } },
          },
        });
        if (
          !Number.isInteger(result.totalTokens) ||
          result.totalTokens! <= 0 ||
          result.totalTokens! > EMBEDDING_TOKEN_LIMIT
        )
          throw new Error("EmbeddingTokenLimit");
        return result.totalTokens!;
      }),
    );
    tokenCounts.push(...counts);
  }
  // The credit gateway supports embeddings but not countTokens. Unknown input
  // counts stay null instead of being estimated from characters or dimensions.
  if (!tokenCounts.length) tokenCounts.push(...texts.map(() => null));
  const row: Usage = {
    id: randomUUID(),
    stage:
      taskType === "RETRIEVAL_QUERY" ? "Query embedding" : "Document indexing",
    model: EMBEDDING_MODEL,
    input: tokenCounts.every((count) => count !== null)
      ? tokenCounts.reduce<number>((sum, count) => sum + count!, 0) : null,
    output: 0,
    cached: 0,
    thinking: 0,
    ...(tokenCounts.every((count) => count !== null) ? { inputSource: "countTokens" as const } : {}),
    cost: null,
    duration: 0,
    status: "error",
    rate: publishedRate(EMBEDDING_MODEL),
  };
  try {
    const result = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: texts,
      config: {
        taskType,
        outputDimensionality: EMBEDDING_DIMENSIONS,
        httpOptions: {
          timeout: taskType === "RETRIEVAL_QUERY" ? 12000 : 30000,
          retryOptions: { attempts: 1 },
        },
      },
    });
    if (
      result.embeddings?.length !== texts.length ||
      result.embeddings.some((embedding) => embedding.statistics?.truncated) ||
      result.truncated
    )
      throw new Error("IncompleteEmbeddingResponse");
    const vectors = result.embeddings.map((embedding) =>
      normalizeEmbedding(embedding.values),
    );
    const reported = result.usageMetadata?.promptTokenCount;
    result.embeddings.forEach((embedding, index) => {
      const count = embedding.statistics?.tokenCount;
      if (Number.isInteger(count) && count! > 0) tokenCounts[index] = count!;
    });
    if (reported !== undefined) {
      row.input = reported;
      row.inputSource = "provider";
    } else if (usesCreditGateway(process.env) && tokenCounts.every((count) => count !== null)) {
      row.input = tokenCounts.reduce<number>((sum, count) => sum + count!, 0);
      row.inputSource = "provider";
    }
    row.cost = calculateCost(row.input, 0, 0, 0, row.rate);
    row.status = "success";
    return { vectors, tokenCounts };
  } finally {
    // Failed issued requests keep unknown cost. Preflight-only failures are not billed as embeddings.
    row.duration = Date.now() - started;
    usage.push(row);
  }
}
