import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { DEFAULT_SEASON, NAV_GROUPS, TEAM_COLORS } from "./lib/config.js";
import {
  clearDataCache,
  getSeasons,
  loadSeasonData,
} from "./lib/db.js";
import {
  clearMediaCache,
  getDriverImages,
  getTeamLogos,
  getTrackGeometry,
} from "./lib/media.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");

const app = express();
app.use(express.json());
app.use(express.static(PUBLIC_DIR));

app.get("/api/health", async (_req, res) => {
  try {
    const seasons = await getSeasons();
    res.json({ ok: true, seasons });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get("/api/config", async (_req, res) => {
  try {
    const seasons = await getSeasons();
    res.json({
      seasons,
      defaultSeason: seasons.includes(DEFAULT_SEASON)
        ? DEFAULT_SEASON
        : seasons[0] ?? DEFAULT_SEASON,
      teamColors: TEAM_COLORS,
      navGroups: NAV_GROUPS,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/season/:year", async (req, res) => {
  try {
    const year = Number(req.params.year);
    if (!Number.isInteger(year)) {
      return res.status(400).json({ error: "Invalid season year" });
    }
    const payload = await loadSeasonData(year);
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/media/drivers/:year", async (req, res) => {
  const date = typeof req.query.date === "string" ? req.query.date : null;
  const photos = await getDriverImages(req.params.year, date);
  res.json({ photos });
});

app.get("/api/media/teams/:year", async (req, res) => {
  const logos = await getTeamLogos(req.params.year);
  res.json({ logos });
});

app.get("/api/track/:year/:round", async (req, res) => {
  try {
    const payload = await getTrackGeometry(req.params.year, req.params.round);
    res.json(payload);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.post("/api/cache/refresh", (_req, res) => {
  clearDataCache();
  clearMediaCache();
  res.json({ ok: true, refreshedAt: new Date().toISOString() });
});

app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ error: "API route not found" });
  }
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => {
    console.log(`APEX Node.js server listening on http://localhost:${port}`);
  });
}

export default app;
