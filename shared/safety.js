// Phrases that bring up the crisis lines. Matched on the message in lower case, with
// curly apostrophes straightened and hyphens read as spaces. It errs towards showing
// the lines: closing them takes one press.
const CRISIS = new RegExp([
  "suicid", "overdos", "self ?harm",
  "(kill|killing|hurt|hurting|harm|harming|cut|cutting) myself",
  "(end|ending) (my life|it all)", "(take|taking) my own life", "take my life$",
  "(want to|wanna|ready to|going to) die\\b", "wish i (was|were) dead", "better off (dead|without me)",
  "(don'?t|do not) (want to|wanna) (live\\b(?! (in|at|near|there|together|with (my|him|her|them))\\b)|be alive|be here any ?more|wake up)",
  "(no reason|nothing) to live",
].join("|"));
export const detectCrisis = t =>
  CRISIS.test(String(t).toLowerCase().replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[-\u2010-\u2014]/g, " ").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, ""));
export const CRISIS_RES = [{name:"Lifeline",num:"13 11 14"},{name:"Beyond Blue",num:"1300 22 4636"},{name:"Emergency",num:"000"}];
