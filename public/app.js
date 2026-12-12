const state = {
  config: null,
  season: null,
  page: "Overview",
  seasonData: null,
  photosCache: new Map(),
  logosCache: new Map(),
  trackCache: new Map(),
  selectedRace: null,
  showRaceTrack: false,
  selectedAtlasRace: null,
  showAtlasTrack: false,
  progressionDrivers: [],
  compareDriver1: null,
  compareDriver2: null,
  dbDataset: "Drivers",
  dbSearch: "",
  dbRefreshConfirmed: false,
};

const pageRoot = document.getElementById("pageRoot");
const seasonSelect = document.getElementById("seasonSelect");
const navContainer = document.getElementById("navContainer");
const dataSourceBadge = document.getElementById("dataSourceBadge");
const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebarBackdrop");
const mobileMenuBtn = document.getElementById("mobileMenuBtn");

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmt(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  const num = Number(value);
  return num.toFixed(1).replace(/\.0$/, "");
}

function normalizeName(name) {
  return String(name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function teamColor(team) {
  const colors = state.config?.teamColors || {};
  const key = String(team ?? "");
  if (colors[key]) return colors[key];
  const first = key.split(",")[0].trim();
  return colors[first] || "#888C99";
}

function heroHtml(label, title, description) {
  return `
    <div class="hero">
      <div class="eyebrow">${esc(label)}</div>
      <h1>${esc(title)}</h1>
      <p>${esc(description)}</p>
    </div>
  `;
}

function metricsHtml(items, cols = items.length) {
  const cards = items
    .map(
      ({ label, value }) => `
      <div class="metric-card">
        <div class="metric-label">${esc(label)}</div>
        <div class="metric-value">${esc(value)}</div>
      </div>`
    )
    .join("");
  return `<div class="metric-grid cols-${cols}">${cards}</div>`;
}

function photoMarkup(url, name, logo = false) {
  const cls = logo ? "team-logo" : "driver-photo";
  const initials = String(name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  if (typeof url === "string" && url.startsWith("https://")) {
    return `
      <div class="${cls}">
        <img
          src="${esc(url)}"
          alt="${esc(name)}"
          loading="lazy"
          onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'initials',textContent:'${esc(initials)}'}))"
        />
      </div>
    `;
  }
  return `<div class="${cls}"><span class="initials">${esc(initials)}</span></div>`;
}

function driverMarkup(driver, photos, label = "PTS") {
  const name = String(driver.name ?? "");
  const team = String(driver.team ?? "");
  const photoUrl = photos[normalizeName(name)] || null;
  const pos = String(Number(driver.position || 0)).padStart(2, "0");

  return `
    <article class="driver-card" style="--team:${esc(teamColor(team))}">
      ${photoMarkup(photoUrl, name, false)}
      <div class="driver-body">
        <div class="driver-rank">P${esc(pos)}</div>
        <h3>${esc(name)}</h3>
        <div class="driver-team">${esc(team)}</div>
        <div class="driver-points">
          ${esc(fmt(driver.points))}
          <small>${esc(label)}</small>
        </div>
      </div>
    </article>
  `;
}

function driverGridHtml(list, photos, label = "PTS") {
  return `<div class="driver-grid">${list
    .map((d) => driverMarkup(d, photos, label))
    .join("")}</div>`;
}

function teamGridHtml(teams, logos) {
  return `<div class="team-grid">${teams
    .map((t) => {
      const name = String(t.team ?? "");
      const pos = String(Number(t.position || 0)).padStart(2, "0");
      const logoUrl = logos[String(t.team_id || "")] || null;
      return `
        <article class="team-card" style="--team:${esc(teamColor(name))}">
          ${photoMarkup(logoUrl, name, true)}
          <div class="driver-rank">P${esc(pos)}</div>
          <h3>${esc(name)}</h3>
          <div class="driver-points">
            ${esc(fmt(t.points))}
            <small>PTS</small>
          </div>
        </article>
      `;
    })
    .join("")}</div>`;
}

function renderTable(rows, { columns, logos = null, pointColumns = [] } = {}) {
  if (!rows || rows.length === 0) {
    return `<div class="notice">No records available.</div>`;
  }

  const cols =
    columns || Object.keys(rows[0]).filter((c) => c !== "_id");

  const hasPoints = cols.includes("points");
  const maxPoints = hasPoints
    ? Math.max(...rows.map((r) => Math.max(0, Number(r.points) || 0)), 0)
    : 0;

  const displayCols = [];
  if (logos && cols.includes("team_id")) {
    displayCols.push("__logo__");
  }
  for (const col of cols) {
    if (logos && col === "team_id") continue;
    displayCols.push(col);
    if (col === "points" && maxPoints > 0) {
      displayCols.push("__points_bar__");
    }
  }

  const headerLabels = displayCols.map((col) => {
    if (col === "__logo__") return "Team Logo";
    if (col === "__points_bar__") return "Relative Points";
    return col.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
  });

  const thead = `<thead><tr>${headerLabels
    .map((h) => `<th>${esc(h)}</th>`)
    .join("")}</tr></thead>`;

  const tbody = `<tbody>${rows
    .map((row) => {
      const cells = displayCols
        .map((col) => {
          if (col === "__logo__") {
            const src = logos[String(row.team_id || "")];
            return src
              ? `<td><img class="table-logo" src="${esc(src)}" alt="${esc(
                  row.team || ""
                )}" /></td>`
              : `<td>—</td>`;
          }
          if (col === "__points_bar__") {
            const pts = Math.max(0, Number(row.points) || 0);
            const pct = maxPoints > 0 ? Math.round((pts / maxPoints) * 100) : 0;
            return `<td><div class="progress-cell"><div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div><span class="progress-pct">${pct}%</span></div></td>`;
          }
          if (col === "points" || pointColumns.includes(col)) {
            return `<td>${esc(fmt(row[col]))}</td>`;
          }
          if (col === "team") {
            return `<td style="color:${esc(
              teamColor(row[col])
            )};font-weight:600">${esc(row[col])}</td>`;
          }
          return `<td>${esc(row[col] ?? "—")}</td>`;
        })
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("")}</tbody>`;

  return `<div class="table-wrap"><table class="data-table">${thead}${tbody}</table></div>`;
}

function plotlyBaseLayout(extra = {}) {
  return {
    template: "plotly_dark",
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(0,0,0,0)",
    font: { color: "#eeeeee", size: 13 },
    margin: { l: 16, r: 32, t: 32, b: 32 },
    legend: { bgcolor: "rgba(0,0,0,0)" },
    xaxis: { gridcolor: "#292b31", zerolinecolor: "#353640", ...(extra.xaxis || {}) },
    yaxis: { gridcolor: "#292b31", zerolinecolor: "#353640", ...(extra.yaxis || {}) },
    ...extra,
  };
}

function plotChart(elId, traces, layout = {}) {
  const el = document.getElementById(elId);
  if (!el || !window.Plotly) return;
  const merged = plotlyBaseLayout(layout);
  if (layout.xaxis) merged.xaxis = { gridcolor: "#292b31", zerolinecolor: "#353640", ...layout.xaxis };
  if (layout.yaxis) merged.yaxis = { gridcolor: "#292b31", zerolinecolor: "#353640", ...layout.yaxis };
  window.Plotly.newPlot(el, traces, merged, {
    responsive: true,
    displayModeBar: false,
  });
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function getPhotos(year, raceDate = null) {
  const key = `${year}:${raceDate || "latest"}`;
  if (state.photosCache.has(key)) return state.photosCache.get(key);
  try {
    const qs = raceDate ? `?date=${encodeURIComponent(raceDate)}` : "";
    const { photos } = await fetchJson(`/api/media/drivers/${year}${qs}`);
    state.photosCache.set(key, photos || {});
    return photos || {};
  } catch {
    return {};
  }
}

async function getLogos(year) {
  const key = String(year);
  if (state.logosCache.has(key)) return state.logosCache.get(key);
  try {
    const { logos } = await fetchJson(`/api/media/teams/${year}`);
    state.logosCache.set(key, logos || {});
    return logos || {};
  } catch {
    return {};
  }
}

async function getTrack(year, round) {
  const key = `${year}:${round}`;
  if (state.trackCache.has(key)) return state.trackCache.get(key);
  const data = await fetchJson(`/api/track/${year}/${round}`);
  state.trackCache.set(key, data);
  return data;
}

function renderTrackInto(elId, year, round) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.innerHTML = `<div class="caption">Loading circuit layout…</div>`;

  getTrack(year, round)
    .then(({ lines }) => {
      const traces = [];
      for (const line of lines) {
        traces.push({
          x: line.x,
          y: line.y,
          mode: "lines",
          type: "scatter",
          line: { color: "#363940", width: 10 },
          hoverinfo: "skip",
        });
        traces.push({
          x: line.x,
          y: line.y,
          mode: "lines",
          type: "scatter",
          line: { color: "#F5F5F5", width: 4 },
          hoverinfo: "skip",
        });
      }
      el.innerHTML = "";
      window.Plotly.newPlot(
        el,
        traces,
        {
          paper_bgcolor: "#101114",
          plot_bgcolor: "#101114",
          showlegend: false,
          height: 400,
          margin: { l: 20, r: 20, t: 20, b: 20 },
          xaxis: { visible: false },
          yaxis: { visible: false, scaleanchor: "x", scaleratio: 1 },
        },
        { responsive: true, displayModeBar: false }
      );
    })
    .catch(() => {
      el.innerHTML = `<div class="notice warn">Circuit layout unavailable. Check your internet connection.</div>`;
    });
}

function buildNavigation() {
  const groups = state.config.navGroups;
  navContainer.innerHTML = Object.entries(groups)
    .map(([group, items]) => {
      const buttons = items
        .map(
          ({ icon, name }) => `
          <button
            type="button"
            class="nav-btn ${state.page === name ? "active" : ""}"
            data-page="${esc(name)}"
          >
            <span>${esc(icon)}</span>
            <span>${esc(name)}</span>
          </button>
        `
        )
        .join("");
      return `<div class="nav-group">${esc(group)}</div>${buttons}`;
    })
    .join("");

  navContainer.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.page = btn.dataset.page;
      closeMobileMenu();
      buildNavigation();
      renderPage();
    });
  });
}

function closeMobileMenu() {
  sidebar.classList.remove("open");
  sidebarBackdrop.classList.remove("open");
  sidebarBackdrop.hidden = true;
  mobileMenuBtn.setAttribute("aria-expanded", "false");
}

mobileMenuBtn.addEventListener("click", () => {
  const opening = !sidebar.classList.contains("open");
  sidebar.classList.toggle("open", opening);
  sidebarBackdrop.classList.toggle("open", opening);
  sidebarBackdrop.hidden = !opening;
  mobileMenuBtn.setAttribute("aria-expanded", String(opening));
});
sidebarBackdrop.addEventListener("click", closeMobileMenu);

async function renderOverview() {
  const { season, drivers, raceResults } = state.seasonData;
  const leader = drivers[0];
  const gap = drivers.length > 1 ? leader.points - drivers[1].points : 0;
  const podiums = raceResults.length
    ? raceResults.filter((r) => r.name === leader.name && r.position <= 3).length
    : "—";

  const photos = await getPhotos(season);

  pageRoot.innerHTML = `
    ${heroHtml(
      `FORMULA 1 / SEASON ${season}`,
      "Beyond the finish line.",
      "Championship statistics and motorsport intelligence."
    )}
    ${metricsHtml([
      { label: "World Champion", value: leader.name },
      { label: "Grand Prix Podiums", value: podiums },
      { label: "Race Wins", value: leader.wins },
      { label: "Points Advantage", value: fmt(gap) },
    ])}
    <h2>Championship leaders</h2>
    ${driverGridHtml(drivers.slice(0, 3), photos)}
    <h2>01 / Driver Championship</h2>
    <div id="chartDriverPoints" class="chart-box"></div>
    <h2>02 / Race Victories</h2>
    <div id="chartDriverWins" class="chart-box"></div>
  `;

  const asc = [...drivers].sort((a, b) => b.position - a.position);
  plotChart(
    "chartDriverPoints",
    [
      {
        type: "bar",
        orientation: "h",
        x: asc.map((d) => d.points),
        y: asc.map((d) => d.name),
        text: asc.map((d) => fmt(d.points)),
        textposition: "outside",
        cliponaxis: false,
        marker: { color: asc.map((d) => teamColor(d.team)) },
        customdata: asc.map((d) => [d.wins, d.position, d.team]),
        hovertemplate:
          "<b>%{y}</b><br>Points: %{x}<br>Wins: %{customdata[0]}<br>Pos: P%{customdata[1]}<br>Team: %{customdata[2]}<extra></extra>",
      },
    ],
    {
      height: Math.max(600, drivers.length * 29),
      showlegend: false,
      margin: { l: 150, r: 48, t: 24, b: 44 },
      xaxis: { title: "Championship Points" },
      yaxis: { title: "", automargin: true },
    }
  );

  const winners = drivers.filter((d) => d.wins > 0);
  if (winners.length) {
    plotChart(
      "chartDriverWins",
      [
        {
          type: "bar",
          x: winners.map((d) => d.name),
          y: winners.map((d) => d.wins),
          text: winners.map((d) => fmt(d.wins)),
          textposition: "outside",
          marker: { color: winners.map((d) => teamColor(d.team)) },
        },
      ],
      { height: 420, showlegend: false, yaxis: { title: "Wins" } }
    );
  }
}

async function renderConstructors() {
  const { season, constructors } = state.seasonData;
  const hero = heroHtml(
    `CONSTRUCTORS / ${season}`,
    "The battle for supremacy.",
    "Explore the Formula 1 constructor championship."
  );

  if (!constructors.length) {
    pageRoot.innerHTML = `${hero}<div class="notice warn">Constructor data unavailable.</div>`;
    return;
  }

  const champion = constructors[0];
  const logos = await getLogos(season);

  pageRoot.innerHTML = `
    ${hero}
    ${metricsHtml([
      { label: "World Champion", value: champion.team },
      { label: "Championship Points", value: fmt(champion.points) },
      { label: "Race Victories", value: champion.wins },
    ])}
    <h2>Constructor line-up</h2>
    ${teamGridHtml(constructors, logos)}
    <h2>01 / Team Classification</h2>
    <div id="chartTeamPoints" class="chart-box"></div>
    <h2>02 / Constructor Victories</h2>
    <div id="chartTeamWins" class="chart-box"></div>
    <h2>03 / Official Classification</h2>
    ${renderTable(constructors, {
      columns: ["position", "team_id", "team", "points", "wins"],
      logos,
    })}
  `;

  const asc = [...constructors].sort((a, b) => b.position - a.position);
  plotChart(
    "chartTeamPoints",
    [
      {
        type: "bar",
        orientation: "h",
        x: asc.map((t) => t.points),
        y: asc.map((t) => t.team),
        text: asc.map((t) => fmt(t.points)),
        textposition: "outside",
        cliponaxis: false,
        marker: { color: asc.map((t) => teamColor(t.team)) },
      },
    ],
    {
      height: 500,
      showlegend: false,
      margin: { l: 150, r: 48, t: 24, b: 40 },
      yaxis: { automargin: true },
    }
  );

  plotChart(
    "chartTeamWins",
    [
      {
        type: "bar",
        x: constructors.map((t) => t.team),
        y: constructors.map((t) => t.wins),
        text: constructors.map((t) => fmt(t.wins)),
        textposition: "outside",
        marker: { color: constructors.map((t) => teamColor(t.team)) },
      },
    ],
    { height: 420, showlegend: false }
  );
}

async function renderRaceExplorer() {
  const { season, circuits, raceResults, sprintResults } = state.seasonData;
  if (!circuits.length || !raceResults.length) {
    pageRoot.innerHTML = `<h1>Race Explorer</h1><div class="notice warn">Race data unavailable.</div>`;
    return;
  }

  if (
    !state.selectedRace ||
    !circuits.some((c) => c.race_name === state.selectedRace)
  ) {
    state.selectedRace = circuits[0].race_name;
  }

  const circuit = circuits.find((c) => c.race_name === state.selectedRace);
  const roundNo = Number(circuit.round);
  const result = raceResults
    .filter((r) => Number(r.round) === roundNo)
    .sort((a, b) => a.position - b.position);

  const photos = await getPhotos(season, String(circuit.date));

  const sprint = sprintResults
    .filter((s) => Number(s.round) === roundNo)
    .sort((a, b) => a.position - b.position);

  let sprintHtml = "";
  if (sprint.length) {
    const totals = new Map();
    for (const row of [...result, ...sprint]) {
      totals.set(row.name, (totals.get(row.name) || 0) + Number(row.points || 0));
    }
    const weekend = [...totals.entries()]
      .map(([name, points]) => ({ name, points }))
      .sort((a, b) => b.points - a.points);

    sprintHtml = `
      <h2>04 / Sprint Results</h2>
      ${renderTable(sprint, { columns: ["position", "name", "team", "points"] })}
      <h2>05 / Total Weekend Points</h2>
      ${renderTable(weekend, { columns: ["name", "points"] })}
    `;
  }

  pageRoot.innerHTML = `
    <h1>Race Explorer</h1>
    <label class="field-label" for="raceSelect">Select Grand Prix</label>
    <select id="raceSelect" class="apex-select" style="max-width:440px;margin-bottom:18px">
      ${circuits
        .map(
          (c) =>
            `<option value="${esc(c.race_name)}" ${
              c.race_name === state.selectedRace ? "selected" : ""
            }>${esc(c.race_name)}</option>`
        )
        .join("")}
    </select>
    ${heroHtml(
      `ROUND ${String(roundNo).padStart(2, "0")} / ${season}`,
      circuit.race_name,
      `${circuit.circuit_name} | ${circuit.country}`
    )}
    <h2>01 / Race Podium</h2>
    ${driverGridHtml(result.slice(0, 3), photos, "RACE PTS")}
    <h2>02 / Circuit Layout</h2>
    <label class="checkbox-row">
      <input id="raceTrackToggle" type="checkbox" ${
        state.showRaceTrack ? "checked" : ""
      } />
      Display circuit layout
    </label>
    <div id="raceTrackChart" class="chart-box"></div>
    <h2>03 / Grand Prix Results</h2>
    <div id="chartRacePoints" class="chart-box"></div>
    ${renderTable(result, {
      columns: ["position", "name", "team", "grid", "points", "status"],
    })}
    ${sprintHtml}
  `;

  document.getElementById("raceSelect").addEventListener("change", (e) => {
    state.selectedRace = e.target.value;
    renderRaceExplorer();
  });

  document
    .getElementById("raceTrackToggle")
    .addEventListener("change", (e) => {
      state.showRaceTrack = e.target.checked;
      if (state.showRaceTrack) {
        renderTrackInto("raceTrackChart", season, roundNo);
      } else {
        document.getElementById("raceTrackChart").innerHTML = "";
      }
    });

  if (state.showRaceTrack) {
    renderTrackInto("raceTrackChart", season, roundNo);
  }

  plotChart(
    "chartRacePoints",
    [
      {
        type: "bar",
        x: result.map((r) => r.name),
        y: result.map((r) => r.points),
        text: result.map((r) => fmt(r.points)),
        textposition: "outside",
        marker: { color: result.map((r) => teamColor(r.team)) },
      },
    ],
    { height: 420, showlegend: false, xaxis: { tickangle: -35, automargin: true } }
  );
}

function renderProgression() {
  const { season, drivers, circuits, raceResults, sprintResults } =
    state.seasonData;
  const hero = heroHtml(
    `PERFORMANCE / ${season}`,
    "The championship journey.",
    "Race-by-race performance including sprint points."
  );

  if (!raceResults.length || !circuits.length) {
    pageRoot.innerHTML = `${hero}<div class="notice warn">Race data unavailable.</div>`;
    return;
  }

  const allNames = drivers.map((d) => d.name);
  const validSelected = state.progressionDrivers.filter((n) =>
    allNames.includes(n)
  );
  state.progressionDrivers = validSelected.length
    ? validSelected
    : allNames.slice(0, 3);

  const combined = [...raceResults, ...sprintResults];
  const pointsLookup = new Map();
  for (const r of combined) {
    const key = `${r.round}::${r.name}`;
    pointsLookup.set(key, (pointsLookup.get(key) || 0) + Number(r.points || 0));
  }

  const rounds = circuits.map((c) => Number(c.round));
  const circuitNameByRound = new Map(
    circuits.map((c) => [Number(c.round), c.race_name])
  );

  const selected = state.progressionDrivers;
  const seriesByDriver = new Map();

  for (const name of selected) {
    let cumulative = 0;
    const rows = rounds.map((round) => {
      const pts = pointsLookup.get(`${round}::${name}`) || 0;
      cumulative += pts;
      return {
        round,
        race_name: circuitNameByRound.get(round) || `Round ${round}`,
        points: pts,
        total_points: cumulative,
      };
    });
    seriesByDriver.set(name, rows);
  }

  const tableRows = rounds.map((round) => {
    const row = {
      round,
      race_name: circuitNameByRound.get(round) || `Round ${round}`,
    };
    for (const name of selected) {
      row[name] = pointsLookup.get(`${round}::${name}`) || 0;
    }
    return row;
  });

  pageRoot.innerHTML = `
    ${hero}
    <div class="field-label">Select Drivers</div>
    <div class="pill-list" id="driverPills">
      ${allNames
        .map(
          (name) => `
        <button
          type="button"
          class="driver-pill ${selected.includes(name) ? "active" : ""}"
          data-driver="${esc(name)}"
        >${esc(name)}</button>
      `
        )
        .join("")}
    </div>
    <h2>01 / Championship Points</h2>
    <div id="chartProgressionCum" class="chart-box"></div>
    <h2>02 / Points Each Weekend</h2>
    <div id="chartProgressionRound" class="chart-box"></div>
    <h2>03 / Detailed Points Table</h2>
    ${renderTable(tableRows, {
      columns: ["round", "race_name", ...selected],
      pointColumns: selected,
    })}
  `;

  document.getElementById("driverPills").addEventListener("click", (e) => {
    const btn = e.target.closest(".driver-pill");
    if (!btn) return;
    const name = btn.dataset.driver;
    if (state.progressionDrivers.includes(name)) {
      if (state.progressionDrivers.length === 1) return;
      state.progressionDrivers = state.progressionDrivers.filter(
        (d) => d !== name
      );
    } else {
      state.progressionDrivers = [...state.progressionDrivers, name];
    }
    renderProgression();
  });

  const dashes = ["solid", "dash", "dot", "dashdot"];
  const driverByName = new Map(drivers.map((d) => [d.name, d]));

  const lineTraces = selected.map((name, idx) => {
    const pts = seriesByDriver.get(name);
    const color = teamColor(driverByName.get(name)?.team);
    return {
      type: "scatter",
      mode: "lines+markers",
      name,
      x: pts.map((p) => p.round),
      y: pts.map((p) => p.total_points),
      line: { width: 3, dash: dashes[idx % 4], color },
      marker: { color },
      customdata: pts.map((p) => [p.race_name, fmt(p.points)]),
      hovertemplate:
        "<b>%{fullData.name}</b><br>Round %{x}: %{customdata[0]}<br>Total: %{y} pts (+%{customdata[1]})<extra></extra>",
    };
  });

  plotChart("chartProgressionCum", lineTraces, {
    height: 550,
    xaxis: { title: "Race Weekend" },
    yaxis: { title: "Cumulative Points" },
  });

  const barTraces = selected.map((name) => {
    const pts = seriesByDriver.get(name);
    const color = teamColor(driverByName.get(name)?.team);
    return {
      type: "bar",
      name,
      x: pts.map((p) => p.round),
      y: pts.map((p) => p.points),
      marker: { color },
      customdata: pts.map((p) => p.race_name),
      hovertemplate:
        "<b>%{fullData.name}</b><br>Round %{x}: %{customdata}<br>Points: %{y}<extra></extra>",
    };
  });

  plotChart("chartProgressionRound", barTraces, {
    height: 450,
    barmode: "group",
    xaxis: { title: "Round" },
    yaxis: { title: "Points" },
  });
}

async function renderComparison() {
  const { season, drivers, raceResults } = state.seasonData;
  const names = drivers.map((d) => d.name);

  if (!names.includes(state.compareDriver1)) state.compareDriver1 = names[0];
  if (!names.includes(state.compareDriver2)) {
    state.compareDriver2 = names[Math.min(1, names.length - 1)];
  }

  const d1 = drivers.find((d) => d.name === state.compareDriver1);
  const d2 = drivers.find((d) => d.name === state.compareDriver2);
  const photos = await getPhotos(season);

  const podiumsFor = (name) =>
    raceResults.filter((r) => r.name === name && r.position <= 3).length;

  pageRoot.innerHTML = `
    ${heroHtml(
      `HEAD TO HEAD / ${season}`,
      "Rivalries defined by numbers.",
      "Compare two drivers from the selected season."
    )}
    <div class="controls-grid">
      <div>
        <label class="field-label" for="cmp1">Driver 01</label>
        <select id="cmp1" class="apex-select">
          ${names
            .map(
              (n) =>
                `<option value="${esc(n)}" ${
                  n === d1.name ? "selected" : ""
                }>${esc(n)}</option>`
            )
            .join("")}
        </select>
        <div style="margin-top:12px">${driverMarkup(d1, photos)}</div>
        <div style="margin-top:12px">
          ${metricsHtml(
            [
              { label: "Race Victories", value: d1.wins },
              { label: "Championship Position", value: d1.position },
              { label: "Grand Prix Podiums", value: podiumsFor(d1.name) },
            ],
            3
          )}
        </div>
      </div>
      <div>
        <label class="field-label" for="cmp2">Driver 02</label>
        <select id="cmp2" class="apex-select">
          ${names
            .map(
              (n) =>
                `<option value="${esc(n)}" ${
                  n === d2.name ? "selected" : ""
                }>${esc(n)}</option>`
            )
            .join("")}
        </select>
        <div style="margin-top:12px">${driverMarkup(d2, photos)}</div>
        <div style="margin-top:12px">
          ${metricsHtml(
            [
              { label: "Race Victories", value: d2.wins },
              { label: "Championship Position", value: d2.position },
              { label: "Grand Prix Podiums", value: podiumsFor(d2.name) },
            ],
            3
          )}
        </div>
      </div>
    </div>
    ${
      d1.name === d2.name
        ? `<div class="notice">Choose two different drivers.</div>`
        : `
          <h2>Championship Comparison</h2>
          <div id="chartCmpBar" class="chart-box"></div>
          <h2>Race Finishing Positions</h2>
          <div id="chartCmpLine" class="chart-box"></div>
        `
    }
  `;

  document.getElementById("cmp1").addEventListener("change", (e) => {
    state.compareDriver1 = e.target.value;
    renderComparison();
  });
  document.getElementById("cmp2").addEventListener("change", (e) => {
    state.compareDriver2 = e.target.value;
    renderComparison();
  });

  if (d1.name === d2.name) return;

  plotChart(
    "chartCmpBar",
    [
      {
        type: "bar",
        x: [d1.name, d2.name],
        y: [d1.points, d2.points],
        text: [fmt(d1.points), fmt(d2.points)],
        textposition: "outside",
        marker: { color: [teamColor(d1.team), teamColor(d2.team)] },
      },
    ],
    { height: 380, showlegend: false }
  );

  if (raceResults.length) {
    const traces = [d1, d2].map((drv, idx) => {
      const rows = raceResults
        .filter((r) => r.name === drv.name)
        .sort((a, b) => a.round - b.round);
      return {
        type: "scatter",
        mode: "lines+markers",
        name: drv.name,
        x: rows.map((r) => r.round),
        y: rows.map((r) => r.position),
        line: {
          color: teamColor(drv.team),
          width: 3,
          dash: idx === 0 ? "solid" : "dash",
        },
        customdata: rows.map((r) => [r.race_name, fmt(r.points)]),
        hovertemplate:
          "<b>%{fullData.name}</b><br>Round %{x}: %{customdata[0]}<br>Pos: P%{y} (%{customdata[1]} pts)<extra></extra>",
      };
    });

    plotChart("chartCmpLine", traces, {
      height: 430,
      xaxis: { title: "Race Round" },
      yaxis: { title: "Finishing Position", autorange: "reversed" },
    });
  }
}

function renderCircuitAtlas() {
  const { season, circuits } = state.seasonData;
  const hero = heroHtml(
    `GLOBAL CALENDAR / ${season}`,
    "The world is our circuit.",
    "Explore Formula 1 venues and racing layouts."
  );

  if (!circuits.length) {
    pageRoot.innerHTML = `${hero}<div class="notice warn">Circuit data unavailable.</div>`;
    return;
  }

  if (
    !state.selectedAtlasRace ||
    !circuits.some((c) => c.race_name === state.selectedAtlasRace)
  ) {
    state.selectedAtlasRace = circuits[0].race_name;
  }
  const selected = circuits.find((c) => c.race_name === state.selectedAtlasRace);

  pageRoot.innerHTML = `
    ${hero}
    <div id="chartAtlasGeo" class="chart-box"></div>
    <h2>Explore a Circuit</h2>
    <label class="field-label" for="atlasSelect">Select Track</label>
    <select id="atlasSelect" class="apex-select" style="max-width:440px;margin-bottom:16px">
      ${circuits
        .map(
          (c) =>
            `<option value="${esc(c.race_name)}" ${
              c.race_name === selected.race_name ? "selected" : ""
            }>${esc(c.race_name)}</option>`
        )
        .join("")}
    </select>
    ${metricsHtml([
      { label: "Country", value: selected.country },
      { label: "Round", value: selected.round },
      { label: "Race Date", value: selected.date },
    ])}
    <h2 style="margin-top:8px">${esc(selected.circuit_name)}</h2>
    <label class="checkbox-row">
      <input id="atlasTrackToggle" type="checkbox" ${
        state.showAtlasTrack ? "checked" : ""
      } />
      Display track layout
    </label>
    <div id="atlasTrackChart" class="chart-box"></div>
    <div class="caption">Circuit geometries may differ from historical layouts.</div>
    <h2>Full Race Calendar</h2>
    ${renderTable(circuits, {
      columns: ["round", "race_name", "circuit_name", "country", "date"],
    })}
  `;

  window.Plotly.newPlot(
    "chartAtlasGeo",
    [
      {
        type: "scattergeo",
        lat: circuits.map((c) => c.lat),
        lon: circuits.map((c) => c.long),
        text: circuits.map(
          (c) =>
            `<b>${c.race_name}</b><br>${c.circuit_name}<br>${c.country} (Round ${c.round})`
        ),
        hoverinfo: "text",
        marker: { size: 9, color: "#E10600" },
      },
    ],
    {
      template: "plotly_dark",
      paper_bgcolor: "rgba(0,0,0,0)",
      font: { color: "white" },
      geo: {
        projection: { type: "natural earth" },
        bgcolor: "#101114",
        showland: true,
        landcolor: "#272A31",
        showocean: true,
        oceancolor: "#101114",
        showcountries: true,
        countrycolor: "#555555",
      },
      height: 450,
      margin: { l: 0, r: 0, t: 0, b: 0 },
    },
    { responsive: true, displayModeBar: false }
  );

  document.getElementById("atlasSelect").addEventListener("change", (e) => {
    state.selectedAtlasRace = e.target.value;
    renderCircuitAtlas();
  });

  document
    .getElementById("atlasTrackToggle")
    .addEventListener("change", (e) => {
      state.showAtlasTrack = e.target.checked;
      if (state.showAtlasTrack) {
        renderTrackInto("atlasTrackChart", season, selected.round);
      } else {
        document.getElementById("atlasTrackChart").innerHTML = "";
      }
    });

  if (state.showAtlasTrack) {
    renderTrackInto("atlasTrackChart", season, selected.round);
  }
}

function renderEngineeringLab() {
  pageRoot.innerHTML = `
    <h1>Engineering Lab</h1>
    <div class="caption">2026 RB22 | Interactive component explorer</div>
    <iframe
      id="labIframe"
      class="lab-frame"
      src="/engineering_lab/index.html"
      title="APEX Engineering Lab RB22 3D Viewer"
    ></iframe>
  `;
}

function toCsv(rows) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]).filter((c) => c !== "_id");
  const escapeCsv = (val) => {
    const s = String(val ?? "");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    cols.map(escapeCsv).join(","),
    ...rows.map((r) => cols.map((c) => escapeCsv(r[c])).join(",")),
  ].join("\n");
}

function renderDatabase() {
  const { season, drivers, constructors, raceResults, sprintResults, circuits } =
    state.seasonData;

  const datasets = {
    Drivers: drivers,
    Constructors: constructors,
    "Race Results": raceResults,
    "Sprint Results": sprintResults,
    Circuits: circuits,
  };

  const rows = datasets[state.dbDataset] || [];
  const query = state.dbSearch.trim().toLowerCase();
  const filtered = query
    ? rows.filter((row) =>
        Object.values(row).some((v) =>
          String(v ?? "").toLowerCase().includes(query)
        )
      )
    : rows;

  pageRoot.innerHTML = `
    ${heroHtml(
      `DATA ARCHIVE / ${season}`,
      "Every point. Every position.",
      "Explore and export championship records."
    )}
    <details class="expander" ${state.dbRefreshConfirmed ? "open" : ""}>
      <summary>Admin / Refresh Database</summary>
      <div class="expander-body">
        <div class="caption">
          Reload saved database records. This does not delete data or fetch new races.
        </div>
        <label class="checkbox-row">
          <input id="confirmRefresh" type="checkbox" ${
            state.dbRefreshConfirmed ? "checked" : ""
          } />
          Confirm database refresh
        </label>
        <div>
          <button id="refreshDbBtn" class="apex-btn primary" type="button" ${
            state.dbRefreshConfirmed ? "" : "disabled"
          }>Refresh Database</button>
        </div>
      </div>
    </details>

    <div class="controls-grid">
      <div>
        <label class="field-label" for="dbDatasetSelect">Select Dataset</label>
        <select id="dbDatasetSelect" class="apex-select">
          ${Object.keys(datasets)
            .map(
              (k) =>
                `<option value="${esc(k)}" ${
                  k === state.dbDataset ? "selected" : ""
                }>${esc(k)}</option>`
            )
            .join("")}
        </select>
      </div>
      <div>
        <label class="field-label" for="dbSearchInput">Search database</label>
        <input
          id="dbSearchInput"
          class="apex-input"
          type="text"
          value="${esc(state.dbSearch)}"
          placeholder="Filter by driver, team, circuit..."
        />
      </div>
    </div>

    ${metricsHtml([{ label: "Matching Records", value: filtered.length }], 4)}
    <div id="dbTableSlot">
      ${renderTable(filtered)}
    </div>
    <button id="exportCsvBtn" class="apex-btn" type="button">Export CSV</button>
  `;

  document
    .getElementById("confirmRefresh")
    .addEventListener("change", (e) => {
      state.dbRefreshConfirmed = e.target.checked;
      document.getElementById("refreshDbBtn").disabled =
        !state.dbRefreshConfirmed;
    });

  document
    .getElementById("refreshDbBtn")
    .addEventListener("click", async () => {
      await fetchJson("/api/cache/refresh", { method: "POST" });
      state.photosCache.clear();
      state.logosCache.clear();
      state.trackCache.clear();
      state.dbRefreshConfirmed = false;
      await loadSeason(state.season);
    });

  document
    .getElementById("dbDatasetSelect")
    .addEventListener("change", (e) => {
      state.dbDataset = e.target.value;
      renderDatabase();
    });

  document.getElementById("dbSearchInput").addEventListener("input", (e) => {
    state.dbSearch = e.target.value;
    const q = state.dbSearch.trim().toLowerCase();
    const next = q
      ? rows.filter((r) =>
          Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(q))
        )
      : rows;
    document.querySelector(".metric-value").textContent = String(next.length);
    document.getElementById("dbTableSlot").innerHTML = renderTable(next);
  });

  document.getElementById("exportCsvBtn").addEventListener("click", () => {
    const csv = toCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `APEX_${state.dbDataset}_${season}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

async function renderPage() {
  if (!state.seasonData || !state.seasonData.drivers?.length) {
    pageRoot.innerHTML = `<div class="notice">No records for this season.</div>`;
    return;
  }

  switch (state.page) {
    case "Overview":
      await renderOverview();
      break;
    case "Constructor Championship":
      await renderConstructors();
      break;
    case "Race Explorer":
      await renderRaceExplorer();
      break;
    case "Circuit Atlas":
      renderCircuitAtlas();
      break;
    case "Championship Progression":
      renderProgression();
      break;
    case "Driver Comparison":
      await renderComparison();
      break;
    case "Engineering Lab":
      renderEngineeringLab();
      break;
    case "Database":
      renderDatabase();
      break;
    default:
      await renderOverview();
  }
}

async function loadSeason(year) {
  pageRoot.innerHTML = `<div class="loading-box">Loading season data…</div>`;
  try {
    const data = await fetchJson(`/api/season/${year}`);
    state.season = Number(year);
    state.seasonData = data;
    dataSourceBadge.textContent =
      data.source === "mongodb"
        ? "SOURCE: MONGODB"
        : "SOURCE: BUNDLED SNAPSHOT";
    await renderPage();
  } catch (err) {
    pageRoot.innerHTML = `<div class="notice warn">Failed to load season data: ${esc(
      err.message
    )}</div>`;
  }
}

async function init() {
  try {
    state.config = await fetchJson("/api/config");
    const seasons = state.config.seasons || [];
    state.season = state.config.defaultSeason;

    seasonSelect.innerHTML = seasons
      .map(
        (y) =>
          `<option value="${y}" ${
            y === state.season ? "selected" : ""
          }>${y}</option>`
      )
      .join("");

    seasonSelect.addEventListener("change", (e) => {
      loadSeason(Number(e.target.value));
    });

    buildNavigation();
    await loadSeason(state.season);
  } catch (err) {
    pageRoot.innerHTML = `<div class="notice warn">Cannot connect to APEX API: ${esc(
      err.message
    )}</div>`;
  }
}

init();
