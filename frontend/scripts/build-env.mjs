import { writeFileSync } from "node:fs";

const apiBase = (process.env.API_BASE_URL || "").trim().replace(/\/+$/, "");
const mode = (process.env.APP_MODE || "live").trim() === "mock" ? "mock" : "live";

if (apiBase) {
  const content = `// Auto-generated at Vercel build time from API_BASE_URL\nwindow.__CHIA_CONFIG__ = ${JSON.stringify({ apiBase, mode }, null, 2)};\n`;
  writeFileSync(new URL("../env.js", import.meta.url), content, "utf8");
  console.log(`[build-env] Configured frontend Live API -> ${apiBase} (mode=${mode})`);
} else {
  console.log("[build-env] API_BASE_URL not set; keeping existing env.js");
}

