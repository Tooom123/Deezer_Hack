// Test final de bout en bout, en vrai (Deezer, ElevenLabs, Gradium) : rapport réussi / échoué.
// Prérequis : make dev ; compte Deezer connecté dans le profil (deezer-live-login.mjs) ;
// 3 fichiers PCM 24 kHz (cmd_skip, cmd_blindtest, answer) dans <dossier audio>.
// Usage : PW_CHROMIUM=<chrome> node apps/web/scripts/final-check.mjs <profil> <dossier audio> [captures]
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";

const [, , PROFILE, AUDIO, SHOTS = "/tmp"] = process.argv;
const BASE = "http://localhost:3000";
const results = [];
const t0 = Date.now();
const el = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`;
function check(step, name, ok, detail = "") {
  results.push({ step, name, ok, detail });
  console.log(`${ok ? "✅" : "❌"} [${step}] ${name}${detail ? ` · ${detail}` : ""}`);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const ctx = await chromium.launchPersistentContext(PROFILE, {
  headless: true,
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: ["--autoplay-policy=no-user-gesture-required"],
  acceptDownloads: true,
});
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
const stage = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
const watchErrors = (p, who) =>
  p.on("pageerror", (e) => errors.push(`${who}: ${String(e).slice(0, 140)}`));
watchErrors(stage, "scène");

// ------------------------------------------------------------ 1. lancement
const session = await (await stage.request.get(`${BASE}/api/deezer/session`)).json();
check(1, "Scène connectée à Deezer", session.authenticated === true);
const { code } = await (await stage.request.post(`${BASE}/api/parties`, { data: {} })).json();
check(1, "soirée créée, code à 4 chiffres", /^\d{4}$/.test(code), code);
await stage.setViewportSize({ width: 1440, height: 900 });
await stage.goto(`${BASE}/stage/${code}?rendu=2d`);
await wait(4000);
await stage.mouse.click(700, 450);
await wait(5000);
const player = () =>
  stage.evaluate(() => {
    const p = window.__deezyPlayer;
    try {
      return {
        kind: p?.kind ?? "preview",
        id: p?.currentId ?? null,
        pos: p?.api?.getCurrentPosition() ?? null,
        dur: p?.api?.getDuration() ?? null,
        vol: p?.api?.getVolume() ?? null,
        gate: p?.clipGate ?? 1,
        state: String(p?.api?.getPlaybackState()?.playerState ?? ""),
      };
    } catch {
      return { kind: "?", id: null, pos: null, dur: null, vol: null, gate: 1, state: "" };
    }
  });
let s = await player();
check(1, "lecteur Deezer (SDK) prêt", s.kind === "sdk" && s.state !== "", s.state);

// Écoute de tous les événements (rôle console) + connexion « téléphone » pour la voix
await stage.evaluate((code) => {
  window.__ev = [];
  window.__t = [];
  const c = new WebSocket(`ws://localhost:8000/ws/${code}?role=console`);
  c.onmessage = (e) => window.__ev.push({ at: Date.now(), ...JSON.parse(e.data) });
  window.__console = c;
  const g = new WebSocket(`ws://localhost:8000/ws/${code}?role=guest`);
  g.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === "voice.transcript") window.__t.push({ at: Date.now(), ...m.data });
  };
  window.__guest = g;
}, code);
await wait(1500);
const cmd = (c, args = {}) =>
  stage.evaluate(
    ({ c, args }) =>
      window.__console.send(
        JSON.stringify({ v: 1, type: "console.command", ts: Date.now(), data: { cmd: c, args } }),
      ),
    { c, args },
  );
const events = (type, since = 0) =>
  stage.evaluate(({ type, since }) => window.__ev.filter((e) => e.type === type && e.at >= since), {
    type,
    since,
  });
const pcmChunks = (name) => {
  const buf = readFileSync(`${AUDIO}/${name}.pcm`);
  const out = [];
  for (let i = 0; i < buf.length; i += 12000)
    out.push(buf.subarray(i, i + 12000).toString("base64"));
  return out;
};
async function speak(name, purpose) {
  const chunks = pcmChunks(name);
  const since = await stage.evaluate(() => Date.now());
  await stage.evaluate(
    ({ chunks, purpose, utt }) => {
      const g = window.__guest;
      chunks.forEach((pcm, seq) =>
        g.send(
          JSON.stringify({
            v: 1,
            type: "voice.audio",
            ts: Date.now(),
            data: { utterance: utt, purpose, seq, sampleRate: 24000, pcm },
          }),
        ),
      );
      g.send(
        JSON.stringify({
          v: 1,
          type: "voice.audio",
          ts: Date.now(),
          data: { utterance: utt, purpose, seq: chunks.length, sampleRate: 24000, final: true },
        }),
      );
    },
    { chunks, purpose, utt: `${name}-${Date.now()}` },
  );
  const released = Date.now();
  for (let i = 0; i < 40; i++) {
    await wait(250);
    const t = await stage.evaluate((since) => window.__t.filter((x) => x.at >= since), since);
    if (t.length) return { ...t[t.length - 1], latency: t[t.length - 1].at - released, since };
  }
  return null;
}

// ------------------------------------------------------------ 2. arrivée (téléphone)
const phone = await ctx.newPage();
watchErrors(phone, "téléphone");
await phone.setViewportSize({ width: 390, height: 844 });
await phone.goto(`${BASE}/`);
await phone.waitForTimeout(1500);
const focused = await phone.evaluate(() => document.activeElement?.id === "code");
check(2, "curseur dans la 1re case", focused);
await phone.evaluate((c) => navigator.clipboard.writeText(`Code : ${c}`), code);
await phone.keyboard.press("ControlOrMeta+V");
await phone.waitForURL(new RegExp(`/join/${code}$`), { timeout: 10000 }).catch(() => {});
check(2, "collage du code → soirée rejointe", phone.url().endsWith(`/join/${code}`));
await phone
  .locator("#name")
  .fill("Testeur")
  .catch(() => {});
await phone
  .getByRole("button", { name: "Continuer" })
  .click()
  .catch(() => {});
// contexte d'arrivée : une intention en un geste
await phone
  .getByRole("button", { name: /Me lâcher/ })
  .click({ timeout: 10000 })
  .catch(() => {});
// étape goûts : Deezer au centre (profil public retrouvé par pseudo), import d'une autre app en second
const tastes = await phone
  .getByRole("heading", { name: /Ta musique dans la soirée/ })
  .waitFor({ timeout: 10000 })
  .then(() => true)
  .catch(() => false);
await phone
  .getByRole("button", { name: /Continuer avec Deezer/ })
  .click()
  .catch(() => {});
await phone
  .locator("#deezer-q")
  .fill("dadbond")
  .catch(() => {});
await phone
  .getByRole("button", { name: /C'est moi/ })
  .first()
  .click({ timeout: 10000 })
  .catch(() => {});
const imported = await phone
  .getByRole("button", { name: /C'est parti \(\d+ artistes\)/ })
  .waitFor({ timeout: 20000 })
  .then(() => true)
  .catch(() => false);
check(2, "goûts : profil Deezer retrouvé, favoris importés", tastes && imported, `écran ${tastes} · import ${imported}`);
await phone
  .getByRole("button", { name: /C'est parti/ })
  .click({ timeout: 5000 })
  .catch(() =>
    phone
      .getByRole("button", { name: /Passer/ })
      .click()
      .catch(() => {}),
  );
const deezyStep = await phone
  .getByRole("heading", { name: /Choisis ton perso/ })
  .isVisible({ timeout: 8000 })
  .catch(() => false);
check(
  2,
  "goûts → choix du perso (5 persos GLB)",
  deezyStep && (await phone.getByRole("radio").count()) === 5,
);
await phone
  .getByRole("radio", { name: /Rouge/ })
  .click()
  .catch(() => {});
await phone
  .getByRole("button", { name: /Je danse avec/ })
  .click()
  .catch(() => {});
await phone
  .getByRole("button", { name: /Continuer sans capteur|Je rejoins la soirée/ })
  .click()
  .catch(() => {});
await phone.waitForTimeout(2500);
await phone.screenshot({ path: `${SHOTS}/final-telephone.png` });
const party = await (await stage.request.get(`${BASE}/api/parties/${code}`)).json();
check(2, "invité accueilli côté serveur", party.guests >= 1, `${party.guests} invité(s)`);
const rougeOnPhone = await phone.locator('[style*="rouge.webp"]').count();
const phoneScroll = await phone.evaluate(
  () => document.scrollingElement.scrollHeight - innerHeight,
);
check(
  2,
  "téléphone : pas de défilement, Space dans la barre du bas",
  phoneScroll <= 1 && (await phone.getByRole("navigation", { name: "La soirée" }).count()) === 1,
  `${phoneScroll} px`,
);
check(
  2,
  "téléphone : code de la soirée non affiché",
  (await phone.getByText(code, { exact: true }).count()) === 0,
);
check(2, "perso attitré sur le téléphone (Rouge choisi)", rougeOnPhone > 0);

// ------------------------------------------------------------ 3. musique
await cmd("scenario.run", { name: "refrain_synchro" });
let first = null;
for (let i = 0; i < 25 && !first; i++) {
  await wait(1000);
  s = await player();
  if (s.state === "Playing" && s.pos > 2) first = s;
}
check(
  3,
  "un titre complet joue",
  !!first && first.dur > 60,
  first ? `${Math.round(first.dur)} s` : "",
);
const samples = [];
const m0 = Date.now();
while (Date.now() - m0 < 30000) {
  const v = (await player()).vol;
  const says = await events("dj.say", m0 - 5000);
  const speaking = says.some(
    (d) => Date.now() >= d.at + 200 && Date.now() <= d.at + d.data.durationMs,
  );
  if (v != null) samples.push({ v, speaking });
  await wait(200);
}
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const during = samples.filter((x) => x.speaking).map((x) => x.v);
const outside = samples.filter((x) => !x.speaking).map((x) => x.v);
const ticks = await events("state.tick", t0);
const maxU = Math.max(0, ...ticks.map((e) => e.data.u ?? 0));
check(3, "l'ambiance monte", maxU >= 50, `max ${Math.round(maxU)}`);
const says = await events("dj.say", t0);
const eleven = says.filter((d) => d.data.tts?.engine === "elevenlabs");
check(
  3,
  "le DJ parle avec ElevenLabs",
  eleven.length > 0,
  `${eleven.length}/${says.length} répliques`,
);
check(
  3,
  "la musique baisse quand le DJ parle",
  during.length > 0 && avg(during) < 0.6 * avg(outside),
  `${avg(during).toFixed(2)} pendant / ${avg(outside).toFixed(2)} hors`,
);

// ------------------------------------------------------------ 4. bouton parler : « passe »
s = await player();
const before = { id: s.id, pos: s.pos };
const tr = await speak("cmd_skip", "command");
check(
  4,
  "commande vocale transcrite par Gradium",
  !!tr?.ok && /pass/i.test(tr.text ?? ""),
  tr ? `« ${tr.text} » en ${(tr.latency / 1000).toFixed(2)} s` : "rien reçu",
);
await wait(1500);
const queued = (await events("dj.say", tr?.since ?? 0)).some((d) => d.data.event === "skip_queued");
check(4, "le DJ confirme sans couper", queued);
await wait(8000);
s = await player();
check(
  4,
  "le titre n'est pas coupé",
  s.id === before.id && s.pos > before.pos + 6,
  `titre ${s.id}, ${Math.round(s.pos)} s`,
);

// ------------------------------------------------------------ 5. blind test
const btTr = await speak("cmd_blindtest", "command");
check(
  5,
  "« lance un blind test » compris",
  !!btTr?.ok && /blind/i.test(btTr.text ?? ""),
  btTr ? `« ${btTr.text} »` : "",
);
const btStart = Date.now();
const phaseOf = async (round, phase) =>
  (await events("game.blindtest", btStart)).find(
    (e) => e.data.state.round === round && e.data.state.phase === phase,
  );
let r1 = null;
for (let i = 0; i < 60 && !r1; i++) {
  await wait(500);
  r1 = await phaseOf(1, "listening");
}
await wait(1500);
s = await player();
check(
  5,
  "manche classique : départ au cœur du titre",
  !!r1 && s.pos > 30,
  r1 ? `position ${Math.round(s.pos)} s` : "manche non démarrée",
);
let r2 = null;
for (let i = 0; i < 80 && !r2; i++) {
  await wait(500);
  r2 = await phaseOf(2, "listening");
}
const gates = [];
const g0 = Date.now();
let answer = null;
while (Date.now() - g0 < 6000) {
  gates.push((await player()).gate);
  if (!answer && Date.now() - g0 > 1500) answer = speak("answer", "answer");
  await wait(200);
}
answer = await answer;
check(
  5,
  "intro éclair : le son est coupé après l'extrait",
  !!r2 && gates.includes(0) && gates.includes(1),
  r2
    ? `coupé ${gates.filter((g) => g === 0).length}/${gates.length} relevés`
    : "manche non démarrée",
);
check(5, "réponse vocale transcrite", !!answer?.ok, answer ? `« ${answer.text} »` : "rien reçu");
let reveal = null;
for (let i = 0; i < 60 && !reveal; i++) {
  await wait(500);
  reveal = (await events("game.blindtest", btStart)).find((e) => e.data.state.phase === "reveal");
}
check(
  5,
  "manche révélée",
  !!reveal,
  reveal ? `${reveal.data.state.reveal?.title} · ${reveal.data.state.reveal?.artist}` : "",
);
await cmd("blindtest.stop");
await wait(2000);

// ------------------------------------------------------------ 6. fin de soirée
const replay = await (await stage.request.post(`${BASE}/api/parties/${code}/replay`)).json();
check(
  6,
  "replay : top 3 des genres",
  (replay.topGenres ?? []).length > 0,
  (replay.topGenres ?? []).map((g) => `${g.label} ${g.share}%`).join(", "),
);
check(
  6,
  "replay : podium des plus impliqués",
  (replay.podium ?? []).length > 0,
  (replay.podium ?? []).map((p) => p.name).join(", "),
);
const rp = await ctx.newPage();
watchErrors(rp, "replay");
await rp.setViewportSize({ width: 1440, height: 1000 });
await rp.goto(`${BASE}/replay/${replay.id}`);
await rp.waitForTimeout(4000);
const [dl] = await Promise.all([
  rp.waitForEvent("download", { timeout: 20000 }).catch(() => null),
  rp
    .getByRole("button", { name: /Télécharger la Story/ })
    .click()
    .catch(() => {}),
]);
let dims = "";
if (dl) {
  const path = `${SHOTS}/final-story.png`;
  await dl.saveAs(path);
  const png = readFileSync(path);
  dims = `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}`;
}
check(6, "story exportée en PNG 1080×1920", dims === "1080×1920", dims || "pas de téléchargement");
const pl = await stage.request.post(`${BASE}/api/replays/${replay.id}/deezer-playlist`);
const plBody = await pl.json().catch(() => ({}));
check(
  6,
  "playlist enregistrée sur Deezer",
  pl.ok() && !!plBody.url,
  plBody.url ?? (plBody.detail || pl.status()),
);
if (plBody.id) {
  const del = await stage.evaluate(async (id) => {
    const s = await (await fetch("/api/deezer/session")).json();
    const r = await fetch("/api/deezer/pipe", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": s.csrf },
      body: JSON.stringify({
        query:
          "mutation D($input: PlaylistDeleteMutationInput!) { deletePlaylist(input: $input) { deleteStatus } }",
        variables: { input: { playlistId: id } },
      }),
    });
    return (await r.json())?.data?.deletePlaylist?.deleteStatus === true;
  }, plBody.id);
  check(6, "playlist de test supprimée", del);
}

// ------------------------------------------------------------ 7. bilan
check(7, "aucune erreur dans les pages", errors.length === 0, errors.slice(0, 3).join(" | "));
const ok = results.filter((r) => r.ok).length;
console.log(`\n${ok}/${results.length} vérifications réussies en ${el()}`);
writeFileSync(`${SHOTS}/final-report.json`, JSON.stringify(results, null, 1));
await ctx.close();
process.exit(ok === results.length ? 0 : 1);
