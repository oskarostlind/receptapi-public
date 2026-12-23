/**
 * Loads data/final/ingredients.json and data/final/recipes/*.json into Postgres.
 * Idempotent: upserts on slug. Run with `pnpm --filter @receptapi/db load`.
 *
 * Needs DATABASE_URL locally. When the connection string only exists on Vercel,
 * use /api/admin/import instead.
 */
import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { getDb } from "../src/index";
import { upsertIngredients, upsertRecipes, type IngredientJson, type RecipeJson } from "../src/loader";

const ROOT = path.resolve(process.cwd(), "../../data/final");
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : ROOT;
const BATCH = Number.parseInt(process.env.BATCH ?? "100", 10) || 100;

async function main() {
  const db = getDb();
  console.log(`Loading from ${DATA_DIR}`);

  // --- Ingredients -------------------------------------------------------
  let ingredientsJson: IngredientJson[] = [];
  try {
    ingredientsJson = JSON.parse(await readFile(path.join(DATA_DIR, "ingredients.json"), "utf8"));
  } catch {
    console.warn("No ingredients.json found, skipping ingredients");
  }
  if (ingredientsJson.length) {
    const res = await upsertIngredients(db, ingredientsJson);
    console.log(`Ingredients: ${res.ingredients} (aliases: ${res.aliases})`);
    for (const e of res.errors) console.warn(`  ingredient ${e.slug}: ${e.error}`);
  }

  // --- Recipes -----------------------------------------------------------
  const recipesDir = path.join(DATA_DIR, "recipes");
  let files: string[] = [];
  try {
    files = (await readdir(recipesDir)).filter((f) => f.endsWith(".json")).sort();
  } catch {
    console.warn("No recipes directory found");
  }

  let n = 0;
  let unmatched = 0;
  let errors = 0;
  for (let i = 0; i < files.length; i += BATCH) {
    const batchFiles = files.slice(i, i + BATCH);
    const batch: RecipeJson[] = [];
    for (const file of batchFiles) {
      try {
        batch.push(JSON.parse(await readFile(path.join(recipesDir, file), "utf8")));
      } catch (e) {
        console.warn(`Skipping ${file}: ${e instanceof Error ? e.message : e}`);
        errors++;
      }
    }
    const res = await upsertRecipes(db, batch);
    n += res.recipes;
    unmatched += res.unmatched;
    errors += res.errors.length;
    for (const e of res.errors) console.warn(`  recipe ${e.slug}: ${e.error}`);
    console.log(`  ${Math.min(i + BATCH, files.length)}/${files.length} recipes`);
  }
  console.log(`Recipes: ${n} (unmatched ingredient refs: ${unmatched}, errors: ${errors})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
