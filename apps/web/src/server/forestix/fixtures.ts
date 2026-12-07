import { readFile } from "node:fs/promises";
import path from "node:path";
import { repoRoot } from "../db/client";
import { predictionSchema } from "./contracts";

export const fixtureDir = path.join(repoRoot, "fixtures", "forestix");

let cached: ReturnType<typeof loadPredictions> | undefined;

async function loadPredictions() {
  const content = await readFile(path.join(fixtureDir, "predictions.json"), "utf8");
  return new Map(predictionSchema.array().parse(JSON.parse(content)).map((result) => [result.plot_id, result]));
}

export function predictions() {
  cached ??= loadPredictions().catch((error) => {
    cached = undefined;
    throw error;
  });
  return cached;
}
