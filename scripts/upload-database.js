import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { fileURLToPath } from "node:url";
import { MongoClient } from "mongodb";
import { COLLECTIONS, DATABASE, LOCAL_MONGO_URI } from "../lib/config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "..", "data");

let uri = process.env.MONGODB_URI || "";
if (!uri) {
  const rl = readline.createInterface({ input, output });
  uri = (await rl.question("Paste MongoDB Atlas connection string: ")).trim();
  rl.close();
}

if (!uri) {
  console.error("No connection string provided.");
  process.exit(1);
}

const cloud = new MongoClient(uri);
await cloud.connect();
await cloud.db("admin").command({ ping: 1 });
console.log("Connected to MongoDB Atlas!");
const target = cloud.db(DATABASE);

let localClient = null;
let source = null;
try {
  localClient = new MongoClient(LOCAL_MONGO_URI, {
    serverSelectionTimeoutMS: 2000,
  });
  await localClient.connect();
  source = localClient.db(DATABASE);
} catch {
  console.log("Local MongoDB unavailable; reading from data/*.json snapshots.");
}

for (const name of COLLECTIONS) {
  let docs = [];
  if (source) {
    docs = await source.collection(name).find({}).toArray();
  }
  if (!docs.length) {
    const raw = await fs.readFile(path.join(DATA_DIR, `${name}.json`), "utf-8");
    docs = JSON.parse(raw);
  }

  if (docs.length) {
    const ops = docs.map((doc) => {
      if (doc._id) {
        return {
          replaceOne: {
            filter: { _id: doc._id },
            replacement: doc,
            upsert: true,
          },
        };
      }
      const filter =
        name === "drivers"
          ? { season: doc.season, driver_id: doc.driver_id }
          : name === "constructors"
          ? { season: doc.season, team_id: doc.team_id }
          : name === "circuits"
          ? { season: doc.season, round: doc.round }
          : { season: doc.season, round: doc.round, driver_id: doc.driver_id };
      return { replaceOne: { filter, replacement: doc, upsert: true } };
    });

    await target.collection(name).bulkWrite(ops);
    console.log(`${name}: ${docs.length} records uploaded`);
  }
}

await cloud.close();
if (localClient) await localClient.close();
console.log("Database transfer completed!");
