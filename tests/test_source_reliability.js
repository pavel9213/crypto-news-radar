const test = require("node:test");
const assert = require("node:assert/strict");
require("../source-reliability.js");

const { calculate } = globalThis.SourceReliability;
const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse("2026-12-28T00:00:00Z");

function checks(days, success = true) {
  return days.map((day, index) => ({
    source_id: "alpha",
    checked_at: new Date(now - day * DAY + index * 1000).toISOString(),
    fetch_ok: success,
  }));
}

test("requires enough checks and coverage before showing a score", () => {
  const result = calculate(checks([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]), [], now);
  assert.equal(result.score, null);
  assert.equal(result.status, "provisional");
});

test("shows a provisional 30-day score while 90-day history is still building", () => {
  const result = calculate(checks(Array.from({ length: 20 }, (_, i) => 1 + i * 0.6)), [], now);
  assert.equal(result.status, "provisional");
  assert.equal(result.score, 100);
  assert.equal(result.rate30, 100);
  assert.equal(result.rate90, 100);
});

test("uses 30-day and 90-day rates once the longer baseline is mature", () => {
  const sample = [
    ...checks(Array.from({ length: 30 }, (_, i) => 1 + i * 0.7), true),
    ...checks(Array.from({ length: 20 }, (_, i) => 35 + i * 2.5), false),
  ];
  const result = calculate(sample, [], now);
  assert.equal(result.status, "rated");
  assert.equal(result.score, 87);
  assert.equal(result.grade, "watch");
});

test("applies capped penalties for critical, degraded and active incidents", () => {
  const incidents = [
    { type: "critical", started_at: new Date(now - DAY).toISOString(), status: "active" },
    { type: "degraded", started_at: new Date(now - 2 * DAY).toISOString(), status: "resolved" },
    { type: "critical", started_at: new Date(now - 3 * DAY).toISOString(), status: "resolved" },
    { type: "critical", started_at: new Date(now - 4 * DAY).toISOString(), status: "resolved" },
  ];
  const result = calculate(checks(Array.from({ length: 20 }, (_, i) => 1 + i * 0.6)), incidents, now);
  assert.equal(result.penalty, 24);
  assert.equal(result.score, 76);
  assert.equal(result.incidents30, 4);
});

test("ignores incidents and checks outside the selected time horizon or in the future", () => {
  const sample = checks(Array.from({ length: 20 }, (_, i) => 1 + i * 0.6));
  sample.push({ checked_at: new Date(now + DAY).toISOString(), fetch_ok: false });
  const incidents = [
    { type: "critical", started_at: new Date(now - 100 * DAY).toISOString(), status: "resolved" },
    { type: "unknown", started_at: new Date(now - DAY).toISOString(), status: "active" },
  ];
  const result = calculate(sample, incidents, now);
  assert.equal(result.score, 100);
  assert.equal(result.incidents90, 0);
});

test("returns a baseline for an empty source", () => {
  const result = calculate([], [], now);
  assert.equal(result.score, null);
  assert.equal(result.grade, "building-baseline");
});
