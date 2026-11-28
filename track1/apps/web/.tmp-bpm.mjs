import { chromium } from "playwright";
const [, , PROFILE] = process.argv;
const BASE = "http://localhost:3000";
const ctx = await chromium.launchPersistentContext(PROFILE, { headless: true, executablePath: process.env.PW_CHROMIUM, args: ["--autoplay-policy=no-user-gesture-required"] });
const page = ctx.pages()[0] ?? (await ctx.newPage());
const { code } = await (await page.request.post(`${BASE}/api/parties`, { data: {} })).json();
await page.goto(`${BASE}/stage/${code}?rendu=2d`); await page.waitForTimeout(4000);
await page.mouse.click(700, 450); await page.waitForTimeout(5000);
await page.evaluate((code) => new Promise((ok) => { const ws = new WebSocket(`ws://localhost:8000/ws/${code}?role=console`);
  ws.onopen = () => { ws.send(JSON.stringify({ v: 1, type: "console.command", ts: Date.now(), data: { cmd: "scenario.run", args: { name: "refrain_synchro" } } })); setTimeout(ok, 500); }; }), code);
await page.waitForTimeout(15000);
const samples = [];
for (let i = 0; i < 12; i++) { samples.push(await page.evaluate(() => window.__deezyPlayer?.level())); await page.waitForTimeout(110); }
console.log(JSON.stringify(await page.evaluate(() => ({ id: window.__deezyPlayer?.currentId, tempo: window.__deezyPlayer?.tempo, state: String(window.__deezyPlayer?.api?.getPlaybackState()?.playerState) }))));
console.log("niveaux:", samples.map((v) => v.toFixed(2)).join(" "));
await ctx.close();
