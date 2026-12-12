export const MONGODB_URI =
  process.env.MONGODB_URI || process.env.MONGO_URI || "";

export const LOCAL_MONGO_URI = "mongodb://localhost:27017";
export const DATABASE = process.env.MONGODB_DB || "F1_database";
export const CACHE_TTL_MS = 3600 * 1000;
export const MEDIA_TTL_MS = 24 * 3600 * 1000;
export const DEFAULT_SEASON = 2024;

export const COLLECTIONS = [
  "drivers",
  "constructors",
  "race_results",
  "sprint_results",
  "circuits",
];

export const TEAM_COLORS = {
  "Red Bull": "#3671C6",
  "Red Bull Racing": "#3671C6",
  McLaren: "#FF8000",
  Ferrari: "#E8002D",
  Mercedes: "#27F4D2",
  "Aston Martin": "#229971",
  Alpine: "#FF87BC",
  "Alpine F1 Team": "#FF87BC",
  Williams: "#64C4FF",
  "RB F1 Team": "#6692FF",
  RB: "#6692FF",
  "Racing Bulls": "#6692FF",
  AlphaTauri: "#5E8FAA",
  Haas: "#B6BABD",
  "Haas F1 Team": "#B6BABD",
  Sauber: "#52E252",
  "Kick Sauber": "#52E252",
  "Alfa Romeo": "#C92D4B",
};

export const NAV_GROUPS = {
  STANDINGS: [
    { icon: "◈", name: "Overview" },
    { icon: "▤", name: "Constructor Championship" },
  ],
  RACES: [
    { icon: "🏁", name: "Race Explorer" },
    { icon: "◎", name: "Circuit Atlas" },
  ],
  ANALYSIS: [
    { icon: "↗", name: "Championship Progression" },
    { icon: "⇄", name: "Driver Comparison" },
    { icon: "⚙", name: "Engineering Lab" },
  ],
  ADMIN: [{ icon: "▦", name: "Database" }],
};

export function getTeamColor(team) {
  const key = String(team ?? "");
  if (TEAM_COLORS[key]) return TEAM_COLORS[key];
  const first = key.split(",")[0].trim();
  return TEAM_COLORS[first] || "#888C99";
}
