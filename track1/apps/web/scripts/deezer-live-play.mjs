// Test réel : lecture SDK Deezer sur la Scène (profil déjà connecté).
// Usage : node apps/web/scripts/deezer-live-play.mjs <dossier captures> <même dossier profil que le login>
import { chromium } from "playwright";
const [, , OUT, PROFILE] = process.argv;
const BASE = "http://localhost:3000";
const ctx = await chromium.launchPersistentContext(PROFILE, {
  headless: true, executablePath: process.env.PW_CHROMIUM || undefined,
  viewport: { width: 1440, height: 900 }, locale: "fr-FR", args: ["--autoplay-policy=no-user-gesture-required"],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
const logs = [];
page.on("console", (m) => { if (["error"].includes(m.type())) logs.push(m.text().slice(0, 160)); });
page.on("pageerror", (e) => logs.push("pageerror: " + String(e).slice(0, 200)));
const sess = await (await page.request.get(`${BASE}/api/deezer/session`)).json();
console.log("session Deezer:", sess.authenticated);
const { code } = await (await page.request.post(`${BASE}/api/parties`, { data: { host_name: "Test" } })).json();
await page.goto(`${BASE}/stage/${code}?rendu=2d`);
await page.waitForTimeout(5000);
const state = () => page.evaluate(() => {
  const p = window.__deezyPlayer;
  if (!p) return { player: "absent" };
  let pos = null, st = null, dur = null;
  try { pos = p.api?.getCurrentPosition(); dur = p.api?.getDuration(); st = p.api?.getPlaybackState()?.playerState ?? null; } catch (e) { st = "err:" + e; }
  return { kind: p.kind ?? "preview", ready: p.ready, currentId: p.currentId ?? null, pos, dur, state: String(st), fade: p.fade, lastError: p.lastError };
});
console.log("avant déblocage:", JSON.stringify(await state()));
await page.mouse.click(700, 450);
await page.waitForTimeout(6000);
console.log("après déblocage:", JSON.stringify(await state()));
// invités simulés pour démarrer la musique (commande console par WebSocket)
const sent = await page.evaluate((code) => new Promise((resolve) => {
  const ws = new WebSocket(`ws://localhost:8000/ws/${code}?role=console`);
  ws.onopen = () => {
    ws.send(JSON.stringify({ v: 1, type: "console.command", ts: Date.now(), data: { cmd: "scenario.run", args: { name: "refrain_synchro" } } }));
    setTimeout(() => resolve("envoyé"), 500);
  };
  ws.onerror = () => resolve("erreur ws");
}), code);
console.log("scénario:", sent);
for (let i = 0; i < 22; i++) {
  await page.waitForTimeout(5000);
  console.log(`t+${(i + 1) * 5}s`, JSON.stringify(await state()));
}
await page.screenshot({ path: `${OUT}/play-scene.png` });
console.log("erreurs:", [...new Set(logs)].slice(-10).join(" | ") || "aucune");
await ctx.close();
