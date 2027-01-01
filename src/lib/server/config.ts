import "server-only";
import { publishedRate } from "../pricing";
import { geminiConnection, usesCreditGateway } from "../gemini-connection";
const offlineTests = () => process.env.COMPASS_TEST_INSTANCE === "true";
export const cloudConfigured = () =>
  !offlineTests() &&
  Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
export const aiConfigured = () => {
  if (offlineTests() || !process.env.GEMINI_MODEL) return false;
  try { return Boolean(geminiConnection(process.env).apiKey); }
  catch { return false; }
};
export const creditGatewayEnabled = () => !offlineTests() && usesCreditGateway(process.env);
export const jobsConfigured = () =>
  !offlineTests() && Boolean(process.env.ALUMNX_MCP_URL);
export function priceRate() {
  const names = [
    "GEMINI_INPUT_USD_PER_MILLION",
    "GEMINI_OUTPUT_USD_PER_MILLION",
    "GEMINI_CACHED_INPUT_USD_PER_MILLION",
  ];
  const values = names.map((name) => process.env[name]);
  if (values.every((value) => !value?.trim()))
    return publishedRate(process.env.GEMINI_MODEL ?? "");
  if (
    values.some(
      (value) =>
        !value?.trim() || !Number.isFinite(Number(value)) || Number(value) < 0,
    ) ||
    !process.env.GEMINI_PRICE_DATE
  )
    return null;
  return {
    input: Number(values[0]),
    output: Number(values[1]),
    cached: Number(values[2]),
    date: process.env.GEMINI_PRICE_DATE,
  };
}
