// The email a buyer gets: what they paid for, the way back to it, and the year itself.
// Sent with Resend when RESEND_API_KEY and MAIL_FROM are set; without them nothing is
// sent and the site doesn't say that anything will be.
import { AREAS, MONTH_SYSTEMS, THEME_LABELS } from "../shared/forecast/systems.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const paras = s => String(s || "").split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
// The page shows exact dates in the reader's own time zone, which an email can't know.
const when = e => { const d = new Date(e.at || e.day), n = d.getUTCDate(); return (n <= 10 ? "Early " : n <= 20 ? "Mid " : "Late ") + MONTHS[d.getUTCMonth()]; };
const span = c => c.from === c.to ? MONTHS[c.from - 1] : MONTHS[c.from - 1] + " to " + MONTHS[c.to - 1];

// sections: [heading, [[small heading or "", [paragraphs]]]], the same list for both versions.
function sections({ facts, text }) {
  return [
    ["Your year in four chapters", facts.chapters.map((c, i) => [`${span(c)}: ${text.chapters[i].title}`, paras(text.chapters[i].text)])],
    ["Turning points", facts.turning.map((t, i) => [`${when(t)}: ${t.title}`, paras(text.turning[i])])],
    ["Area by area", AREAS.map(a => [a.label, paras(text.areas[a.id])])],
    ["Where your year differs from everyone else's", [["", paras(text.differs)]]],
    ["What each of your six charts says", MONTH_SYSTEMS.map(s => [s.label, paras(text.systems[s.id])])],
  ];
}

// data: {facts, text}, or null if the writing hasn't worked yet.
// sale: {at, ref} for a receipt line, left out when a buyer sends it again.
export function yearMail({ year, link, guest, data, sale }) {
  const ready = !!(data && data.text), t = ready ? data.text : null;
  const subject = ready ? `Your ${year} is ready` : `Your ${year}: we've got your order`;
  const paid = sale ? `Your ${year}, written for you. US$3.00, paid ${new Date(sale.at).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Sydney" })}. Order ${sale.ref}.` : null;
  const keep = guest ? "This private link is how you come back to your year, on any device. Anyone who has it can read your year, so share it only with people you trust." : "It's kept with your account, so sign in to open it on any device.";
  const open = `Open my ${year}`, late = "Your payment went through, but writing your year is taking longer than usual. Open it with the button and it will pick up where it left off.";
  const foot = ["Calculated from your birth details and written by AI. It's for reflection, not a prediction or advice.", "Questions? Just reply to this email.", "You're getting this because you bought it at divinaity.com. Divinaity is built and run by Made Happen."];

  const P = (s, more = "") => `<p style="margin:0 0 12px;font-size:16px;line-height:1.6;color:#1a1030;${more}">${esc(s)}</p>`;
  const H2 = s => `<h2 style="margin:34px 0 12px;font-size:20px;line-height:1.3;color:#1a1030">${esc(s)}</h2>`;
  const H3 = s => `<h3 style="margin:18px 0 4px;font-size:15px;line-height:1.4;color:#7c3aed">${esc(s)}</h3>`;
  const button = `<p style="margin:22px 0 14px"><a href="${esc(link)}" style="display:inline-block;background:#7c3aed;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 26px;border-radius:999px">${esc(open)}</a></p>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f7f5ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${esc(ready ? t.title + ". Your private link and your whole year are inside." : "Your payment went through. Here's the way back to your year.")}</div>
<div style="max-width:600px;margin:0 auto;padding:24px 14px">
<p style="margin:0 0 14px 6px;font-family:Georgia,'Times New Roman',serif;font-size:24px;color:#1a1030">Divinaity</p>
<div style="background:#ffffff;border:1px solid #e2d9f3;border-radius:18px;padding:26px 22px">
<h1 style="margin:0;font-size:28px;line-height:1.2;color:#1a1030">${esc(ready ? `Your ${year} is ready` : `We've got your order`)}</h1>
${ready ? "" : `<div style="height:10px"></div>${P(late)}`}${button}${P(keep, "font-size:14px;color:#4a3d6e;")}
${ready ? `<h2 style="margin:34px 0 4px;font-size:24px;line-height:1.25;color:#1a1030">${esc(t.title)}</h2>
${P("Main theme: " + THEME_LABELS[t.lead], "color:#7c3aed;font-weight:700;font-size:15px;")}${paras(t.summary).map(p => P(p)).join("")}
<div style="background:#f7f5ff;border-radius:12px;padding:14px 16px 2px;margin-top:18px">${P("Something to try: " + t.try)}</div>
${sections(data).map(([h, items]) => H2(h) + items.map(([s, ps]) => (s ? H3(s) : "") + ps.map(p => P(p)).join("")).join("")).join("\n")}${button}` : ""}
${paid ? `<div style="border-top:1px solid #e2d9f3;margin-top:28px;padding-top:16px">${P("Your purchase", "font-weight:700;font-size:14px;margin-bottom:2px;")}${P(paid, "font-size:14px;color:#4a3d6e;")}</div>` : ""}
</div>
<div style="padding:16px 8px">${foot.map(f => `<p style="margin:0 0 8px;font-size:13px;line-height:1.55;color:#4a3d6e">${esc(f)}</p>`).join("")}</div>
</div></body></html>`;
  const text = [ready ? `Your ${year} is ready` : late, `${open}: ${link}`, keep,
    ...(ready ? [t.title.toUpperCase(), "Main theme: " + THEME_LABELS[t.lead], ...paras(t.summary), "Something to try: " + t.try,
      ...sections(data).flatMap(([h, items]) => [h.toUpperCase(), ...items.flatMap(([s, ps]) => [...(s ? [s] : []), ...ps])])] : []),
    ...(paid ? ["Your purchase: " + paid] : []), ...foot].join("\n\n");
  return { subject, html, text };
}

// send({to, once, ...mail}): once is an id Resend uses to drop a repeat of the same email.
export function createMailer(env = process.env, fetcher = fetch) {
  const key = env.RESEND_API_KEY, from = env.MAIL_FROM, url = (env.RESEND_API_URL || "https://api.resend.com") + "/emails";
  if (!key || !from) return null;
  return {
    async send({ to, once, subject, html, text }, waits = [3000, 20000]) {
      for (let n = 0; ; n++) {
        let status = 0, why = "";
        try {
          const r = await fetcher(url, { method: "POST", signal: AbortSignal.timeout(15000),
            headers: { authorization: "Bearer " + key, "content-type": "application/json", ...(once ? { "idempotency-key": once } : {}) },
            body: JSON.stringify({ from, to: [to], reply_to: env.MAIL_REPLY_TO || "hello@madehappen.com", subject, html, text }) });
          if (r.ok) return true;
          status = r.status; why = (await r.json().catch(() => ({}))).name || "";
        } catch (e) { why = e.name; }
        // A refused address or key won't change by asking again.
        if ((status && status !== 429 && status < 500) || n >= waits.length) throw new Error(`The email wasn't accepted: ${status || "no answer"} ${why}`.trim());
        await new Promise(r => setTimeout(r, waits[n]));
      }
    },
  };
}
