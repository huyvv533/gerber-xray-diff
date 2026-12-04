#!/usr/bin/env node
import fs from "node:fs";
import {
  computeLayerMetrics,
  diffGerberLayers,
  parseGerberRs274x,
  renderGerberDiffSvg,
} from "../dist-lib/index.js";

const VERSION = "1.1.0";

function printHelp() {
  console.log(`gerber-xray-diff v${VERSION} — Zero-Dependency PCB Gerber RS-274X Visual & Micron Diff CLI

Usage:
  gerber-xray-diff <revA.gbr> <revB.gbr> [--out diff.svg] [--mode xray|overlay|revA|revB] [--tolerance 0.005] [--json]
  gerber-xray-diff stats <layer.gbr> [--json]
  gerber-xray-diff --version | --help
`);
}

const args = process.argv.slice(2);
if (args.includes("--version") || args.includes("-v")) {
  console.log(VERSION);
  process.exit(0);
}
if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
  printHelp();
  process.exit(0);
}

if (args[0] === "stats" && args[1]) {
  const layer = parseGerberRs274x(fs.readFileSync(args[1], "utf8"));
  const metrics = computeLayerMetrics(layer);
  if (args.includes("--json")) {
    console.log(JSON.stringify(metrics, null, 2));
  } else {
    console.log(
      `📐 ${args[1]}: ${metrics.widthMm}×${metrics.heightMm}mm | flashes=${metrics.flashCount}, traces=${metrics.traceCount}, arcs=${metrics.arcCount}, regions=${metrics.regionCount}, trackLen=${metrics.totalTrackLengthMm}mm`,
    );
  }
  process.exit(0);
}

if (args.length < 2) {
  printHelp();
  process.exit(0);
}

const [fileA, fileB] = [args[0], args[1]];
let outSvg = null;
let mode = "xray";
let tolerance = 0.005;
let emitJson = false;

for (let i = 2; i < args.length; i++) {
  if (args[i] === "--out" && args[i + 1]) outSvg = args[++i];
  else if (args[i] === "--mode" && args[i + 1]) mode = args[++i];
  else if (args[i] === "--tolerance" && args[i + 1]) tolerance = Number(args[++i]);
  else if (args[i] === "--json") emitJson = true;
}

const layerA = parseGerberRs274x(fs.readFileSync(fileA, "utf8"));
const layerB = parseGerberRs274x(fs.readFileSync(fileB, "utf8"));
const diff = diffGerberLayers(layerA, layerB, tolerance);
const svg = renderGerberDiffSvg(diff, { mode });

if (outSvg) {
  fs.writeFileSync(outSvg, svg, "utf8");
}

if (emitJson) {
  console.log(
    JSON.stringify(
      {
        toleranceMm: diff.toleranceMm,
        boundsMm: diff.boundsMm,
        counts: diff.counts,
        metricsRevA: computeLayerMetrics(layerA),
        metricsRevB: computeLayerMetrics(layerB),
        hasManufacturingChanges: diff.hasManufacturingChanges,
        deltas: diff.entries.filter((e) => e.status !== "unchanged").map((e) => e.summary),
      },
      null,
      2,
    ),
  );
} else {
  console.log(
    `🔬 Gerber X-Ray Diff (tol=${tolerance}mm): unchanged=${diff.counts.unchanged}, modified=${diff.counts.modified}, added=${diff.counts.added}, removed=${diff.counts.removed}`,
  );
  for (const e of diff.entries.filter((x) => x.status !== "unchanged")) {
    console.log(`  • [${e.status.toUpperCase()}] ${e.summary}`);
  }
  if (outSvg) console.log(`✅ Wrote SVG diff to ${outSvg}`);
}

process.exit(diff.hasManufacturingChanges ? 1 : 0);
