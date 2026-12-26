const test = require("node:test");
const assert = require("node:assert/strict");
const { classifyReliabilityAlerts } = require("../reliability-alerts.js");
const DAY = 24 * 60 * 60 * 1000;
const at = daysAgo => new Date(Date.UTC(2026, 11, 26) - daysAgo * DAY).toISOString();
const source = source_id => ({ source_id });
const check = (source_id, daysAgo, fetch_ok) => ({ source_id, checked_at: at(daysAgo), fetch_ok });

test("CRITICAL triggers only after three consecutive failed checks", () => {
  const history = [check("alpha", 2, true), check("alpha", 1, false), check("alpha", 0.1, false)];
  assert.deepEqual(classifyReliabilityAlerts([source("alpha")], history, Date.parse(at(0.1))), []);
  history.push(check("alpha", 0, false));
  const result = classifyReliabilityAlerts([source("alpha")], history, Date.parse(at(0)));
  assert.equal(result[0].type, "critical");
  assert.equal(result[0].priority, 3);
});

test("RECOVERED requires three failures followed by three successes", () => {
  const history = [check("alpha", 6, false), check("alpha", 5, false), check("alpha", 4, false), check("alpha", 3, true), check("alpha", 2, true), check("alpha", 1, true)];
  const result = classifyReliabilityAlerts([source("alpha")], history, Date.parse(at(1)));
  assert.equal(result.length, 1);
  assert.equal(result[0].type, "recovered");
  assert.equal(result[0].priority, 1);
});

test("RECOVERED does not trigger after only two successful checks", () => {
  const history = [check("alpha", 5, false), check("alpha", 4, false), check("alpha", 3, false), check("alpha", 2, true), check("alpha", 1, true)];
  assert.deepEqual(classifyReliabilityAlerts([source("alpha")], history, Date.parse(at(1))), []);
});

test("DEGRADED triggers when the 7-day rate drops by at least 15 pp below 90%", () => {
  const history = [];
  for (let day = 29; day >= 8; day -= 3) history.push(check("alpha", day, true));
  const recentResults = [false, false, true, false, false, true, false];
  for (let index = 0; index < recentResults.length; index += 1) history.push(check("alpha", 6 - index, recentResults[index]));
  const result = classifyReliabilityAlerts([source("alpha")], history, Date.parse(at(0)));
  assert.equal(result.length, 1);
  assert.equal(result[0].type, "degraded");
  assert.equal(result[0].week_rate, 43);
  assert.equal(result[0].delta, -57);
});

test("DEGRADED requires at least five checks in both comparison windows", () => {
  const history = [check("alpha", 28, true), check("alpha", 21, true), check("alpha", 14, true), check("alpha", 6, false), check("alpha", 5, true), check("alpha", 4, false), check("alpha", 3, true)];
  assert.deepEqual(classifyReliabilityAlerts([source("alpha")], history, Date.parse(at(3))), []);
});

test("DEGRADED does not trigger when the latest response rate is 90% or higher", () => {
  const history = [];
  for (let day = 29; day >= 8; day -= 2) history.push(check("alpha", day, true));
  for (let day = 6; day >= 0; day -= 1) history.push(check("alpha", day, true));
  assert.deepEqual(classifyReliabilityAlerts([source("alpha")], history, Date.parse(at(0))), []);
});

test("alerts are sorted by severity and isolated by source", () => {
  const history = [check("beta", 6, false), check("beta", 5, false), check("beta", 4, false), check("beta", 3, true), check("beta", 2, true), check("beta", 1, true), check("gamma", 2, false), check("gamma", 1, false), check("gamma", 0, false)];
  const result = classifyReliabilityAlerts([source("beta"), source("gamma"), source("delta")], history, Date.parse(at(0)));
  assert.deepEqual(result.map(item => item.type), ["critical", "recovered"]);
  assert.deepEqual(result.map(item => item.source_id), ["gamma", "beta"]);
});

test("invalid timestamps are ignored instead of affecting alert classification", () => {
  const history = [check("alpha", 2, false), check("alpha", 1, false), { source_id: "alpha", checked_at: "not-a-date", fetch_ok: false }];
  assert.deepEqual(classifyReliabilityAlerts([source("alpha")], history, Date.parse(at(0))), []);
});
