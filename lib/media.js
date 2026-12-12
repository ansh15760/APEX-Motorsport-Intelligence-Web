import { MEDIA_TTL_MS } from "./config.js";
import { loadCollection } from "./db.js";

const mediaCache = new Map();

function getCached(key) {
  const item = mediaCache.get(key);
  if (item && Date.now() - item.ts < MEDIA_TTL_MS) {
    return item.value;
  }
  return null;
}

function setCached(key, value) {
  mediaCache.set(key, { value, ts: Date.now() });
}

export function normalizeName(name) {
  return String(name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

async function fetchJson(url, timeoutMs = 10000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

export async function getDriverImages(year, raceDate = null) {
  const season = Number(year);
  if (season < 2023) return {};

  const cacheKey = `drivers:${season}:${raceDate || "latest"}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  try {
    const sessionsUrl = new URL("https://api.openf1.org/v1/sessions");
    sessionsUrl.searchParams.set("year", String(season));
    sessionsUrl.searchParams.set("session_name", "Race");

    const sessions = await fetchJson(sessionsUrl.toString(), 10000);
    if (!Array.isArray(sessions) || sessions.length === 0) {
      return {};
    }

    sessions.sort((a, b) =>
      String(b.date_start || "").localeCompare(String(a.date_start || ""))
    );

    const session =
      (raceDate &&
        sessions.find((s) => String(s.date_start || "").startsWith(raceDate))) ||
      sessions[0];

    const driversUrl = new URL("https://api.openf1.org/v1/drivers");
    driversUrl.searchParams.set("session_key", String(session.session_key));

    const drivers = await fetchJson(driversUrl.toString(), 10000);
    const photos = {};

    for (const d of drivers) {
      const url = d?.headshot_url;
      if (typeof url !== "string" || !url.startsWith("https://")) continue;

      const candidates = [
        d.full_name,
        [d.first_name, d.last_name].filter(Boolean).join(" "),
      ];
      for (const candidate of candidates) {
        if (candidate) photos[normalizeName(candidate)] = url;
      }
    }

    setCached(cacheKey, photos);
    return photos;
  } catch {
    return {};
  }
}

function parseCsvLine(line) {
  const values = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      values.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  values.push(cur);
  return values;
}

export async function getTeamLogos(year) {
  const season = Number(year);
  const cacheKey = `logos:${season}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const urls = [
    "https://sdv.nyc3.cdn.digitaloceanspaces.com/assets/public/manifest/marks.csv",
    "https://raw.githubusercontent.com/sportsdataverse/sdv-assets/main/manifest/marks.csv",
  ];

  const rankMap = { dark: 3, on_dark: 3, default: 2 };

  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;

      const text = await res.text();
      const lines = text.split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) continue;

      const headers = parseCsvLine(lines[0]);
      const idx = Object.fromEntries(headers.map((h, i) => [h.trim(), i]));
      const choices = new Map();

      for (let i = 1; i < lines.length; i++) {
        const cols = parseCsvLine(lines[i]);
        const league = cols[idx.league];
        const markType = cols[idx.mark_type];
        if (league !== "f1" || markType !== "logo") continue;

        const start = Number(cols[idx.valid_from] || season);
        const end = Number(cols[idx.valid_to] || season);
        if (Number.isNaN(start) || Number.isNaN(end)) continue;
        if (season < start || season > end) continue;

        const image = cols[idx.archive_url] || "";
        const team = cols[idx.entity_id] || "";
        if (!team || !image.startsWith("https://")) continue;

        const variant = cols[idx.variant];
        const rank = rankMap[variant] ?? 0;
        const existing = choices.get(team);
        if (!existing || rank > existing.rank) {
          choices.set(team, { rank, image });
        }
      }

      if (choices.size > 0) {
        const logos = Object.fromEntries(
          [...choices.entries()].map(([k, v]) => [k, v.image])
        );
        setCached(cacheKey, logos);
        return logos;
      }
    } catch {
      continue;
    }
  }

  return {};
}

export async function getTrackGeometry(year, roundNumber) {
  const season = Number(year);
  const round = Number(roundNumber);
  const cacheKey = `track:${season}:${round}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const { rows: circuits } = await loadCollection("circuits");
  const circuit = circuits.find(
    (c) => Number(c.season) === season && Number(c.round) === round
  );
  if (!circuit) {
    throw new Error("Circuit not found");
  }

  const base = "https://raw.githubusercontent.com/bacinger/f1-circuits/master";
  const locations = await fetchJson(`${base}/f1-locations.json`, 15000);

  let nearest = null;
  let bestDist = Infinity;
  for (const loc of locations) {
    const dLat = Number(loc.lat) - Number(circuit.lat);
    const dLon = Number(loc.lon) - Number(circuit.long);
    const dist = dLat * dLat + dLon * dLon;
    if (dist < bestDist) {
      bestDist = dist;
      nearest = loc;
    }
  }

  if (!nearest) {
    throw new Error("Matching circuit layout not found");
  }

  const geojson = await fetchJson(
    `${base}/circuits/${nearest.id}.geojson`,
    15000
  );

  const latScale = Math.cos((Number(circuit.lat) * Math.PI) / 180);
  const lines = [];

  for (const feature of geojson.features || []) {
    const geom = feature?.geometry;
    if (!geom) continue;

    const rawLines =
      geom.type === "LineString"
        ? [geom.coordinates]
        : geom.type === "MultiLineString"
        ? geom.coordinates
        : [];

    for (const coords of rawLines) {
      lines.push({
        x: coords.map((p) => p[0] * latScale),
        y: coords.map((p) => p[1]),
      });
    }
  }

  const payload = { circuit, trackId: nearest.id, lines };
  setCached(cacheKey, payload);
  return payload;
}

export function clearMediaCache() {
  mediaCache.clear();
}
