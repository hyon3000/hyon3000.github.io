/* WebAssembly version of solveonestep3D, the hint / auto-solve step of 3dmine.html.
 * 3dmine.html keeps its JavaScript implementation and uses it whenever solve() returns undefined or throws.
 * The binary is in mine3d-wasm.js (built from mine3d-wasm-src/, see mine3d-wasm-src/build.sh).
 * It is synchronous: one step is a few milliseconds even on boards far larger than the page can draw smoothly.
 */
(function (root) {
  "use strict";
  const REASON = [null, "RuleA N==0 (true 0)", "RuleB U==1,N==0", "RuleB U==1 exact", "RuleA N==0", "RuleB N==U", "RuleB cap",
    "subset single exact (0)", "subset single exact", "subset Δ=0", "subset Δ=|S|*cap", "bounds (general) ==0",
    "bounds min==max==0", "bounds (general) exact", "bounds exact"];
  const MAX_CELLS = 2000000;

  function create(b64) {
    const s = atob(b64), bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
    return {
      /* cells[x + W*(y + H*z)] = {adjValue, isOpen, markType: "pos"|"neg"|..., markCount}.
       * Returns the step object, null for "no step", undefined if this board is not supported. */
      solve(cells, W, H, D, capB, capW, numWhite) {
        const N = W * H * D;
        if (!(W > 0 && H > 0 && D > 0 && N <= MAX_CELLS && cells.length === N && capB >= 0 && capB <= 6 && capW >= 0 && capW <= 6)) return undefined;
        const p = ex.buffers(W, H, D);
        const io = new Int32Array(ex.memory.buffer, p, 3 * N);
        for (let k = 0; k < N; k++) {
          const c = cells[k];
          io[k] = c.adjValue | 0;
          io[N + k] = c.markType === "pos" ? c.markCount | 0 : c.markType === "neg" ? -(c.markCount | 0) | 0 : 0;
          io[2 * N + k] = c.isOpen ? 1 : 0;
        }
        const q = ex.step(capB, capW, numWhite);
        const o = new Int32Array(ex.memory.buffer, q, 4);
        if (o[0] === 0) return null;
        const k = o[1];
        const step = { kind: o[0] === 1 ? "open" : "markMine", x: k % W, y: ((k / W) | 0) % H, z: (k / (W * H)) | 0, reason: REASON[o[2]] };
        if (o[0] === 2) step.val = o[3];
        return step;
      }
    };
  }

  root.Mine3DEngine = { create: create };
})(typeof window !== "undefined" ? window : globalThis);
