// Wake every online MedTrail service before a demo (Member 2). No secrets needed.
// Run from the repository root:   node deploy/wake-up.mjs
// - Render free services sleep after 15 minutes idle; the first request wakes them (about a minute).
// - Supabase free pauses after 1 week without activity; this request counts as activity, and the
//   script tells you if the project is paused (then resume it in the dashboard).
const targets = [
  ["OCR service", "https://medtrail-ocr.onrender.com/health"],
  ["ML service", "https://medtrail-ml.onrender.com/health"],
  ["Supabase Auth", "https://kmotcjgskbwdovseyzcz.supabase.co/auth/v1/health"],
];

async function ping([name, url]) {
  const start = Date.now();
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      // Supabase answers 401 without a key: that still proves the project is awake
      if (r.ok || (name.startsWith("Supabase") && r.status === 401)) {
        return `OK    ${name.padEnd(14)} ${((Date.now() - start) / 1000).toFixed(1)} s`;
      }
      if (r.status === 540 || r.status === 503) await new Promise((s) => setTimeout(s, 10_000));
    } catch { /* still waking up */ }
  }
  return `FAIL  ${name.padEnd(14)} not answering. Render: open the dashboard. Supabase: the project may be paused, resume it.`;
}

console.log("Waking MedTrail (can take about a minute)...");
for (const line of await Promise.all(targets.map(ping))) console.log(line);
