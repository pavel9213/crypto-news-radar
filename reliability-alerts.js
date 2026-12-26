function classifyReliabilityAlerts(sources, history, latestCheckTime) {
  const dayMs = 24 * 60 * 60 * 1000;
  return (Array.isArray(sources) ? sources : []).map(source => {
    const checks = (Array.isArray(history) ? history : [])
      .filter(check => check.source_id === source.source_id && Number.isFinite(Date.parse(check.checked_at || "")))
      .sort((left, right) => Date.parse(left.checked_at) - Date.parse(right.checked_at));
    const recent = checks.slice(-3);
    const previous = checks.slice(-6, -3);
    const recentAllFailed = recent.length === 3 && recent.every(check => check.fetch_ok !== true);
    const recentAllOk = recent.length === 3 && recent.every(check => check.fetch_ok === true);
    const previousAllFailed = previous.length === 3 && previous.every(check => check.fetch_ok !== true);
    const weekChecks = checks.filter(check => {
      const timestamp = Date.parse(check.checked_at);
      return timestamp > latestCheckTime - 7 * dayMs && timestamp <= latestCheckTime;
    });
    const baselineChecks = checks.filter(check => {
      const timestamp = Date.parse(check.checked_at);
      return timestamp > latestCheckTime - 30 * dayMs && timestamp <= latestCheckTime - 7 * dayMs;
    });
    const rate = list => list.length
      ? Math.round(list.filter(check => check.fetch_ok === true).length / list.length * 100) : null;
    const weekRate = rate(weekChecks);
    const baselineRate = rate(baselineChecks);
    const delta = weekRate === null || baselineRate === null ? null : weekRate - baselineRate;
    if (recentAllFailed) {
      return { source_id: source.source_id, type: "critical", priority: 3, latest_checked_at: checks[checks.length - 1].checked_at };
    }
    if (weekChecks.length >= 5 && baselineChecks.length >= 5 && delta !== null && delta <= -15 && weekRate < 90) {
      return { source_id: source.source_id, type: "degraded", priority: 2, week_rate: weekRate, delta };
    }
    if (recentAllOk && previousAllFailed) {
      return { source_id: source.source_id, type: "recovered", priority: 1 };
    }
    return null;
  }).filter(Boolean).sort((left, right) => right.priority - left.priority);
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { classifyReliabilityAlerts };
} else if (typeof globalThis !== "undefined") {
  globalThis.classifyReliabilityAlerts = classifyReliabilityAlerts;
}
