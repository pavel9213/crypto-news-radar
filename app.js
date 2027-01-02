const DATA_URL = "https://raw.githubusercontent.com/pavel9213/crypto-news-radar/main/data/news.json";
const $ = (selector) => document.querySelector(selector);
const state = { events: [], query: "", project: "", topic: "", signal: "", language: "", trust: "" };
const WATCHED_PROJECTS = [
  "INK", "Soneium", "Base", "Linea", "Ethereum", "Bitcoin", "Solana",
  "Arbitrum", "Optimism", "Polygon", "Avalanche", "Canton", "Plume",
  "Stable", "Somnia", "Kite AI", "Malda", "MYID"
];

const PROJECT_RULES = [
  ["INK", /(?:\$INK|\binkonchain\b|\bink network\b)/i],
  ["Soneium", /\bsoneium\b/i],
  ["Base", /(?:\bbase chain\b|\bbase network\b|\bon base\b|\bbase blockchain\b)/i],
  ["Linea", /\blinea\b/i],
  ["Ethereum", /\bethereum\b|\beth\b/i],
  ["Bitcoin", /\bbitcoin\b|\bbtc\b/i],
  ["Solana", /\bsolana\b|\bsol\b/i],
  ["Arbitrum", /\barbitrum\b/i],
  ["Optimism", /\boptimism\b|\bop mainnet\b/i],
  ["Polygon", /\bpolygon\b|\bpol token\b/i],
  ["Avalanche", /\bavalanche\b|\bavax\b/i],
  ["Canton", /\bcanton network\b|\bcanton blockchain\b/i],
  ["Plume", /\bplume network\b|\bplume blockchain\b/i],
  ["Stable", /\bstablecoin\b|\bstable chain\b|\bstable network\b/i],
  ["Somnia", /\bsomnia\b/i],
  ["Kite AI", /\bkite ai\b/i],
  ["Malda", /\bmalda\b/i],
  ["MYID", /\bmyid\b/i]
];

function getProjects(event) {
  const sourceProjects = {
    "ink-kraken-blog": "INK",
    "soneium-official-blog": "Soneium",
    "base-official-blog": "Base",
    "linea-official-blog": "Linea"
  };
  const fromSource = sourceProjects[event.source_id];
  const text = [event.title, event.summary, event.source_name].join(" ");
  const detected = PROJECT_RULES.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  return [...new Set([...(fromSource ? [fromSource] : []), ...detected])];
}

const SIGNAL_RULES = [
  ["tge", /\b(tge|token generation event|token launch|launch(?:es|ed|ing)? (?:its )?(?:native )?token|token goes live)\b/i],
  ["airdrop", /\b(airdrop|air drop|claim tokens|claim window)\b/i],
  ["snapshot", /\b(snapshot|points snapshot|eligibility snapshot)\b/i],
  ["security", /\b(exploit|hacked?|hackers?|breach|vulnerabilit(?:y|ies)|drained|compromised|security incident|phishing attack)\b/i],
  ["regulation", /\b(regulat(?:ion|ory)|sec |cftc|lawsuit|legislation|court ruling|compliance|ban(?:ned)?|approved by the sec)\b/i],
  ["unconfirmed", /\b(rumou?rs?|unconfirmed|unverified|speculation|allegedly|not confirmed)\b/i]
];

function getSignals(event) {
  const text = [event.title, event.summary].join(" ");
  return SIGNAL_RULES.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

function signalLabel(signal) {
  return ({
    tge: "TGE / token launch",
    airdrop: "Airdrop",
    snapshot: "Snapshot",
    security: "Security alert",
    regulation: "Regulation",
    unconfirmed: "Unconfirmed"
  })[signal] || signal;
}

function safeDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function storyHref(event) { return event.story_group_id && Number(event.story_group_size) > 1 ? `events/${encodeURIComponent(event.story_group_id)}.html` : `story.html?id=${encodeURIComponent(event.id || "")}`; }

function groupRelatedStories(events) {
  const groups = new Map();
  events.forEach(event => {
    const key = event.story_group_id || `single:${event.id || event.url}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  });
  return [...groups.values()].map(members => {
    const sorted = [...members].sort((a, b) =>
      new Date(b.published_at || b.collected_at || 0) - new Date(a.published_at || a.collected_at || 0)
    );
    const representative = [...members].sort((a, b) =>
      (b.source_trust === "primary" ? 1 : 0) - (a.source_trust === "primary" ? 1 : 0)
      || Number(Boolean(b.summary)) - Number(Boolean(a.summary))
      || Number(Boolean(b.image_url)) - Number(Boolean(a.image_url))
    )[0];
    return { event: representative, members: sorted, timestamp: new Date(sorted[0].published_at || sorted[0].collected_at || 0).getTime() };
  }).sort((a, b) => b.timestamp - a.timestamp);
}

function renderCoverage(members) {
  if (!members || members.length < 2) return "";
  const links = members.map(member =>
    `<a href="${escapeHtml(member.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(member.source_name || "Source")}</a>`
  ).join("");
  const groupId = members[0].story_group_id;
  const detail = groupId ? `<a class="coverage-detail-link" href="events/${encodeURIComponent(groupId)}.html">View full coverage →</a>` : "";
  const growthSources = Array.isArray(members[0].coverage_growth_sources) ? members[0].coverage_growth_sources : [];
  const growth = growthSources.length
    ? `<span class="coverage-growth">NEW THIS SCAN · +${growthSources.length} ${growthSources.length === 1 ? "SOURCE" : "SOURCES"}: ${escapeHtml(growthSources.join(", "))}</span>`
    : "";
  return `<div class="coverage-row"><span>ALSO COVERED BY</span>${links}${growth}${detail}</div>`;
}

function renderStoryImage(event, variant = "") {
  const image = event.image_url
    ? `<img src="${escapeHtml(event.image_url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : "";
  return `<div class="story-image ${variant}"><span>CRYPTO NEWS RADAR</span>${image}</div>`;
}

document.addEventListener("error", (event) => {
  if (event.target instanceof HTMLImageElement && event.target.closest(".story-image")) {
    event.target.remove();
  }
}, true);

function fillSelect(select, values, label) {
  const current = select.value;
  select.replaceChildren(new Option(label, ""));
  [...new Set(values.filter(Boolean))].sort().forEach((value) => {
    select.add(new Option(value.replaceAll("-", " "), value));
  });
  if ([...select.options].some((option) => option.value === current)) select.value = current;
}

function getFilteredEvents() {
  return state.events.filter((event) => {
    const text = [event.title, event.summary, event.source_name, ...(event.topics || [])].join(" ").toLowerCase();
    return (!state.query || text.includes(state.query.toLowerCase()))
      && (!state.project || getProjects(event).includes(state.project))
      && (!state.topic || (event.topics || []).includes(state.topic))
      && (!state.signal || getSignals(event).includes(state.signal))
      && (!state.language || event.language === state.language)
      && (!state.trust || event.source_trust === state.trust);
  });
}

function renderMarketPulse(events) {
  const host = $("#market-pulse-grid");
  if (!events.length) {
    host.innerHTML = '<p class="loading-note">No current data for this selection.</p>';
    return;
  }
  const topicCounts = new Map();
  const signalCounts = new Map();
  events.forEach(event => {
    (event.topics || []).forEach(topic => topicCounts.set(topic, (topicCounts.get(topic) || 0) + 1));
    getSignals(event).forEach(signal => signalCounts.set(signal, (signalCounts.get(signal) || 0) + 1));
  });
  const topics = [...topicCounts.entries()].sort((a,b) => b[1]-a[1]).slice(0,4);
  const signals = [...signalCounts.entries()].sort((a,b) => b[1]-a[1]).slice(0,3);
  const primary = events.filter(event => event.source_trust === "primary").length;
  const cards = topics.map(([name,count]) => `<article class="pulse-topic"><span class="pulse-label">TOPIC</span><strong>${escapeHtml(name)}</strong><span class="pulse-count">${count} <small>stories</small></span><span class="pulse-meter"><i style="width:${Math.max(8,Math.round(count/events.length*100))}%"></i></span></article>`).join("");
  const alertText = signals.length ? signals.map(([name,count]) => `<span>${escapeHtml(signalLabel(name))} <b>${count}</b></span>`).join("") : '<span>No tracked signal keywords detected</span>';
  host.innerHTML = `${cards}<article class="pulse-summary"><span class="pulse-label">SOURCE MIX</span><strong>${Math.round(primary/events.length*100)}%</strong><span class="pulse-caption">Primary-source coverage</span><div class="pulse-signal-list">${alertText}</div></article>`;
}

function radarPickScore(event) {
  const timestamp = new Date(event.published_at || event.collected_at || 0).getTime();
  const ageHours = Number.isFinite(timestamp) && timestamp > 0 ? Math.max(0, (Date.now() - timestamp) / 3600000) : Infinity;
  const signals = getSignals(event);
  return (event.source_trust === "primary" ? 3 : 0)
    + Math.min(signals.length, 2) * 2
    + (event.summary ? 1 : 0)
    + (ageHours <= 24 ? 2 : ageHours <= 72 ? 1 : 0);
}

function renderRadarPicks(events) {
  const host = $("#radar-picks-grid");
  const picks = groupRelatedStories(events)
    .map(group => ({ ...group, score: Math.max(...group.members.map(radarPickScore)) }))
    .sort((a, b) => b.score - a.score || b.timestamp - a.timestamp)
    .slice(0, 3);
  if (!picks.length) {
    host.innerHTML = '<p class="radar-picks-empty">No stories match the current filters.</p>';
    return;
  }
  host.innerHTML = picks.map(({ event, members, score }, index) => {
    const signals = getSignals(event);
    const badges = signals.length
      ? signals.map(signal => `<span class="signal-pill signal-${escapeHtml(signal)}">${escapeHtml(signalLabel(signal))}</span>`).join("")
      : '<span class="signal-pill">General coverage</span>';
    const trust = event.source_trust === "primary" ? "Primary source" : "Media report";
    return `<article class="radar-pick">
      ${renderStoryImage(event, "story-image-pick")}
      <div class="radar-pick-rank"><span>RADAR PICK 0${index + 1}</span><span class="radar-pick-score">SIGNAL SCORE ${score}</span></div>
      <h3><a href="${escapeHtml(storyHref(event))}">${escapeHtml(event.title)}</a></h3>
      ${event.summary ? `<p class="radar-pick-summary">${escapeHtml(event.summary)}</p>` : ""}
      <div class="radar-pick-signals">${badges}</div>
      <div class="radar-pick-footer"><strong>${escapeHtml(event.source_name || "News source")}</strong><span>· ${trust}</span><span>· ${escapeHtml(safeDate(event.published_at || event.collected_at))}</span><a href="${escapeHtml(event.url)}" target="_blank" rel="noopener noreferrer">Original ↗</a></div>${renderCoverage(members)}
    </article>`;
  }).join("");
}

function renderTopStories(events) {
  const host = $("#top-stories-grid");
  if (!events.length) {
    host.innerHTML = '<p class="loading-note">No headlines match the current filters.</p>';
    return;
  }
  const top = groupRelatedStories(events).slice(0, 4);
  const leadGroup = top[0];
  const lead = leadGroup.event;
  const leadTopic = (lead.topics || ["Market"])[0] || "Market";
  const leadSummary = lead.summary ? escapeHtml(lead.summary) : "Open the original report for the full story and source context.";
  const side = top.slice(1).map((group) => {
    const event = group.event;
    const topic = (event.topics || ["Latest"])[0] || "Latest";
    return `<article class="top-side-item">${renderStoryImage(event, "story-image-side")}<div class="top-side-copy"><span class="story-category">${escapeHtml(topic)}</span><h3><a href="${escapeHtml(storyHref(event))}">${escapeHtml(event.title)}</a></h3><p>${escapeHtml(event.source_name || "News source")} · ${escapeHtml(safeDate(event.published_at || event.collected_at))}</p>${renderCoverage(group.members)}</div></article>`;
  }).join("");
  host.innerHTML = `<article class="top-feature">${renderStoryImage(lead, "story-image-feature")}<span class="story-category">${escapeHtml(leadTopic)} · TOP STORY</span><h3><a href="${escapeHtml(storyHref(lead))}">${escapeHtml(lead.title)}</a></h3><p>${leadSummary}</p><div class="top-byline">${escapeHtml(lead.source_name || "News source")} · ${escapeHtml(safeDate(lead.published_at || lead.collected_at))} · <a href="${escapeHtml(lead.url)}" target="_blank" rel="noopener noreferrer">Read original report ↗</a></div>${renderCoverage(leadGroup.members)}</article><div class="top-side">${side || '<p class="loading-note">More headlines are on the way.</p>'}</div>`;
}

function renderTrendingEvents(events) {
  const section = $("#trending-events");
  const host = $("#trending-events-grid");
  const trending = groupRelatedStories(events)
    .filter(group => group.members.length > 1)
    .map(group => {
      const publishers = [...new Map(group.members.map(member => [
        member.source_id || member.source_name || member.url,
        member.source_name || "News source"
      ])).values()];
      return { ...group, publishers };
    })
    .filter(group => group.publishers.length > 1)
    .sort((a, b) => b.publishers.length - a.publishers.length || b.timestamp - a.timestamp)
    .slice(0, 3);

  section.hidden = trending.length === 0;
  if (!trending.length) {
    host.replaceChildren();
    return;
  }

  host.innerHTML = trending.map(({ event, members, publishers, timestamp }, index) => {
    const sourceChips = publishers.slice(0, 4)
      .map(name => `<span class="trending-source">${escapeHtml(name)}</span>`).join("");
    const extraSources = publishers.length > 4
      ? `<span class="trending-source trending-source-extra">+${publishers.length - 4}</span>` : "";
    const summary = event.summary
      ? escapeHtml(event.summary)
      : "Open the event file to compare the original reports and their timelines.";
    const updated = timestamp ? safeDate(new Date(timestamp).toISOString()) : "Date unavailable";
    const now = Date.now();
    const momentum = [24, 48, 72].map(hours => {
      const cutoff = now - hours * 60 * 60 * 1000;
      const sources = new Set(members.filter(member => {
        const published = Date.parse(member.published_at || "");
        return Number.isFinite(published) && published <= now && published >= cutoff;
      }).map(member => member.source_id || member.source_name || member.url));
      return { hours, count: sources.size };
    });
    const peak = Math.max(1, ...momentum.map(item => item.count));
    const momentumMarkup = `<div class="event-momentum" aria-label="Distinct publishers reporting in the last 24, 48 and 72 hours">
      <div class="event-momentum-heading"><span>REPORTING MOMENTUM</span><span>NEW PUBLISHERS BY PUBLISH DATE</span></div>
      <div class="event-momentum-bars">${momentum.map(item => `<div class="event-momentum-row"><span>${item.hours}H</span><span class="event-momentum-track"><span style="width:${Math.round(item.count / peak * 100)}%"></span></span><strong>${item.count}</strong></div>`).join("")}</div>
    </div>`;
    return `<article class="trending-event">
      <div class="trending-event-top"><span>0${index + 1} / MULTI-SOURCE</span><strong>${publishers.length} publishers</strong></div>
      <h3><a href="${escapeHtml(storyHref(event))}">${escapeHtml(event.title)}</a></h3>
      <p class="trending-event-summary">${summary}</p>
      ${momentumMarkup}
      <div class="trending-sources">${sourceChips}${extraSources}</div>
      <div class="trending-event-footer"><span>${members.length} reports · Updated ${escapeHtml(updated)}</span><a href="${escapeHtml(storyHref(event))}">Explore coverage ↗</a></div>
    </article>`;
  }).join("");
}

function render() {
  const events = getFilteredEvents();
  const grouped = groupRelatedStories(events);
  renderTopStories(events);
  renderRadarPicks(events);
  renderTrendingEvents(events);
  renderMarketPulse(events);
  $("#result-count").textContent = `${grouped.length} story groups · ${events.length} source reports`;
  $("#news-grid").innerHTML = grouped.map(({ event, members }) => {
    const topic = (event.topics || ["other"])[0] || "other";
    const published = safeDate(event.published_at);
    const summary = event.summary ? `<p class="story-summary">${escapeHtml(event.summary)}</p>` : "";
    const projects = getProjects(event);
    const signals = getSignals(event);
    const projectBadges = projects.slice(0, 2).map((project) =>
      `<span class="project-pill">${escapeHtml(project)}</span>`
    ).join("");
    const trustLabel = event.source_trust === "primary" ? "Primary source" : "Media report";
    const trustClass = event.source_trust === "primary" ? "trust-primary" : "trust-media";
    const signalBadges = signals.slice(0, 2).map((signal) =>
      `<span class="signal-pill signal-${escapeHtml(signal)}">${escapeHtml(signalLabel(signal))}</span>`
    ).join("");
    return `<article class="story">
      ${renderStoryImage(event, "story-image-card")}
      <div class="story-meta"><span class="topic-pill">${escapeHtml(topic)}</span><span>${escapeHtml(published)}</span></div>
      ${projectBadges ? `<div class="project-row">${projectBadges}</div>` : ""}
      ${signalBadges ? `<div class="signal-row">${signalBadges}</div>` : ""}
      <h3><a href="${escapeHtml(storyHref(event))}">${escapeHtml(event.title)}</a></h3>
      ${summary}
      <div class="story-footer"><span>${escapeHtml(event.source_name || "Unknown source")} <span class="trust-label ${trustClass}">${trustLabel}</span></span><a href="${escapeHtml(event.url)}" target="_blank" rel="noopener noreferrer">Read source ↗</a></div>
      ${renderCoverage(members)}
    </article>`;
  }).join("");
  $("#empty-state").hidden = events.length !== 0;
  $("#news-grid").hidden = events.length === 0;
  if (state.events.length) $("#status").hidden = true;
}

const SOURCE_NAMES = {
  "coindesk": "CoinDesk", "cointelegraph": "Cointelegraph",
  "ethereum-blog": "Ethereum Foundation", "bitcoin-magazine": "Bitcoin Magazine",
  "decrypt": "Decrypt", "nasa-technology": "NASA Technology",
  "soneium-official-blog": "Soneium", "base-official-blog": "Base",
  "linea-official-blog": "Linea", "ink-kraken-blog": "Kraken Blog — Ink"
};

function renderSourceHealth(sources, generatedAt, sourceHistory = [], ratingHistory = [], alertHistory = []) {
  const grid = $("#source-health-grid");
  if (!Array.isArray(sources) || !sources.length) {
    grid.innerHTML = '<p class="source-health-empty">No source health data is available in this collection.</p>';
    $("#source-health-summary").textContent = "No checks available";
    $("#source-health-updated").textContent = "";
    return;
  }
  const healthy = sources.filter(source => source.ok && Number(source.items) > 0).length;
  const warnings = sources.filter(source => !source.ok && !source.error).length;
  const errors = sources.filter(source => Boolean(source.error)).length;
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  $("#source-health-summary").textContent = `${healthy}/${sources.length} sources operational · ${warnings} warnings · ${errors} errors`;
  grid.innerHTML = sources.map(source => {
    const isHealthy = Boolean(source.ok && Number(source.items) > 0);
    const hasError = Boolean(source.error);
    const status = isHealthy ? "Operational" : hasError ? "Connection error" : "No stories found";
    const statusClass = isHealthy ? "healthy" : hasError ? "failed" : "warning";
    const name = SOURCE_NAMES[source.source_id] || source.source_id.replaceAll("-", " ");
    const detail = isHealthy ? `${Number(source.items)} stories collected in latest scan`
      : hasError ? escapeHtml(source.error) : "Feed responded, but no article links were collected";
    const recent = state.events.filter(event => event.source_id === source.source_id && (() => {
      const published = Date.parse(event.published_at || event.collected_at || "");
      return Number.isFinite(published) && published <= Date.now() && published >= cutoff;
    })());
    const summaries = recent.filter(event => Boolean(String(event.summary || "").trim())).length;
    const summaryRate = recent.length ? Math.round(summaries / recent.length * 100) : null;
    const trust = recent.find(event => event.source_trust)?.source_trust;
    const sourceType = trust === "primary" ? "Official / primary" : trust === "media" ? "News media" : "Type unavailable";
    const checks = (Array.isArray(sourceHistory) ? sourceHistory : []).filter(check =>
      check.source_id === source.source_id && (() => {
        const checked = Date.parse(check.checked_at || "");
        return Number.isFinite(checked) && checked <= Date.now() && checked >= cutoff;
      })()
    );
    const successfulChecks = checks.filter(check => check.fetch_ok === true).length;
    const responseRate = checks.length ? Math.round(successfulChecks / checks.length * 100) : null;
    const feedReliability = responseRate === null
      ? "Feed history is starting"
      : `Feed responses: ${responseRate}% (${successfulChecks}/${checks.length} checks)`;
    const checksByDay = new Map();
    checks.forEach(check => {
      const day = String(check.checked_at || "").slice(0, 10);
      if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(day)) return;
      if (!checksByDay.has(day)) checksByDay.set(day, []);
      checksByDay.get(day).push(check);
    });
    const today = new Date();
    const timelineDays = Array.from({ length: 30 }, (_, index) => {
      const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 29 + index));
      const key = date.toISOString().slice(0, 10);
      const dayChecks = checksByDay.get(key) || [];
      const ok = dayChecks.filter(check => check.fetch_ok === true).length;
      const failed = dayChecks.length - ok;
      const status = !dayChecks.length ? "no-data" : failed === 0 ? "success" : ok === 0 ? "failure" : "mixed";
      const label = !dayChecks.length ? `${key}: no check recorded`
        : `${key}: ${ok} successful, ${failed} failed feed checks`;
      return `<span class="source-history-day ${status}" title="${label}" aria-label="${label}"><b>${date.getUTCDate()}</b></span>`;
    }).join("");
    const timeline = `<div class="source-history"><div class="source-history-label"><span>30-DAY ACTIVITY CALENDAR</span><span>${checks.length} checks</span></div><div class="source-history-days" role="img" aria-label="Daily feed check calendar for ${escapeHtml(name)} over the last 30 days">${timelineDays}</div><div class="source-history-legend"><span><i class="success"></i>All checks passed</span><span><i class="mixed"></i>Mixed</span><span><i class="failure"></i>All failed</span><span><i class="no-data"></i>No checks</span></div></div>`;
    const profile = `<div class="source-profile"><span>${recent.length} reports · last 30 days*</span><span>${summaryRate === null ? "Summary data n/a" : `${summaryRate}% with summaries`}</span><span>${sourceType}</span><span>${feedReliability}</span>${timeline}</div>`;
    return `<article class="source-health-card">
      <div class="source-health-card-top"><strong>${escapeHtml(name)}</strong><span class="health-dot ${statusClass}" aria-label="${status}"></span></div>
      <span class="source-health-status ${statusClass}">${status}</span><p>${detail}</p>
      ${profile}
    </article>`;
  }).join("");
  $("#source-health-updated").textContent = `${generatedAt ? `Last checked: ${safeDate(generatedAt)}` : "Check time unavailable"} · *Counts reflect the currently stored feed sample, not a complete historical archive.`;
  renderAvailabilityReport(sources, sourceHistory, cutoff, ratingHistory, alertHistory);
}

function renderAvailabilityReport(sources, sourceHistory, cutoff, ratingHistory = [], alertHistory = []) {
  const target = $("#source-availability-report");
  const allHistory = (Array.isArray(sourceHistory) ? sourceHistory : []).filter(check => {
    const checked = Date.parse(check.checked_at || "");
    return Number.isFinite(checked) && checked <= Date.now() && checked >= Date.now() - 90 * 24 * 60 * 60 * 1000;
  });
  const history = allHistory.filter(check => Date.parse(check.checked_at || "") >= cutoff);
  const minimumChecks = 14;
  const totalFailures = history.filter(check => check.fetch_ok !== true).length;
  const totalSuccesses = history.length - totalFailures;
  const overallRate = history.length ? Math.round(totalSuccesses / history.length * 100) : null;
  const latestCheckTime = history.reduce((latest, check) => {
    const timestamp = Date.parse(check.checked_at || "");
    return Number.isFinite(timestamp) ? Math.max(latest, timestamp) : latest;
  }, 0);
  const dayMs = 24 * 60 * 60 * 1000;
  const last24 = history.filter(check => {
    const timestamp = Date.parse(check.checked_at || "");
    return timestamp > latestCheckTime - dayMs && timestamp <= latestCheckTime;
  });
  const previous24 = history.filter(check => {
    const timestamp = Date.parse(check.checked_at || "");
    return timestamp > latestCheckTime - 2 * dayMs && timestamp <= latestCheckTime - dayMs;
  });
  const last24Rate = last24.length
    ? Math.round(last24.filter(check => check.fetch_ok === true).length / last24.length * 100) : null;
  const previous24Rate = previous24.length
    ? Math.round(previous24.filter(check => check.fetch_ok === true).length / previous24.length * 100) : null;
  const last24Delta = last24Rate === null || previous24Rate === null ? null : last24Rate - previous24Rate;
  const last24Label = last24Rate === null ? "—" : last24Rate + "%" +
    (last24Delta === null ? " · baseline" : " · " + (last24Delta > 0 ? "+" : "") + last24Delta + " pp");
  const completeSources = sources.filter(source =>
    history.filter(check => check.source_id === source.source_id).length >= minimumChecks
  ).length;
  const summary = '<div class="availability-summary">' +
    '<div><strong>' + history.length + '</strong><span>Recorded checks · 30 days</span></div>' +
    '<div><strong>' + (overallRate === null ? "—" : overallRate + "%") + '</strong><span>Overall response rate</span></div>' +
    '<div><strong>' + last24Label + '</strong><span>Latest 24h vs previous 24h</span></div>' +
    '<div><strong>' + totalFailures + '</strong><span>Failed checks · 30 days</span></div>' +
    '<div><strong>' + completeSources + '/' + sources.length + '</strong><span>Sources with 14+ checks</span></div>' +
    '</div>';
  const dailyChecks = new Map();
  history.forEach(check => {
    const day = check.checked_at.slice(0, 10);
    if (!dailyChecks.has(day)) dailyChecks.set(day, []);
    dailyChecks.get(day).push(check);
  });
  const dailyTrend = [...dailyChecks.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const dailyMarkup = dailyTrend.length
    ? '<div class="availability-daily-trend">' +
      dailyTrend.map(([day, checks]) => {
        const ok = checks.filter(check => check.fetch_ok === true).length;
        const rate = Math.round(ok / checks.length * 100);
        return '<div class="availability-day"><div class="availability-day-bar"><i style="height:' + rate + '%"></i></div>' +
          '<strong>' + rate + '%</strong><span>' + escapeHtml(day.slice(5)) + '</span>' +
          '<small>' + ok + '/' + checks.length + ' OK</small></div>';
      }).join("") + '</div>'
    : '<p class="availability-no-checks">No daily history yet.</p>';
  const orderedHistory = [...history].sort((left, right) =>
    Date.parse(left.checked_at) - Date.parse(right.checked_at)
  );
  const incidents = orderedHistory.filter(check => check.fetch_ok !== true).map(check => {
    const nextCheck = orderedHistory.find(candidate =>
      candidate.source_id === check.source_id &&
      Date.parse(candidate.checked_at) > Date.parse(check.checked_at)
    );
    const name = SOURCE_NAMES[check.source_id] || check.source_id.replaceAll("-", " ");
    const recovered = nextCheck && nextCheck.fetch_ok === true;
    const recoveryLabel = recovered
      ? "Next recorded check succeeded · " + safeDate(nextCheck.checked_at)
      : nextCheck ? "Next recorded check also failed" : "Awaiting a later check";
    return '<div class="availability-incident">' +
      '<strong>' + escapeHtml(name) + '</strong>' +
      '<span>' + escapeHtml(safeDate(check.checked_at)) + '</span>' +
      '<span class="availability-incident-state ' + (recovered ? "recovered" : "unresolved") + '">' +
      (recovered ? "Recovered on next check" : nextCheck ? "Repeated failure" : "No later check") + '</span>' +
      '<small>' + escapeHtml(recoveryLabel) + '</small></div>';
  });
  const incidentsMarkup = '<div class="availability-incidents">' +
    '<div class="availability-history-heading"><strong>Recorded feed incidents</strong><span>Failed checks · 30 days</span></div>' +
    (incidents.length ? incidents.slice(-8).reverse().join("") :
      '<p class="availability-no-checks">No failed feed checks recorded in this period.</p>') +
    '</div>';

  const validRatingSnapshots = (Array.isArray(ratingHistory) ? ratingHistory : [])
    .filter(snapshot => Number.isFinite(Date.parse(snapshot.checked_at || "")) && Array.isArray(snapshot.sources))
    .sort((left, right) => Date.parse(left.checked_at) - Date.parse(right.checked_at));

  const reliabilityAlerts = classifyReliabilityAlerts(sources, history, latestCheckTime);
  const reliabilityAlertsMarkup = '<div class="reliability-alerts-panel">' +
    '<div class="availability-history-heading"><strong>Source reliability alerts</strong><span>Rule-based · derived from feed checks</span></div>' +
    (reliabilityAlerts.length
      ? '<div class="reliability-alerts-list">' + reliabilityAlerts.map(alert => {
        const name = SOURCE_NAMES[alert.source_id] || alert.source_id.replaceAll("-", " ");
        if (alert.type === "critical") {
          return '<div class="reliability-alert critical"><span class="reliability-alert-tag">CRITICAL</span>' +
            '<div><strong>' + escapeHtml(name) + '</strong><p>Last 3 consecutive feed checks failed. Latest check: ' +
            escapeHtml(safeDate(alert.latest_checked_at)) + '.</p></div></div>';
        }
        if (alert.type === "degraded") {
          return '<div class="reliability-alert degraded"><span class="reliability-alert-tag">DEGRADED</span>' +
            '<div><strong>' + escapeHtml(name) + '</strong><p>7-day response rate fell to ' + alert.week_rate +
            '% (' + (alert.delta > 0 ? "+" : "") + alert.delta + ' pp vs previous 23 days).</p></div></div>';
        }
        return '<div class="reliability-alert recovered"><span class="reliability-alert-tag">RECOVERED</span>' +
          '<div><strong>' + escapeHtml(name) + '</strong><p>3 consecutive successful checks after 3 failed checks. Keep monitoring.</p></div></div>';
      }).join("") + '</div>'
      : '<p class="reliability-alerts-clear">No active reliability alerts. All monitored sources are within current thresholds.</p>') +
    '<p class="availability-note">Critical = 3 consecutive failed checks. Degraded = at least 5 checks in each comparison window, with a 7-day response rate below 90% and a drop of 15+ percentage points. Recovered = 3 successful checks after 3 consecutive failures. These alerts measure feed availability, not content accuracy.</p>' +
    '</div>';

  const validAlertIncidents = (Array.isArray(alertHistory) ? alertHistory : [])
    .filter(item => item && ["critical", "degraded"].includes(item.type)
      && Number.isFinite(Date.parse(item.started_at || "")))
    .sort((left, right) => Date.parse(right.started_at) - Date.parse(left.started_at));
  const alertCutoff30 = Date.now() - 30 * dayMs;
  const alertCutoff90 = Date.now() - 90 * dayMs;
  const alertSummaryRows = sources.map(source => {
    const sourceIncidents = validAlertIncidents.filter(item => item.source_id === source.source_id);
    const count30 = sourceIncidents.filter(item => Date.parse(item.started_at) >= alertCutoff30).length;
    const count90 = sourceIncidents.filter(item => Date.parse(item.started_at) >= alertCutoff90).length;
    const active = sourceIncidents.filter(item => item.status === "active").length;
    const latest = sourceIncidents[0];
    const name = SOURCE_NAMES[source.source_id] || source.source_id.replaceAll("-", " ");
    return '<div class="alert-history-summary-row"><strong>' + escapeHtml(name) + '</strong>' +
      '<span>' + active + '</span><span>' + count30 + '</span><span>' + count90 + '</span>' +
      '<span>' + (latest ? escapeHtml(safeDate(latest.started_at)) : "—") + '</span></div>';
  }).join("");
  const formatIncidentDuration = (start, end) => {
    const elapsed = Math.max(0, (Date.parse(end || "") - Date.parse(start || "")) / 60000);
    if (!Number.isFinite(elapsed)) return "Duration unavailable";
    if (elapsed < 60) return Math.round(elapsed) + "m observed";
    if (elapsed < 1440) return Math.floor(elapsed / 60) + "h " + Math.round(elapsed % 60) + "m observed";
    return Math.floor(elapsed / 1440) + "d " + Math.floor((elapsed % 1440) / 60) + "h observed";
  };
  const recentAlertIncidents = validAlertIncidents.slice(0, 12).map(item => {
    const name = SOURCE_NAMES[item.source_id] || item.source_id.replaceAll("-", " ");
    const active = item.status === "active";
    const stateLabel = active ? "ACTIVE" : item.resolution === "recovered" ? "RECOVERED" : "CLEARED";
    const stateClass = active ? "active" : item.resolution === "recovered" ? "recovered" : "cleared";
    const end = item.resolved_at || item.last_seen_at;
    const duration = formatIncidentDuration(item.started_at, end);
    const detail = active
      ? 'Started ' + escapeHtml(safeDate(item.started_at)) + ' · ' + escapeHtml(duration) + ' · awaiting resolution'
      : 'Started ' + escapeHtml(safeDate(item.started_at)) + ' · ended ' + escapeHtml(safeDate(item.resolved_at)) +
        ' · ' + escapeHtml(duration);
    return '<div class="alert-history-incident ' + stateClass + '">' +
      '<span class="alert-history-type">' + escapeHtml(item.type.toUpperCase()) + '</span>' +
      '<div><strong>' + escapeHtml(name) + '</strong><p>' + detail + '</p></div>' +
      '<b>' + stateLabel + '</b></div>';
  }).join("");
  const sourceIncidentDetails = sources.map(source => {
    const sourceIncidents = validAlertIncidents
      .filter(item => item.source_id === source.source_id)
      .sort((left, right) => Date.parse(left.started_at) - Date.parse(right.started_at));
    const name = SOURCE_NAMES[source.source_id] || source.source_id.replaceAll("-", " ");
    const incidentMarkup = sourceIncidents.length ? sourceIncidents.map(item => {
      const started = Date.parse(item.started_at || "");
      const resolved = Date.parse(item.resolved_at || "");
      const end = Number.isFinite(resolved) ? resolved : Date.now();
      const checks = allHistory.filter(check => {
        if (check.source_id !== source.source_id) return false;
        const timestamp = Date.parse(check.checked_at || "");
        return Number.isFinite(timestamp) && timestamp >= started && timestamp <= end;
      }).sort((left, right) => Date.parse(left.checked_at) - Date.parse(right.checked_at));
      const checkMarkup = checks.length ? checks.slice(-30).map(check => {
        const ok = check.fetch_ok === true;
        return '<div class="source-incident-check ' + (ok ? 'success' : 'failure') + '">' +
          '<span>' + (ok ? '✓' : '✕') + ' ' + (ok ? 'Response OK' : 'Fetch / parse failed') + '</span>' +
          '<time>' + escapeHtml(safeDate(check.checked_at)) + '</time>' +
          '<small>' + Math.max(0, Number(check.items) || 0) + ' items</small></div>';
      }).join("") : '<p class="source-incident-empty">No matching check records remain in the 30-day check archive.</p>';
      const active = item.status === "active";
      const resolution = active ? "Active" : item.resolution === "recovered" ? "Recovered" : "Cleared";
      return '<section class="source-incident-record ' + (active ? 'active' : 'resolved') + '">' +
        '<div class="source-incident-record-head"><strong>' + escapeHtml(item.type.toUpperCase()) + '</strong>' +
        '<span>' + resolution + '</span></div>' +
        '<p>Started: ' + escapeHtml(safeDate(item.started_at)) +
        (item.resolved_at ? ' · Ended: ' + escapeHtml(safeDate(item.resolved_at)) : ' · Not resolved yet') +
        ' · ' + escapeHtml(formatIncidentDuration(item.started_at, item.resolved_at || item.last_seen_at || item.started_at)) + '</p>' +
        '<div class="source-incident-checks">' + checkMarkup + '</div></section>';
    }).join("") : '<p class="source-incident-empty">No recorded reliability incidents for this source.</p>';
    return '<details class="source-incident-details"><summary><strong>' + escapeHtml(name) + '</strong>' +
      '<span>' + sourceIncidents.length + ' incidents · last 90 days</span></summary>' +
      '<div class="source-incident-details-body">' + incidentMarkup + '</div></details>';
  }).join("");
  const alertHistoryMarkup = '<div class="alert-history-panel">' +
    '<div class="availability-history-heading"><strong>Alert history</strong><span>Incident log · rolling 90 days</span></div>' +
    '<div class="alert-history-table"><div class="alert-history-summary-head"><span>Source</span><span>Active</span><span>30 days</span><span>90 days</span><span>Latest incident</span></div>' +
    (alertSummaryRows || '<p class="availability-no-checks">No sources configured.</p>') + '</div>' +
    '<div class="availability-history-heading alert-history-recent-heading"><strong>Recent incidents</strong><span>Latest 12 · ' + validAlertIncidents.length + ' retained</span></div>' +
    (recentAlertIncidents ? '<div class="alert-history-list">' + recentAlertIncidents + '</div>' :
      '<p class="availability-no-checks">No reliability incidents recorded yet.</p>') +
    '<div class="source-incident-details-heading"><strong>Per-source incident details</strong><span>Expand a source to inspect recorded checks during each incident.</span></div>' +
    '<div class="source-incident-details-list">' + sourceIncidentDetails + '</div>' +
    '<p class="availability-note">An incident begins when CRITICAL or DEGRADED criteria are met. CRITICAL is marked recovered after three consecutive successful checks following failures. Other incidents are marked cleared when their alert condition no longer applies. Durations are observed between polling timestamps, not exact outage times.</p>' +
    '</div>';

  const scoreNow = latestCheckTime || Date.now();
  const scoreWeekAgo = scoreNow - 7 * dayMs;
  const scoreEntries = sources.map(source => {
    const sourceChecks = allHistory.filter(check => check.source_id === source.source_id);
    const sourceIncidents = validAlertIncidents.filter(item => item.source_id === source.source_id);
    const current = globalThis.SourceReliability.calculate(sourceChecks, sourceIncidents, scoreNow);
    const incidentsAsOf = timestamp => sourceIncidents.map(item => {
      const started = Date.parse(item.started_at || "");
      const resolved = Date.parse(item.resolved_at || "");
      const activeAtTime = Number.isFinite(started) && started <= timestamp
        && (!Number.isFinite(resolved) || resolved > timestamp);
      return { ...item, status: activeAtTime ? "active" : "resolved" };
    });
    const previous = globalThis.SourceReliability.calculate(sourceChecks, incidentsAsOf(scoreWeekAgo), scoreWeekAgo);
    const trend = Array.from({ length: 30 }, (_, index) => {
      const timestamp = scoreNow - (29 - index) * dayMs;
      const result = globalThis.SourceReliability.calculate(sourceChecks, incidentsAsOf(timestamp), timestamp);
      return { timestamp, score: result.score };
    });
    return {
      source_id: source.source_id,
      name: SOURCE_NAMES[source.source_id] || source.source_id.replaceAll("-", " "),
      current,
      previous,
      trend
    };
  });
  const rankedNow = scoreEntries.filter(item => item.current.score !== null)
    .sort((a, b) => b.current.score - a.current.score || a.name.localeCompare(b.name));
  const rankedPrevious = scoreEntries.filter(item => item.previous.score !== null)
    .sort((a, b) => b.previous.score - a.previous.score || a.name.localeCompare(b.name));
  const currentRanks = new Map(rankedNow.map((item, index) => [item.source_id, index + 1]));
  const previousRanks = new Map(rankedPrevious.map((item, index) => [item.source_id, index + 1]));
  const reliabilityScoreRows = [...scoreEntries].sort((a, b) => {
    const rankA = currentRanks.get(a.source_id) ?? Number.MAX_SAFE_INTEGER;
    const rankB = currentRanks.get(b.source_id) ?? Number.MAX_SAFE_INTEGER;
    return rankA - rankB || a.name.localeCompare(b.name);
  }).map(item => {
    const result = item.current;
    const rank = currentRanks.get(item.source_id);
    const previousRank = previousRanks.get(item.source_id);
    const movement = rank === undefined ? "Baseline pending"
      : previousRank === undefined ? "NEW"
      : rank < previousRank ? "↑ " + (previousRank - rank)
      : rank > previousRank ? "↓ " + (rank - previousRank) : "—";
    const movementClass = rank === undefined || previousRank === undefined ? "pending"
      : rank < previousRank ? "up" : rank > previousRank ? "down" : "flat";
    const scoreDelta = result.score !== null && item.previous.score !== null
      ? result.score - item.previous.score : null;
    const scoreDeltaLabel = scoreDelta === null ? "7d score change n/a"
      : "7d score " + (scoreDelta > 0 ? "+" : "") + scoreDelta;
    const gradeLabels = {
      excellent: "Excellent", strong: "Strong", watch: "Watch", poor: "Poor",
      "building-baseline": "Building baseline"
    };
    const gradeLabel = gradeLabels[result.grade] || "Building baseline";
    const rateLabel = value => value === null ? "—" : Math.round(value) + "%";
    const historyLabel = result.status === "rated" ? "30d + 90d baseline"
      : result.score === null ? "Insufficient 30-day baseline"
      : "Provisional · 30-day baseline only";
    return '<div class="reliability-score-row">' +
      '<strong>' + (rank === undefined ? "—" : "#" + rank) + ' · ' + escapeHtml(item.name) + '</strong>' +
      '<div class="reliability-score-value ' + result.grade + '"><b>' + (result.score === null ? "—" : result.score) + '</b><span>/100</span></div>' +
      '<span class="reliability-score-grade ' + result.grade + '">' + gradeLabel + '</span>' +
      '<span>' + rateLabel(result.rate30) + ' <small>30d · ' + result.checks30 + ' checks</small></span>' +
      '<span>' + rateLabel(result.rate90) + ' <small>90d · ' + result.checks90 + ' checks</small></span>' +
      '<span>' + result.incidents30 + ' / ' + result.incidents90 + ' <small>incidents 30d / 90d</small></span>' +
      '<span class="reliability-score-movement ' + movementClass + '">' + escapeHtml(movement) +
      ' <small>' + escapeHtml(scoreDeltaLabel) + '</small></span>' +
      '<small class="reliability-score-baseline">' + historyLabel +
      (result.penalty ? ' · −' + result.penalty + ' incident points' : '') + '</small>' +
      '<div class="reliability-score-trend" role="img" aria-label="Daily reliability score over the last 30 days">' +
      item.trend.map(point => {
        const dateLabel = new Date(point.timestamp).toISOString().slice(0, 10);
        const value = point.score === null ? 0 : point.score;
        const pointClass = point.score === null ? "no-data" : point.score >= 95 ? "excellent"
          : point.score >= 90 ? "strong" : point.score >= 80 ? "watch" : "poor";
        return '<span class="reliability-score-trend-point ' + pointClass + '" style="height:' +
          (point.score === null ? 2 : Math.max(3, value * 0.28)) + 'px" title="' +
          escapeHtml(dateLabel + " · " + (point.score === null ? "Baseline pending" : value + "/100")) + '"></span>';
      }).join("") +
      '</div><div class="reliability-score-trend-label"><span>30 days ago</span><span>Today</span></div></div>';
  }).join("");
  const reliabilityScoreMarkup = '<div class="reliability-score-panel">' +
    '<div class="availability-history-heading"><strong>Source Reliability Leaderboard</strong><span>Ranked by technical feed reliability · 0–100</span></div>' +
    '<div class="reliability-score-header"><span>Rank · source</span><span>Score</span><span>Rating</span><span>30-day success</span><span>90-day success</span><span>Incidents 30d / 90d</span><span>7-day movement</span></div>' +
    (reliabilityScoreRows || '<p class="availability-no-checks">No sources available.</p>') +
    '<p class="availability-note">Ranks include only sources with a mature 30-day baseline (at least 14 checks across 7 days); sources still building a baseline appear below them without a rank. Weekly movement compares today’s ranking with a ranking recalculated as of 7 days earlier, using the check and incident history available at each date. Score formula and incident penalties are unchanged. This measures feed availability only — not editorial quality, accuracy or trustworthiness.</p>' +
    '</div>';

  const comparisonRows = sources.map(source => {
    const sourceChecks = history.filter(check => check.source_id === source.source_id);
    const weekChecks = sourceChecks.filter(check => {
      const timestamp = Date.parse(check.checked_at);
      return timestamp > latestCheckTime - 7 * dayMs && timestamp <= latestCheckTime;
    });
    const previousChecks = sourceChecks.filter(check => {
      const timestamp = Date.parse(check.checked_at);
      return timestamp > latestCheckTime - 30 * dayMs && timestamp <= latestCheckTime - 7 * dayMs;
    });
    const monthChecks = sourceChecks.filter(check => {
      const timestamp = Date.parse(check.checked_at);
      return timestamp > latestCheckTime - 30 * dayMs && timestamp <= latestCheckTime;
    });
    const responseRate = checks => checks.length
      ? Math.round(checks.filter(check => check.fetch_ok === true).length / checks.length * 100) : null;
    const weekRate = responseRate(weekChecks);
    const previousRate = responseRate(previousChecks);
    const monthRate = responseRate(monthChecks);
    const delta = weekChecks.length >= 3 && previousChecks.length >= 5
      ? weekRate - previousRate : null;
    const deltaLabel = delta === null ? "Building baseline"
      : (delta > 0 ? "+" : "") + delta + " pp";
    const deltaClass = delta === null ? "pending" : delta > 0 ? "up" : delta < 0 ? "down" : "flat";
    const name = SOURCE_NAMES[source.source_id] || source.source_id.replaceAll("-", " ");
    const rateLabel = (rate, checks, minimum) => rate === null || checks.length < minimum
      ? "— · " + checks.length + " checks" : rate + "% · " + checks.length + " checks";
    return {
      delta: delta === null ? -999 : delta,
      markup: '<div class="period-comparison-row">' +
        '<strong>' + escapeHtml(name) + '</strong>' +
        '<span>' + rateLabel(weekRate, weekChecks, 3) + '</span>' +
        '<span>' + rateLabel(previousRate, previousChecks, 5) + '</span>' +
        '<span>' + (monthRate === null ? "—" : monthRate + "% · " + monthChecks.length + " checks") + '</span>' +
        '<b class="rating-history-delta ' + deltaClass + '">' + escapeHtml(deltaLabel) + '</b>' +
        '</div>'
    };
  }).sort((a, b) => b.delta - a.delta).map(row => row.markup).join("");
  const periodComparisonMarkup = '<div class="period-comparison-panel">' +
    '<div class="availability-history-heading"><strong>Weekly vs monthly stability</strong><span>Rolling windows · anchored to latest recorded check</span></div>' +
    '<div class="period-comparison-header"><span>Source</span><span>Last 7 days</span><span>Previous 23 days</span><span>Last 30 days</span><span>7d change</span></div>' +
    comparisonRows +
    '<p class="availability-note">7-day change compares the latest 7 days with the preceding 23 days. At least 3 checks in the 7-day window and 5 in the previous 23 days are required to show a comparison. Rates are based on recorded feed checks, not publication quality.</p>' +
    '</div>';
  const ratingRows = sources.map(source => {
    const sourceSnapshots = validRatingSnapshots.map(snapshot => ({
      checked_at: snapshot.checked_at,
      data: snapshot.sources.find(item => item.source_id === source.source_id)
    })).filter(item => item.data && Number.isFinite(Number(item.data.rate)));
    const recentSnapshots = sourceSnapshots.slice(-30);
    const first = sourceSnapshots[0];
    const latest = sourceSnapshots[sourceSnapshots.length - 1];
    const delta = first && latest ? Math.round(Number(latest.data.rate) - Number(first.data.rate)) : null;
    const deltaLabel = delta === null ? "No snapshot" : sourceSnapshots.length < 2 ? "First snapshot"
      : (delta > 0 ? "+" : "") + delta + " pp since first snapshot";
    const currentRating = latest ? String(latest.data.rating || "building-baseline") : "no-history";
    const ratingLabel = currentRating === "building-baseline" ? "Building baseline"
      : currentRating === "frequent-errors" ? "Frequent errors"
      : currentRating.charAt(0).toUpperCase() + currentRating.slice(1);
    const bars = recentSnapshots.length ? recentSnapshots.map(item => {
      const rate = Math.max(0, Math.min(100, Number(item.data.rate)));
      const label = safeDate(item.checked_at) + " · " + rate + "% · " + String(item.data.rating || "Building baseline");
      const barClass = String(item.data.rating || "building-baseline");
      return '<span class="rating-history-bar ' + escapeHtml(barClass) + '" style="height:' +
        Math.max(3, Math.round(rate * 0.34)) + 'px" title="' + escapeHtml(label) + '"></span>';
    }).join("") : '<span class="availability-no-checks">No snapshots yet</span>';
    const deltaClass = delta === null ? "pending" : delta > 0 ? "up" : delta < 0 ? "down" : "flat";
    const name = SOURCE_NAMES[source.source_id] || source.source_id.replaceAll("-", " ");
    return '<div class="rating-history-row"><strong>' + escapeHtml(name) + '</strong>' +
      '<span class="rating-history-current ' + escapeHtml(currentRating) + '">' + escapeHtml(ratingLabel) + '</span>' +
      '<div class="rating-history-bars" aria-label="Daily 30-day response rate snapshots">' + bars + '</div>' +
      '<span class="rating-history-delta ' + deltaClass + '">' + escapeHtml(deltaLabel) + '</span>' +
      '<small>' + sourceSnapshots.length + ' daily snapshots' + (latest ? ' · latest ' + escapeHtml(safeDate(latest.checked_at)) : '') + '</small></div>';
  }).join("");
  const ratingHistoryMarkup = '<div class="rating-history-panel">' +
    '<div class="availability-history-heading"><strong>Source stability history</strong><span>Daily 30-day rating snapshots · up to 90 days</span></div>' +
    (ratingRows || '<p class="availability-no-checks">No source rating history yet.</p>') +
    '<p class="availability-note">Each point stores that day’s 30-day feed response rate and rating. Changes compare the first and latest retained snapshots; they are not a prediction of future availability.</p>' +
    '</div>';
  const rows = sources.map(source => {
    const checks = history.filter(check => check.source_id === source.source_id)
      .sort((left, right) => Date.parse(left.checked_at) - Date.parse(right.checked_at));
    const successes = checks.filter(check => check.fetch_ok === true).length;
    const failures = checks.length - successes;
    const rate = checks.length ? Math.round(successes / checks.length * 100) : null;
    const latest = checks[checks.length - 1];
    const latestSuccess = [...checks].reverse().find(check => check.fetch_ok === true);
    const successTime = latestSuccess ? Date.parse(latestSuccess.checked_at) : NaN;
    const successAgeHours = Number.isFinite(successTime) ? Math.max(0, (Date.now() - successTime) / dayMs * 24) : null;
    const successAgeLabel = successAgeHours === null ? "No successful response"
      : successAgeHours < 1 ? "Within 1h"
      : successAgeHours < 48 ? Math.floor(successAgeHours) + "h ago"
      : Math.floor(successAgeHours / 24) + "d ago";
    const successAgeClass = successAgeHours === null ? "never"
      : successAgeHours > 24 ? "stale" : "fresh";
    const enough = checks.length >= minimumChecks;
    const status = !checks.length ? "No history" : !enough ? "Building baseline"
      : rate >= 99 ? "Stable" : rate >= 95 ? "Reliable"
      : rate >= 85 ? "Intermittent" : "Frequent errors";
    const statusClass = !checks.length ? "no-history" : !enough ? "baseline"
      : rate >= 99 ? "stable" : rate >= 95 ? "reliable"
      : rate >= 85 ? "intermittent" : "unstable";
    const name = SOURCE_NAMES[source.source_id] || source.source_id.replaceAll("-", " ");
    const rateLabel = rate === null ? "—" : rate + "%" + (enough ? "" : " · provisional");
    const bar = rate === null ? 0 : rate;
    const latestLabel = latest ? safeDate(latest.checked_at) : "No check recorded";
    const recent = checks.slice(-7);
    const recentSuccesses = recent.filter(check => check.fetch_ok === true).length;
    const recentRate = recent.length ? Math.round(recentSuccesses / recent.length * 100) : null;
    const recentRateLabel = recentRate === null ? "—" : recentSuccesses + "/" + recent.length + " · " + recentRate + "%" + (recent.length < 7 ? " provisional" : "");
    const previousWindow = checks.slice(-6, -3);
    const latestWindow = checks.slice(-3);
    const previousRate = previousWindow.length === 3
      ? Math.round(previousWindow.filter(check => check.fetch_ok === true).length / 3 * 100) : null;
    const latestRate = latestWindow.length === 3
      ? Math.round(latestWindow.filter(check => check.fetch_ok === true).length / 3 * 100) : null;
    const trendDelta = previousRate === null || latestRate === null ? null : latestRate - previousRate;
    const trendLabel = trendDelta === null ? "Building" : trendDelta > 0 ? "+" + trendDelta + " pp" : trendDelta < 0 ? trendDelta + " pp" : "No change";
    const trendClass = trendDelta === null ? "pending" : trendDelta > 0 ? "up" : trendDelta < 0 ? "down" : "flat";
    const recentMarkup = recent.length
      ? recent.map(check => {
        const label = safeDate(check.checked_at) + " · " + (check.fetch_ok === true ? "Feed response OK" : "Feed check failed");
        const state = check.fetch_ok === true ? "success" : "failure";
        return '<span class="availability-check-dot ' + state + '" title="' + escapeHtml(label) + '" aria-label="' + escapeHtml(label) + '"></span>';
      }).join("")
      : '<span class="availability-no-checks">No checks</span>';
    return {
      rate: rate === null ? -1 : rate,
      failures,
      name,
      markup: '<div class="availability-row">' +
        '<strong class="availability-name">' + escapeHtml(name) + '</strong>' +
        '<div class="availability-rate"><span>' + rateLabel + '</span><div class="availability-track"><i style="width:' + bar + '%"></i></div></div>' +
        '<span class="availability-recent-rate">' + recentRateLabel + '</span>' +
        '<span class="availability-trend ' + trendClass + '" title="Latest 3 checks compared with the previous 3">' + trendLabel + '</span>' +
        '<span class="availability-count">' + successes + '/' + checks.length + ' OK · ' + failures + ' failed</span>' +
        '<span class="availability-status ' + statusClass + '">' + status + '</span>' +
        '<div class="availability-recent" aria-label="Most recent ' + recent.length + ' feed checks">' + recentMarkup + '</div>' +
        '<span class="availability-latest">' + escapeHtml(latestLabel) + '</span>' +
        '<span class="availability-last-success ' + successAgeClass + '" title="' + escapeHtml(latestSuccess ? safeDate(latestSuccess.checked_at) : "No successful response in retained history") + '">' +
        escapeHtml(successAgeLabel) + '</span>' +
        '</div>'
    };
  }).sort((a, b) => b.rate - a.rate || a.failures - b.failures || a.name.localeCompare(b.name))
    .map(row => row.markup).join("");
  const resilienceRows = sources.map(source => {
    const checks = history.filter(check => check.source_id === source.source_id)
      .sort((left, right) => Date.parse(left.checked_at) - Date.parse(right.checked_at));
    let currentSuccess = 0, longestSuccess = 0, longestFailure = 0, successRun = 0, failureRun = 0;
    for (const check of checks) {
      if (check.fetch_ok === true) {
        successRun += 1;
        failureRun = 0;
        longestSuccess = Math.max(longestSuccess, successRun);
      } else {
        failureRun += 1;
        successRun = 0;
        longestFailure = Math.max(longestFailure, failureRun);
      }
    }
    for (let index = checks.length - 1; index >= 0 && checks[index].fetch_ok === true; index -= 1) currentSuccess += 1;
    const failures = checks.filter(check => check.fetch_ok !== true).length;
    const rate = checks.length ? Math.round((checks.length - failures) / checks.length * 100) : null;
    const incidents = validAlertIncidents.filter(item => item.source_id === source.source_id && item.resolved_at);
    const durations = incidents.map(item => {
      const start = Date.parse(item.started_at || "");
      const end = Date.parse(item.resolved_at || "");
      return Number.isFinite(start) && Number.isFinite(end) && end >= start ? (end - start) / 3600000 : null;
    }).filter(value => value !== null);
    const averageRecovery = durations.length
      ? (durations.reduce((sum, value) => sum + value, 0) / durations.length)
      : null;
    const name = SOURCE_NAMES[source.source_id] || source.source_id.replaceAll("-", " ");
    const recoveryLabel = averageRecovery === null ? "—"
      : averageRecovery < 1 ? Math.round(averageRecovery * 60) + "m"
      : averageRecovery < 48 ? averageRecovery.toFixed(1) + "h"
      : (averageRecovery / 24).toFixed(1) + "d";
    return {
      failures,
      rate: rate === null ? -1 : rate,
      markup: '<div class="resilience-comparison-row">' +
        '<strong>' + escapeHtml(name) + '</strong>' +
        '<span>' + (rate === null ? "—" : rate + "%") + '</span>' +
        '<span class="resilience-failure-count">' + failures + '</span>' +
        '<span>' + currentSuccess + '</span>' +
        '<span>' + longestSuccess + '</span>' +
        '<span>' + longestFailure + '</span>' +
        '<span>' + recoveryLabel + (durations.length ? ' <small>· ' + durations.length + ' incidents</small>' : '') + '</span>' +
        '</div>'
    };
  }).sort((a, b) => a.failures - b.failures || b.rate - a.rate);
  const resilienceComparisonMarkup = '<div class="resilience-comparison-panel">' +
    '<div class="availability-history-heading"><strong>Source resilience comparison</strong><span>Rolling 30-day checks · recovery from recorded incidents</span></div>' +
    '<div class="resilience-comparison-header"><span>Source</span><span>Success rate</span><span>Failed checks</span><span>Current success streak</span><span>Longest success streak</span><span>Longest failure streak</span><span>Avg. incident duration</span></div>' +
    (resilienceRows.length ? resilienceRows.map(row => row.markup).join("") : '<p class="availability-no-checks">No source checks available.</p>') +
    '<p class="availability-note">Streaks use the recorded checks in the rolling 30-day window. Average incident duration includes only resolved CRITICAL/DEGRADED incidents retained in the 90-day alert history; it is an observed polling interval, not exact downtime or guaranteed repair time. All metrics measure feed fetch/parse availability, not editorial quality or accuracy.</p>' +
    '</div>';

  target.innerHTML = summary +
    '<div class="availability-history-heading"><strong>Daily response trend</strong><span>All sources · UTC</span></div>' +
    dailyMarkup +
    incidentsMarkup +
    reliabilityAlertsMarkup +
    alertHistoryMarkup +
    reliabilityScoreMarkup +
    resilienceComparisonMarkup +
    periodComparisonMarkup +
    ratingHistoryMarkup +
    '<div class="availability-sort-note">Stability rating · sorted by 30-day feed response rate · recent checks shown oldest to newest</div>' +
    '<div class="availability-table">' +
    '<div class="availability-header"><span>Source</span><span>30-day rate</span><span>Last 7 checks</span><span>Trend · 3 vs 3</span><span>Checks</span><span>Stability rating</span><span>Recent checks</span><span>Last check</span><span>Last successful response</span></div>' +
    rows + '</div>' +
    '<p class="availability-note">Trend compares the latest 3 checks with the 3 immediately before them; it appears only when both windows are complete. Daily rates aggregate all recorded source checks for that UTC date. A stability rating requires at least 14 recorded checks per source. Stable = 99–100% successful checks; Reliable = 95–98%; Intermittent = 85–94%; Frequent errors = below 85%. The Last 7 rate uses up to the latest seven polls; smaller samples are provisional. Dots show recent checks oldest to newest. Polling snapshots cannot establish exact outage duration or recovery time.</p>';
}

const PROJECT_MONITOR = [
  { name: "INK", sourceId: "ink-kraken-blog", url: "https://inkonchain.com/", blogUrl: "https://blog.kraken.com/category/product/ink" },
  { name: "Soneium", sourceId: "soneium-official-blog", url: "https://soneium.org/en/blog" },
  { name: "Base", sourceId: "base-official-blog", url: "https://www.base.org/blog" },
  { name: "Linea", sourceId: "linea-official-blog", url: "https://linea.build/blog" }
];

function renderProjectMonitor(sources) {
  const sourceMap = new Map((Array.isArray(sources) ? sources : []).map(source => [source.source_id, source]));
  $("#project-monitor-grid").innerHTML = PROJECT_MONITOR.map(project => {
    const source = project.sourceId ? sourceMap.get(project.sourceId) : null;
    const stories = state.events.filter(event => getProjects(event).includes(project.name))
      .sort((a, b) => new Date(b.published_at || b.collected_at || 0) - new Date(a.published_at || a.collected_at || 0));
    const connected = Boolean(project.sourceId);
    const healthy = Boolean(source && source.ok && Number(source.items) > 0);
    const status = !connected ? "Official feed not connected" : healthy ? "Official feed operational" : source?.error ? "Source error" : "No recent stories";
    const statusClass = !connected ? "not-connected" : healthy ? "healthy" : source?.error ? "failed" : "warning";
    const latest = stories.slice(0, 2).map(event =>
      `<li><a href="${escapeHtml(storyHref(event))}">${escapeHtml(event.title)}</a><span>${escapeHtml(event.source_name || "Source")} · ${escapeHtml(safeDate(event.published_at || event.collected_at))}</span></li>`
    ).join("");
    const feedNote = connected
      ? (source ? `${Number(source.items || 0)} items in latest collection · ${project.name === "INK" ? "Kraken official Ink category" : "official project source"}` : "Waiting for collector data")
      : "No automated official feed is configured yet.";
    return `<article class="project-monitor-card project-${project.name.toLowerCase()}">
      <div class="project-monitor-top"><h3>${escapeHtml(project.name)}</h3><span class="project-monitor-count">${stories.length} stories</span></div>
      <span class="project-monitor-status ${statusClass}"><i></i>${status}</span>
      <p class="project-monitor-note">${escapeHtml(feedNote)}</p>
      ${latest ? `<ul class="project-monitor-latest">${latest}</ul>` : '<p class="project-monitor-empty">No matching stories in the current collection.</p>'}
      <div class="project-monitor-actions"><button type="button" data-project-filter="${escapeHtml(project.name)}">View in news feed</button><a href="${escapeHtml(project.url)}" target="_blank" rel="noopener noreferrer">Official site ↗</a>${project.blogUrl ? `<a href="${escapeHtml(project.blogUrl)}" target="_blank" rel="noopener noreferrer">Kraken Ink updates ↗</a>` : ""}</div>
    </article>`;
  }).join("");
}

function updateStats(payload) {
  renderProjectMonitor(payload.sources);
  $("#total-count").textContent = String(payload.event_count ?? state.events.length);
  $("#source-count").textContent = String(payload.source_count ?? "—");
  $("#updated-at").textContent = payload.generated_at ? safeDate(payload.generated_at) : "Unknown";
  renderSourceHealth(payload.sources, payload.generated_at, payload.source_history, payload.source_rating_history, payload.source_alert_history);
}

async function loadNews() {
  const button = $("#refresh");
  button.disabled = true;
  button.textContent = "Loading…";
  $("#status").hidden = false;
  $("#status").textContent = "Loading collected news…";
  try {
    const response = await fetch(`${DATA_URL}?t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`News data is not available yet (HTTP ${response.status}).`);
    const payload = await response.json();
    if (!Array.isArray(payload.events)) throw new Error("The news data has an unexpected format.");
    state.events = payload.events;
    fillSelect($("#project"), [...WATCHED_PROJECTS, ...state.events.flatMap((event) => getProjects(event))], "All projects");
    fillSelect($("#topic"), state.events.flatMap((event) => event.topics || []), "All topics");
    fillSelect($("#language"), state.events.map((event) => event.language), "All languages");
    updateStats(payload);
    $("#status").hidden = state.events.length > 0;
    if (!state.events.length) $("#status").textContent = "The collector ran, but no stories are available yet. Check the source status in the generated data.";
    render();
  } catch (error) {
    state.events = [];
    $("#status").hidden = false;
    $("#status").textContent = `${error.message} Run the “Collect crypto news” workflow in GitHub Actions, then refresh this page.`;
    $("#news-grid").innerHTML = "";
    $("#result-count").textContent = "Feed not loaded";
    $("#total-count").textContent = "0";
    $("#source-count").textContent = "—";
    $("#updated-at").textContent = "Waiting";
  } finally {
    button.disabled = false;
    button.textContent = "↻ Refresh";
  }
}

$("#search").addEventListener("input", (event) => { state.query = event.target.value.trim(); render(); });
$("#project").addEventListener("change", (event) => { state.project = event.target.value; render(); });
$("#topic").addEventListener("change", (event) => { state.topic = event.target.value; render(); });
$("#signal").addEventListener("change", (event) => { state.signal = event.target.value; render(); });
$("#language").addEventListener("change", (event) => { state.language = event.target.value; render(); });
$("#trust").addEventListener("change", (event) => { state.trust = event.target.value; render(); });
$("#refresh").addEventListener("click", loadNews);
$("#project-monitor-grid").addEventListener("click", (event) => {
  const button = event.target.closest("[data-project-filter]");
  if (!button) return;
  state.project = button.dataset.projectFilter;
  $("#project").value = state.project;
  render();
  document.querySelector(".toolbar").scrollIntoView({ behavior: "smooth", block: "center" });
});
$("#clear-filters").addEventListener("click", () => {
  state.query = ""; state.project = ""; state.topic = ""; state.signal = ""; state.language = ""; state.trust = "";
  $("#search").value = ""; $("#project").value = ""; $("#topic").value = ""; $("#signal").value = ""; $("#language").value = ""; $("#trust").value = "";
  render();
});

const editionDate = $("#edition-date");
if (editionDate) editionDate.textContent = new Intl.DateTimeFormat(undefined, { dateStyle: "full" }).format(new Date()).toUpperCase();

loadNews();
