/*
 * sessions.test.js: checks for js/sessions.js.   Run: node tests/sessions.test.js
 * Same style as the other test files: no libraries, assert plus a tiny runner.
 *
 * Dates are built with new Date(year, monthIndex, day, hour, minute). Months
 * count from 0, so 10 means November. Building them from parts uses the
 * computer's own time zone, which is what the app does too, so these tests
 * pass anywhere.
 */
"use strict";
var assert = require("assert");
var Sessions = require("../js/sessions.js");

var passed = 0;
function test(name, fn) { fn(); passed++; console.log("  ok  " + name); }

// A fake localStorage, like the one in storage.test.js.
function fakeStorage(initial) {
  var data = Object.assign({}, initial);
  return {
    getItem: function (k) { return k in data ? data[k] : null; },
    setItem: function (k, v) { data[k] = String(v); }
  };
}

// A session at a given local time.
function at(year, month, day, hour, minute, minutes) {
  return Sessions.makeSession("item1", minutes || 10, new Date(year, month, day, hour || 0, minute || 0));
}

console.log("weekStart");
test("Nov 22, 2026 really is a Sunday (the tests below rely on it)", function () {
  assert.strictEqual(new Date(2026, 10, 22).getDay(), 0);
});
test("midweek goes back to that week's Sunday at midnight", function () {
  var start = Sessions.weekStart(new Date(2026, 10, 25, 15, 30));   // Wednesday
  assert.strictEqual(start.getTime(), new Date(2026, 10, 22).getTime());
});
test("a Sunday starts its own week", function () {
  var start = Sessions.weekStart(new Date(2026, 10, 22, 9, 0));
  assert.strictEqual(start.getTime(), new Date(2026, 10, 22).getTime());
});
test("late Saturday still belongs to the week that began the Sunday before", function () {
  var start = Sessions.weekStart(new Date(2026, 10, 28, 23, 59));
  assert.strictEqual(start.getTime(), new Date(2026, 10, 22).getTime());
});
test("the week start can fall in the previous month or year", function () {
  assert.strictEqual(Sessions.weekStart(new Date(2026, 11, 1)).getTime(), new Date(2026, 10, 29).getTime());
  assert.strictEqual(Sessions.weekStart(new Date(2027, 0, 1)).getTime(), new Date(2026, 11, 27).getTime());
});

console.log("summarizeWeek");
var now = new Date(2026, 10, 25, 12, 0);   // Wednesday, Nov 25, 2026

test("an empty list gives zero sessions and zero minutes", function () {
  assert.deepStrictEqual(Sessions.summarizeWeek([], now), { count: 0, minutes: 0 });
});
test("adds up this week's sessions", function () {
  var list = [at(2026, 10, 23, 18, 0, 30), at(2026, 10, 25, 9, 0, 45)];
  assert.deepStrictEqual(Sessions.summarizeWeek(list, now), { count: 2, minutes: 75 });
});
test("Sunday midnight counts as this week; Saturday 11:59 PM counts as last week", function () {
  var list = [
    at(2026, 10, 22, 0, 0, 20),     // this Sunday, 12:00 AM: in
    at(2026, 10, 21, 23, 59, 99)    // last Saturday, 11:59 PM: out
  ];
  assert.deepStrictEqual(Sessions.summarizeWeek(list, now), { count: 1, minutes: 20 });
});
test("next week's sessions are not counted yet", function () {
  var list = [at(2026, 10, 29, 0, 0, 99), at(2026, 10, 28, 23, 59, 15)];
  assert.deepStrictEqual(Sessions.summarizeWeek(list, now), { count: 1, minutes: 15 });
});
test("a session later today still counts", function () {
  assert.strictEqual(Sessions.summarizeWeek([at(2026, 10, 25, 23, 0, 10)], now).count, 1);
});
test("the count resets when the week changes", function () {
  var list = [at(2026, 10, 24, 12, 0, 30)];
  assert.strictEqual(Sessions.summarizeWeek(list, new Date(2026, 10, 28, 12, 0)).count, 1);   // same week
  assert.strictEqual(Sessions.summarizeWeek(list, new Date(2026, 10, 29, 12, 0)).count, 0);   // next Sunday
});

console.log("makeSession and addSession");
test("makeSession records when, how many minutes, and which item", function () {
  var s = Sessions.makeSession("abc", 20, new Date("2026-11-22T15:04:05.000Z"));
  assert.deepStrictEqual(s, { at: "2026-11-22T15:04:05.000Z", minutes: 20, itemId: "abc" });
});
test("addSession returns a new list and leaves the old one alone", function () {
  var old = [at(2026, 10, 22, 8, 0)];
  var next = Sessions.addSession(old, at(2026, 10, 22, 9, 0));
  assert.strictEqual(old.length, 1);
  assert.strictEqual(next.length, 2);
});
test("the list is capped, dropping the oldest sessions first", function () {
  var list = [];
  for (var i = 0; i < Sessions.MAX_SESSIONS + 5; i++) {
    list = Sessions.addSession(list, Sessions.makeSession("item" + i, 1, new Date(2026, 10, 22)));
  }
  assert.strictEqual(list.length, Sessions.MAX_SESSIONS);
  assert.strictEqual(list[0].itemId, "item5");   // items 0 to 4 were dropped
});

console.log("saveSessions and loadSessions");
test("round-trips a list", function () {
  var store = fakeStorage();
  var list = [at(2026, 10, 22, 8, 0, 25), at(2026, 10, 23, 9, 0, 40)];
  assert.strictEqual(Sessions.saveSessions(list, store), true);
  assert.deepStrictEqual(Sessions.loadSessions(store), list);
});
test("empty, corrupt, or non-list storage loads as an empty list", function () {
  assert.deepStrictEqual(Sessions.loadSessions(fakeStorage()), []);
  var bad = {}; bad[Sessions.SESSIONS_KEY] = "{not json";
  assert.deepStrictEqual(Sessions.loadSessions(fakeStorage(bad)), []);
  var notList = {}; notList[Sessions.SESSIONS_KEY] = JSON.stringify({ hello: "world" });
  assert.deepStrictEqual(Sessions.loadSessions(fakeStorage(notList)), []);
});
test("damaged records are dropped and valid ones kept", function () {
  var good = at(2026, 10, 22, 8, 0, 25);
  var data = {};
  data[Sessions.SESSIONS_KEY] = JSON.stringify([
    good,
    { at: "not a date", minutes: 5, itemId: "x" },
    { at: good.at, minutes: -5, itemId: "x" },
    { at: good.at, minutes: 2.5, itemId: "x" },
    { at: good.at, minutes: 5 },
    null,
    "junk"
  ]);
  assert.deepStrictEqual(Sessions.loadSessions(fakeStorage(data)), [good]);
});
test("saveSessions returns false when the browser refuses", function () {
  var broken = { getItem: function () { return null; }, setItem: function () { throw new Error("full"); } };
  assert.strictEqual(Sessions.saveSessions([], broken), false);
});

console.log("\n" + passed + " tests passed.");
