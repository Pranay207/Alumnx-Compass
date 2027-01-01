import { execFileSync } from "node:child_process";
import { readFile, readdir, stat } from "node:fs/promises";
import { parseEnv } from "node:util";
import path from "node:path";

const root = process.cwd();
const env = parseEnv(
  await readFile(path.join(root, ".env.local"), "utf8").catch(() => ""),
);
const privateValues = [
  "GEMINI_API_KEY",
  "GEMINI_FDE_TALENT_HUNT_KEY",
  "ALUMNX_MCP_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "CRON_SECRET",
  "VERCEL_OIDC_TOKEN",
]
  .map((name) => env[name])
  .filter((value) => value?.length > 8);
const source = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  { encoding: "utf8", windowsHide: true },
)
  .split("\0")
  .filter(Boolean);
async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(
    () => [],
  );
  return (
    await Promise.all(
      entries.map((entry) =>
        entry.isDirectory()
          ? files(path.join(directory, entry.name))
          : path.join(directory, entry.name),
      ),
    )
  ).flat();
}
const browser = await files(path.join(root, ".next", "static"));
const leaks = [];
for (const [group, targets] of [
  ["repository", source.map((file) => path.join(root, file))],
  ["browserBundle", browser],
]) {
  for (const target of targets) {
    if ((await stat(target)).size > 20 * 1024 * 1024) continue;
    const content = await readFile(target, "utf8");
    if (
      privateValues.some((value) => content.includes(value)) ||
      /https:\/\/api\.alumnx\.com\/mcp\/alx-[a-f0-9]{32}/i.test(content)
    )
      leaks.push({ group, file: path.relative(root, target) });
  }
}
const ignored = execFileSync(
  "git",
  ["check-ignore", ".env.local", ".compass", "supabase/knowledge-index.sql"],
  { encoding: "utf8", windowsHide: true },
)
  .trim()
  .split(/\r?\n/);
const report = {
  checkedAt: new Date().toISOString(),
  passed: !leaks.length && ignored.length === 3,
  sourceFilesChecked: source.length,
  browserFilesChecked: browser.length,
  privateConfigurationIgnored: ignored.length === 3,
  leaks,
};
if (
  execFileSync("git", ["ls-files", "--cached", "data/alumnx-knowledge.txt"], {
    encoding: "utf8",
    windowsHide: true,
  }).trim()
) {
  const blob = execFileSync("git", ["show", ":data/alumnx-knowledge.txt"], {
    windowsHide: true,
  });
  report.sourceBytesPreservedInGit = blob.equals(
    await readFile(path.join(root, "data/alumnx-knowledge.txt")),
  );
  report.passed &&= report.sourceBytesPreservedInGit;
}
console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exitCode = 1;
