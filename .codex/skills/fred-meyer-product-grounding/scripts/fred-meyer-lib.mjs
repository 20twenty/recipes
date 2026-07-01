import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const startMarker = "  <!-- fred-meyer-product-grounding:start -->";
const endMarker = "  <!-- fred-meyer-product-grounding:end -->";

export function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

export function cleanSearchText(item) {
  return item
    .replace(/^\s*-\s*\[[ xX]\]\s*/, "")
    .replace(/\*\*/g, "")
    .replace(/\s+optional\b/gi, "")
    .replace(/,\s*or\s+.+$/i, "")
    .replace(/\s+or\s+\d+.+$/i, "")
    .replace(/\s+from\s+Fred Meyer\b/gi, "")
    .replace(/\s+for\s+chicken sandwiches\b/gi, "")
    .replace(/\s+for\s+.+$/i, "")
    .replace(/[,.]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeKey(value) {
  return cleanSearchText(String(value || ""))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(optional)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function removeGroundingBlocks(markdown) {
  const lines = markdown.split("\n");
  const kept = [];
  let skipping = false;

  for (const line of lines) {
    if (line.trim() === startMarker.trim()) {
      skipping = true;
      continue;
    }
    if (line.trim() === endMarker.trim()) {
      skipping = false;
      continue;
    }
    if (!skipping) kept.push(line);
  }

  return kept.join("\n").replace(/\n{3,}/g, "\n\n");
}

export function parseShoppingItems(markdown) {
  const clean = removeGroundingBlocks(markdown);
  const items = [];
  const lines = clean.split("\n");

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!/^- \[[ xX]\] .+/.test(line)) continue;
    const label = line.replace(/^- \[[ xX]\]\s*/, "").trim();
    items.push({
      lineIndex: index,
      line,
      label,
      query: cleanSearchText(label),
    });
  }

  return { markdown: clean, items };
}

function formatMatch(product) {
  const pieces = [];
  if (product.brand) pieces.push(product.brand);
  if (product.size) pieces.push(product.size);
  if (product.price) pieces.push(product.price);
  if (product.regularPrice) pieces.push(`regular: ${product.regularPrice}`);
  if (product.unitPrice) pieces.push(product.unitPrice);
  if (product.availability) pieces.push(product.availability);
  if (product.storeLocation) pieces.push(product.storeLocation);
  if (product.location) pieces.push(product.location);
  if (product.recommendation) pieces.push(product.recommendation);
  pieces.push(`confidence: ${product.confidence || "needs review"}`);
  return `    - **${product.name || "Unnamed product"}**${pieces.length ? ` — ${pieces.join(" | ")}` : ""}${product.url ? ` — ${product.url}` : ""}`;
}

export function applyGrounding(markdown, resultsByLine) {
  const clean = removeGroundingBlocks(markdown);
  const lines = clean.split("\n");
  const out = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    out.push(line);
    if (!/^- \[[ xX]\] .+/.test(line)) continue;

    const result = resultsByLine.get(index);
    if (!result) continue;

    out.push(startMarker);
    out.push("  - Fred Meyer matches:");
    if (!result.products.length) {
      out.push("    - No visible product match found; review in store.");
    } else {
      for (const product of result.products) {
        out.push(formatMatch(product));
      }
    }
    out.push(endMarker);
  }

  return out.join("\n");
}

export function loadResultGroups(raw) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed.items)) return parsed.items;
  if (Array.isArray(parsed.results)) return parsed.results;
  throw new Error("Results JSON must be an array or an object with an items/results array.");
}

function groupKeys(group) {
  return [group.label, group.item, group.ingredient, group.query]
    .map(normalizeKey)
    .filter(Boolean);
}

function findGroupForItem(item, groups) {
  const itemKeys = [item.label, item.query].map(normalizeKey).filter(Boolean);

  for (const group of groups) {
    const keys = groupKeys(group);
    if (keys.some((key) => itemKeys.includes(key))) return group;
  }

  for (const group of groups) {
    const keys = groupKeys(group);
    if (keys.some((key) => itemKeys.some((itemKey) => key.includes(itemKey) || itemKey.includes(key)))) {
      return group;
    }
  }

  return null;
}

export function mapResultsToShoppingItems(items, groups, { maxCandidates = 3 } = {}) {
  const resultsByLine = new Map();
  let matchedCount = 0;

  for (const item of items) {
    const group = findGroupForItem(item, groups);
    if (!group) continue;

    const products = Array.isArray(group.products) ? group.products.slice(0, Number(maxCandidates)) : [];
    resultsByLine.set(item.lineIndex, {
      query: group.query || item.query,
      products,
    });
    matchedCount += 1;
  }

  return { resultsByLine, matchedCount };
}

export function readMarkdown(path) {
  return readFileSync(path, "utf8");
}

export function writeMarkdown(path, markdown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, markdown, "utf8");
}
