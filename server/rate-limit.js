import crypto from "node:crypto";

// Minimal in-memory, per-IP fixed-window limiter. Good enough for a single
// instance; put a shared store (or your platform's limiter) in front when
// running several.
export function rateLimit({ windowMs, max }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [ip, h] of hits) if (now - h.start > windowMs) hits.delete(ip);
  }, windowMs).unref();

  return (req, res, next) => {
    const now = Date.now();
    let h = hits.get(req.ip);
    if (!h || now - h.start > windowMs) {
      h = { start: now, count: 0 };
      hits.set(req.ip, h);
    }
    if (++h.count > max) {
      res.set("Retry-After", String(Math.ceil((h.start + windowMs - now) / 1000)));
      return res.status(429).json({ error: "rate limited" });
    }
    next();
  };
}

// Readings a day for each visitor or account, counted once per draw: asking
// again about a draw already counted is free. Kept in memory under keyed hashes
// (so no raw IPs), and reset each UTC day and on restart.
export function dailyDraws({ secret } = {}) {
  const key = secret || crypto.randomBytes(32).toString("hex");
  const mac = v => crypto.createHmac("sha256", key).update(v).digest("hex");
  let day = "", seen = new Map(), asked = new Set();
  const roll = () => {
    const d = new Date().toISOString().slice(0, 10);
    if (d !== day) { day = d; seen = new Map(); asked = new Set(); }
  };
  return {
    check(who, seed, max) {
      roll();
      const s = seen.get(mac(who));
      const used = s ? s.size : 0;
      return { ok: used < max || (s && s.has(String(seed))), used, max };
    },
    record(who, seed) {
      roll();
      const k = mac(who);
      if (!seen.has(k)) seen.set(k, new Set());
      seen.get(k).add(String(seed));
    },
    forget(who, seed) { const s = seen.get(mac(who)); if (s) s.delete(String(seed)); },
    // Whether this visitor was given this draw today.
    has(who, seed) { roll(); const s = seen.get(mac(who)); return !!(s && s.has(String(seed))); },
    // The one free question about a draw: true the first time, false after.
    takeQuestion(who, seed) {
      roll();
      const k = mac(who + "|" + seed);
      if (asked.has(k)) return false;
      asked.add(k); return true;
    },
    giveBackQuestion(who, seed) { asked.delete(mac(who + "|" + seed)); },
  };
}
