import "server-only";
import { GoogleGenAI } from "@google/genai";
import { geminiConnection } from "../gemini-connection";

export function geminiClient() {
  return new GoogleGenAI(geminiConnection(process.env));
}
