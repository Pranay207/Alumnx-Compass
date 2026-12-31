import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { writeFile } from "node:fs/promises";

async function main() {
  const endpoint = process.env.ALUMNX_MCP_URL;
  const client = new Client({ name: "alumnx-compass-check", version: "0.1.0" });
  try {
    if (!endpoint) throw new Error("MissingConfiguration");
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint)), {
      timeout: 15000,
    });
    const result = await client.listTools({}, { timeout: 10000 });
    const tools = result.tools
      .filter((tool) =>
        ["search_jobs_by_keyword", "search_jobs_by_resume"].includes(tool.name),
      )
      .map((tool) => ({
        name: tool.name,
        description: tool.description?.slice(0, 1000),
        inputSchema: tool.inputSchema,
        outputSchema: tool.outputSchema,
      }));
    const report = {
      connected: true,
      requiredSearchToolsAvailable: tools.length === 2,
      tools,
    };
    if (process.argv.includes("--sample")) {
      const resumeMode = process.argv.includes("--resume");
      const sample = await client.callTool(
        {
          name: resumeMode ? "search_jobs_by_resume" : "search_jobs_by_keyword",
          arguments: resumeMode ? { resumeText: "SYNTHETIC TEST PROFILE\nSkills: TypeScript, React, Next.js, Python, SQL, PostgreSQL, Docker.\nTotal experience: 3 years\nQualification: Bachelor of Technology in Computer Science.\nTarget role: AI Engineer", topN: 5 } : { keyword: "React", topN: 3 },
        },
        undefined,
        { timeout: 20000 },
      );
      function shape(value: unknown, depth = 0): unknown {
        if (depth > 7) return typeof value;
        if (typeof value === "string") {
          try {
            return shape(JSON.parse(value), depth + 1);
          } catch {
            return `string(${value.length})`;
          }
        }
        if (Array.isArray(value))
          return {
            length: value.length,
            first: value.length ? shape(value[0], depth + 1) : null,
          };
        if (value && typeof value === "object")
          return Object.fromEntries(
            Object.entries(value).map(([key, child]) => [
              key,
              shape(child, depth + 1),
            ]),
          );
        return typeof value;
      }
      Object.assign(report, {
        sampleError: Boolean(sample.isError),
        sampleShape: shape(sample),
        sampleText: (sample.content as { text?: string }[])
          .map((block) => block.text ?? "")
          .join("\n")
          .replaceAll(endpoint!, "[private MCP URL]")
          .replace(/alx-[a-f0-9]{32}/gi, "[private MCP identifier]")
          .slice(0, 10000),
      });
    }
    console.log(JSON.stringify(report, null, 2));
    if (process.env.COMPASS_JOBS_SCHEMA_REPORT)
      await writeFile(
        process.env.COMPASS_JOBS_SCHEMA_REPORT,
        JSON.stringify(report, null, 2),
      );
  } catch (error) {
    console.log(
      JSON.stringify({
        connected: false,
        errorType: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    process.exitCode = 1;
  } finally {
    await client.close().catch(() => {});
  }
}
void main();
