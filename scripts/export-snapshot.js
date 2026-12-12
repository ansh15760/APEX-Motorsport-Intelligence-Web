import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COLLECTIONS } from "../lib/config.js";
import { getDb } from "../lib/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "..", "data");

const db = await getDb();
if (!db) {
  throw new Error("MongoDB connection is not configured.");
}

await fs.mkdir(DATA_DIR, { recursive: true });
for (const name of COLLECTIONS) {
  const docs = await db
    .collection(name)
    .find({}, { projection: { _id: 0 } })
    .toArray();
  await fs.writeFile(
    path.join(DATA_DIR, `${name}.json`),
    JSON.stringify(docs),
    "utf-8"
  );
  console.log(`Exported ${name}: ${docs.length} records`);
}

process.exit(0);
