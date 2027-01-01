import { spawn } from "node:child_process";

// Browser regression tests use an isolated, credential-free local process.
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3001",
  ],
  {
    windowsHide: true,
    stdio: "inherit",
    env: {
      ...process.env,
      GEMINI_API_KEY: "",
      GEMINI_FDE_TALENT_HUNT_KEY: "",
      GEMINI_BASE_URL: "",
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
      ALUMNX_MCP_URL: "",
      COMPASS_LOCAL_MODE: "true",
      COMPASS_TEST_INSTANCE: "true",
    },
  },
);
process.on("SIGTERM", () => child.kill("SIGTERM"));
process.on("SIGINT", () => child.kill("SIGINT"));
child.on("exit", (code) => process.exit(code ?? 0));
