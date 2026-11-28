import {
  diffGerberLayers,
  parseGerberRs274x,
  renderGerberDiffSvg,
  RenderSvgOptions,
} from "../core/index";

const PRESETS: Record<string, { a: string; b: string }> = {
  qfn_eco: {
    a: `G04 QFN Sensor Breakout Rev A*
%FSLAX24Y24*%
%MOMM*%
%LPD*%
%ADD10C,0.2500*%
%ADD11R,1.6000X0.8500*%
%ADD12O,1.9000X1.0000*%
%ADD14C,0.9000*%
G36*
X0Y0D02*
X120000Y0D01*
X120000Y70000D01*
X0Y70000D01*
X0Y0D01*
G37*
D11*
X20000Y18000D03*
X20000Y35000D03*
X20000Y52000D03*
X65000Y18000D03*
D12*
X65000Y52000D03*
D14*
X95000Y35000D03*
D10*
X20000Y18000D02*
X65000Y18000D01*
X20000Y35000D02*
X95000Y35000D01*
%LPC*%
D14*
X45000Y35000D03*
M02*`,
    b: `G04 QFN Sensor Breakout Rev B (shifted pad +80um, widened power rail 0.25->0.45mm, added test pad)*
%FSLAX24Y24*%
%MOMM*%
%LPD*%
%ADD10C,0.4500*%
%ADD11R,1.6000X0.8500*%
%ADD14C,0.9000*%
%ADD16C,1.3000*%
G36*
X0Y0D02*
X120000Y0D01*
X120000Y70000D01*
X0Y70000D01*
X0Y0D01*
G37*
D11*
X20000Y18000D03*
X20000Y35000D03*
X20000Y52000D03*
X65800Y18000D03*
D14*
X95000Y35000D03*
D16*
X102000Y54000D03*
D10*
X20000Y18000D02*
X65800Y18000D01*
X20000Y35000D02*
X95000Y35000D01*
%LPC*%
D14*
X45000Y35000D03*
M02*`,
  },
  diffpair_skew: {
    a: `G04 USB-HS Differential Pair Rev A (Uncorrected Skew)*
%FSLAX24Y24*%
%MOMM*%
%LPD*%
%ADD10C,0.2000*%
%ADD11R,1.2000X0.6000*%
D11*
X10000Y20000D03*
X10000Y30000D03*
X90000Y20000D03*
X90000Y30000D03*
D10*
X10000Y30000D02*
X90000Y30000D01*
X10000Y20000D02*
X90000Y20000D01*
M02*`,
    b: `G04 USB-HS Differential Pair Rev B (Serpentine Trombone Phase Tuning Added)*
%FSLAX24Y24*%
%MOMM*%
%LPD*%
%ADD10C,0.2000*%
%ADD11R,1.2000X0.6000*%
D11*
X10000Y20000D03*
X10000Y30000D03*
X90000Y20000D03*
X90000Y30000D03*
D10*
X10000Y30000D02*
X90000Y30000D01*
X10000Y20000D02*
X40000Y20000D01*
X43000Y13000D01*
X57000Y13000D01*
X60000Y20000D01*
X90000Y20000D01*
M02*`,
  },
};

const areaA = document.getElementById("gerber-a") as HTMLTextAreaElement;
const areaB = document.getElementById("gerber-b") as HTMLTextAreaElement;
const stage = document.getElementById("svg-stage")!;
const deltaList = document.getElementById("delta-list")!;
const presetSelect = document.getElementById("preset-select") as HTMLSelectElement;

let activeMode: NonNullable<RenderSvgOptions["mode"]> = "xray";
let latestSvg = "";

function update() {
  const layerA = parseGerberRs274x(areaA.value);
  const layerB = parseGerberRs274x(areaB.value);
  const diff = diffGerberLayers(layerA, layerB, 0.005);
  latestSvg = renderGerberDiffSvg(diff, { mode: activeMode });
  stage.innerHTML = latestSvg;

  document.getElementById("cnt-unchanged")!.textContent = String(diff.counts.unchanged);
  document.getElementById("cnt-modified")!.textContent = String(diff.counts.modified);
  document.getElementById("cnt-added")!.textContent = String(diff.counts.added);
  document.getElementById("cnt-removed")!.textContent = String(diff.counts.removed);

  deltaList.replaceChildren();
  const changed = diff.entries.filter((e) => e.status !== "unchanged");
  if (changed.length === 0) {
    const li = document.createElement("li");
    li.textContent = "✓ Layers are geometrically identical within 5-micron manufacturing tolerance.";
    deltaList.append(li);
    return;
  }
  for (const item of changed) {
    const li = document.createElement("li");
    li.className = `delta-${item.status}`;
    li.textContent = `[${item.status.toUpperCase()}] ${item.summary}`;
    deltaList.append(li);
  }
}

document.querySelectorAll<HTMLButtonElement>(".mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeMode = (btn.dataset.mode as NonNullable<RenderSvgOptions["mode"]>) || "xray";
    update();
  });
});

presetSelect.addEventListener("change", () => {
  const p = PRESETS[presetSelect.value] ?? PRESETS.qfn_eco;
  areaA.value = p.a;
  areaB.value = p.b;
  update();
});

document.getElementById("download-svg-btn")!.addEventListener("click", () => {
  const blob = new Blob([latestSvg], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `gerber-diff-${activeMode}.svg`;
  a.click();
  URL.revokeObjectURL(url);
});

areaA.addEventListener("input", update);
areaB.addEventListener("input", update);

areaA.value = PRESETS.qfn_eco.a;
areaB.value = PRESETS.qfn_eco.b;
update();
