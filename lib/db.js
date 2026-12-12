import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient } from "mongodb";
import {
  CACHE_TTL_MS,
  COLLECTIONS,
  DATABASE,
  LOCAL_MONGO_URI,
  MONGODB_URI,
} from "./config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "..", "data");

let clientPromise = null;
const collectionCache = new Map();

function resolvedMongoUri() {
  if (MONGODB_URI) return MONGODB_URI;
  if (!process.env.VERCEL) return LOCAL_MONGO_URI;
  return "";
}

export async function getDb() {
  const uri = resolvedMongoUri();
  if (!uri) return null;

  if (!clientPromise) {
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 4000,
      connectTimeoutMS: 4000,
    });
    clientPromise = client.connect().catch((err) => {
      clientPromise = null;
      throw err;
    });
  }

  const client = await clientPromise;
  return client.db(DATABASE);
}

async function readSnapshot(collectionName) {
  const filePath = path.join(DATA_DIR, `${collectionName}.json`);
  const raw = await fs.readFile(filePath, "utf-8");
  return JSON.parse(raw);
}

export async function loadCollection(collectionName) {
  if (!COLLECTIONS.includes(collectionName)) {
    throw new Error(`Unknown collection: ${collectionName}`);
  }

  const cached = collectionCache.get(collectionName);
  if (cached && Date.now() - cached.loadedAt < CACHE_TTL_MS) {
    return cached;
  }

  try {
    const db = await getDb();
    if (db) {
      const docs = await db
        .collection(collectionName)
        .find({}, { projection: { _id: 0 } })
        .toArray();

      if (docs.length > 0) {
        const entry = { rows: docs, source: "mongodb", loadedAt: Date.now() };
        collectionCache.set(collectionName, entry);
        return entry;
      }
    }
  } catch (err) {
    console.warn(
      `[db] MongoDB unavailable for "${collectionName}", using JSON snapshot:`,
      err.message
    );
  }

  const rows = await readSnapshot(collectionName);
  const entry = { rows, source: "snapshot", loadedAt: Date.now() };
  collectionCache.set(collectionName, entry);
  return entry;
}

export async function loadAllData() {
  const entries = await Promise.all(
    COLLECTIONS.map(async (name) => [name, await loadCollection(name)])
  );

  const data = {};
  let source = "mongodb";
  for (const [name, entry] of entries) {
    data[name] = entry.rows;
    if (entry.source !== "mongodb") source = entry.source;
  }

  return { data, source };
}

export async function getSeasons() {
  const { rows } = await loadCollection("drivers");
  const seasons = [...new Set(rows.map((r) => Number(r.season)).filter(Boolean))];
  return seasons.sort((a, b) => b - a);
}

export async function loadSeasonData(year) {
  const season = Number(year);
  const { data, source } = await loadAllData();
  const bySeason = (rows) => rows.filter((r) => Number(r.season) === season);

  return {
    season,
    source,
    drivers: bySeason(data.drivers).sort((a, b) => a.position - b.position),
    constructors: bySeason(data.constructors).sort(
      (a, b) => a.position - b.position
    ),
    raceResults: bySeason(data.race_results),
    sprintResults: bySeason(data.sprint_results),
    circuits: bySeason(data.circuits).sort((a, b) => a.round - b.round),
  };
}

export function clearDataCache() {
  collectionCache.clear();
}
