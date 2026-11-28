// Test réel : connexion Deezer de la Scène (identifiants lus dans track1/.env, jamais affichés).
// Usage : node apps/web/scripts/deezer-live-login.mjs track1/.env <dossier captures> <dossier profil>
// (make dev lancé, DEEZER_EMAIL / DEEZER_PASSWORD du compte Premium d équipe dans track1/.env)
import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const [, , ENV, OUT, PROFILE] = process.argv;
const env = Object.fromEntries(
  readFileSync(ENV, "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const BASE = "http://localhost:3000";
const ctx = await chromium.launchPersistentContext(PROFILE, {
  headless: true, executablePath: process.env.PW_CHROMIUM || undefined, viewport: { width: 1440, height: 900 }, locale: "fr-FR",
  args: ["--autoplay-policy=no-user-gesture-required"],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
const logs = [];
page.on("console", (m) => { if (["error", "warning"].includes(m.type())) logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`); });
let n = 0;
const shot = async (name) => { n++; await page.screenshot({ path: `${OUT}/${String(n).padStart(2, "0")}-${name}.png` }); console.log(`📸 ${n}-${name} · ${new URL(page.url()).host}${new URL(page.url()).pathname}`); };

const res = await page.request.post(`${BASE}/api/parties`, { data: { host_name: "Test" } });
const { code } = await res.json();
console.log("soirée", code);
await page.goto(`${BASE}/stage/${code}?rendu=2d`);
await page.waitForTimeout(4000);
await shot("scene");
const connect = page.getByRole("button", { name: /Connecter Deezer/ });
if (!(await connect.isVisible().catch(() => false))) { console.log("bouton Connecter Deezer absent"); await ctx.close(); process.exit(0); }
await connect.click();
await page.waitForLoadState("domcontentloaded");
await page.waitForTimeout(4000);
await shot("oauth");
console.log("champs:", JSON.stringify(await page.$$eval("input, button", (els) => els.filter((e) => e.offsetParent !== null).map((e) => `${e.tagName}:${e.getAttribute("type") ?? ""}:${e.getAttribute("name") ?? e.id ?? ""}:${(e.innerText || e.getAttribute("placeholder") || e.getAttribute("aria-label") || "").slice(0, 30)}`))));
// Remplissage si un formulaire email / mot de passe est visible
const email = page.locator('input[type="email"], input[name*="mail" i], input[autocomplete="username"]').first();
if (await email.isVisible().catch(() => false)) {
  await email.fill(env.DEEZER_EMAIL);
  const pwd = page.locator('input[type="password"]').first();
  if (!(await pwd.isVisible().catch(() => false))) {
    await page.getByRole("button", { name: /continuer|suivant|continue|next/i }).first().click().catch(() => {});
    await page.waitForTimeout(3000);
  }
  await pwd.fill(env.DEEZER_PASSWORD);
  await shot("formulaire-rempli");
  await page.getByRole("button", { name: /Refuser/ }).click().catch(() => {});
  await page.locator('button[type="submit"]').first().click();
  // Vérification anti-robot à compte à rebours : on attend qu'elle se termine (90 s max)
  for (let i = 0; i < 45; i++) {
    await page.waitForTimeout(2000);
    if (new URL(page.url()).host === "localhost:3000") break;
    if (i % 10 === 4) await shot("attente-" + i);
  }
  await shot("apres-envoi");
}
// Écran de consentement éventuel
const allow = page.getByRole("button", { name: /autoriser|accepter|allow|accept|continuer/i }).first();
if (new URL(page.url()).host !== "localhost:3000" && (await allow.isVisible().catch(() => false))) {
  await allow.click(); await page.waitForTimeout(5000); await shot("apres-consentement");
}
console.log("url finale:", new URL(page.url()).host + new URL(page.url()).pathname + (new URL(page.url()).search.includes("deezer=connected") ? " (connected)" : ""));
const s = await page.request.get(`${BASE}/api/deezer/session`);
console.log("session:", JSON.stringify({ authenticated: (await s.json()).authenticated }));
console.log("console:", logs.slice(-8).join(" | ") || "rien");
await ctx.close();
