// One-command check. Run: node check.mjs        (tests only, nothing leaves your machine)
//                        node check.mjs --live  (also reads the public demo pages; needs internet, changes nothing)
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { readdirSync } from "node:fs";

const here = dirname(fileURLToPath(import.meta.url));
const files = readdirSync(`${here}/test`).filter((f) => f.endsWith(".test.mjs")).sort().map((f) => `test/${f}`);
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT; // so the check also works when it is started from inside another test run
const r = spawnSync(process.execPath, ["--test", "--test-reporter=tap", ...files], { cwd: here, encoding: "utf8", env });
const text = `${r.stdout}\n${r.stderr}`;
const pick = (name) => Number((text.match(new RegExp(`^# ${name} (\\d+)`, "m")) ?? [])[1] ?? NaN);
const tests = pick("tests"), pass = pick("pass"), fail = pick("fail");
let ok = r.status === 0 && Number.isFinite(tests) && fail === 0;
console.log(`tests: ${pass}/${tests} pass, ${fail} fail -> ${ok ? "OK" : "FAILED"}`);
if (!ok) console.log(text.split("\n").filter((l) => /not ok|Error|expected|actual/.test(l)).slice(0, 20).join("\n"));

if (process.argv.includes("--live")) {
  const urls = ["https://lotgate-desk.pages.dev/", "https://lotgate-desk.pages.dev/open.html", "https://lotgate-supplier.pages.dev/", "https://lotgate-oracle.pages.dev/"];
  let live = 0;
  for (const u of urls) {
    try { const res = await fetch(u, { signal: AbortSignal.timeout(15000) }); console.log(`${res.status} ${u}`); if (res.ok) live++; } catch (e) { console.log(`no answer ${u} (${String(e.message).slice(0, 60)})`); }
  }
  ok = ok && live === urls.length;
  console.log(`live pages: ${live}/${urls.length}`);
}
process.exit(ok ? 0 : 1);
