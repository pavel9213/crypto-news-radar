(function (root) {
  "use strict";

  const DAY_MS = 24 * 60 * 60 * 1000;

  function rate(checks) {
    if (!checks.length) return null;
    return checks.filter(item => item.fetch_ok === true).length / checks.length * 100;
  }

  function summarizeWindow(checks, now, days, minimumChecks, minimumSpanDays) {
    const cutoff = now - days * DAY_MS;
    const window = checks.filter(item => {
      const time = Date.parse(item.checked_at || "");
      return Number.isFinite(time) && time > cutoff && time <= now;
    });
    const times = window.map(item => Date.parse(item.checked_at)).sort((a, b) => a - b);
    const spanDays = times.length > 1 ? (times[times.length - 1] - times[0]) / DAY_MS : 0;
    const ready = window.length >= minimumChecks && spanDays >= minimumSpanDays;
    return {
      checks: window.length,
      successes: window.filter(item => item.fetch_ok === true).length,
      rate: rate(window),
      spanDays: Math.round(spanDays * 10) / 10,
      ready
    };
  }

  function calculate(checks, incidents, now) {
    const validChecks = (Array.isArray(checks) ? checks : []).filter(item =>
      item && Number.isFinite(Date.parse(item.checked_at || "")) && Date.parse(item.checked_at) <= now
    );
    const last30 = summarizeWindow(validChecks, now, 30, 14, 7);
    const last90 = summarizeWindow(validChecks, now, 90, 30, 21);
    const validIncidents = (Array.isArray(incidents) ? incidents : []).filter(item =>
      item && ["critical", "degraded"].includes(item.type) &&
      Number.isFinite(Date.parse(item.started_at || "")) && Date.parse(item.started_at) <= now
    );
    const incidents30 = validIncidents.filter(item => Date.parse(item.started_at) > now - 30 * DAY_MS);
    const incidents90 = validIncidents.filter(item => Date.parse(item.started_at) > now - 90 * DAY_MS);
    const critical = incidents90.filter(item => item.type === "critical").length;
    const degraded = incidents90.filter(item => item.type === "degraded").length;
    const active = incidents90.filter(item => item.status === "active").length;
    const penalty = Math.min(24, critical * 8 + degraded * 4 + active * 2);

    if (!last30.ready) {
      return {
        score: null, grade: "building-baseline", status: "provisional",
        rate30: last30.rate, rate90: last90.rate,
        checks30: last30.checks, checks90: last90.checks,
        span30: last30.spanDays, span90: last90.spanDays,
        incidents30: incidents30.length, incidents90: incidents90.length,
        penalty
      };
    }

    const reliability = last90.ready
      ? last30.rate * 0.65 + last90.rate * 0.35
      : last30.rate;
    const score = Math.max(0, Math.min(100, Math.round(reliability - penalty)));
    const grade = score >= 95 ? "excellent" : score >= 90 ? "strong" : score >= 80 ? "watch" : "poor";
    return {
      score, grade, status: last90.ready ? "rated" : "provisional",
      rate30: last30.rate, rate90: last90.rate,
      checks30: last30.checks, checks90: last90.checks,
      span30: last30.spanDays, span90: last90.spanDays,
      incidents30: incidents30.length, incidents90: incidents90.length,
      penalty
    };
  }

  root.SourceReliability = { calculate };
})(globalThis);
