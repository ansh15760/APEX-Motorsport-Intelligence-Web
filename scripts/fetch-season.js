import { setTimeout as sleep } from "node:timers/promises";
import { getDb } from "../lib/db.js";

const db = await getDb();
if (!db) {
  throw new Error("MongoDB connection is not configured.");
}

for (let year = 2021; year <= 2025; year++) {
  console.log(`\nImporting ${year} season...`);

  for (const endpoint of ["driverstandings", "constructorstandings"]) {
    const url = `https://api.jolpi.ca/ergast/f1/${year}/${endpoint}.json?limit=100`;
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const data = await res.json();
    const standings = data?.MRData?.StandingsTable?.StandingsLists?.[0];
    if (!standings) continue;

    if (endpoint === "driverstandings") {
      for (const d of standings.DriverStandings) {
        const record = {
          season: year,
          driver_id: d.Driver.driverId,
          code: d.Driver.code || "",
          name: `${d.Driver.givenName} ${d.Driver.familyName}`,
          team: d.Constructors.map((t) => t.name).join(", "),
          points: Number(d.points),
          wins: Number.parseInt(d.wins, 10),
          position: Number.parseInt(d.position, 10),
        };

        await db.collection("drivers").updateOne(
          { season: year, driver_id: record.driver_id },
          { $set: record },
          { upsert: true }
        );
      }
    } else {
      for (const t of standings.ConstructorStandings) {
        const record = {
          season: year,
          team_id: t.Constructor.constructorId,
          team: t.Constructor.name,
          nationality: t.Constructor.nationality,
          points: Number(t.points),
          wins: Number.parseInt(t.wins, 10),
          position: Number.parseInt(t.position, 10),
        };

        await db.collection("constructors").updateOne(
          { season: year, team_id: record.team_id },
          { $set: record },
          { upsert: true }
        );
      }
    }

    await sleep(1000);
  }

  console.log(`${year} season saved!`);
}

console.log("\nALL SEASONS IMPORTED SUCCESSFULLY!");
process.exit(0);
