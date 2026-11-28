// Planches d'animation des personnages (images clés de leur danse, sur fond transparent).
// Usage (serveur de dev lancé) : PW_CHROMIUM=<chrome> node apps/web/scripts/sprites.mjs [base] [id,id]
// Écrit public/characters/<id>.webp : grille de COLS colonnes, une image par 1/8 de temps.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://localhost:3000";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "characters");
// période de la danse (temps), mesurée dans les images clés de chaque GLB
const SHEETS = [
  { id: "brume", beats: 2 },
  { id: "rouge", beats: 4 },
  { id: "jaune", beats: 4 },
  { id: "vert", beats: 2 },
  { id: "nuit", beats: 2 },
];
const PER_BEAT = 8;
const COLS = 8;
const W = 240;
const H = 300;

const b = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const p = await b.newPage({ viewport: { width: W, height: H } });
const only = process.argv[3]?.split(",");
for (const s of SHEETS.filter((x) => !only || only.includes(x.id))) {
  await p.goto(`${BASE}/studio?c=${s.id}`);
  await p.waitForFunction(() => window.__studio?.ready, null, { timeout: 120000 });
  const frames = s.beats * PER_BEAT;
  const url = await p.evaluate(
    async ({ frames, per, cols, w, h }) => {
      const src = document.querySelector("#studio canvas");
      const rows = Math.ceil(frames / cols);
      const sheet = document.createElement("canvas");
      sheet.width = cols * w;
      sheet.height = rows * h;
      const ctx = sheet.getContext("2d");
      for (let i = 0; i < frames; i++) {
        await window.__studio.render(i / per);
        ctx.drawImage(src, (i % cols) * w, Math.floor(i / cols) * h, w, h);
      }
      return sheet.toDataURL("image/webp", 0.86);
    },
    { frames, per: PER_BEAT, cols: COLS, w: W, h: H },
  );
  const buf = Buffer.from(url.split(",")[1], "base64");
  writeFileSync(join(OUT, `${s.id}.webp`), buf);
  console.log(`${s.id} : ${frames} images, ${(buf.length / 1024).toFixed(0)} Kio`);
}
await b.close();
