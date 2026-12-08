/* مُرسِل إشعارات هاشم سبورت — بيشتغل من GitHub Actions كل 5 دقايق */
const fs = require("fs");
const APP_ID = process.env.OS_APP_ID || "";
const KEY = process.env.OS_KEY || "";
const SITE = "https://alhashimi-rates.github.io/hashem-sport/";
const COMPS = { "eng.1": 7, "esp.1": 11, "ita.1": 17, "ger.1": 25, "fra.1": 35, "uefa.champions": 572, "ksa.1": 649, "egy.1": 552, "lby.1": 559 };
const STATE_PATH = "push/state.json";
if (!APP_ID || !KEY) { console.log("no app id / key — skip"); process.exit(0); }

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1";
function mdy(d) { const x = new Date(d); return String(x.getDate()).padStart(2, "0") + "/" + String(x.getMonth() + 1).padStart(2, "0") + "/" + x.getFullYear(); }
async function j(url) { const r = await fetch(url, { headers: { "User-Agent": UA } }); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }

async function send(title, body, filters, url) {
  const payload = { app_id: APP_ID, headings: { ar: title }, contents: { ar: body }, url: url || SITE, chrome_web_icon: SITE + "icon-192.png" };
  if (filters && filters.length) payload.filters = filters;
  const r = await fetch("https://api.onesignal.com/notifications", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Key " + KEY },
    body: JSON.stringify(payload)
  });
  const t = await r.text();
  console.log("send", r.status, t.slice(0, 200));
}

function lgFilter(code) { return [{ field: "tag", key: "lg_" + code, relation: "exists" }]; }

(async () => {
  let state = { games: {} };
  try { state = JSON.parse(fs.readFileSync(STATE_PATH, "utf8")); } catch (e) {}
  const today = new Date();
  const now = Date.now();
  let changed = false;
  for (const [code, cid] of Object.entries(COMPS)) {
    let games = [];
    try {
      const d = await j(`https://webws.365scores.com/web/games/?competitions=${cid}&startDate=${mdy(today)}&endDate=${mdy(today)}&appTypeId=5&langId=27`);
      games = d.games || [];
    } catch (e) { console.log("games fail", code, String(e)); continue; }
    for (const g of games) {
      const id = String(g.id);
      const hs = g.homeCompetitor && g.homeCompetitor.score != null ? g.homeCompetitor.score : null;
      const as = g.awayCompetitor && g.awayCompetitor.score != null ? g.awayCompetitor.score : null;
      const live = !!(g.statusGroup || 0) && /مباشر|شوط|نصف/.test(g.statusText || "");
      const started = g.statusId ? ![1, 2].includes(g.statusId) : false;
      const prev = state.games[id] || { hs: hs, as: as, live: false, xi: false, rem: false };
      const home = g.homeCompetitor ? g.homeCompetitor.name : "";
      const away = g.awayCompetitor ? g.awayCompetitor.name : "";
      const link = SITE + "?m=" + id;
      const st = new Date(g.startTime).getTime();

      if (!prev.rem && st - now > 0 && st - now <= 35 * 60000) {
        await send("فاضل نص ساعة", `${home} × ${away} · ${g.competitionDisplayName || ""}`, lgFilter(code), link);
        prev.rem = true; changed = true;
      }
      if (!prev.live && live) {
        await send("المباراة بدأت", `${home} × ${away}`, lgFilter(code), link);
        prev.live = true; changed = true;
      }
      if (prev.live && live && prev.hs != null && hs != null && (hs !== prev.hs || as !== prev.as)) {
        const who = hs !== prev.hs ? home : away;
        await send("هدف!", `${who} · ${home} ${hs} - ${as} ${away}`, lgFilter(code), link);
        changed = true;
      }
      if (prev.live && !live && started && /انتهت|نهاية/.test(g.statusText || "")) {
        await send("انتهت المباراة", `${home} ${hs} - ${as} ${away}`, lgFilter(code), link);
        prev.live = false; changed = true;
      }
      if (!prev.xi && g.hasLineups) {
        try {
          const d = await j(`https://webws.365scores.com/web/game/?gameId=${id}&appTypeId=5&langId=27`);
          const s = d.game && d.game.homeCompetitor && d.game.homeCompetitor.lineups ? d.game.homeCompetitor.lineups.status : "";
          if (s === "مؤكد") { await send("نزلت التشكيلة", `${home} × ${away}`, lgFilter(code), link); prev.xi = true; changed = true; }
        } catch (e) {}
      }
      prev.hs = hs; prev.as = as;
      state.games[id] = prev;
    }
  }
  if (changed) fs.writeFileSync(STATE_PATH, JSON.stringify(state));
  console.log("done, changed=" + changed);
})();
