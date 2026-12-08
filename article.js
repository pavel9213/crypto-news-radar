const DATA_URL = "https://raw.githubusercontent.com/pavel9213/crypto-news-radar/main/data/news.json";
const $ = (selector) => document.querySelector(selector);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function safeDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" }).format(date);
}
const PROJECT_RULES = [
  ["INK", /(?:\$INK|\binkonchain\b|\bink network\b)/i],
  ["Soneium", /\bsoneium\b/i], ["Base", /(?:\bbase chain\b|\bbase network\b|\bon base\b|\bbase blockchain\b)/i],
  ["Linea", /\blinea\b/i], ["Ethereum", /\bethereum\b|\beth\b/i], ["Bitcoin", /\bbitcoin\b|\bbtc\b/i],
  ["Solana", /\bsolana\b|\bsol\b/i], ["Arbitrum", /\barbitrum\b/i], ["Optimism", /\boptimism\b|\bop mainnet\b/i],
  ["Polygon", /\bpolygon\b|\bpol token\b/i], ["Avalanche", /\bavalanche\b|\bavax\b/i],
  ["Canton", /\bcanton network\b|\bcanton blockchain\b/i], ["Plume", /\bplume network\b|\bplume blockchain\b/i],
  ["Somnia", /\bsomnia\b/i], ["Kite AI", /\bkite ai\b/i], ["Malda", /\bmalda\b/i], ["MYID", /\bmyid\b/i]
];
const SOURCE_PROJECTS = {
  "ink-kraken-blog": "INK", "soneium-official-blog": "Soneium",
  "base-official-blog": "Base", "linea-official-blog": "Linea"
};
const SIGNAL_RULES = [
  ["tge", /\b(tge|token generation event|token launch|launch(?:es|ed|ing)? (?:its )?(?:native )?token|token goes live)\b/i],
  ["airdrop", /\b(airdrop|air drop|claim tokens|claim window)\b/i],
  ["snapshot", /\b(snapshot|points snapshot|eligibility snapshot)\b/i],
  ["security", /\b(exploit|hacked?|hackers?|breach|vulnerabilit(?:y|ies)|drained|compromised|security incident|phishing attack)\b/i],
  ["regulation", /\b(regulat(?:ion|ory)|sec |cftc|lawsuit|legislation|court ruling|compliance|ban(?:ned)?|approved by the sec)\b/i],
  ["unconfirmed", /\b(rumou?rs?|unconfirmed|unverified|speculation|allegedly|not confirmed)\b/i]
];
const SIGNAL_LABELS = {
  tge: "TGE / token launch", airdrop: "Airdrop", snapshot: "Snapshot",
  security: "Security alert", regulation: "Regulation", unconfirmed: "Unconfirmed"
};
function getProjects(event) {
  const text = [event.title, event.summary, event.source_name].join(" ");
  const detected = PROJECT_RULES.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  return [...new Set([...(SOURCE_PROJECTS[event.source_id] ? [SOURCE_PROJECTS[event.source_id]] : []), ...detected])];
}
function getSignals(event) {
  const text = [event.title, event.summary].join(" ");
  return SIGNAL_RULES.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}
function safeExternalUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch { return ""; }
}
function storyImage(event) {
  const imageUrl = safeExternalUrl(event.image_url);
  return imageUrl
    ? \`<figure class="article-hero-image"><img src="\${escapeHtml(imageUrl)}" alt="" referrerpolicy="no-referrer"><figcaption>Image provided by the original publisher</figcaption></figure>\`
    : '<div class="article-image-fallback"><span>CRYPTO NEWS RADAR</span></div>';
}
function renderRelated(event, events) {
  const projects = getProjects(event);
  const topics = event.topics || [];
  return events.filter(item => item.id !== event.id).map(item => {
    const sharedProjects = getProjects(item).filter(name => projects.includes(name)).length;
    const sharedTopics = (item.topics || []).filter(name => topics.includes(name)).length;
    return { item, score: sharedProjects * 3 + sharedTopics };
  }).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score)
    .slice(0, 3).map(({ item }) => \`<article class="related-card">
      <span>\${escapeHtml((item.topics || ["Latest"])[0])}</span>
      <h3><a href="story.html?id=\${encodeURIComponent(item.id || "")}">\${escapeHtml(item.title)}</a></h3>
      <p>\${escapeHtml(item.source_name || "News source")} · \${escapeHtml(safeDate(item.published_at || item.collected_at))}</p>
    </article>\`).join("");
}
function renderEventGroup(members) {
  const sorted = [...members].sort((a, b) =>
    new Date(a.published_at || a.collected_at || 0) - new Date(b.published_at || b.collected_at || 0)
  );
  const representative = [...members].sort((a, b) =>
    (b.source_trust === "primary" ? 1 : 0) - (a.source_trust === "primary" ? 1 : 0)
    || Number(Boolean(b.summary)) - Number(Boolean(a.summary))
    || Number(Boolean(b.image_url)) - Number(Boolean(a.image_url))
  )[0];
  const summaryEvent = [...members].sort((a, b) =>
    Number(Boolean(b.summary)) - Number(Boolean(a.summary))
  )[0];
  const topics = [...new Set(members.flatMap(item => Array.isArray(item.topics) ? item.topics : []))];
  const projects = [...new Set(members.flatMap(getProjects))];
  const signals = [...new Set(members.flatMap(getSignals))];
  const tags = [...topics, ...projects.map(name => \`PROJECT: \${name}\`)]
    .map(tag => \`<span class="article-tag">\${escapeHtml(tag)}</span>\`).join("");
  const signalTags = signals.map(name =>
    \`<span class="signal-pill signal-\${escapeHtml(name)}">\${escapeHtml(SIGNAL_LABELS[name] || name)}</span>\`
  ).join("");
  const timeline = sorted.map((item, index) => {
    const url = safeExternalUrl(item.url);
    return \`<article class="event-report">
      <div class="event-report-marker"><span>\${String(index + 1).padStart(2, "0")}</span></div>
      <div class="event-report-body">
        <div class="event-report-meta"><strong>\${escapeHtml(item.source_name || "News source")}</strong><time>\${escapeHtml(safeDate(item.published_at || item.collected_at))}</time></div>
        <h3>\${escapeHtml(item.title || "Untitled report")}</h3>
        \${item.summary ? \`<p>\${escapeHtml(item.summary)}</p>\` : ""}
        \${url ? \`<a class="event-report-link" href="\${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Read original publication ↗</a>\` : '<span class="event-report-link unavailable">Original link unavailable</span>'}
      </div>
    </article>\`;
  }).join("");
  return \`
    <div class="article-kicker"><span>CRYPTO NEWS RADAR / EVENT FILE</span><span>\${members.length} independent reports</span></div>
    <div class="article-tags">\${tags}</div>
    <h1>\${escapeHtml(representative.title || "Related coverage")}</h1>
    <div class="article-byline"><strong>Cross-source coverage</strong><span>\${members.length} publisher reports · \${escapeHtml(safeDate(sorted[0].published_at || sorted[0].collected_at))} — \${escapeHtml(safeDate(sorted[sorted.length - 1].published_at || sorted[sorted.length - 1].collected_at))}</span></div>
    \${storyImage(representative)}
    <div class="article-summary"><span>EVENT OVERVIEW</span><p>\${escapeHtml(summaryEvent.summary || "Multiple publishers have reported on this event. Read the original reports below for their individual context.")}</p></div>
    <section class="event-context-note"><strong>How to read this page</strong><p>These are separate publications that our headline-matching system grouped as coverage of the same event. This grouping is automated; it does not mean the reports share a single source or that every claim has been independently verified.</p></section>
    \${signalTags ? \`<section class="article-signals"><h2>Detected signals</h2><div>\${signalTags}</div><p>Signals are automated keyword hints, not editorial verification.</p></section>\` : ""}
    <section class="event-coverage"><div class="section-kicker"><span>REPORTING TIMELINE</span><h2>Coverage from \${members.length} sources</h2><span class="section-rule"></span></div><div class="event-timeline">\${timeline}</div></section>
    <section class="event-headline-comparison"><div class="section-kicker"><span>AT A GLANCE</span><h2>How headlines differ</h2><span class="section-rule"></span></div><div class="event-headline-grid">\${sorted.map(item => \`<article><span>\${escapeHtml(item.source_name || "News source")}</span><h3>\${escapeHtml(item.title || "Untitled report")}</h3></article>\`).join("")}</div></section>
    <p class="article-disclaimer">Crypto News Radar groups related headlines to make coverage easier to compare. Always check the original publisher for full context and verify important claims with primary sources. Not financial advice.</p>\`;
}
async function loadArticle() {
  const status = $("#article-status");
  const content = $("#article-content");
  const params = new URLSearchParams(window.location.search);
  const groupId = params.get("group");
  const id = params.get("id");
  if (!groupId && !id) {
    status.textContent = "No story was selected. Return to the news desk and choose a headline.";
    return;
  }
  try {
    const response = await fetch(\`\${DATA_URL}?t=\${Date.now()}\`, { cache: "no-store" });
    if (!response.ok) throw new Error(\`News data is temporarily unavailable (HTTP \${response.status}).\`);
    const payload = await response.json();
    const events = payload.events || [];
    if (groupId) {
      const members = events.filter(item => item.story_group_id === groupId);
      if (members.length < 2) throw new Error("This event group is no longer available. Return to the news desk to browse the latest collection.");
      content.innerHTML = renderEventGroup(members);
      content.hidden = false;
      status.hidden = true;
      document.title = \`Event coverage: \${members[0].title} — Crypto News Radar\`;
      return;
    }
    const event = events.find(item => item.id === id);
    if (!event) throw new Error("This story is no longer in the latest collection. It may have expired from the feed.");
    const originalUrl = safeExternalUrl(event.url);
    const projects = getProjects(event);
    const signals = getSignals(event);
    const topics = (event.topics || []).map(topic => \`<span class="article-tag">\${escapeHtml(topic)}</span>\`).join("");
    const projectTags = projects.map(name => \`<span class="article-tag article-project-tag">\${escapeHtml(name)}</span>\`).join("");
    const signalTags = signals.map(name => \`<span class="signal-pill signal-\${escapeHtml(name)}">\${escapeHtml(SIGNAL_LABELS[name] || name)}</span>\`).join("");
    const trust = event.source_trust === "primary" ? "Primary source" : "Media report";
    content.innerHTML = \`
      <div class="article-kicker"><span>CRYPTO NEWS RADAR / STORY</span><span>\${escapeHtml(trust)}</span></div>
      <div class="article-tags">\${topics}\${projectTags}</div>
      <h1>\${escapeHtml(event.title)}</h1>
      <div class="article-byline"><strong>\${escapeHtml(event.source_name || "News source")}</strong><span>\${escapeHtml(safeDate(event.published_at || event.collected_at))}</span></div>
      \${storyImage(event)}
      \${event.summary ? \`<div class="article-summary"><span>THE STORY</span><p>\${escapeHtml(event.summary)}</p></div>\` : '<div class="article-summary"><span>THE STORY</span><p>The collector has captured this headline, but the publisher did not provide a summary. Visit the original report for the full article.</p></div>'}
      \${signalTags ? \`<section class="article-signals"><h2>Detected signals</h2><div>\${signalTags}</div><p>Signals are automated keyword hints. They are not editorial verification or confirmation of the underlying claim.</p></section>\` : ""}
      <div class="article-source-box"><div><span>ORIGINAL PUBLICATION</span><strong>\${escapeHtml(event.source_name || "Original source")}</strong></div>\${originalUrl ? \`<a href="\${escapeHtml(originalUrl)}" target="_blank" rel="noopener noreferrer">Read original report ↗</a>\` : '<span>Original link unavailable</span>'}</div>
      <p class="article-disclaimer">Crypto News Radar aggregates headlines and available publisher summaries. This page does not reproduce the full original article. Verify important claims with the publisher and primary sources. Not financial advice.</p>\`;
    content.hidden = false;
    status.hidden = true;
    document.title = \`\${event.title} — Crypto News Radar\`;
    const related = renderRelated(event, events);
    if (related) {
      $("#related-stories").innerHTML = related;
      $("#related-section").hidden = false;
    }
  } catch (error) {
    status.textContent = \`\${error.message} Return to the news desk to browse the latest stories.\`;
  }
}
loadArticle();
