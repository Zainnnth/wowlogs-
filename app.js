const damageEvents = new Set([
  "SWING_DAMAGE",
  "RANGE_DAMAGE",
  "SPELL_DAMAGE",
  "SPELL_PERIODIC_DAMAGE",
  "DAMAGE_SHIELD",
  "ENVIRONMENTAL_DAMAGE"
]);

const healEvents = new Set([
  "SPELL_HEAL",
  "SPELL_PERIODIC_HEAL"
]);

const state = {
  report: null,
  selectedFightId: null,
  view: "damage"
};

const els = {
  logInput: document.querySelector("#logInput"),
  reportInput: document.querySelector("#reportInput"),
  exportButton: document.querySelector("#exportButton"),
  publishButton: document.querySelector("#publishButton"),
  publishPanel: document.querySelector("#publishPanel"),
  closePublishButton: document.querySelector("#closePublishButton"),
  publishForm: document.querySelector("#publishForm"),
  publishStatus: document.querySelector("#publishStatus"),
  githubOwner: document.querySelector("#githubOwner"),
  githubRepo: document.querySelector("#githubRepo"),
  githubBranch: document.querySelector("#githubBranch"),
  githubPath: document.querySelector("#githubPath"),
  githubToken: document.querySelector("#githubToken"),
  reportTitle: document.querySelector("#reportTitle"),
  fightCount: document.querySelector("#fightCount"),
  eventCount: document.querySelector("#eventCount"),
  duration: document.querySelector("#duration"),
  fightList: document.querySelector("#fightList"),
  selectedFight: document.querySelector("#selectedFight"),
  summaryGrid: document.querySelector("#summaryGrid"),
  tableMount: document.querySelector("#tableMount"),
  tabs: document.querySelectorAll(".tab")
};

els.logInput.addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const text = await file.text();
  state.report = parseCombatLog(text, file.name);
  state.selectedFightId = state.report.fights[0]?.id ?? null;
  render();
});

els.reportInput.addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  state.report = JSON.parse(await file.text());
  state.selectedFightId = state.report.fights[0]?.id ?? null;
  render();
});

els.exportButton.addEventListener("click", () => {
  if (!state.report) return;
  const blob = new Blob([JSON.stringify(state.report, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${state.report.slug}.json`;
  link.click();
  URL.revokeObjectURL(url);
});

els.publishButton.addEventListener("click", () => {
  els.publishPanel.hidden = false;
  els.publishStatus.textContent = "";
});

els.closePublishButton.addEventListener("click", () => {
  els.publishPanel.hidden = true;
});

els.publishForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!state.report) return;

  const config = {
    owner: els.githubOwner.value.trim(),
    repo: els.githubRepo.value.trim(),
    branch: els.githubBranch.value.trim(),
    path: els.githubPath.value.trim().replace(/^\/|\/$/g, ""),
    token: els.githubToken.value.trim()
  };

  els.publishStatus.textContent = "Uploading report...";
  try {
    const result = await publishReport(config, state.report);
    els.publishStatus.innerHTML = `Uploaded. <a href="${result.pagesUrl}" target="_blank" rel="noreferrer">Open report</a>`;
  } catch (error) {
    els.publishStatus.textContent = `Upload failed: ${error.message}`;
  }
});

els.tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    state.view = tab.dataset.view;
    render();
  });
});

function parseCombatLog(text, filename) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const fights = [];
  let current = createFight("full-log", "Full Log", 0);
  const report = {
    title: filename,
    slug: filename.replace(/\.[^.]+$/, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "wow-log",
    createdAt: new Date().toISOString(),
    events: 0,
    fights
  };

  for (const line of lines) {
    const parsed = parseLine(line);
    if (!parsed) continue;
    report.events += 1;

    if (parsed.event === "ENCOUNTER_START") {
      if (current.events > 0 || current.id !== "full-log") finishFight(current);
      current = createFight(`fight-${fights.length + 1}`, parsed.fields[1] || "Encounter", parsed.timestamp);
      continue;
    }

    if (parsed.event === "ENCOUNTER_END") {
      current.end = parsed.timestamp;
      finishFight(current);
      fights.push(current);
      current = createFight(`fight-${fights.length + 1}`, "Between Encounters", parsed.timestamp);
      continue;
    }

    addEvent(current, parsed);
  }

  if (current.events > 0 || fights.length === 0) {
    finishFight(current);
    fights.push(current);
  }

  report.start = fights[0]?.start ?? 0;
  report.end = fights[fights.length - 1]?.end ?? report.start;
  return report;
}

function parseLine(line) {
  const match = line.match(/^(\d+\/\d+\s+\d+:\d+:\d+\.\d+)\s+(.+)$/);
  if (!match) return null;
  const fields = parseCsv(match[2]);
  return {
    timestamp: parseTimestamp(match[1]),
    event: fields[0],
    fields
  };
}

function parseTimestamp(value) {
  const [, month, day, hour, minute, second, ms] = value.match(/^(\d+)\/(\d+)\s+(\d+):(\d+):(\d+)\.(\d+)$/) || [];
  const year = new Date().getFullYear();
  return new Date(year, Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second), Number(ms)).getTime();
}

function parseCsv(value) {
  const fields = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      fields.push(cleanField(current));
      current = "";
    } else {
      current += char;
    }
  }
  fields.push(cleanField(current));
  return fields;
}

function cleanField(value) {
  return value.trim().replace(/^"|"$/g, "");
}

function createFight(id, name, start) {
  return {
    id,
    name,
    start,
    end: start,
    events: 0,
    damage: {},
    healing: {},
    deaths: []
  };
}

function addEvent(fight, parsed) {
  fight.events += 1;
  fight.end = parsed.timestamp;

  if (damageEvents.has(parsed.event)) {
    const amount = amountFromEvent(parsed);
    const source = parsed.fields[3] || "Unknown";
    addAmount(fight.damage, source, amount);
  }

  if (healEvents.has(parsed.event)) {
    const amount = amountFromEvent(parsed);
    const source = parsed.fields[3] || "Unknown";
    addAmount(fight.healing, source, amount);
  }

  if (parsed.event === "UNIT_DIED" || parsed.event === "UNIT_DESTROYED") {
    fight.deaths.push({
      time: parsed.timestamp,
      name: parsed.fields[7] || "Unknown"
    });
  }
}

function amountFromEvent(parsed) {
  if (parsed.event === "SWING_DAMAGE") return Number(parsed.fields[10]) || 0;
  if (parsed.event === "ENVIRONMENTAL_DAMAGE") return Number(parsed.fields[11]) || 0;
  return Number(parsed.fields[13]) || 0;
}

function addAmount(bucket, name, amount) {
  if (!amount) return;
  bucket[name] = (bucket[name] || 0) + amount;
}

function finishFight(fight) {
  fight.durationMs = Math.max(0, fight.end - fight.start);
  fight.damageTotal = sumValues(fight.damage);
  fight.healingTotal = sumValues(fight.healing);
}

function render() {
  const report = state.report;
  els.exportButton.disabled = !report;
  els.publishButton.disabled = !report;
  els.reportTitle.textContent = report?.title ?? "No report loaded";
  els.fightCount.textContent = report?.fights.length ?? "0";
  els.eventCount.textContent = formatNumber(report?.events ?? 0);
  els.duration.textContent = formatDuration((report?.end ?? 0) - (report?.start ?? 0));

  renderFights();
  renderReport();
}

async function publishReport(config, report) {
  const filename = `${report.slug}-${Date.now()}.json`;
  const reportPath = `${config.path}/${filename}`;
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${reportPath}`;
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(report, null, 2))));
  const response = await fetch(apiUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${config.token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      message: `Add private log report ${filename}`,
      content,
      branch: config.branch
    })
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || `${response.status} ${response.statusText}`);
  }

  const pagesBase = `https://${config.owner}.github.io/${config.repo}`;
  return {
    path: reportPath,
    pagesUrl: `${pagesBase}/?report=${encodeURIComponent(reportPath)}`
  };
}

async function loadReportFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const reportUrl = params.get("report");
  if (!reportUrl) return;

  const response = await fetch(reportUrl);
  if (!response.ok) throw new Error(`Could not load report: ${response.status}`);
  state.report = await response.json();
  state.selectedFightId = state.report.fights[0]?.id ?? null;
  render();
}

function renderFights() {
  const report = state.report;
  if (!report) {
    els.fightList.className = "fight-list empty";
    els.fightList.textContent = "Import a combat log to begin.";
    return;
  }

  els.fightList.className = "fight-list";
  els.fightList.innerHTML = "";
  report.fights.forEach((fight) => {
    const button = document.createElement("button");
    button.className = `fight secondary${fight.id === state.selectedFightId ? " active" : ""}`;
    button.innerHTML = `${escapeHtml(fight.name)}<small>${formatDuration(fight.durationMs)} | ${formatNumber(fight.events)} events</small>`;
    button.addEventListener("click", () => {
      state.selectedFightId = fight.id;
      render();
    });
    els.fightList.append(button);
  });
}

function renderReport() {
  const fight = selectedFight();
  els.tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.view === state.view));

  if (!fight) {
    els.selectedFight.textContent = "None";
    els.summaryGrid.innerHTML = "";
    els.tableMount.innerHTML = '<div class="empty-state">No report loaded.</div>';
    return;
  }

  els.selectedFight.textContent = fight.name;
  els.summaryGrid.innerHTML = [
    metric("Damage", formatNumber(fight.damageTotal)),
    metric("Healing", formatNumber(fight.healingTotal)),
    metric("Deaths", formatNumber(fight.deaths.length)),
    metric("Duration", formatDuration(fight.durationMs))
  ].join("");

  if (state.view === "deaths") {
    renderDeaths(fight);
  } else {
    renderRanking(fight, state.view === "damage" ? fight.damage : fight.healing, state.view);
  }
}

function renderRanking(fight, data, view) {
  const rows = Object.entries(data)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50);
  const total = sumValues(data);
  if (!rows.length) {
    els.tableMount.innerHTML = `<div class="empty-state">No ${view} events found for this fight.</div>`;
    return;
  }

  els.tableMount.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Rank</th>
          <th>Actor</th>
          <th>Total</th>
          <th>${view === "damage" ? "DPS" : "HPS"}</th>
          <th>Share</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(([name, amount], index) => `
          <tr>
            <td>${index + 1}</td>
            <td>${escapeHtml(name)}</td>
            <td>${formatNumber(amount)}</td>
            <td>${formatNumber(amount / Math.max(1, fight.durationMs / 1000))}</td>
            <td><div class="bar"><span style="width:${Math.round((amount / total) * 100)}%"></span></div></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function renderDeaths(fight) {
  if (!fight.deaths.length) {
    els.tableMount.innerHTML = '<div class="empty-state">No deaths found for this fight.</div>';
    return;
  }

  els.tableMount.innerHTML = `
    <table>
      <thead><tr><th>#</th><th>Actor</th><th>Time</th></tr></thead>
      <tbody>
        ${fight.deaths.map((death, index) => `
          <tr>
            <td>${index + 1}</td>
            <td>${escapeHtml(death.name)}</td>
            <td>${formatDuration(death.time - fight.start)}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function selectedFight() {
  return state.report?.fights.find((fight) => fight.id === state.selectedFightId) ?? null;
}

function metric(label, value) {
  return `<div class="metric"><span class="label">${label}</span><strong>${value}</strong></div>`;
}

function sumValues(object) {
  return Object.values(object).reduce((total, value) => total + value, 0);
}

function formatNumber(value) {
  return Math.round(value).toLocaleString();
}

function formatDuration(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

render();
loadReportFromUrl().catch((error) => {
  els.tableMount.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
});
