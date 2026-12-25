// The prices the site shows are the ones scripts/stripe-setup.mjs creates in Stripe.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = p => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const setup = read("scripts/stripe-setup.mjs");
const dollars = key => Number(new RegExp(`unit_amount: (\\d+)[^\\n]*lookup_key: "${key}"`).exec(setup)[1]) / 100;
const month = dollars("divinatey_monthly"), year = dollars("divinatey_yearly"), bundle = dollars("divinaity_bundle");
const billing = read("src/components/Billing.jsx");
const site = [billing, read("src/content.js"), read("src/api.js"), read("src/components/Home.jsx")].join("\n");
const said = re => [...new Set([...site.matchAll(re)].map(m => Number(m[1])))];

test("prices on the site match Stripe's", () => {
  assert.deepEqual(said(/US\$(\d+)(?: a month|", per: "a month"|", "a month")/g), [month]);
  assert.deepEqual(said(/US\$(\d+)(?: a year|", per: "a year")/g), [year]);
  assert.deepEqual(said(/US\$(\d+)(?: bundle| for (?:20|5)\b|", "one-off")/g), [bundle]);
  // No other amount anywhere, and none without its currency.
  assert.deepEqual(said(/US\$(\d+)/g).sort((a, b) => a - b), [bundle, month, 12 * month - year, year]);
  assert.doesNotMatch(site.replace(/^\s*\/\/.*$/gm, ""), /(?<!US)\$[1-9]/);
});

test("what a yearly plan saves is worked out from the prices", () => {
  const free = (12 * month - year) / month;
  assert.deepEqual([...new Set([...billing.matchAll(/(\w+) months free/g)].map(m => m[1]))], [["zero", "one", "two", "three", "four", "five", "six"][free]]);
  assert.match(billing, new RegExp(`Save US\\$${12 * month - year}\\b`));
});
