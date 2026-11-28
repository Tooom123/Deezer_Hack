// Test réel (réussi / échoué) de la lecture Deezer sur la Scène, avec le compte Premium.
// Prérequis : make dev, puis une fois deezer-live-login.mjs (le profil garde la connexion).
// Usage : PW_CHROMIUM=<chrome> node apps/web/scripts/deezer-live-check.mjs <dossier profil>
// Vérifie : lecture d'un titre complet, ducking pendant que le DJ parle, enchaînement sur un
// 2e titre après « titre suivant ». Code de sortie 1 si un critère échoue.
import { chromium } from "playwright";

const [, , PROFILE] = process.argv;
const BASE = "http://localhost:3000";
const ctx = await chromium.launchPersistentContext(PROFILE, {
  headless: true,
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: ["--autoplay-policy=no-user-gesture-required"],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "✅" : "❌"} ${name}${detail ? ` · ${detail}` : ""}`);
};
const state = () =>
  page.evaluate(() => {
    const p = window.__deezyPlayer;
    try {
      return {
        kind: p?.kind ?? "preview",
        id: p?.currentId ?? null,
        pos: p?.api?.getCurrentPosition() ?? null,
        dur: p?.api?.getDuration() ?? null,
        vol: p?.api?.getVolume() ?? null,
        state: String(p?.api?.getPlaybackState()?.playerState ?? ""),
      };
    } catch {
      return { kind: "?", id: null, pos: null, dur: null, vol: null, state: "" };
    }
  });
const consoleCmd = (code, cmd, args = {}) =>
  page.evaluate(
    ({ code, cmd, args }) =>
      new Promise((ok) => {
        const ws = new WebSocket(`ws://localhost:8000/ws/${code}?role=console`);
        ws.onopen = () => {
          ws.send(JSON.stringify({ v: 1, type: "console.command", ts: Date.now(), data: { cmd, args } }));
          setTimeout(() => {
            ws.close();
            ok(true);
          }, 400);
        };
        ws.onerror = () => ok(false);
      }),
    { code, cmd, args },
  );

const session = await (await page.request.get(`${BASE}/api/deezer/session`)).json();
check("session Deezer connectée", session.authenticated === true);
const { code } = await (await page.request.post(`${BASE}/api/parties`, { data: {} })).json();
await page.goto(`${BASE}/stage/${code}?rendu=2d`);
await page.waitForTimeout(4000);
await page.mouse.click(700, 450);
await page.waitForTimeout(5000);
let s = await state();
check("lecteur SDK initialisé", s.kind === "sdk" && s.state !== "", s.state);

// Écoute des répliques du DJ : on mesure le volume pendant qu'il parle
await page.evaluate((code) => {
  window.__djSays = [];
  const ws = new WebSocket(`ws://localhost:8000/ws/${code}?role=console`);
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === "dj.say") window.__djSays.push({ at: Date.now(), ms: m.data.durationMs });
  };
}, code);
await consoleCmd(code, "scenario.run", { name: "refrain_synchro" });

// 1. un titre complet joue
let first = null;
for (let i = 0; i < 20 && !first; i++) {
  await page.waitForTimeout(1000);
  s = await state();
  if (s.state === "Playing" && s.pos > 2) first = s;
}
check("un titre joue", !!first, first ? `titre ${first.id}, durée ${Math.round(first.dur)} s` : "");
check("titre complet (pas un extrait 30 s)", !!first && first.dur > 60);

// 2. ducking : volume pendant une réplique du DJ < volume hors réplique
const samples = [];
const t0 = Date.now();
while (Date.now() - t0 < 25000) {
  const v = (await state()).vol;
  const says = await page.evaluate(() => window.__djSays);
  const speaking = says.some((d) => Date.now() >= d.at + 150 && Date.now() <= d.at + d.ms);
  if (v != null) samples.push({ v, speaking });
  await page.waitForTimeout(150);
}
const during = samples.filter((x) => x.speaking).map((x) => x.v);
const outside = samples.filter((x) => !x.speaking).map((x) => x.v);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const says = await page.evaluate(() => window.__djSays.length);
check(
  "ducking quand le DJ parle",
  during.length > 0 && avg(during) < 0.6 * avg(outside),
  `${says} réplique(s), volume ${avg(during).toFixed(2)} pendant / ${avg(outside).toFixed(2)} hors`,
);

// 3. enchaînement sur un 2e titre
const before = (await state()).id;
await consoleCmd(code, "track.skip");
let second = null;
for (let i = 0; i < 25 && !second; i++) {
  await page.waitForTimeout(1000);
  s = await state();
  if (s.id && s.id !== before && s.state === "Playing" && s.pos > 2) second = s;
}
check("enchaînement sur un 2e titre", !!second, second ? `titre ${second.id}` : "");
check("aucune erreur de page", errors.length === 0, errors.slice(0, 2).join(" | "));
await ctx.close();
process.exit(results.every(Boolean) ? 0 : 1);
