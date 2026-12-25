// Whose allowance a request counts against: the visitor's own address, as the server sees it.
import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { visitorAddress } from "../server/visitor.js";

const VISITOR = "203.0.113.9", EDGE = "172.70.1.2", INSIDE = "10.20.0.7";
// A server with these settings; ask() gives the address it takes a request to come from.
async function server(env, t) {
  const app = express(), log = [];
  visitorAddress(app, env, line => log.push(line));
  app.get("/", (req, res) => res.send(req.ip));
  const s = await new Promise(r => { const x = app.listen(0, "127.0.0.1", () => r(x)); });
  t.after(() => s.close());
  return { log, ask: headers => fetch("http://127.0.0.1:" + s.address().port + "/", { headers }).then(r => r.text()) };
}
const via = (...addresses) => ({ "x-forwarded-for": addresses.join(", ") });
const SELF = /^(::ffff:)?127\.0\.0\.1$/;

test("on Render: the address its edge wrote, whatever the browser sent and TRUST_PROXY says", async t => {
  for (const TRUST_PROXY of [undefined, "1", "3"]) {
    const { ask, log } = await server({ RENDER: "true", TRUST_PROXY }, t);
    for (const typed of [[], ["198.51.100.1"], ["198.51.100.2", "not an address"]])
      assert.equal(await ask({ ...via(...typed, VISITOR, EDGE, INSIDE), "cf-connecting-ip": VISITOR }), VISITOR);
    assert.equal(await ask({ ...via("2001:db8::7", EDGE, INSIDE), "cf-connecting-ip": "2001:db8::7" }), "2001:db8::7");
    assert.deepEqual(log, ["Visitor addresses come from CF-Connecting-IP (entry 1 of 3 in X-Forwarded-For)."], "said once, without an address");
  }
});

test("on Render without that header: visitors still aren't counted as one", async t => {
  const { ask, log } = await server({ RENDER: "true", TRUST_PROXY: "1" }, t);
  assert.match(await ask({}), SELF, "a request from inside Render");
  assert.equal(log.length, 0);
  assert.equal(await ask(via(VISITOR, EDGE, INSIDE)), VISITOR);
  assert.equal(await ask(via("203.0.113.10", EDGE, INSIDE)), "203.0.113.10");
  assert.match(log.join(), /no CF-Connecting-IP arrived/);
});

test("anywhere else: counted back from the end, by the number of proxies", async t => {
  const typed = { "cf-connecting-ip": "198.51.100.3" };                          // means nothing here
  const one = await server({ TRUST_PROXY: "1" }, t), two = await server({ TRUST_PROXY: "2" }, t);
  assert.equal(await one.ask({ ...via("198.51.100.1", VISITOR), ...typed }), VISITOR);
  assert.equal(await two.ask({ ...via("198.51.100.1", VISITOR, INSIDE), ...typed }), VISITOR);
  for (const TRUST_PROXY of [undefined, "", "0", "true"]) {
    const { ask } = await server({ TRUST_PROXY }, t);
    assert.match(await ask({ ...via(VISITOR), ...typed }), SELF, "no proxies: only the connection itself counts");
  }
});
