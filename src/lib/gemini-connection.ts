export const TALENT_HUNT_GEMINI_URL = "https://fde-talent-hunt-geminikeys.onrender.com";
type Environment = Record<string, string | undefined>;

// The caller supplies server environment values. This module never reads or
// publishes credentials by itself, and does not fall back after a failed call.
export function geminiConnection(env: Environment) {
  const creditKey = env.GEMINI_FDE_TALENT_HUNT_KEY?.trim();
  if (creditKey) {
    const endpoint = new URL(env.GEMINI_BASE_URL?.trim() || TALENT_HUNT_GEMINI_URL);
    if (endpoint.origin !== TALENT_HUNT_GEMINI_URL || endpoint.pathname !== "/" ||
      endpoint.search || endpoint.hash || endpoint.username || endpoint.password)
      throw new Error("Use the official Alumnx Talent Hunt Gemini base URL.");
    return { apiKey: creditKey, httpOptions: { baseUrl: TALENT_HUNT_GEMINI_URL } };
  }
  if (env.GEMINI_BASE_URL?.trim())
    throw new Error("The Talent Hunt base URL requires GEMINI_FDE_TALENT_HUNT_KEY.");
  if (!env.GEMINI_API_KEY?.trim()) throw new Error("Gemini credentials are not configured.");
  return { apiKey: env.GEMINI_API_KEY.trim() };
}

export function usesCreditGateway(env: Environment) {
  return Boolean(env.GEMINI_FDE_TALENT_HUNT_KEY?.trim());
}
