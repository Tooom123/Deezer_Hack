// Capture d'écran de développement : node scripts/shot.mjs <url> <sortie.png> [largeur] [hauteur] [attente ms]
import { chromium } from "playwright";
const [url, out, w = "1920", h = "1080", wait = "2500"] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const ctx = await b.newContext({ viewport: { width: +w, height: +h }, hasTouch: +w < 500, isMobile: +w < 500 });
const p = await ctx.newPage();
const errors = [];
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
p.on("pageerror", (e) => errors.push(String(e)));
await p.goto(url, { waitUntil: "load" });
await p.waitForTimeout(+wait);
await p.screenshot({ path: out });
if (errors.length) console.log("ERREURS CONSOLE:\n" + errors.slice(0, 10).join("\n"));
await b.close();
