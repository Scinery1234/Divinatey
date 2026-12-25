import { test } from "node:test";
import assert from "node:assert/strict";
import { divineReading, isValidSeed, HB, HN, TD, TP } from "../shared/oracle.js";
import { detectCrisis } from "../shared/safety.js";

test("tables are complete", () => {
  assert.equal(HN.length, 65);
  assert.equal(new Set(HB).size, 64);
  assert.ok(HB.every(b => b >= 0 && b < 64));
  assert.equal(new Set(TD).size, 78);
  assert.equal(TP.length, 7);
});

test("readings are deterministic per seed", () => {
  assert.deepEqual(divineReading(123456789), divineReading(123456789));
  assert.notDeepEqual(divineReading(123456789).cards, divineReading(123456790).cards);
});

test("readings are well-formed across many seeds", () => {
  for (let s = 1; s < 5000; s += 7) {
    const r = divineReading(s * 104729);
    assert.ok(r.pHex >= 1 && r.pHex <= 64);
    assert.equal(r.lines.length, 6);
    assert.ok(r.lines.every(l => l >= 6 && l <= 9));
    assert.equal(r.changing.length, r.lines.filter(l => l === 6 || l === 9).length);
    assert.equal(r.rHex === null, r.changing.length === 0);
    assert.equal(new Set(r.cards.map(c => c.name)).size, 7);
    assert.deepEqual(r.cards.map(c => c.pos), TP);
  }
});

test("seed validation", () => {
  assert.ok(isValidSeed(1));
  for (const bad of [0, -1, 1.5, "5", null, 2147483647]) assert.ok(!isValidSeed(bad));
});

test("crisis detection", () => {
  for (const t of ["I want to die", "suicide", "I feel suicidal", "I might kill myself", "I'll end my life", "thoughts of self-harm", "I hurt myself", "I cut myself", "an overdose",
    "I\u2019ve been thinking about self harm", "SELF\u2011HARM", "I don't want to live", "I don\u2019t want to live like this", "i dont want to be here anymore", "I do not want to be alive",
    "I keep thinking about killing  myself", "should I just end it all?", "taking my own life", "I'm going to take my life.", "everyone is better off without me", "I wish I was dead", "I have nothing to live for",
    "there\u2019s no point in living", "I don't want to exist", "I took too many pills", "I can\u2019t go on", "I can't go on like this.", "I wish I\u2019d never woken up", "I hope I don't wake up tomorrow"])
    assert.ok(detectCrisis(t), t);
  for (const t of ["will my job work out?", "this deadline is killing me", "I want to diet", "I don't want to live in Sydney", "I don't want to live with my parents", "how do I take my life in a new direction?", "what ends my doubts?",
    "is there any point in living in Perth?", "there's no point in living in Sydney", "I can't go on this trip", "I want to end things with my partner", "I hope I wake up early", ""])
    assert.ok(!detectCrisis(t), t);
});
