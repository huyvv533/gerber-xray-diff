import { describe, expect, it } from "vitest";
import {
  computeLayerMetrics,
  diffGerberLayers,
  parseGerberRs274x,
  renderGerberDiffSvg,
} from "../src/core/index";

const REV_A_GERBER = `
G04 Sensor Breakout Rev A Top Copper*
%FSLAX24Y24*%
%MOMM*%
%LPD*%
%ADD10C,0.2500*%
%ADD11R,1.6000X0.9000*%
%ADD12O,1.8000X1.0000*%
D11*
X10000Y10000D03*
X50000Y10000D03*
D12*
X30000Y30000D03*
D10*
X10000Y10000D02*
X30000Y10000D01*
X30000Y30000D01*
G36*
X0Y0D02*
X80000Y0D01*
X80000Y50000D01*
X0Y50000D01*
X0Y0D01*
G37*
%LPC*%
D10*
X40000Y25000D03*
M02*
`.trim();

const REV_B_GERBER = `
G04 Sensor Breakout Rev B Top Copper (shifted pad, wider trace, added testpoint, removed obround)*
%FSLAX24Y24*%
%MOMM*%
%LPD*%
%ADD10C,0.3500*%
%ADD11R,1.6000X0.9000*%
%ADD15C,1.2000*%
D11*
X10000Y10000D03*
X50500Y10000D03*
D15*
X65000Y35000D03*
D10*
X10000Y10000D02*
X30000Y10000D01*
X30000Y30000D01*
G36*
X0Y0D02*
X80000Y0D01*
X80000Y50000D01*
X0Y50000D01*
X0Y0D01*
G37*
%LPC*%
D10*
X40000Y25000D03*
M02*
`.trim();

describe("gerber-xray-diff — RS-274X Parser, Geometric Diff & SVG Renderer (TDD)", () => {
  it("parses %FSLAX24Y24*% metric coordinates, apertures, flashes, traces, regions, and %LPC*% polarity", () => {
    const parsed = parseGerberRs274x(REV_A_GERBER);
    expect(parsed.units).toBe("mm");
    expect(parsed.apertures.size).toBe(3);
    expect(parsed.apertures.get("11")).toEqual({
      code: "11",
      shape: "rect",
      widthMm: 1.6,
      heightMm: 0.9,
    });
    // 4 flashes (including 1 clear %LPC*% flash), 2 trace segments, 1 copper pour region = 7 primitives
    expect(parsed.primitives.length).toBe(7);
    const clearFlashes = parsed.primitives.filter((p) => p.polarity === "clear");
    expect(clearFlashes.length).toBe(1);
    expect(parsed.boundsMm).toEqual({ minX: 0, minY: 0, maxX: 8, maxY: 5 });
  });

  it("normalizes %MOIN*% imperial Gerber coordinates and apertures accurately to millimeters (×25.4)", () => {
    const inchGerber = [
      "%FSLAX24Y24*%",
      "%MOIN*%",
      "%ADD10C,0.0500*%",
      "D10*",
      "X10000Y20000D03*",
      "M02*",
    ].join("\n");
    const parsed = parseGerberRs274x(inchGerber);
    expect(parsed.units).toBe("in");
    const flash = parsed.primitives[0];
    expect(flash.kind).toBe("flash");
    if (flash.kind === "flash") {
      // 1.0000 in = 25.4 mm, 2.0000 in = 50.8 mm, 0.05 in diameter = 1.27 mm
      expect(flash.xMm).toBeCloseTo(25.4, 4);
      expect(flash.yMm).toBeCloseTo(50.8, 4);
      expect(flash.widthMm).toBeCloseTo(1.27, 4);
    }
  });

  it("classifies unchanged, added, removed, and shifted/resized PCB primitives with micron deltas", () => {
    const revA = parseGerberRs274x(REV_A_GERBER);
    const revB = parseGerberRs274x(REV_B_GERBER);
    const diff = diffGerberLayers(revA, revB, 0.005);

    expect(diff.counts.unchanged).toBeGreaterThanOrEqual(2); // Pad at (1,1) + G36 copper pour region
    expect(diff.counts.added).toBeGreaterThanOrEqual(1); // New testpoint flash at (6.5, 3.5)
    expect(diff.counts.removed).toBeGreaterThanOrEqual(1); // Removed obround flash at (3, 3)
    expect(diff.counts.modified).toBeGreaterThanOrEqual(2); // Shifted pad (5.0 -> 5.05mm = +50um) & widened traces (0.25 -> 0.35mm)
    expect(diff.hasManufacturingChanges).toBe(true);
  });

  it("reports zero manufacturing changes when comparing identical layers across imperial vs metric representations", () => {
    const metric = [
      "%FSLAX24Y24*%",
      "%MOMM*%",
      "%ADD10C,1.2700*%",
      "D10*",
      "X254000Y508000D03*",
      "M02*",
    ].join("\n");
    const imperial = [
      "%FSLAX24Y24*%",
      "%MOIN*%",
      "%ADD10C,0.0500*%",
      "D10*",
      "X10000Y20000D03*",
      "M02*",
    ].join("\n");
    const diff = diffGerberLayers(parseGerberRs274x(metric), parseGerberRs274x(imperial), 0.002);
    expect(diff.hasManufacturingChanges).toBe(false);
    expect(diff.counts.unchanged).toBe(1);
    expect(diff.counts.added + diff.counts.removed + diff.counts.modified).toBe(0);
  });

  it("renders valid, Y-up PCB-flipped X-Ray SVG markup highlighting added, removed, and modified copper", () => {
    const diff = diffGerberLayers(parseGerberRs274x(REV_A_GERBER), parseGerberRs274x(REV_B_GERBER));
    const svg = renderGerberDiffSvg(diff, { mode: "xray" });
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain('data-diff="added"');
    expect(svg).toContain('data-diff="removed"');
    expect(svg).toContain('data-diff="modified"');
    expect(svg).toContain("</svg>");
  });

  it("parses polygon apertures (%ADD..P*) and G02/G03 circular arc interpolation with exact track metrics in v1.1.0", () => {
    const arcAndPolyGerber = [
      "%FSLAX24Y24*%",
      "%MOMM*%",
      "%LPD*%",
      "%ADD10C,0.2000*%",
      "%ADD14P,1.6000X6X30.0*%",
      "D14*",
      "X20000Y20000D03*",
      "D10*",
      "X0Y10000D02*",
      "G75*",
      "G03*",
      "X10000Y0I0J-10000D01*",
      "G01*",
      "X20000Y0D01*",
      "M02*",
    ].join("\n");

    const layer = parseGerberRs274x(arcAndPolyGerber);
    expect(layer.apertures.get("14")?.shape).toBe("polygon");
    expect(layer.apertures.get("14")?.vertices).toBe(6);

    const metrics = computeLayerMetrics(layer);
    expect(metrics.flashCount).toBe(1);
    expect(metrics.arcCount).toBe(1);
    expect(metrics.traceCount).toBe(1);
    // 270-degree CCW arc of radius 1.0mm (1.5 * pi = 4.712389mm) + 1.0mm linear trace = 5.712389mm
    expect(metrics.totalTrackLengthMm).toBeCloseTo(1.5 * Math.PI + 1.0, 3);

    const shifted = arcAndPolyGerber.replace("X10000Y0I0J-10000D01*", "X10000Y0I500J-10000D01*");
    const diff = diffGerberLayers(layer, parseGerberRs274x(shifted));
    expect(diff.hasManufacturingChanges).toBe(true);
    const svg = renderGerberDiffSvg(diff);
    expect(svg).toContain("<polygon ");
    expect(svg).toContain("<path ");
  });
});
