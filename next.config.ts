import type { NextConfig } from "next";
const config: NextConfig = {
  distDir:
    process.env.COMPASS_TEST_INSTANCE === "true" ? ".next-test" : ".next",
  serverExternalPackages: [
    "pdfjs-dist",
    "mammoth",
    "@modelcontextprotocol/sdk",
  ],
  outputFileTracingIncludes: {
    "/api/chat": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
    "/api/resume": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};
export default config;
