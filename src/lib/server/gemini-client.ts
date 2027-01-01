import "server-only";
import { GoogleGenAI } from "@google/genai";
import { geminiConnection, usesCreditGateway } from "../gemini-connection";
import { AppError } from "./store";

export function assertGeminiRequestSize(payload: unknown) {
  // Leave room for the SDK's request envelope inside the gateway's 200 KB cap.
  if (usesCreditGateway(process.env) && Buffer.byteLength(JSON.stringify(payload), "utf8") > 190000)
    throw new AppError(
      "This conversation is too long for the competition AI service. Start a new chat or use a shorter document.",
      413,
      "input_too_large",
    );
}

export function geminiClient() {
  return new GoogleGenAI(geminiConnection(process.env));
}
