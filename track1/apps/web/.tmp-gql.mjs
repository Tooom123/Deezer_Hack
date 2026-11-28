// Envoie une requête GraphQL par le relais Deezy avec la session du profil connecté.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const [, , PROFILE, QFILE, VARS] = process.argv;
const ctx = await chromium.launchPersistentContext(PROFILE, { headless: true, executablePath: process.env.PW_CHROMIUM });
const page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto("http://localhost:3000/deezy");
const out = await page.evaluate(async ({ query, variables }) => {
  const s = await (await fetch("/api/deezer/session")).json();
  const r = await fetch("/api/deezer/pipe", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": s.csrf }, body: JSON.stringify({ query, variables }) });
  return { status: r.status, body: await r.text() };
}, { query: readFileSync(QFILE, "utf8"), variables: VARS ? JSON.parse(VARS) : {} });
console.log(out.status, out.body);
await ctx.close();
