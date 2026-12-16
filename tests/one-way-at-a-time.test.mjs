// Unit tests for the model inside one-way-at-a-time.html.
// Run: node --test tests/
// The model lives in <script id="model"> in the HTML so the toy stays a single file;
// this harness extracts that block and evaluates it in a sandbox.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../one-way-at-a-time.html", import.meta.url), "utf8");
const src = html.match(/<script id="model">([\s\S]*?)<\/script>/)[1];
const ctx = {};
vm.createContext(ctx);
vm.runInContext(src + "\n;globalThis.M = Model;", ctx);
const M = ctx.M;

const near = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} expected ${b} ± ${tol}, got ${a}`);

describe("groundSpeed", () => {
  test("550 km circular orbit gives ~6.99 km/s ground speed", () => {
    near(M.groundSpeed(398600.4418, 6371, 550), 6.99, 0.02);
  });
  test("higher orbit is slower over the ground", () => {
    assert.ok(M.groundSpeed(398600.4418, 6371, 1200) < M.groundSpeed(398600.4418, 6371, 550));
  });
  test("orbit at zero altitude equals circular orbital speed at the surface", () => {
    near(M.groundSpeed(398600.4418, 6371, 0), Math.sqrt(398600.4418 / 6371), 1e-9);
  });
});

describe("reachRadius", () => {
  test("30° off-nadir at 550 km reaches ~317.5 km", () => {
    near(M.reachRadius(550, 30), 317.54, 0.1);
  });
  test("45° off-nadir reach equals altitude", () => {
    near(M.reachRadius(550, 45), 550, 1e-9);
  });
  test("0° reach is zero", () => {
    near(M.reachRadius(550, 0), 0, 1e-12);
  });
});

describe("accessWindow", () => {
  const h = 550, th = 30, vg = 7;
  test("target on the ground track is open for 2R/vg centred on overflight", () => {
    const w = M.accessWindow({ x: 700, y: 0 }, h, th, vg);
    const R = M.reachRadius(h, th);
    near(w.open, (700 - R) / vg, 1e-9);
    near(w.close, (700 + R) / vg, 1e-9);
  });
  test("cross-track offset shortens the window", () => {
    const a = M.accessWindow({ x: 700, y: 0 }, h, th, vg);
    const b = M.accessWindow({ x: 700, y: 250 }, h, th, vg);
    assert.ok(b.close - b.open < a.close - a.open);
  });
  test("target beyond reach has no window", () => {
    assert.equal(M.accessWindow({ x: 700, y: 400 }, h, th, vg), null);
  });
});

describe("lookVector", () => {
  const h = 550, vg = 7;
  test("directly below is nadir (0,0,-1)", () => {
    const v = M.lookVector({ x: 70, y: 0 }, 10, vg, h);
    near(v[0], 0, 1e-12); near(v[1], 0, 1e-12); near(v[2], -1, 1e-12);
  });
  test("is a unit vector", () => {
    const v = M.lookVector({ x: 300, y: -200 }, 5, vg, h);
    near(Math.hypot(...v), 1, 1e-12);
  });
  test("cross-track target at y = h is 45° off nadir", () => {
    const v = M.lookVector({ x: 0, y: 550 }, 0, vg, h);
    near(M.angleBetween(v, [0, 0, -1]), 45, 1e-9);
  });
});

describe("angleBetween", () => {
  test("identical vectors: 0°", () => { near(M.angleBetween([0, 0, -1], [0, 0, -1]), 0, 1e-6); });
  test("orthogonal vectors: 90°", () => { near(M.angleBetween([1, 0, 0], [0, 1, 0]), 90, 1e-9); });
  test("opposite vectors: 180°", () => { near(M.angleBetween([1, 0, 0], [-1, 0, 0]), 180, 1e-9); });
});

describe("slewTime", () => {
  test("zero angle costs only settle", () => { near(M.slewTime(0, 2, 5), 5, 1e-12); });
  test("50° at 2°/s plus 5 s settle is 30 s", () => { near(M.slewTime(50, 2, 5), 30, 1e-12); });
  test("doubling rate halves the moving part only", () => {
    near(M.slewTime(60, 4, 5), 20, 1e-12);
  });
});

describe("arrivalTime", () => {
  const p = { h: 550, vg: 7, rate: 2, settle: 5 };
  test("pointed where the target will be after settling costs about settle time", () => {
    const tgt = { x: 70, y: 0 };
    const dir = M.lookVector(tgt, 15, p.vg, p.h);  // already where the target will be after settling
    const a = M.arrivalTime(dir, tgt, 10, p);
    assert.ok(a.tArrive - 10 >= 5 && a.tArrive - 10 < 6);
  });
  test("cross-track flip costs more than a small nudge", () => {
    const nadir = [0, 0, -1];
    const far = M.arrivalTime(nadir, { x: 0, y: 300 }, 0, p);
    const close = M.arrivalTime(nadir, { x: 0, y: 30 }, 0, p);
    assert.ok(far.tArrive > close.tArrive);
  });
  test("solution is self-consistent: slew time matches angle to where target will be", () => {
    const nadir = [0, 0, -1];
    const tgt = { x: 200, y: 200 };
    const a = M.arrivalTime(nadir, tgt, 0, p);
    const ang = M.angleBetween(nadir, M.lookVector(tgt, a.tArrive, p.vg, p.h));
    near(a.tArrive, M.slewTime(ang, p.rate, p.settle), 0.05);
  });
});

describe("makeScenario", () => {
  test("same seed gives same targets", () => {
    const a = M.makeScenario({ nNeighbor: 8, intent: "honest" });
    const b = M.makeScenario({ nNeighbor: 8, intent: "honest" });
    assert.deepEqual(a.map(t => [t.x, t.y]), b.map(t => [t.x, t.y]));
  });
  test("neighbor count is honoured and your targets are always 8", () => {
    const s = M.makeScenario({ nNeighbor: 5, intent: "honest" });
    assert.equal(s.filter(t => t.tenant === "nb").length, 5);
    assert.equal(s.filter(t => t.tenant === "you").length, 8);
  });
  test("adversarial neighbor mirrors your targets across the ground track", () => {
    const s = M.makeScenario({ nNeighbor: 8, intent: "adversarial" });
    const you = s.filter(t => t.tenant === "you");
    const nb = s.filter(t => t.tenant === "nb");
    for (let i = 0; i < 8; i++) assert.ok(Math.sign(nb[i].y) === -Math.sign(you[i].y));
  });
  test("every target is reachable (no request breaks the rules)", () => {
    for (const intent of ["honest", "adversarial"]) {
      const s = M.makeScenario({ nNeighbor: 16, intent });
      for (const t of s) assert.ok(M.accessWindow(t, M.C.H, M.C.THETA_MAX, M.C.VG) !== null);
    }
  });
});

describe("schedule", () => {
  const base = { rate: 2, policy: "edf", nNeighbor: 0, intent: "honest" };
  test("alone on the bus you get every target", () => {
    const r = M.run(base);
    assert.equal(r.served.you, 8);
  });
  test("segments are contiguous and never overlap", () => {
    const r = M.run({ ...base, nNeighbor: 12 });
    for (let i = 1; i < r.segments.length; i++)
      near(r.segments[i].t0, r.segments[i - 1].t1, 1e-9, `seg ${i}`);
    near(r.segments.at(-1).t1, M.C.PASS_S, 1e-9);
  });
  test("time budget adds up to the pass length", () => {
    const r = M.run({ ...base, nNeighbor: 12 });
    const sum = Object.values(r.budget).reduce((a, b) => a + b, 0);
    near(sum, M.C.PASS_S, 1e-6);
  });
  test("every dwell lies inside its target's access window", () => {
    for (const policy of ["edf", "turns", "premium"]) {
      const r = M.run({ ...base, nNeighbor: 12, intent: "adversarial", policy });
      for (const s of r.segments.filter(s => s.kind === "dwell")) {
        const w = M.accessWindow(s.target, M.C.H, M.C.THETA_MAX, M.C.VG);
        assert.ok(s.t0 >= w.open - 1e-9 && s.t1 <= w.close + 1e-9);
      }
    }
  });
  test("adversarial neighbor costs you more than an honest one of the same size", () => {
    const h = M.run({ ...base, nNeighbor: 8, intent: "honest" });
    const a = M.run({ ...base, nNeighbor: 8, intent: "adversarial" });
    assert.ok(a.served.you < h.served.you);
  });
  test("premium policy never serves you ahead of a feasible neighbor request", () => {
    const r = M.run({ ...base, nNeighbor: 16, policy: "premium" });
    const p = M.run({ ...base, nNeighbor: 16, policy: "edf" });
    assert.ok(r.served.nb >= p.served.nb);
  });
  test("a faster wheel never makes you worse off against the same neighbor", () => {
    const slow = M.run({ ...base, nNeighbor: 8, intent: "adversarial", rate: 1 });
    const fast = M.run({ ...base, nNeighbor: 8, intent: "adversarial", rate: 6 });
    assert.ok(fast.served.you >= slow.served.you);
  });
  test("neighbor's booked dwell stays within its contracted share", () => {
    const r = M.run({ ...base, nNeighbor: 16, intent: "adversarial" });
    assert.ok(r.nbBookedS <= M.C.NB_QUOTA * M.C.PASS_S);
  });
});
