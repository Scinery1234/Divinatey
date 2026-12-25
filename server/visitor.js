import { isIP } from "node:net";

// Works out the address a visitor comes from, which the limits are counted by, and makes
// req.ip give it.
//
// Every proxy in front of the server adds the address it was called from to the end of
// X-Forwarded-For, after whatever the visitor's browser sent. TRUST_PROXY says how many
// proxies there are, so the visitor's address is found by counting back from the end.
//
// Render puts Cloudflare in front of every site, and Cloudflare writes the visitor's
// address in CF-Connecting-IP itself, so there's nothing to count and TRUST_PROXY isn't
// used for this. If that header doesn't arrive, the first address in X-Forwarded-For
// stands in, so that visitors are never all counted as one.
export function visitorAddress(app, env = process.env, log = console.log) {
  app.set("trust proxy", /^\d+$/.test(env.TRUST_PROXY || "") ? Number(env.TRUST_PROXY) : 0);
  if (!env.RENDER) return;
  let told = false;
  app.use((req, res, next) => {
    const chain = (req.get("x-forwarded-for") || "").split(",").map(a => a.trim()).filter(Boolean);
    const written = (req.get("cf-connecting-ip") || "").trim();
    const address = [written, chain[0]].find(a => a && isIP(a));
    if (address) Object.defineProperty(req, "ip", { value: address });
    if (address && !told) {                                   // once per start, and no addresses
      told = true;
      log("Visitor addresses come from " + (address === written ? "CF-Connecting-IP" : "X-Forwarded-For: no CF-Connecting-IP arrived")
        + " (entry " + (chain.indexOf(address) + 1) + " of " + chain.length + " in X-Forwarded-For).");
    }
    next();
  });
}
