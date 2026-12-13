const scanButton = document.getElementById("scanButton");
const saveSettingsButton = document.getElementById("saveSettings");
const statusPill = document.getElementById("statusPill");
const repoName = document.getElementById("repoName");
const scoreBlock = document.getElementById("scoreBlock");
const scoreValue = document.getElementById("scoreValue");
const scoreLabel = document.getElementById("scoreLabel");
const scoreMeta = document.getElementById("scoreMeta");
const apiBaseUrl = document.getElementById("apiBaseUrl");
const healthDot = document.getElementById("healthDot");
const gaugeFill = document.getElementById("gaugeFill");
const gaugeCenterText = document.getElementById("gaugeCenterText");
const signalChart = document.getElementById("signalChart");
const modelTypeBadge = document.getElementById("modelTypeBadge");
const historyList = document.getElementById("historyList");
const historyCount = document.getElementById("historyCount");

const MAX_POPUP_EXPLANATION_ITEMS = 2;
const GAUGE_CIRCUMFERENCE = 188; // 2 * PI * 30 radius

let activeRepo = null;

document.addEventListener("DOMContentLoaded", init);
scanButton.addEventListener("click", () => scanActiveRepo(true));
saveSettingsButton.addEventListener("click", saveSettings);

async function init() {
  const config = await sendMessage({ type: "SYNTHCODE_GET_CONFIG" });
  const url = config?.config?.apiBaseUrl || "http://localhost:8000";
  apiBaseUrl.value = url;

  checkHealth(url);
  loadRecentHistory();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeRepo = parseGitHubRepo(tab?.url || "");

  if (!activeRepo) {
    scanButton.disabled = true;
    setStatus("Open GitHub", "warn");
    return;
  }

  repoName.textContent = `${activeRepo.owner}/${activeRepo.repo}${activeRepo.branch ? `@${activeRepo.branch}` : ""}`;
  const cached = await sendMessage({ type: "SYNTHCODE_GET_CACHED", repo: activeRepo });
  if (cached?.result) {
    renderScore(cached.result);
    setStatus("Cached", "good");
  } else {
    setStatus("Ready", "");
  }
}

async function checkHealth(baseUrl) {
  if (!healthDot) return;
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/health`, { method: "GET" }).catch(() => null);
    const online = res && res.ok;
    healthDot.dataset.online = online ? "true" : "false";
    healthDot.title = online ? "API Backend Connected" : "API Offline";
  } catch {
    healthDot.dataset.online = "false";
    healthDot.title = "API Offline";
  }
}

async function scanActiveRepo(forceRescan) {
  if (!activeRepo) {
    return;
  }

  scanButton.disabled = true;
  setStatus("Scanning", "warn");
  try {
    const response = await sendMessage({
      type: "SYNTHCODE_ANALYZE_REPO",
      repo: activeRepo,
      forceRescan
    });

    if (!response?.result) {
      throw new Error(response?.error || "No result returned");
    }

    renderScore(response.result);
    saveToHistory(activeRepo, response.result);
    setStatus("Scanned", response.result.overall_score > 0.5 ? "bad" : "good");
  } catch (error) {
    setStatus("Failed", "bad");
    scoreBlock.hidden = false;
    scoreValue.textContent = "--";
    scoreLabel.textContent = "Analysis unavailable";
    scoreMeta.textContent = error.message;
    if (gaugeCenterText) gaugeCenterText.textContent = "--";
    if (gaugeFill) gaugeFill.style.strokeDashoffset = `${GAUGE_CIRCUMFERENCE}`;
  } finally {
    scanButton.disabled = false;
  }
}

async function saveSettings() {
  saveSettingsButton.disabled = true;
  await sendMessage({
    type: "SYNTHCODE_SET_CONFIG",
    config: { apiBaseUrl: apiBaseUrl.value }
  });
  checkHealth(apiBaseUrl.value);
  saveSettingsButton.disabled = false;
  setStatus("Saved", "good");
}

function renderScore(result) {
  const score = Number(result.overall_score || 0);
  const percent = Math.round(score * 100);
  const confidence = Math.round(Number(result.confidence || 0) * 100);
  const explanation = Array.isArray(result.explanation) && result.explanation.length
    ? result.explanation.slice(0, MAX_POPUP_EXPLANATION_ITEMS).join(" • ")
    : "";
  
  scoreBlock.hidden = false;
  scoreValue.textContent = `${percent}%`;
  scoreLabel.textContent = result.label || labelForScore(score);
  
  const tone = score > 0.5 ? "high" : score >= 0.3 ? "medium" : "low";
  if (gaugeFill) {
    const offset = GAUGE_CIRCUMFERENCE - (GAUGE_CIRCUMFERENCE * percent / 100);
    gaugeFill.style.strokeDashoffset = `${offset}`;
    gaugeFill.dataset.tone = tone;
  }
  
  animateCounter(gaugeCenterText, percent);

  if (modelTypeBadge) {
    modelTypeBadge.textContent = result.model_type ? `Model: ${result.model_type}` : (result.source || "");
  }

  scoreMeta.textContent = `${Number(result.files_analyzed || 0)} files, confidence ${confidence}%, ${formatDate(result.scanned_at)}${explanation ? `, ${explanation}` : ""}`;

  renderSignalChart(result.signal_breakdown || result.signals || null);
}

function animateCounter(element, targetPercent) {
  if (!element) return;
  if (typeof setInterval === "undefined") {
    element.textContent = `${targetPercent}%`;
    return;
  }

  let current = 0;
  const duration = 600;
  const stepTime = 20;
  const steps = duration / stepTime;
  const increment = targetPercent / steps;

  const timer = setInterval(() => {
    current += increment;
    if (current >= targetPercent) {
      current = targetPercent;
      clearInterval(timer);
    }
    element.textContent = `${Math.round(current)}%`;
  }, stepTime);
}

function renderSignalChart(signals) {
  if (!signalChart) return;
  if (!signals || typeof signals !== "object" || Object.keys(signals).length === 0) {
    signalChart.hidden = true;
    return;
  }

  signalChart.hidden = false;
  signalChart.innerHTML = "";
  
  const title = document.createElement("div");
  title.className = "kicker";
  title.style.fontSize = "10px";
  title.style.marginBottom = "4px";
  title.textContent = "Signal Breakdown";
  signalChart.appendChild(title);

  const entries = Object.entries(signals).slice(0, 4);
  for (const [key, val] of entries) {
    const valNum = Number(val) || 0;
    const pct = Math.round(valNum * 100);
    
    const row = document.createElement("div");
    row.className = "signal-bar-row";
    row.innerHTML = `
      <span class="signal-label" title="${escapeHtml(key)}">${escapeHtml(formatSignalName(key))}</span>
      <div class="signal-track">
        <div class="signal-fill" style="width: ${pct}%"></div>
      </div>
      <span class="signal-value">${pct}%</span>
    `;
    signalChart.appendChild(row);
  }
}

function formatSignalName(key) {
  return key.replace(/_/g, " ").replace(/score|rate|ratio/gi, "").trim();
}

async function saveToHistory(repo, result) {
  try {
    const storageKey = "SYNTHCODE_RECENT_SCANS";
    const data = await chrome.storage.local.get(storageKey);
    let list = data[storageKey] || [];
    
    const newItem = {
      repo: `${repo.owner}/${repo.repo}`,
      score: result.overall_score,
      label: result.label || labelForScore(result.overall_score),
      time: new Date().toISOString()
    };
    
    // Deduplicate & keep top 5
    list = [newItem, ...list.filter(item => item.repo !== newItem.repo)].slice(0, 5);
    await chrome.storage.local.set({ [storageKey]: list });
    renderHistoryItems(list);
  } catch (e) {
    console.warn("Failed saving history", e);
  }
}

async function loadRecentHistory() {
  try {
    const storageKey = "SYNTHCODE_RECENT_SCANS";
    const data = await chrome.storage.local.get(storageKey);
    if (data[storageKey]) {
      renderHistoryItems(data[storageKey]);
    }
  } catch (e) {
    console.warn("Failed loading history", e);
  }
}

function renderHistoryItems(list) {
  if (!historyList || !historyCount) return;
  historyCount.textContent = list.length;
  if (!list.length) {
    historyList.innerHTML = `<li style="color: var(--sc-text-muted); font-size: 11px;">No scan history yet</li>`;
    return;
  }

  historyList.innerHTML = list.map(item => {
    const pct = Math.round(item.score * 100);
    const tone = item.score > 0.5 ? "bad" : item.score >= 0.3 ? "warn" : "good";
    return `
      <li class="history-item">
        <span class="history-repo" title="${escapeHtml(item.repo)}">${escapeHtml(item.repo)}</span>
        <span class="history-badge status-pill" data-tone="${tone}">${pct}% ${escapeHtml(item.label)}</span>
      </li>
    `;
  }).join("");
}

function parseGitHubRepo(url) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "github.com") {
      return null;
    }

    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length < 2) {
      return null;
    }

    let branch = "";
    const treeIndex = parts.indexOf("tree");
    const blobIndex = parts.indexOf("blob");
    const branchIndex = treeIndex >= 0 ? treeIndex + 1 : blobIndex >= 0 ? blobIndex + 1 : -1;
    if (branchIndex >= 0 && parts[branchIndex]) {
      branch = parts[branchIndex];
    }

    return { owner: parts[0], repo: parts[1], branch };
  } catch {
    return null;
  }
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

function setStatus(text, tone) {
  statusPill.textContent = text;
  if (tone) {
    statusPill.dataset.tone = tone;
  } else {
    delete statusPill.dataset.tone;
  }
}

function formatDate(value) {
  if (!value) {
    return "just now";
  }
  return new Date(value).toLocaleDateString();
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function sendMessage(message) {
  return chrome.runtime.sendMessage(message).catch((error) => ({ ok: false, error: error.message }));
}
