// Cube - small tools for plans (paths of a turn model { d, moves: [{ l: layer, perm }], col, piece }, see phase-core.js; any number of slots): used by the insertion engine (insert-core.js) and the solvers that build on it.
// Plain script for a worker, the page or node, no DOM.  Global: RBShort.
//   P = RBShort.prep(model)
//   RBShort.merge(P, path)                turns of one layer that meet (through layers that commute) become one turn or vanish
//   RBShort.loops(P, c0, path)            a colouring that comes twice: everything between is cut out (the page finds its place in a plan by the colouring, so a plan must never meet one twice)
//   RBShort.play(P, c0, path)             the colouring after a plan;  RBShort.wrongOf(P, colouring, goal): how many pieces are wrong
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- the model
  function prep(m) {
    const d = m.d, n = m.moves.length, perm = m.moves.map((q) => Uint16Array.from(q.perm)), name = m.moves.map((q) => q.l), ls = [...new Set(name)], lay = name.map((l) => ls.indexOf(l)), nl = ls.length, key = (p) => String.fromCharCode.apply(null, p), idx = {};
    perm.forEach((p, i) => { idx[lay[i] + '|' + key(p)] = i; }); const id = Uint16Array.from({ length: d }, (_, i) => i), mul = new Int16Array(n * n).fill(-2), inv = new Int16Array(n);          // mul[a * n + b] = a, then b (same layer): move, -1 = nothing left, -2 = no single move
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { if (lay[a] !== lay[b]) continue; const p = perm[a], q = perm[b], r = new Uint16Array(d); for (let x = 0; x < d; x++) r[x] = q[p[x]]; const k = key(r), j = k === key(id) ? -1 : idx[lay[a] + '|' + k]; mul[a * n + b] = j === undefined ? -2 : j; if (j === -1) inv[a] = b; }
    const rep = ls.map((_, l) => lay.indexOf(l)), comm = new Uint8Array(nl * nl); for (let a = 0; a < nl; a++) for (let b = 0; b < nl; b++) { const p = perm[rep[a]], q = perm[rep[b]]; let ok = 1; for (let x = 0; x < d && ok; x++) if (q[p[x]] !== p[q[x]]) ok = 0; comm[a * nl + b] = ok; }
    const src = perm.map((p) => { const a = []; for (let x = 0; x < d; x++) if (p[x] !== x) a.push(x); return Uint16Array.from(a); }), dst = perm.map((p, i) => Uint16Array.from(src[i], (x) => p[x]));
    const pc = {}, slots = []; for (let x = 0; x < d; x++) { const k = m.piece ? m.piece[x] : x; if (pc[k] === undefined) { pc[k] = slots.length; slots.push([]); } slots[pc[k]].push(x); }
    const plc = Uint16Array.from({ length: d }, (_, x) => pc[m.piece ? m.piece[x] : x]);          // place of a slot (the places are the homes of the pieces)
    const Z = new Uint32Array(2 * d * 64); let r = 2463534242; for (let i = 0; i < Z.length; i++) { r ^= r << 13; r ^= r >>> 17; r ^= r << 5; Z[i] = r >>> 0; }
    const after = new Uint8Array(nl * nl); for (let a = 0; a < nl; a++) for (let b = 0; b < nl; b++) after[a * nl + b] = a !== b && !(comm[a * nl + b] && b < a) ? 1 : 0;
    return { d: d, n: n, perm: perm, lay: Uint8Array.from(lay), nl: nl, mul: mul, inv: inv, comm: comm, after: after, src: src, dst: dst, slots: slots, plc: plc, np: slots.length, Z: Z, col: Uint8Array.from(m.col), model: m };
  }
  // one more turn at the end of a merged list (typed array or array b with n entries): returns the new number of entries
  function push(P, b, n, m) {
    const l = P.lay[m], N = P.n, nl = P.nl;
    for (let k = n - 1; k >= 0; k--) {
      const q = b[k], lq = P.lay[q]; if (lq === l) { const r = P.mul[q * N + m]; if (r === -2) break; if (r >= 0) { b[k] = r; return n; } for (let i = k + 1; i < n; i++) b[i - 1] = b[i]; return n - 1; }
      if (!P.comm[lq * nl + l]) break;
    }
    b[n] = m; return n + 1;
  }
  function merge(P, path) { const b = []; let n = 0; for (const m of path) { n = push(P, b, n, m); b.length = n; } return b; }
  function play(P, c0, path) { const c = Uint8Array.from(c0), t = new Uint8Array(P.d); for (const m of path) { const s = P.src[m], e = P.dst[m], n = s.length; for (let i = 0; i < n; i++) t[i] = c[s[i]]; for (let i = 0; i < n; i++) c[e[i]] = t[i]; } return c; }
  function loops(P, c0, path) {
    const seen = new Map(), out = [], sg = []; let c = Uint8Array.from(c0);
    for (let i = 0; ; i++) { const k = String.fromCharCode.apply(null, c); if (seen.has(k)) { const j = seen.get(k); for (let q = j + 1; q < sg.length; q++) seen.delete(sg[q]); out.length = j; sg.length = j + 1; } else { seen.set(k, out.length); sg[out.length] = k; } if (i === path.length) break; out.push(path[i]); c = play(P, c, [path[i]]); }
    return out;
  }

  // number of pieces that are wrong
  const wrongOf = (P, c, g) => { let k = 0; for (const s of P.slots) for (let i = 0; i < s.length; i++) if (c[s[i]] !== g[s[i]]) { k++; break; } return k; };
  root.RBShort = { prep: prep, push: push, merge: merge, play: play, loops: loops, wrongOf: wrongOf };
})(typeof window !== 'undefined' ? window : globalThis);
