import { expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
vi.mock("server-only", () => ({}));
vi.mock("../src/lib/server/store", () => ({
  AppError: class extends Error {
    constructor(
      message: string,
      public status = 400,
    ) {
      super(message);
    }
  },
}));
import { extractText, validateFile } from "../src/lib/server/resume";
it("reads explicit skills, experience and qualifications from PDF and DOCX", async () => {
  for (const format of ["pdf", "docx"]) {
    const bytes = await readFile(
      path.join(
        process.cwd(),
        "tests",
        "fixtures",
        `synthetic-resume.${format}`,
      ),
    );
    const text = await extractText(bytes, format);
    expect(text).toContain("TypeScript");
    expect(text).toMatch(/3 years/i);
    expect(text).toContain("Computer Science");
  }
});
it("rejects malformed documents with useful errors", async () => {
  await expect(extractText(Buffer.from("%PDF-invalid"), "pdf")).rejects.toThrow(
    "could not be read",
  );
  await expect(extractText(Buffer.from("P"), "docx")).rejects.toThrow(
    "not a valid DOCX",
  );
  await expect(extractText(Buffer.from("PKnot-a-zip"), "docx")).rejects.toThrow(
    "could not be read",
  );
});
it("rejects unsupported extensions and excessive upload sizes", () => {
  expect(() => validateFile("resume.exe", 200)).toThrow("PDF or DOCX");
  expect(() => validateFile("resume.pdf", 6 * 1024 * 1024)).toThrow(
    "smaller than 5 MB",
  );
});
