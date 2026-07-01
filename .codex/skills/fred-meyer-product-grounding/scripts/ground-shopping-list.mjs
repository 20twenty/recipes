#!/usr/bin/env node
import { resolve } from "node:path";
import {
  applyGrounding,
  loadResultGroups,
  mapResultsToShoppingItems,
  parseArgs,
  parseShoppingItems,
  readMarkdown,
  writeMarkdown,
} from "./fred-meyer-lib.mjs";

const args = parseArgs(process.argv);
const inputPath = args.input ? resolve(String(args.input)) : "";
if (!inputPath) {
  console.error("Usage: node ground-shopping-list.mjs --input weekly-meal-plans/YYYY-MM-DD-weekly-meal-plan.md --dry-run");
  console.error("   or: node ground-shopping-list.mjs --input weekly-meal-plans/YYYY-MM-DD-weekly-meal-plan.md --results results.json [--output file.md] [--max-candidates 3]");
  process.exit(2);
}

const maxCandidates = Number(args["max-candidates"] || 3);
const outputPath = args.output ? resolve(String(args.output)) : inputPath;
const markdown = readMarkdown(inputPath);
const parsed = parseShoppingItems(markdown);

if (args["dry-run"]) {
  console.log(JSON.stringify({
    input: inputPath,
    itemCount: parsed.items.length,
    items: parsed.items.map(({ label, query }) => ({ label, query })),
  }, null, 2));
  process.exit(0);
}

if (!args.results) {
  console.error("Live Fred Meyer lookup happens through the user's Chrome session.");
  console.error("Run --dry-run to get item queries, collect product results through Chrome, then pass --results results.json.");
  process.exit(2);
}

const resultPath = resolve(String(args.results));
const resultGroups = loadResultGroups(readMarkdown(resultPath));
const { resultsByLine, matchedCount } = mapResultsToShoppingItems(parsed.items, resultGroups, { maxCandidates });
const updated = applyGrounding(parsed.markdown, resultsByLine);
writeMarkdown(outputPath, updated);

console.log(JSON.stringify({
  input: inputPath,
  output: outputPath,
  itemCount: parsed.items.length,
  resultGroupCount: resultGroups.length,
  groundedCount: matchedCount,
}, null, 2));
