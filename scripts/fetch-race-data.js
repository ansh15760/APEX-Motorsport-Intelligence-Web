import { setTimeout as sleep } from "node:timers/promises";
import { getDb } from "../lib/db.js";

const db = await getDb();
if (!db) {
  throw new Error("MongoDB connection is not configured.");
}

async function fetchResults(year, endpoint, resultKey, collectionName) {
  let offset = 0;

  while (true) {
    const url = new URL(
      `https://api.jolpi.ca/ergast/f1/${year}/${endpoint}.json`
    );
    url.searchParams.set("limit", "100");
    url.searchParams.set("offset", String(offset));

    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const payload = await res.json();
    const data = payload.MRData;
    const races = data?.RaceTable?.Races || [];

    if (!races.length) break;

    for (const race of races) {
      const circuit = race.Circuit;
      const location = circuit.Location;
      const round = Number.parseInt(race.round, 10);

      await db.collection("circuits").updateOne(
        { season: year, round },
        {
          $set: {
            season: year,
            round,
            race_name: race.raceName,
            circuit_name: circuit.circuitName,
            circuit_id: circuit.circuitId,
            country: location.country,
            lat: Number(location.lat),
            long: Number(location.long),
            date: race.date,
          },
        },
        { upsert: true }
      );

      for (const result of race[resultKey] || []) {
        const driver = result.Driver;
        const record = {
          season: year,
          round,
          race_name: race.raceName,
          driver_id: driver.driverId,
          name: `${driver.givenName} ${driver.familyName}`,
          team: result.Constructor.name,
          position: Number.parseInt(result.position, 10),
          grid: Number.parseInt(result.grid, 10),
          points: Number(result.points),
          status: result.status || "Unknown",
        };

        await db.collection(collectionName).updateOne(
          { season: year, round: record.round, driver_id: record.driver_id },
          { $set: record },
          { upsert: true }
        );
      }
    }

    const limit = Number.parseInt(data.limit, 10);
    const total = Number.parseInt(data.total, 10);
    offset += limit;

    console.log(`${year} | ${endpoint} | ${Math.min(offset, total)}/${total}`);
    await sleep(1000);

    if (offset >= total) break;
  }
}

for (const year of [2021, 2022, 2023, 2024, 2025]) {
  console.log(`\nIMPORTING ${year}`);
  await fetchResults(year, "results", "Results", "race_results");
  await fetchResults(year, "sprint", "SprintResults", "sprint_results");
  console.log(`${year} COMPLETED!`);
}

console.log("\nALL RACE DATA IMPORTED SUCCESSFULLY!");
process.exit(0);
