// Builds channels.json from 365Scores magazine articles (WordPress REST API).
// Run by .github/workflows/channels.yml. No dependencies: uses global fetch (Node 20+).
import { writeFileSync } from "node:fs";

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const CAIRO = "Africa/Cairo";
const API = "https://www.365scores.com/ar/news/magazine/wp-json/wp/v2/posts";

const cairoDate = (d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: CAIRO, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

const decode = (s = "") =>
  s.replace(/&#8211;|&#8212;/g, "-").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
   .replace(/&#039;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/<[^>]+>/g, "").trim();

function lines(html = "") {
  const t = html.replace(/<script[\s\S]*?<\/script>/gi, "\n").replace(/<style[\s\S]*?<\/style>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(td|th|tr|p|div|h\d|li)>/gi, "\n").replace(/<[^>]+>/g, "\n");
  return t.split("\n").map((l) => decode(l).replace(/\s+/g, " ").trim()).filter(Boolean);
}

const CH = /(beIN\s*SPORTS(?:\s*\d{1,2})?|beIN(?:\s*\d{1,2})?|SSC(?:\s*\d)?|أون\s*سبورت(?:\s*ماكس)?|ON\s*Sport(?:\s*Max)?|نايل\s*سبورت|دبي\s*الرياضية|أبوظبي\s*الرياضية|AD\s*Sports?|الكأس|MBC\s*\d?|SBC|الرياضية\s*السعودية|النهار\s*رياضة|Sky\s*Sport\w*|DAZN|TNT\s*Sports|Movistar\w*|Canal\+?\s*Sport|Sport\s*TV\d?|SporTV|ESPN\w*|Fox\s*Sports\w*|Shahid|STARZPLAY|تود|TOD)/i;
const TIME = /^(\d{1,2}):(\d{2})\s*(مساءً|صباحًا|ص|م|AM|PM)?/;

function parseTable(ls) {
  const rows = [];
  let comp = "";
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    if (/^القنوات الناقلة/.test(l) && !/ضد|×/.test(l)) comp = l;
    if (l === "المباراة" || /^المباراة\b/.test(l)) {
      let j = i + 1;
      while (j < ls.length && /^(الموعد|القنوات الناقلة$|المباراة$)/.test(ls[j])) j++;
      while (j + 3 < ls.length) {
        const a = ls[j], t1 = ls[j + 1], t2 = ls[j + 2], ch = ls[j + 3];
        if (a === "المباراة" || /^القنوات الناقلة/.test(a)) break;
        if (!(/ضد|×/.test(a) && (TIME.test(t1) || TIME.test(t2)) && CH.test(ch))) break;
        const parts = a.split(/\s+ضد\s+|\s+×\s+/);
        if (parts.length >= 2 && parts[0].trim() && parts[1].trim()) {
          rows.push({ comp, h: parts[0].trim(), a: parts[1].trim(), time: t1, channel: ch });
        }
        j += 4;
      }
      i = j - 1;
    }
  }
  return rows;
}

function fixtureFromTitle(title) {
  let s = title.split(/والقنوات|القنوات الناقلة|في دوري|في الدوري|\||:|،/)[0];
  s = s.replace(/^(موعد|مباراة|القنوات الناقلة لمباراة)\s+/, "").replace(/\s+(اليوم|الليلة|غدًا|غدا)\b/g, " ").trim();
  const parts = s.split(/\s+ضد\s+|\s+×\s+|\s+أمام\s+/);
  if (parts.length < 2) return null;
  const h = parts[0].trim(), a = parts[1].trim();
  if (!h || !a || h.length > 30 || a.length > 30) return null;
  if (/القنوات|مباراة|موعد/.test(h + a)) return null;
  return { h, a };
}

function channelFromContent(html) {
  const ls = lines(html);
  // prefer a line that mentions the channel right after "القنوات الناقلة" or "تُذاع/تبث/تذاع"
  for (const l of ls) {
    if (/(تُذاع|تذاع|تبث|تُبث|بث\s*مباشر|على\s+قناة|عبر\s+قناة)/.test(l)) {
      const m = l.match(CH);
      if (m) return m[0].replace(/\s+/g, " ").trim();
    }
  }
  for (const l of ls) {
    const m = l.match(CH);
    if (m) return m[0].replace(/\s+/g, " ").trim();
  }
  return "";
}

const out = { generated_at: new Date().toISOString(), date: cairoDate(), source: "365Scores", article: "", rows: [], stats: {} };
try {
  const today = cairoDate();
  const url = `${API}?after=${today}T00:00:00&per_page=100&orderby=date&_fields=date,link,title,content`;
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "ar" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const posts = await r.json();
  out.stats.posts = Array.isArray(posts) ? posts.length : 0;
  const seen = new Set();
  const key = (h, a) => (h + "|" + a).replace(/\s+/g, "");
  const add = (row) => {
    const k = key(row.h, row.a);
    if (!row.h || !row.a || !row.channel || seen.has(k)) return false;
    seen.add(k);
    out.rows.push(row);
    return true;
  };
  const chPosts = (posts || []).filter((p) => /القنوات الناقلة/.test(decode(p.title?.rendered || "")));
  out.stats.channelPosts = chPosts.length;
  let fromTable = 0, fromMatch = 0;
  for (const p of chPosts) {
    const rows = parseTable(lines(p.content?.rendered || ""));
    if (!rows.length) continue;
    if (!out.article) out.article = p.link;
    for (const row of rows) if (add(row)) fromTable++;
  }
  for (const p of chPosts) {
    const html = p.content?.rendered || "";
    if (parseTable(lines(html)).length) continue;
    const fx = fixtureFromTitle(decode(p.title?.rendered || ""));
    const ch = channelFromContent(html);
    if (fx && ch && add({ comp: "", h: fx.h, a: fx.a, time: "", channel: ch })) fromMatch++;
  }
  out.stats.fromTable = fromTable;
  out.stats.fromMatch = fromMatch;
} catch (e) {
  out.error = String(e.message).slice(0, 200);
}
writeFileSync("channels.json", JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify({ date: out.date, rows: out.rows.length, stats: out.stats, error: out.error || null }));
