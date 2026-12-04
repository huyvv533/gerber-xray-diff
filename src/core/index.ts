// gerber-xray-diff — Zero-Dependency RS-274X Gerber Parser, Micron-Precision
// Geometric Diff Engine, and Layered X-Ray SVG Renderer.

export type GerberUnit = "mm" | "in";
export type Polarity = "dark" | "clear";
export type ApertureShape = "circle" | "rect" | "obround" | "polygon";

export interface ApertureDef {
  code: string;
  shape: ApertureShape;
  widthMm: number;
  heightMm: number;
  vertices?: number;
  rotationDeg?: number;
}

export interface FlashPrimitive {
  kind: "flash";
  polarity: Polarity;
  shape: ApertureShape;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  vertices?: number;
  rotationDeg?: number;
}

export interface TracePrimitive {
  kind: "trace";
  polarity: Polarity;
  x1Mm: number;
  y1Mm: number;
  x2Mm: number;
  y2Mm: number;
  widthMm: number;
}

export interface ArcPrimitive {
  kind: "arc";
  polarity: Polarity;
  x1Mm: number;
  y1Mm: number;
  x2Mm: number;
  y2Mm: number;
  cxMm: number;
  cyMm: number;
  radiusMm: number;
  clockwise: boolean;
  widthMm: number;
}

export interface RegionPrimitive {
  kind: "region";
  polarity: Polarity;
  pointsMm: { xMm: number; yMm: number }[];
}

export type GerberPrimitive = FlashPrimitive | TracePrimitive | ArcPrimitive | RegionPrimitive;

export interface GerberLayerMetrics {
  widthMm: number;
  heightMm: number;
  areaBboxMm2: number;
  flashCount: number;
  traceCount: number;
  arcCount: number;
  regionCount: number;
  clearPolarityCount: number;
  totalTrackLengthMm: number;
}

export interface BoundingBoxMm {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ParsedGerberLayer {
  units: GerberUnit;
  format: { xDecimals: number; yDecimals: number };
  comments: string[];
  apertures: Map<string, ApertureDef>;
  primitives: GerberPrimitive[];
  boundsMm: BoundingBoxMm;
}

export type DiffStatus = "unchanged" | "added" | "removed" | "modified";

export interface DiffEntry {
  status: DiffStatus;
  revA?: GerberPrimitive;
  revB?: GerberPrimitive;
  summary: string;
  deltaMicrons?: {
    dxUm: number;
    dyUm: number;
    dWidthUm: number;
  };
}

export interface GerberDiffResult {
  toleranceMm: number;
  boundsMm: BoundingBoxMm;
  entries: DiffEntry[];
  counts: Record<DiffStatus, number>;
  hasManufacturingChanges: boolean;
}

export interface RenderSvgOptions {
  mode?: "xray" | "overlay" | "revA" | "revB";
  paddingMm?: number;
  background?: string;
}

function roundMm(val: number): number {
  return Number(val.toFixed(6));
}

export function parseGerberRs274x(source: string): ParsedGerberLayer {
  let units: GerberUnit = "mm";
  let unitScale = 1;
  let xDecimals = 4;
  let yDecimals = 4;
  let polarity: Polarity = "dark";
  let currentAperture = "10";
  let interpMode: "linear" | "cw" | "ccw" = "linear";
  let curX = 0;
  let curY = 0;
  let inRegion = false;
  let regionPts: { xMm: number; yMm: number }[] = [];

  const comments: string[] = [];
  const apertures = new Map<string, ApertureDef>();
  const primitives: GerberPrimitive[] = [];

  // Normalize extended %...% blocks and standard * blocks
  const cleaned = source.replace(/\r\n/g, "\n");
  const tokenRe = /\s*(?:%([^%]+)%|([^*]+)\*)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(cleaned)) !== null) {
    if (match[1] !== undefined) {
      const extBlocks = match[1]
        .split("*")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const ext of extBlocks) {
        const fsMatch = /^FS[LT][AI]X(\d)(\d)Y(\d)(\d)$/i.exec(ext);
        if (fsMatch) {
          xDecimals = Number(fsMatch[2]);
          yDecimals = Number(fsMatch[4]);
          continue;
        }
        if (/^MOIN$/i.test(ext)) {
          units = "in";
          unitScale = 25.4;
          continue;
        }
        if (/^MOMM$/i.test(ext)) {
          units = "mm";
          unitScale = 1;
          continue;
        }
        if (/^LPD$/i.test(ext)) {
          polarity = "dark";
          continue;
        }
        if (/^LPC$/i.test(ext)) {
          polarity = "clear";
          continue;
        }
        const polyMatch = /^ADD(\d+)P,([0-9.]+)X(\d+)(?:X([+-]?[0-9.]+))?/i.exec(ext);
        if (polyMatch) {
          const code = polyMatch[1];
          const diam = roundMm(Number(polyMatch[2]) * unitScale);
          const vertices = Math.max(3, Number(polyMatch[3]));
          const rotationDeg = polyMatch[4] ? Number(polyMatch[4]) : 0;
          apertures.set(code, {
            code,
            shape: "polygon",
            widthMm: diam,
            heightMm: diam,
            vertices,
            rotationDeg,
          });
          continue;
        }
        const adMatch = /^ADD(\d+)([CRO]),([0-9.]+)(?:X([0-9.]+))?/i.exec(ext);
        if (adMatch) {
          const code = adMatch[1];
          const shapeCode = adMatch[2].toUpperCase();
          const w = roundMm(Number(adMatch[3]) * unitScale);
          const h = roundMm((adMatch[4] ? Number(adMatch[4]) : Number(adMatch[3])) * unitScale);
          const shape: ApertureShape =
            shapeCode === "R" ? "rect" : shapeCode === "O" ? "obround" : "circle";
          apertures.set(code, { code, shape, widthMm: w, heightMm: h });
        }
      }
      continue;
    }

    const cmd = match[2].trim();
    if (!cmd) continue;

    if (/^G04\b/i.test(cmd)) {
      comments.push(cmd.replace(/^G04\s*/i, "").trim());
      continue;
    }
    if (/^G36$/i.test(cmd)) {
      inRegion = true;
      regionPts = [];
      continue;
    }
    if (/^G37$/i.test(cmd)) {
      if (inRegion && regionPts.length >= 3) {
        primitives.push({
          kind: "region",
          polarity,
          pointsMm: [...regionPts],
        });
      }
      inRegion = false;
      regionPts = [];
      continue;
    }
    if (/^M0[02]$/i.test(cmd)) {
      break;
    }

    if (/^G7[45]$/i.test(cmd)) {
      continue;
    }
    if (/^G01$/i.test(cmd)) {
      interpMode = "linear";
      continue;
    }
    if (/^G02$/i.test(cmd)) {
      interpMode = "cw";
      continue;
    }
    if (/^G03$/i.test(cmd)) {
      interpMode = "ccw";
      continue;
    }

    const inlineG = /^G0([123])/i.exec(cmd);
    if (inlineG) {
      interpMode = inlineG[1] === "2" ? "cw" : inlineG[1] === "3" ? "ccw" : "linear";
    }

    const apSelect = /^(?:G54)?D([1-9]\d+)$/i.exec(cmd);
    if (apSelect) {
      currentAperture = apSelect[1];
      continue;
    }

    const xMatch = /X([+-]?\d+)/i.exec(cmd);
    const yMatch = /Y([+-]?\d+)/i.exec(cmd);
    const iMatch = /I([+-]?\d+)/i.exec(cmd);
    const jMatch = /J([+-]?\d+)/i.exec(cmd);
    const dMatch = /D0([123])$/i.exec(cmd);

    if (xMatch || yMatch || iMatch || jMatch || dMatch) {
      const nextX = xMatch
        ? roundMm((Number(xMatch[1]) / Math.pow(10, xDecimals)) * unitScale)
        : curX;
      const nextY = yMatch
        ? roundMm((Number(yMatch[1]) / Math.pow(10, yDecimals)) * unitScale)
        : curY;
      const offI = iMatch
        ? roundMm((Number(iMatch[1]) / Math.pow(10, xDecimals)) * unitScale)
        : 0;
      const offJ = jMatch
        ? roundMm((Number(jMatch[1]) / Math.pow(10, yDecimals)) * unitScale)
        : 0;
      const dCode = dMatch ? dMatch[1] : "1";

      if (inRegion) {
        if (dCode === "2") {
          if (regionPts.length >= 3) {
            primitives.push({ kind: "region", polarity, pointsMm: [...regionPts] });
          }
          regionPts = [{ xMm: nextX, yMm: nextY }];
        } else if (dCode === "1") {
          if (regionPts.length === 0) {
            regionPts.push({ xMm: curX, yMm: curY });
          }
          regionPts.push({ xMm: nextX, yMm: nextY });
        }
      } else {
        const ap = apertures.get(currentAperture) ?? {
          code: currentAperture,
          shape: "circle" as const,
          widthMm: 0.25,
          heightMm: 0.25,
        };
        if (dCode === "1") {
          if ((interpMode === "cw" || interpMode === "ccw") && (offI !== 0 || offJ !== 0)) {
            const cx = roundMm(curX + offI);
            const cy = roundMm(curY + offJ);
            const radius = roundMm(Math.hypot(curX - cx, curY - cy));
            primitives.push({
              kind: "arc",
              polarity,
              x1Mm: curX,
              y1Mm: curY,
              x2Mm: nextX,
              y2Mm: nextY,
              cxMm: cx,
              cyMm: cy,
              radiusMm: radius,
              clockwise: interpMode === "cw",
              widthMm: ap.widthMm,
            });
          } else {
            primitives.push({
              kind: "trace",
              polarity,
              x1Mm: curX,
              y1Mm: curY,
              x2Mm: nextX,
              y2Mm: nextY,
              widthMm: ap.widthMm,
            });
          }
        } else if (dCode === "3") {
          const flash: FlashPrimitive = {
            kind: "flash",
            polarity,
            shape: ap.shape,
            xMm: nextX,
            yMm: nextY,
            widthMm: ap.widthMm,
            heightMm: ap.heightMm,
          };
          if (ap.vertices !== undefined) flash.vertices = ap.vertices;
          if (ap.rotationDeg !== undefined) flash.rotationDeg = ap.rotationDeg;
          primitives.push(flash);
        }
      }
      curX = nextX;
      curY = nextY;
    }
  }

  const boundsMm = computeBounds(primitives);
  return {
    units,
    format: { xDecimals, yDecimals },
    comments,
    apertures,
    primitives,
    boundsMm,
  };
}

function computeBounds(primitives: GerberPrimitive[]): BoundingBoxMm {
  if (primitives.length === 0) {
    return { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  function include(x: number, y: number, rx = 0, ry = 0) {
    if (x - rx < minX) minX = x - rx;
    if (y - ry < minY) minY = y - ry;
    if (x + rx > maxX) maxX = x + rx;
    if (y + ry > maxY) maxY = y + ry;
  }

  for (const p of primitives) {
    if (p.kind === "flash") {
      include(p.xMm, p.yMm, p.widthMm / 2, p.heightMm / 2);
    } else if (p.kind === "trace") {
      const r = p.widthMm / 2;
      include(p.x1Mm, p.y1Mm, r, r);
      include(p.x2Mm, p.y2Mm, r, r);
    } else if (p.kind === "arc") {
      const r = p.radiusMm + p.widthMm / 2;
      include(p.cxMm, p.cyMm, r, r);
    } else {
      for (const pt of p.pointsMm) {
        include(pt.xMm, pt.yMm, 0, 0);
      }
    }
  }

  return {
    minX: roundMm(minX),
    minY: roundMm(minY),
    maxX: roundMm(maxX),
    maxY: roundMm(maxY),
  };
}

function computeArcSweepRad(arc: ArcPrimitive): number {
  if (Math.hypot(arc.x2Mm - arc.x1Mm, arc.y2Mm - arc.y1Mm) <= 1e-6 && arc.radiusMm > 0) {
    return Math.PI * 2;
  }
  const a1 = Math.atan2(arc.y1Mm - arc.cyMm, arc.x1Mm - arc.cxMm);
  const a2 = Math.atan2(arc.y2Mm - arc.cyMm, arc.x2Mm - arc.cxMm);
  let sweep = arc.clockwise ? a1 - a2 : a2 - a1;
  while (sweep <= 0) sweep += Math.PI * 2;
  return sweep;
}

export function computeLayerMetrics(layer: ParsedGerberLayer): GerberLayerMetrics {
  const widthMm = roundMm(Math.max(0, layer.boundsMm.maxX - layer.boundsMm.minX));
  const heightMm = roundMm(Math.max(0, layer.boundsMm.maxY - layer.boundsMm.minY));
  let flashCount = 0;
  let traceCount = 0;
  let arcCount = 0;
  let regionCount = 0;
  let clearPolarityCount = 0;
  let totalTrackLengthMm = 0;

  for (const p of layer.primitives) {
    if (p.polarity === "clear") clearPolarityCount += 1;
    if (p.kind === "flash") flashCount += 1;
    else if (p.kind === "trace") {
      traceCount += 1;
      totalTrackLengthMm += Math.hypot(p.x2Mm - p.x1Mm, p.y2Mm - p.y1Mm);
    } else if (p.kind === "arc") {
      arcCount += 1;
      totalTrackLengthMm += p.radiusMm * computeArcSweepRad(p);
    } else {
      regionCount += 1;
    }
  }

  return {
    widthMm,
    heightMm,
    areaBboxMm2: roundMm(widthMm * heightMm),
    flashCount,
    traceCount,
    arcCount,
    regionCount,
    clearPolarityCount,
    totalTrackLengthMm: roundMm(totalTrackLengthMm),
  };
}

function isExactMatch(a: GerberPrimitive, b: GerberPrimitive, tol: number): boolean {
  if (a.kind !== b.kind || a.polarity !== b.polarity) return false;
  if (a.kind === "flash" && b.kind === "flash") {
    return (
      a.shape === b.shape &&
      (a.vertices ?? 0) === (b.vertices ?? 0) &&
      Math.abs((a.rotationDeg ?? 0) - (b.rotationDeg ?? 0)) <= 0.1 &&
      Math.abs(a.xMm - b.xMm) <= tol &&
      Math.abs(a.yMm - b.yMm) <= tol &&
      Math.abs(a.widthMm - b.widthMm) <= tol &&
      Math.abs(a.heightMm - b.heightMm) <= tol
    );
  }
  if (a.kind === "arc" && b.kind === "arc") {
    return (
      a.clockwise === b.clockwise &&
      Math.abs(a.x1Mm - b.x1Mm) <= tol &&
      Math.abs(a.y1Mm - b.y1Mm) <= tol &&
      Math.abs(a.x2Mm - b.x2Mm) <= tol &&
      Math.abs(a.y2Mm - b.y2Mm) <= tol &&
      Math.abs(a.cxMm - b.cxMm) <= tol &&
      Math.abs(a.cyMm - b.cyMm) <= tol &&
      Math.abs(a.widthMm - b.widthMm) <= tol
    );
  }
  if (a.kind === "trace" && b.kind === "trace") {
    const forward =
      Math.abs(a.x1Mm - b.x1Mm) <= tol &&
      Math.abs(a.y1Mm - b.y1Mm) <= tol &&
      Math.abs(a.x2Mm - b.x2Mm) <= tol &&
      Math.abs(a.y2Mm - b.y2Mm) <= tol;
    const reverse =
      Math.abs(a.x1Mm - b.x2Mm) <= tol &&
      Math.abs(a.y1Mm - b.y2Mm) <= tol &&
      Math.abs(a.x2Mm - b.x1Mm) <= tol &&
      Math.abs(a.y2Mm - b.y1Mm) <= tol;
    return (forward || reverse) && Math.abs(a.widthMm - b.widthMm) <= tol;
  }
  if (a.kind === "region" && b.kind === "region") {
    if (a.pointsMm.length !== b.pointsMm.length) return false;
    return a.pointsMm.every(
      (pt, idx) =>
        Math.abs(pt.xMm - b.pointsMm[idx].xMm) <= tol &&
        Math.abs(pt.yMm - b.pointsMm[idx].yMm) <= tol,
    );
  }
  return false;
}

function modifiedDistance(a: GerberPrimitive, b: GerberPrimitive): number | null {
  if (a.kind !== b.kind || a.polarity !== b.polarity) return null;
  if (a.kind === "flash" && b.kind === "flash") {
    if (a.shape !== b.shape) return null;
    const dist = Math.hypot(a.xMm - b.xMm, a.yMm - b.yMm);
    const sizeDiff = Math.abs(a.widthMm - b.widthMm) + Math.abs(a.heightMm - b.heightMm);
    if (dist <= 1.25 && sizeDiff <= 1.5) {
      return dist + sizeDiff;
    }
    return null;
  }
  if (a.kind === "trace" && b.kind === "trace") {
    const endDist =
      Math.hypot(a.x1Mm - b.x1Mm, a.y1Mm - b.y1Mm) +
      Math.hypot(a.x2Mm - b.x2Mm, a.y2Mm - b.y2Mm);
    const widthDiff = Math.abs(a.widthMm - b.widthMm);
    if (endDist <= 1.0 && widthDiff <= 1.5) {
      return endDist + widthDiff;
    }
  }
  if (a.kind === "arc" && b.kind === "arc" && a.clockwise === b.clockwise) {
    const centerDist = Math.hypot(a.cxMm - b.cxMm, a.cyMm - b.cyMm);
    const radiusDiff = Math.abs(a.radiusMm - b.radiusMm);
    const widthDiff = Math.abs(a.widthMm - b.widthMm);
    if (centerDist <= 1.0 && radiusDiff <= 1.0 && widthDiff <= 1.5) {
      return centerDist + radiusDiff + widthDiff;
    }
  }
  return null;
}

export function diffGerberLayers(
  layerA: ParsedGerberLayer,
  layerB: ParsedGerberLayer,
  toleranceMm = 0.005,
): GerberDiffResult {
  const usedA = new Set<number>();
  const usedB = new Set<number>();
  const entries: DiffEntry[] = [];

  // Pass 1: Exact geometric matches within micron tolerance
  for (let i = 0; i < layerA.primitives.length; i++) {
    for (let j = 0; j < layerB.primitives.length; j++) {
      if (usedB.has(j)) continue;
      if (isExactMatch(layerA.primitives[i], layerB.primitives[j], toleranceMm)) {
        usedA.add(i);
        usedB.add(j);
        entries.push({
          status: "unchanged",
          revA: layerA.primitives[i],
          revB: layerB.primitives[j],
          summary: `Unchanged ${layerA.primitives[i].kind}`,
        });
        break;
      }
    }
  }

  // Pass 2: Shifted or resized primitives (ECO modifications)
  for (let i = 0; i < layerA.primitives.length; i++) {
    if (usedA.has(i)) continue;
    let bestJ = -1;
    let bestScore = Infinity;
    for (let j = 0; j < layerB.primitives.length; j++) {
      if (usedB.has(j)) continue;
      const score = modifiedDistance(layerA.primitives[i], layerB.primitives[j]);
      if (score !== null && score < bestScore) {
        bestScore = score;
        bestJ = j;
      }
    }
    if (bestJ !== -1) {
      usedA.add(i);
      usedB.add(bestJ);
      const pa = layerA.primitives[i];
      const pb = layerB.primitives[bestJ];
      let dxUm = 0;
      let dyUm = 0;
      let dWidthUm = 0;
      if (pa.kind === "flash" && pb.kind === "flash") {
        dxUm = Math.round((pb.xMm - pa.xMm) * 1000);
        dyUm = Math.round((pb.yMm - pa.yMm) * 1000);
        dWidthUm = Math.round((pb.widthMm - pa.widthMm) * 1000);
      } else if (pa.kind === "trace" && pb.kind === "trace") {
        dxUm = Math.round((pb.x1Mm - pa.x1Mm) * 1000);
        dyUm = Math.round((pb.y1Mm - pa.y1Mm) * 1000);
        dWidthUm = Math.round((pb.widthMm - pa.widthMm) * 1000);
      } else if (pa.kind === "arc" && pb.kind === "arc") {
        dxUm = Math.round((pb.cxMm - pa.cxMm) * 1000);
        dyUm = Math.round((pb.cyMm - pa.cyMm) * 1000);
        dWidthUm = Math.round((pb.widthMm - pa.widthMm) * 1000);
      }
      entries.push({
        status: "modified",
        revA: pa,
        revB: pb,
        deltaMicrons: { dxUm, dyUm, dWidthUm },
        summary: `Modified ${pa.kind} (Δx=${dxUm}µm, Δy=${dyUm}µm, Δw=${dWidthUm}µm)`,
      });
    }
  }

  // Pass 3: Removed in Rev B & Added in Rev B
  for (let i = 0; i < layerA.primitives.length; i++) {
    if (!usedA.has(i)) {
      const pa = layerA.primitives[i];
      entries.push({
        status: "removed",
        revA: pa,
        summary: `Removed ${pa.kind} (${pa.polarity})`,
      });
    }
  }
  for (let j = 0; j < layerB.primitives.length; j++) {
    if (!usedB.has(j)) {
      const pb = layerB.primitives[j];
      entries.push({
        status: "added",
        revB: pb,
        summary: `Added ${pb.kind} (${pb.polarity})`,
      });
    }
  }

  const counts: Record<DiffStatus, number> = {
    unchanged: entries.filter((e) => e.status === "unchanged").length,
    added: entries.filter((e) => e.status === "added").length,
    removed: entries.filter((e) => e.status === "removed").length,
    modified: entries.filter((e) => e.status === "modified").length,
  };

  const allPrims = [...layerA.primitives, ...layerB.primitives];
  return {
    toleranceMm,
    boundsMm: computeBounds(allPrims),
    entries,
    counts,
    hasManufacturingChanges: counts.added + counts.removed + counts.modified > 0,
  };
}

function renderPrimitiveSvg(
  p: GerberPrimitive,
  color: string,
  opacity: number,
  diffTag: DiffStatus,
): string {
  const strokeDash = p.polarity === "clear" ? ' stroke-dasharray="0.18 0.12"' : "";
  if (p.kind === "flash") {
    if (p.shape === "circle") {
      return `<circle data-diff="${diffTag}" cx="${p.xMm}" cy="${p.yMm}" r="${p.widthMm / 2}" fill="${color}" fill-opacity="${opacity}"${strokeDash} />`;
    }
    if (p.shape === "polygon") {
      const n = Math.max(3, p.vertices ?? 6);
      const r = p.widthMm / 2;
      const rotRad = ((p.rotationDeg ?? 0) * Math.PI) / 180;
      const pts: string[] = [];
      for (let k = 0; k < n; k++) {
        const theta = rotRad + (k * 2 * Math.PI) / n;
        pts.push(`${roundMm(p.xMm + r * Math.cos(theta))},${roundMm(p.yMm + r * Math.sin(theta))}`);
      }
      return `<polygon data-diff="${diffTag}" points="${pts.join(" ")}" fill="${color}" fill-opacity="${opacity}"${strokeDash} />`;
    }
    const rx = p.shape === "obround" ? Math.min(p.widthMm, p.heightMm) / 2 : 0.04;
    return `<rect data-diff="${diffTag}" x="${roundMm(p.xMm - p.widthMm / 2)}" y="${roundMm(p.yMm - p.heightMm / 2)}" width="${p.widthMm}" height="${p.heightMm}" rx="${rx}" fill="${color}" fill-opacity="${opacity}"${strokeDash} />`;
  }
  if (p.kind === "trace") {
    return `<line data-diff="${diffTag}" x1="${p.x1Mm}" y1="${p.y1Mm}" x2="${p.x2Mm}" y2="${p.y2Mm}" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${p.widthMm}" stroke-linecap="round"${strokeDash} />`;
  }
  if (p.kind === "arc") {
    const sweep = computeArcSweepRad(p);
    if (sweep >= Math.PI * 2 - 1e-4) {
      return `<circle data-diff="${diffTag}" cx="${p.cxMm}" cy="${p.cyMm}" r="${p.radiusMm}" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${p.widthMm}"${strokeDash} />`;
    }
    const largeArc = sweep > Math.PI ? 1 : 0;
    const sweepFlag = p.clockwise ? 0 : 1;
    return `<path data-diff="${diffTag}" d="M ${p.x1Mm} ${p.y1Mm} A ${p.radiusMm} ${p.radiusMm} 0 ${largeArc} ${sweepFlag} ${p.x2Mm} ${p.y2Mm}" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${p.widthMm}" stroke-linecap="round"${strokeDash} />`;
  }
  const pts = p.pointsMm.map((pt) => `${pt.xMm},${pt.yMm}`).join(" ");
  return `<polygon data-diff="${diffTag}" points="${pts}" fill="${color}" fill-opacity="${opacity * 0.35}" stroke="${color}" stroke-width="0.06" />`;
}

export function renderGerberDiffSvg(
  diff: GerberDiffResult,
  options: RenderSvgOptions = {},
): string {
  const mode = options.mode ?? "xray";
  const pad = options.paddingMm ?? 1.2;
  const bg = options.background ?? "#0b1220";
  const { minX, minY, maxX, maxY } = diff.boundsMm;
  const vbX = roundMm(minX - pad);
  const vbY = roundMm(minY - pad);
  const vbW = roundMm(Math.max(1, maxX - minX + pad * 2));
  const vbH = roundMm(Math.max(1, maxY - minY + pad * 2));
  const flipY = roundMm(minY + maxY);

  const elements: string[] = [];

  for (const entry of diff.entries) {
    if (mode === "revA") {
      if (entry.revA) {
        const col = entry.revA.polarity === "clear" ? bg : "#38bdf8";
        elements.push(renderPrimitiveSvg(entry.revA, col, 0.9, entry.status));
      }
      continue;
    }
    if (mode === "revB") {
      if (entry.revB) {
        const col = entry.revB.polarity === "clear" ? bg : "#10b981";
        elements.push(renderPrimitiveSvg(entry.revB, col, 0.9, entry.status));
      }
      continue;
    }
    if (mode === "overlay") {
      if (entry.revA) elements.push(renderPrimitiveSvg(entry.revA, "#ef4444", 0.55, entry.status));
      if (entry.revB) elements.push(renderPrimitiveSvg(entry.revB, "#0ea5e9", 0.55, entry.status));
      continue;
    }

    // Default "xray" mode: ghost unchanged copper, highlight removed (crimson), added (emerald), modified (solar amber)
    if (entry.status === "unchanged" && entry.revB) {
      elements.push(renderPrimitiveSvg(entry.revB, "#475569", 0.38, "unchanged"));
    } else if (entry.status === "removed" && entry.revA) {
      elements.push(renderPrimitiveSvg(entry.revA, "#ef4444", 0.88, "removed"));
    } else if (entry.status === "added" && entry.revB) {
      elements.push(renderPrimitiveSvg(entry.revB, "#10b981", 0.92, "added"));
    } else if (entry.status === "modified") {
      if (entry.revA) elements.push(renderPrimitiveSvg(entry.revA, "#ef4444", 0.45, "modified"));
      if (entry.revB) elements.push(renderPrimitiveSvg(entry.revB, "#f59e0b", 0.92, "modified"));
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="100%" height="100%">`,
    `  <rect x="${vbX}" y="${vbY}" width="${vbW}" height="${vbH}" fill="${bg}" />`,
    `  <g transform="translate(0, ${flipY}) scale(1, -1)">`,
    ...elements.map((el) => `    ${el}`),
    `  </g>`,
    `</svg>`,
  ].join("\n");
}
