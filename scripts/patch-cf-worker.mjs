// Fixes vercel@66.6.0 override where "/_next/static/not-found.txt" (path: "") overwrites "/" in _worker.js/index.js.
// Also ensures _worker.js is excluded from Cloudflare Workers static assets upload.
import fs from "node:fs";
import path from "node:path";

export function patchWorkerSource(src) {
  let code = src;
  let patched = false;
  const target = '"/":{type:"override",path:"/_next/static/not-found.txt"';
  const start = code.indexOf(target);

  if (start !== -1) {
    const openBrace = code.indexOf("{", start);
    let depth = 0;
    let quote = null;
    let end = -1;

    for (let i = openBrace; i < code.length; i++) {
      const ch = code[i];
      if (quote) {
        if (ch === "\\") { i++; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; continue; }
      if (ch === "{") depth++;
      else if (ch === "}" && --depth === 0) { end = i; break; }
    }

    if (end === -1) throw new Error("Unbalanced braces while patching '/' route");

    const rscMatch = code.match(/"\/index\.rsc":\{type:"function",entrypoint:"([^"]+)"\}/);
    const entrypoint = rscMatch?.[1] || "__next-on-pages-dist__/functions/index.func.js";
    const replacement = `"/":{type:"function",entrypoint:${JSON.stringify(entrypoint)}}`;
    code = code.slice(0, start) + replacement + code.slice(end + 1);
    patched = true;
  }

  let cronAttached = false;
  if (!code.includes(".scheduled=")) {
    const expRe = /export\s*\{\s*([A-Za-z0-9_$]+)\s+as\s+default\s*\}\s*;?/g;
    let lastMatch = null;
    for (const m of code.matchAll(expRe)) lastMatch = m;
    if (lastMatch && lastMatch.index !== undefined) {
      const id = lastMatch[1];
      const sched = `${id}.scheduled=async(event,env,ctx)=>{const p=event.cron==="30 14 * * SUN"?"/api/cron/weekly-digest":"/api/cron/daily-email";const base=(env.NEXT_PUBLIC_SITE_URL||"https://shivanshdev.qzz.io").replace(/\\/+$/,"");const h=env.CRON_SECRET?{authorization:"Bearer "+env.CRON_SECRET}:{};const r=await ${id}.fetch(new Request(base+p,{headers:h}),env,ctx);if(!r.ok)throw new Error("Cron "+p+" failed: "+r.status)};`;
      code = code.slice(0, lastMatch.index) + sched + code.slice(lastMatch.index);
      cronAttached = true;
    }
  }

  return { patched, cronAttached, code };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("patch-cf-worker.mjs")) {
  const staticDir = path.resolve(".vercel/output/static");
  const workerPath = path.join(staticDir, "_worker.js/index.js");
  const orig = fs.readFileSync(workerPath, "utf8");
  const { patched, cronAttached, code } = patchWorkerSource(orig);
  if (patched || cronAttached) {
    fs.writeFileSync(workerPath, code);
  }
  console.log(`patch-cf-worker: patched / = ${patched}, cronAttached = ${cronAttached}`);
  fs.writeFileSync(path.join(staticDir, ".assetsignore"), "_worker.js\n");
}
