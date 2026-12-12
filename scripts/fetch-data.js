import { getDb } from "../lib/db.js";

const year = Number(process.argv[2] || 2024);
const url = `https://api.jolpi.ca/ergast/f1/${year}/driverstandings.json?limit=100`;

const db = await getDb();
if (!db) {
  throw new Error("MongoDB connection is not configured.");
}

const collection = db.collection("drivers");
const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
if (!res.ok) throw new Error(`HTTP ${res.status}`);
const data = await res.json();

const lists = data?.MRData?.StandingsTable?.StandingsLists || [];
if (!lists.length) {
  console.log(`No driver standings found for ${year}.`);
  process.exit(0);
}

for (const d of lists[0].DriverStandings) {
  const record = {
    driver_id: d.Driver.driverId,
    code: d.Driver.code || "",
    name: `${d.Driver.givenName} ${d.Driver.familyName}`,
    team: d.Constructors.map((t) => t.name).join(", "),
    season: year,
    points: Number(d.points),
    wins: Number.parseInt(d.wins, 10),
    position: Number.parseInt(d.position, 10),
  };

  await collection.updateOne(
    { name: record.name, season: year },
    { $set: record },
    { upsert: true }
  );
  console.log("Saved:", record.name);
}

console.log("All drivers saved successfully!");
process.exit(0);
