// Lance un scénario sur une nouvelle soirée et capture Scène + Console :
// node scripts/demo-shots.mjs <base> <dossier> <scenario> <attente s>
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const [base = "http://localhost:8080", out = "/tmp/shots", scenario = "refrain_synchro", wait = "45"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { code } = await (await fetch(`${base}/api/parties`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json();
const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] });
const errors = [];
const watch = (p, tag) => { p.on("pageerror", (e) => errors.push(`${tag}: ${e}`)); p.on("console", (m) => m.type() === "error" && errors.push(`${tag}: ${m.text()}`)); };
const stage = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage(); watch(stage, "stage");
const consoleP = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage(); watch(consoleP, "console");
await stage.goto(`${base}/stage/${code}${process.env.STAGE_QUERY ?? ""}`);
await stage.mouse.click(960, 540);
await consoleP.goto(`${base}/console/${code}`);
await consoleP.waitForSelector("text=Simulateur");
await consoleP.waitForTimeout(1500);
const ws = await consoleP.evaluate(async ([code, scenario]) => {
  return await new Promise((res) => {
    const loc = location; const w = new WebSocket(`${loc.protocol === "https:" ? "wss" : "ws"}://${loc.host}/ws/${code}?role=console`);
    w.onopen = () => { w.send(JSON.stringify({ v: 1, type: "console.command", ts: Date.now(), data: { cmd: "scenario.run", args: { name: scenario } } })); setTimeout(() => res("ok"), 300); };
    w.onerror = () => res("err");
  });
}, [code, scenario]);
const t0 = Date.now();
for (const at of [8, Number(wait)]) {
  await stage.waitForTimeout(Math.max(0, at * 1000 - (Date.now() - t0)));
  await stage.screenshot({ path: `${out}/stage-${at}s.png` });
  await consoleP.screenshot({ path: `${out}/console-${at}s.png` });
}
console.log("code", code, ws, "erreurs:", errors.slice(0, 8));
await b.close();
