const BADGE_ID = "synthcode-repo-badge";
const CARD_ID = "synthcode-score-card";
const FILE_BADGE_ID = "synthcode-file-badge";
const ROUTE_DEBOUNCE_MS = 250;
const MAX_FILE_SIGNALS = 2;
const MAX_REPO_EXPLANATION_ITEMS = 3;
const GAUGE_CIRCUMFERENCE = 138; // 2 * PI * 22 radius

let currentRoute = "";
let routeTimer = null;
let currentScan = null;
let cardCollapsed = false;

init();

function init() {
  observeGitHubNavigation();
  renderForCurrentRoute();
}

function observeGitHubNavigation() {
  const observer = new MutationObserver(() => {
    window.clearTimeout(routeTimer);
    routeTimer = window.setTimeout(renderForCurrentRoute, ROUTE_DEBOUNCE_MS);
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });
}

function renderForCurrentRoute() {
  const routeKey = `${location.pathname}${location.search}`;
  const repo = parseGitHubRepo(location.pathname);
  if (currentRoute !== routeKey) {
    currentRoute = routeKey;
    currentScan = repo
      ? { repo, result: null, error: null, started: false }
      : null;
    removeSynthCodeUi();
  }

  if (!repo) {
    return;
  }

  if (!currentScan.started) {
    currentScan.started = true;
    ensureRepoUi(repo);
    void analyzeRoute(repo, routeKey, currentScan);
    return;
  }

  if (hasMissingSynthCodeUi()) {
    ensureRepoUi(repo);
    if (currentScan.result) {
      renderResult(repo, currentScan.result);
    } else if (currentScan.error) {
      renderError(repo, currentScan.error);
    }
  }
}

async function analyzeRoute(repo, routeKey, scan) {
  const cached = await sendMessage({ type: "SYNTHCODE_GET_CACHED", repo });
  if (routeKey !== currentRoute || scan !== currentScan) {
    return;
  }

  if (cached?.result) {
    scan.result = cached.result;
    renderResult(repo, cached.result);
    return;
  }

  const analysis = await sendMessage({ type: "SYNTHCODE_ANALYZE_REPO", repo });
  if (routeKey !== currentRoute || scan !== currentScan) {
    return;
  }

  if (analysis?.result) {
    scan.result = analysis.result;
    renderResult(repo, analysis.result);
  } else {
    scan.error = analysis?.error || "Unable to analyze repository";
    renderError(repo, scan.error);
  }
}

function ensureRepoUi(repo) {
  ensureLoadingBadge(repo);
  ensureLoadingCard(repo);
  ensureFileBadge(repo);
}

function hasMissingSynthCodeUi() {
  const repoTitle = findRepoTitle();
  const sidebar = findSidebar();
  const filePath = parseGitHubFilePath(location.pathname);
  const fileHeader = filePath
    ? document.querySelector(".Box-header, [data-testid='breadcrumbs']") || repoTitle
    : null;

  return Boolean(
    (repoTitle && !document.getElementById(BADGE_ID)) ||
    (sidebar && !document.getElementById(CARD_ID)) ||
    (fileHeader && !document.getElementById(FILE_BADGE_ID))
  );
}

function ensureLoadingBadge(repo) {
  if (document.getElementById(BADGE_ID)) {
    return;
  }

  const title = findRepoTitle();
  if (!title) {
    return;
  }

  const badge = document.createElement("button");
  badge.id = BADGE_ID;
  badge.className = "synthcode-badge synthcode-badge--loading";
  badge.type = "button";
  badge.innerHTML = `<span class="synthcode-badge__dot"></span> SynthCode analyzing...`;
  badge.setAttribute("aria-label", `Analyze ${repo.owner}/${repo.repo} with SynthCode`);
  badge.addEventListener("click", () => rescan(repo));
  title.appendChild(badge);
}

function ensureLoadingCard(repo) {
  if (document.getElementById(CARD_ID)) {
    return;
  }

  const sidebar = findSidebar();
  if (!sidebar) {
    return;
  }

  const card = document.createElement("section");
  card.id = CARD_ID;
  card.className = "synthcode-card synthcode-card--loading";
  card.setAttribute("aria-label", `SynthCode score for ${repo.owner}/${repo.repo}`);
  card.innerHTML = `
    <div class="synthcode-card__header">
      <div>
        <div class="synthcode-brand-tag">
          <svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 0L0 6l8 6 8-6-8-6zm0 16l-8-6 1.5-1.12L8 13.75l6.5-4.87L16 10l-8 6z"/></svg>
          SynthCode AI Analysis
        </div>
        <h2>Analyzing repository...</h2>
      </div>
      ${cardToggleMarkup()}
      <div class="synthcode-ring" aria-hidden="true"></div>
    </div>
    <p class="synthcode-muted" style="font-size: 12px; margin-top: 4px;">Evaluating heuristic patterns and transformer neural models...</p>
    ${disclaimerMarkup()}
  `;
  sidebar.prepend(card);
  bindCardToggle(card);
}

function ensureFileBadge(repo) {
  const filePath = parseGitHubFilePath(location.pathname);
  if (!filePath || document.getElementById(FILE_BADGE_ID)) {
    return;
  }

  const fileHeader = document.querySelector(".Box-header, [data-testid='breadcrumbs']") || findRepoTitle();
  if (!fileHeader) {
    return;
  }

  const badge = document.createElement("span");
  badge.id = FILE_BADGE_ID;
  badge.className = "synthcode-file-badge synthcode-badge--loading";
  badge.textContent = "SynthCode";
  badge.title = `${repo.owner}/${repo.repo}/${filePath}`;
  fileHeader.appendChild(badge);
}

function renderResult(repo, result) {
  const score = Number(result.overall_score || 0);
  const percent = Math.round(score * 100);
  const tone = toneForScore(score);
  const label = result.label || labelForScore(score);

  const badge = document.getElementById(BADGE_ID);
  if (badge) {
    badge.className = `synthcode-badge synthcode-badge--${tone}`;
    badge.innerHTML = `<span class="synthcode-badge__dot"></span> ${percent}% ${label}`;
    badge.title = "Click to rescan with SynthCode";
  }

  const card = document.getElementById(CARD_ID);
  if (card) {
    card.className = `synthcode-card synthcode-card--${tone}`;
    card.innerHTML = scoreCardMarkup(repo, result, percent, label, tone);
    bindCardToggle(card);
    card.querySelector("[data-synthcode-rescan]")?.addEventListener("click", () => rescan(repo));
  }

  renderFileResult(result);
}

function renderFileResult(result) {
  const fileBadge = document.getElementById(FILE_BADGE_ID);
  if (!fileBadge) {
    return;
  }

  const filePath = parseGitHubFilePath(location.pathname);
  const fileScore = (result.file_scores || []).find((file) => file.path === filePath);
  const score = Number(fileScore?.score ?? result.overall_score ?? 0);
  const percent = Math.round(score * 100);
  const tone = toneForScore(score);
  fileBadge.className = `synthcode-file-badge synthcode-badge--${tone}`;
  fileBadge.textContent = `${percent}% SynthCode`;
}

function renderError(repo, message) {
  const badge = document.getElementById(BADGE_ID);
  if (badge) {
    badge.className = "synthcode-badge synthcode-badge--error";
    badge.innerHTML = `<span class="synthcode-badge__dot"></span> SynthCode unavailable`;
  }

  const card = document.getElementById(CARD_ID);
  if (card) {
    card.className = "synthcode-card synthcode-card--error";
    card.innerHTML = `
      <div class="synthcode-card__header">
        <div>
          <div class="synthcode-brand-tag">SynthCode</div>
          <h2>Analysis unavailable</h2>
        </div>
        ${cardToggleMarkup()}
      </div>
      <p class="synthcode-muted" style="font-size: 12px; margin: 6px 0;">${escapeHtml(message)}</p>
      <button class="synthcode-action" type="button" data-synthcode-rescan>Try again</button>
      ${disclaimerMarkup()}
    `;
    bindCardToggle(card);
    card.querySelector("[data-synthcode-rescan]")?.addEventListener("click", () => rescan(repo));
  }
}

async function rescan(repo) {
  if (!currentScan || currentScan.repo.owner !== repo.owner || currentScan.repo.repo !== repo.repo) {
    return;
  }

  const routeKey = currentRoute;
  const scan = { repo, result: null, error: null, started: true };
  currentScan = scan;
  removeSynthCodeUi();
  ensureRepoUi(repo);

  const analysis = await sendMessage({ type: "SYNTHCODE_ANALYZE_REPO", repo, forceRescan: true });
  if (routeKey !== currentRoute || scan !== currentScan) {
    return;
  }

  if (analysis?.result) {
    scan.result = analysis.result;
    renderResult(repo, analysis.result);
  } else {
    scan.error = analysis?.error || "Unable to analyze repository";
    renderError(repo, scan.error);
  }
}

function scoreCardMarkup(repo, result, percent, label, tone) {
  const scannedAt = result.scanned_at ? new Date(result.scanned_at).toLocaleDateString() : "Just now";
  const files = (result.file_scores || []).slice(0, 5);
  const sourceText = result.model_type ? result.model_type : (result.source === "mock-fallback" ? "Mock score" : "Analysis");
  const confidence = Math.round(Number(result.confidence || 0) * 100);
  const explanation = Array.isArray(result.explanation) ? result.explanation.slice(0, MAX_REPO_EXPLANATION_ITEMS) : [];
  
  const dashOffset = GAUGE_CIRCUMFERENCE - (GAUGE_CIRCUMFERENCE * percent / 100);

  return `
    <div class="synthcode-card__header">
      <div>
        <div class="synthcode-brand-tag">
          <svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 0L0 6l8 6 8-6-8-6zm0 16l-8-6 1.5-1.12L8 13.75l6.5-4.87L16 10l-8 6z"/></svg>
          SynthCode Detection
        </div>
        <h2>${percent}% ${escapeHtml(label)}</h2>
      </div>
      ${cardToggleMarkup()}
      <div class="synthcode-gauge-wrapper">
        <svg class="synthcode-gauge-svg" viewBox="0 0 54 54">
          <circle class="synthcode-gauge-bg" cx="27" cy="27" r="22"/>
          <circle class="synthcode-gauge-fill" cx="27" cy="27" r="22" style="stroke: var(--sc-${tone}-border); stroke-dashoffset: ${dashOffset};"/>
        </svg>
        <span class="synthcode-gauge-text">${percent}%</span>
      </div>
    </div>

    <dl class="synthcode-meta">
      <div><dt>Repo</dt><dd>${escapeHtml(repo.owner)}/${escapeHtml(repo.repo)}</dd></div>
      <div><dt>Files</dt><dd>${Number(result.files_analyzed || files.length)}</dd></div>
      <div><dt>Confidence</dt><dd>${confidence}%</dd></div>
      <div><dt>Model</dt><dd>${escapeHtml(sourceText)}</dd></div>
    </dl>

    ${signalBreakdownMarkup(result.signal_breakdown || result.signals)}

    ${explanation.length ? `<p class="synthcode-muted" style="font-size: 11px; margin: 8px 0;">${escapeHtml(explanation.join(" • "))}</p>` : ""}
    ${files.length ? fileListMarkup(files) : ""}
    <button class="synthcode-action" type="button" data-synthcode-rescan>Rescan Repository</button>
    ${disclaimerMarkup()}
  `;
}

function cardToggleMarkup() {
  const action = cardCollapsed ? "Show" : "Hide";
  const label = cardCollapsed ? "Expand" : "Collapse";
  return `<button class="synthcode-card__toggle" type="button" data-synthcode-toggle aria-expanded="${!cardCollapsed}" aria-label="${action} SynthCode details">${label}</button>`;
}

function bindCardToggle(card) {
  const button = card.querySelector("[data-synthcode-toggle]");
  if (!button) {
    return;
  }

  button.setAttribute("aria-expanded", String(!cardCollapsed));
  button.setAttribute("aria-label", `${cardCollapsed ? "Show" : "Hide"} SynthCode details`);
  button.textContent = cardCollapsed ? "Expand" : "Collapse";
  card.classList.toggle("synthcode-card--collapsed", cardCollapsed);
  button.addEventListener("click", () => {
    cardCollapsed = !cardCollapsed;
    card.classList.toggle("synthcode-card--collapsed", cardCollapsed);
    button.setAttribute("aria-expanded", String(!cardCollapsed));
    button.setAttribute("aria-label", `${cardCollapsed ? "Show" : "Hide"} SynthCode details`);
    button.textContent = cardCollapsed ? "Expand" : "Collapse";
  });
}

function signalBreakdownMarkup(signals) {
  if (!signals || typeof signals !== "object" || Object.keys(signals).length === 0) {
    return "";
  }

  const rows = Object.entries(signals).slice(0, 3).map(([key, val]) => {
    const valNum = Number(val) || 0;
    const pct = Math.round(valNum * 100);
    return `
      <div class="synthcode-signal-bar">
        <span class="synthcode-signal-bar__label" title="${key}">${escapeHtml(key.replace(/_/g, " "))}</span>
        <div class="synthcode-signal-bar__track">
          <div class="synthcode-signal-bar__fill" style="width: ${pct}%"></div>
        </div>
        <span class="synthcode-signal-bar__val">${pct}%</span>
      </div>
    `;
  }).join("");

  return `
    <div class="synthcode-signals">
      <div class="synthcode-signals__title">Top Signals</div>
      ${rows}
    </div>
  `;
}

function fileListMarkup(files) {
  const rows = files.map((file) => {
    const score = Number(file.score || 0);
    const percent = Math.round(score * 100);
    const signalText = Array.isArray(file.top_signals) && file.top_signals.length
      ? `<small style="color: var(--sc-text-muted); display: block;">${escapeHtml(file.top_signals.slice(0, MAX_FILE_SIGNALS).join(", "))}</small>`
      : "";
    return `
      <li>
        <span title="${escapeHtml(file.path)}">${escapeHtml(file.path)}${signalText}</span>
        <strong class="synthcode-file-score synthcode-badge--${toneForScore(score)}">${percent}%</strong>
      </li>
    `;
  }).join("");

  return `
    <details class="synthcode-files" open>
      <summary>File signals</summary>
      <ul>${rows}</ul>
    </details>
  `;
}

function disclaimerMarkup() {
  return `
    <div class="synthcode-disclaimer">
      <strong>Important Notice</strong>
      <span>SynthCode provides probabilistic analysis. Treat results as one signal in evaluation, not definitive proof.</span>
    </div>
  `;
}

function parseGitHubRepo(pathname) {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length < 2) {
    return null;
  }

  const [owner, repo] = parts;
  const ignoredOwners = new Set(["features", "enterprise", "marketplace", "explore", "topics", "collections", "sponsors", "settings", "notifications", "pulls", "issues"]);
  if (ignoredOwners.has(owner)) {
    return null;
  }

  let branch = "main";
  const treeIndex = parts.indexOf("tree");
  const blobIndex = parts.indexOf("blob");
  const branchIndex = treeIndex >= 0 ? treeIndex + 1 : blobIndex >= 0 ? blobIndex + 1 : -1;
  if (branchIndex >= 0 && parts[branchIndex]) {
    branch = parts[branchIndex];
  }

  return { owner, repo, branch };
}

function parseGitHubFilePath(pathname) {
  const parts = pathname.split("/").filter(Boolean);
  const blobIndex = parts.indexOf("blob");
  if (parts.length < 5 || blobIndex === -1) {
    return "";
  }
  return parts.slice(blobIndex + 2).join("/");
}

function findRepoTitle() {
  return document.querySelector("strong[itemprop='name']")?.parentElement ||
    document.querySelector("[data-testid='repository-title']") ||
    document.querySelector("h1");
}

function findSidebar() {
  return document.querySelector("div.Layout-sidebar") ||
    document.querySelector("aside") ||
    document.querySelector("[data-testid='repository-sidebar']");
}

function removeSynthCodeUi() {
  document.getElementById(BADGE_ID)?.remove();
  document.getElementById(CARD_ID)?.remove();
  document.getElementById(FILE_BADGE_ID)?.remove();
}

function toneForScore(score) {
  if (score > 0.5) {
    return "high";
  }
  if (score >= 0.3) {
    return "medium";
  }
  return "low";
}

function labelForScore(score) {
  if (score > 0.5) {
    return "AI-coded";
  }
  if (score >= 0.3) {
    return "mixed";
  }
  return "human";
}

function sendMessage(message) {
  return chrome.runtime.sendMessage(message).catch((error) => ({ ok: false, error: error.message }));
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
