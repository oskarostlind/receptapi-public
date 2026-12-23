// Skickar sitecms.config.json till sitecms före varje build, så att panelen
// visar rätt sidor och fält. Kundens innehåll skrivs aldrig över.
//
//   node scripts/sitecms-sync.mjs           (körs automatiskt av "pnpm build")
//   node scripts/sitecms-sync.mjs --strict  (faila om något går fel)
//
// Utan nyckel (CMS_API_KEY eller sitecms_api) hoppas steget över. Fel stoppar inte bygget (sajten
// faller tillbaka på default-texterna) om inte --strict anges.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const strict = process.argv.includes("--strict");

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) {
    try {
      process.loadEnvFile(file);
    } catch {}
  }
}

function stop(message) {
  console[strict ? "error" : "warn"](`${strict ? "✖" : "⚠"} sitecms-sync: ${message}`);
  process.exit(strict ? 1 : 0);
}

const apiUrl = (process.env.CMS_API_URL ?? "https://sitecms.se").replace(/\/+$/, "");
const site = process.env.CMS_SITE ?? "receptapi";
const apiKey = process.env.CMS_API_KEY ?? process.env.sitecms_api;
if (!apiKey) stop("CMS_API_KEY/sitecms_api saknas – hoppar över synken.");

const config = JSON.parse(readFileSync(resolve(process.cwd(), "sitecms.config.json"), "utf8"));
const url = `${apiUrl}/api/v1/sites/${encodeURIComponent(site)}/schema`;

let res;
let data;
try {
  res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": apiKey },
    body: JSON.stringify(config),
    signal: AbortSignal.timeout(30_000),
  });
  data = await res.json().catch(() => null);
} catch (err) {
  stop(`kunde inte nå ${url}: ${err instanceof Error ? err.message : err}`);
}

if (!res.ok || !data?.ok) {
  const issues = (data?.issues ?? []).map((i) => `\n  - ${typeof i === "string" ? i : JSON.stringify(i)}`).join("");
  stop(`HTTP ${res.status}: ${data?.error ?? "okänt fel"}${issues}`);
}

console.log(`✔ sitecms-sync: ${config.pages.length} sidor synkade till ${site}`);
console.log(`  skapade: ${data.created.pages} sidor, ${data.created.blocks} fält`);
console.log(`  uppdaterade: ${data.updated.pages} sidor, ${data.updated.blocks} fält`);
if (data.orphans?.length) {
  console.log(`  finns bara i sitecms (${data.orphans.length}): ${data.orphans.map((o) => `${o.pageSlug}/${o.key}`).join(", ")}`);
}
