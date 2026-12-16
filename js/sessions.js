/*
 * sessions.js: the WEEKLY SESSION COUNTER rules (no page code, so it's
 * easy to test).
 *
 * A "session" is one successful log: when it happened, how many minutes
 * counted, and which item it was for. Sessions are saved in their own list,
 * separate from the shelf, so deleting an item doesn't erase time you
 * really spent.
 *
 * "This week" is a calendar week that starts on Sunday at midnight, in the
 * person's own time zone.
 */
(function (root) {
  "use strict";

  // Where the list is saved in localStorage. The "v1" lets us change the
  // shape later without confusing old saved data.
  var SESSIONS_KEY = "backlogPlanner.sessions.v1";

  // Keep the saved list from growing forever. A few thousand small records
  // is far more than a person logs, and browser storage is limited.
  var MAX_SESSIONS = 2000;

  // Same idea as storage.js: tests pass in a fake storage, and the real app
  // uses the browser's localStorage. Reading it can throw in some privacy
  // settings, so it's wrapped in try/catch.
  function getStorage(storage) {
    if (storage) return storage;
    try {
      return root.localStorage || null;
    } catch (e) {
      return null;
    }
  }

  // Checks that something read back from storage still looks like a session,
  // so damaged or hand-edited data can't break the counter.
  function isValidSession(session) {
    return (
      session !== null &&
      typeof session === "object" &&
      typeof session.itemId === "string" &&
      Number.isInteger(session.minutes) &&
      session.minutes > 0 &&
      typeof session.at === "string" &&
      !isNaN(Date.parse(session.at))
    );
  }

  /*
   * makeSession(itemId, minutes, [now]) -> a session record:
   *   { at: "2026-11-22T15:04:05.000Z", minutes: 20, itemId: "abc" }
   * "now" is optional so tests can pass a fixed time.
   */
  function makeSession(itemId, minutes, now) {
    return {
      at: (now || new Date()).toISOString(),
      minutes: minutes,
      itemId: itemId
    };
  }

  // Returns a NEW list with the session added (concat builds a new array and
  // leaves the old one alone). If the list is over the limit, the oldest
  // records are dropped.
  function addSession(sessions, session) {
    var next = sessions.concat([session]);
    return next.length > MAX_SESSIONS ? next.slice(next.length - MAX_SESSIONS) : next;
  }

  // Always returns an array. Missing or damaged data gives an empty list (or
  // just the valid sessions) and never crashes the app.
  function loadSessions(storage) {
    var store = getStorage(storage);
    if (!store) return [];
    try {
      var raw = store.getItem(SESSIONS_KEY);
      if (raw === null) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(isValidSession);
    } catch (e) {
      return [];
    }
  }

  // Returns true if saved, false if the browser refused.
  function saveSessions(sessions, storage) {
    var store = getStorage(storage);
    if (!store) return false;
    try {
      store.setItem(SESSIONS_KEY, JSON.stringify(sessions));
      return true;
    } catch (e) {
      return false;
    }
  }

  /*
   * weekStart(date) -> midnight at the start of that date's week (Sunday).
   *
   * date.getDay() is 0 for Sunday, 1 for Monday, ... 6 for Saturday, so
   * subtracting it from the day-of-month lands on the most recent Sunday.
   * new Date(year, month, day) understands out-of-range days: day 0 or -3
   * rolls back into the previous month (or year) by itself, and building the
   * date from calendar parts keeps it correct across daylight saving changes.
   */
  function weekStart(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());
  }

  /*
   * summarizeWeek(sessions, now) -> { count, minutes }
   * Adds up the sessions that fall in the calendar week containing "now":
   * from this Sunday's midnight up to (not including) next Sunday's.
   */
  function summarizeWeek(sessions, now) {
    var start = weekStart(now);
    var end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);

    var count = 0;
    var minutes = 0;
    sessions.forEach(function (session) {
      var time = Date.parse(session.at);
      if (time >= start.getTime() && time < end.getTime()) {
        count++;
        minutes += session.minutes;
      }
    });
    return { count: count, minutes: minutes };
  }

  var BacklogSessions = {
    SESSIONS_KEY: SESSIONS_KEY,
    MAX_SESSIONS: MAX_SESSIONS,
    makeSession: makeSession,
    addSession: addSession,
    loadSessions: loadSessions,
    saveSessions: saveSessions,
    weekStart: weekStart,
    summarizeWeek: summarizeWeek
  };

  // In the browser this becomes window.BacklogSessions. In Node (the tests)
  // it's exported as a module.
  if (typeof module !== "undefined" && module.exports) {
    module.exports = BacklogSessions;
  } else {
    root.BacklogSessions = BacklogSessions;
  }
})(typeof window !== "undefined" ? window : globalThis);
