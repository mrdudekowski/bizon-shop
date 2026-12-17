#!/usr/bin/env node

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_ROOT = path.join(REPO_ROOT, "src");
const GLOBAL_STYLESHEET = path.join(SOURCE_ROOT, "app", "globals.css");
const WIDTH_LITERAL = /(?:min|max)-width\s*:\s*-?\d*\.?\d+(?:px|rem|em)\b|\bwidth\s*(?:<=|>=|<|>)\s*-?\d*\.?\d+(?:px|rem|em)\b/i;

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(file) : [file];
  }));
  return nested.flat().sort((left, right) => left.localeCompare(right));
}

function normalizedPath(value) {
  return path.normalize(value).toLocaleLowerCase("en-US");
}

function readStaticBreakpointTokens(globalAst) {
  const occurrences = new Map();
  globalAst.walkAtRules("theme", (themeRule) => {
    if (themeRule.params.trim() !== "static") return;
    themeRule.walkDecls(/^--breakpoint-/, (declaration) => {
      const current = occurrences.get(declaration.prop) ?? [];
      current.push({ value: declaration.value.trim(), line: declaration.source?.start?.line ?? null });
      occurrences.set(declaration.prop, current);
    });
  });
  return occurrences;
}

function resolveReference(cssFile, params) {
  const reference = params.trim().replace(/^(["'])(.*)\1$/, "$2");
  if (!reference || reference.startsWith("url(")) return null;
  return path.resolve(path.dirname(cssFile), reference);
}

async function main() {
  const sourceFiles = await listFiles(SOURCE_ROOT);
  const cssFiles = sourceFiles.filter((file) => file.endsWith(".css"));
  const scriptFiles = sourceFiles.filter((file) => /\.(?:[cm]?[jt]sx?)$/.test(file));
  const globalText = await readFile(GLOBAL_STYLESHEET, "utf8");
  const globalAst = postcss.parse(globalText, { from: GLOBAL_STYLESHEET });
  const tokenOccurrences = readStaticBreakpointTokens(globalAst);
  const tokens = new Map([...tokenOccurrences].map(([name, entries]) => [name, entries[0]?.value]));
  const violations = [];
  const tokenConsumers = new Map([...tokens.keys()].map((name) => [name, []]));
  const rawWidthConditions = new Map();

  if (tokenOccurrences.size === 0) {
    violations.push({ file: path.relative(REPO_ROOT, GLOBAL_STYLESHEET), message: "No --breakpoint-* token is declared inside @theme static." });
  }

  for (const [name, entries] of tokenOccurrences) {
    if (entries.length !== 1) {
      violations.push({
        file: path.relative(REPO_ROOT, GLOBAL_STYLESHEET),
        line: entries[1]?.line ?? entries[0]?.line,
        message: `${name} must have one authoritative declaration; found ${entries.length}.`,
      });
    }
    if (entries.some((entry) => !entry.value)) {
      violations.push({ file: path.relative(REPO_ROOT, GLOBAL_STYLESHEET), line: entries.find((entry) => !entry.value)?.line, message: `${name} has an empty value.` });
    }
  }

  for (const file of cssFiles) {
    const text = await readFile(file, "utf8");
    const ast = postcss.parse(text, { from: file });
    const moduleReferencesGlobal = [];

    ast.walkAtRules("reference", (referenceRule) => {
      const resolved = resolveReference(file, referenceRule.params);
      if (resolved && normalizedPath(resolved) === normalizedPath(GLOBAL_STYLESHEET)) {
        moduleReferencesGlobal.push(referenceRule.source?.start?.line ?? null);
      }
    });

    ast.walkAtRules("media", (mediaRule) => {
      const usedTokens = [...mediaRule.params.matchAll(/theme\(\s*(--breakpoint-[\w-]+)\s*\)/g)].map((match) => match[1]);
      const relativeFile = path.relative(REPO_ROOT, file).replaceAll(path.sep, "/");
      if (WIDTH_LITERAL.test(mediaRule.params)) {
        const candidate = rawWidthConditions.get(mediaRule.params) ?? { condition: mediaRule.params, count: 0, files: new Set() };
        candidate.count += 1;
        candidate.files.add(relativeFile);
        rawWidthConditions.set(mediaRule.params, candidate);
      }

      for (const token of usedTokens) {
        if (!tokens.has(token)) {
          violations.push({ file: relativeFile, line: mediaRule.source?.start?.line ?? null, message: `Media condition references undefined token ${token}.` });
          continue;
        }
        tokenConsumers.get(token).push({ file: relativeFile, line: mediaRule.source?.start?.line ?? null, kind: "css" });
        if (file.endsWith(".module.css") && moduleReferencesGlobal.length === 0) {
          violations.push({ file: relativeFile, line: mediaRule.source?.start?.line ?? null, message: `${token} requires @reference to src/app/globals.css in this CSS Module.` });
        }
      }
    });
  }

  for (const file of scriptFiles) {
    const text = await readFile(file, "utf8");
    const relativeFile = path.relative(REPO_ROOT, file).replaceAll(path.sep, "/");
    for (const match of text.matchAll(/matchResponsiveBreakpoint\(\s*["']([a-z0-9-]+)["']\s*,\s*["'](?:below|at-or-above)["']\s*\)/g)) {
      const token = `--breakpoint-${match[1]}`;
      if (!tokens.has(token)) {
        violations.push({ file: relativeFile, message: `Runtime breakpoint helper references undefined token ${token}.` });
        continue;
      }
      tokenConsumers.get(token).push({ file: relativeFile, line: text.slice(0, match.index).split("\n").length, kind: "javascript" });
    }
  }

  const rawCandidates = [...rawWidthConditions.values()]
    .map((candidate) => ({ ...candidate, files: [...candidate.files].sort() }))
    .sort((left, right) => left.condition.localeCompare(right.condition));
  const report = {
    status: violations.length === 0 ? "PASS" : "FAIL",
    source: "src/app/globals.css",
    tokenCount: tokens.size,
    tokens: [...tokens].sort(([left], [right]) => left.localeCompare(right)).map(([name, value]) => ({ name, value, consumers: tokenConsumers.get(name) })),
    rawWidthMediaCandidateCount: rawCandidates.reduce((total, candidate) => total + candidate.count, 0),
    rawWidthMediaCandidates: rawCandidates,
    violations,
    scopeNote: "Raw-width media entries are advisory candidates, not defects. Their semantics and rendered consumers still require review.",
  };

  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (violations.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
