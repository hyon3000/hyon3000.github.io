// Cube - beam search guided by a learned value function over views, for puzzles without fixed centres (every rotation of the solved puzzle counts as solved).  Same search as beam-core.js, another net:
//  one view of the state for every piece of the base kind (the kind of slot 0): the puzzle is turned and its contents are renamed so that this piece lies at home; the net sees where all other pieces lie then.
//  So a state is rated the same however the puzzle is held.  w.fix: every turn is a half of the whole; only the halves without slot 0 are turned (24 instead of 48 turns, one goal).
//  Needs phase-core.js, beam-core.js (layout, kernel) and vbeam-kern.js.  Global: RBVIEW.
(function (root) {
  'use strict';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const raw = (b) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

  function solver(model, w, opt) {
    const P = model.perm && model.after ? model : root.RBPH.prep(model), L = root.RBBEAM.layout(P), t0 = now(), o = opt || {}, sy = (P.syms || root.RBPH.symmetries(P, true)).filter((s) => s.cp), d = P.d, K = w.K, rot = sy.filter((s) => !s.mirror), size = (r) => P.places.find((q) => q.h.includes(r)).h.length, p0 = w.base ? L.ref.findIndex((r) => size(r) === w.base) : 0, f0 = L.ref[p0], base = L.orb[f0];          // w.base = number of facelets of the base pieces
    const kk = root.RBVIEWK; const e = (() => { const b = root.RBBEAMK; root.RBBEAMK = kk; try { return root.RBBEAM.kernel(o); } finally { root.RBBEAMK = b; } })(), X = e.e;
    // turns that are used, in blocks of 4 (one layer)
    const fixed = !!w.fix, mv = []; for (let m = 0; m < P.n; m++) if (!fixed || P.perm[m][f0] === f0) mv.push(m); const nm = mv.length, ix = new Map(), str = (p) => String.fromCharCode.apply(null, p); mv.forEach((m, i) => { if (!fixed) ix.set(str(P.perm[m]), i); else rot.forEach((r) => ix.set(str(Array.from(P.perm[m], (x) => r.sp[x])), i)); });
    const lays = []; for (let i = 0; i < nm; i += 4) { const l = P.lay[mv[i]]; for (let j = 1; j < 4; j++) if (P.lay[mv[i + j]] !== l) throw new Error('RBVIEW: turns'); lays.push(l); }
    const same = (m) => { const i = ix.get(str(P.perm[m])); if (i === undefined) throw new Error('RBVIEW: turn'); return i; };          // turn of the model -> number among the used ones (a half: the other half, the whole turned back)
    const G = sy.filter((s) => L.at[s.sp[f0]] === p0), acts = G.map((s) => L.act(s)), mg = G.map((s) => mv.map((m) => same(s.mp[m]))), ng = G.length, bp = []; L.ref.forEach((r, l) => { if (L.orb[r] === base) bp.push(l); }); const nv = bp.length, GH = ng * K, RW = (nm + GH + 15) & ~15;          // RW: bytes of a row
    // weights: rows of T
    const I8 = (b) => new Int8Array(raw(b).buffer), LN = I8(w.lin), E = K ? I8(w.e) : null, C0 = K ? I8(w.o) : null, S = 256, T = new Int8Array(L.X * RW), done = new Uint8Array(L.X * nm); let at = 0;
    for (let x = 0; x < L.X; x++) for (let m = 0; m < nm; m++) if (!done[x * nm + m]) { const v = LN[at++]; for (let g = 0; g < ng; g++) { const y = acts[g][x], n = mg[g][m]; T[y * RW + n] = v; done[y * nm + n] = 1; } }          // direct part: one number for every class of (input, turn)
    for (let x = 0; x < L.X; x++) for (let g = 0; g < ng; g++) for (let k = 0; k < K; k++) T[x * RW + nm + g * K + k] = E[acts[g][x] * K + k];
    if (at !== LN.length) throw new Error('RBVIEW: weights of another puzzle');
    let top = 1e-9; if (K) for (let k = 0; k < K; k++) for (let m = 0; m < nm; m++) top = Math.max(top, Math.abs(C0[k * nm + m] * w.os[k] * w.es[k] * w.sc / nv)); let sh = 14; while (sh > 0 && top * S * 2 ** sh > 32000) sh--;
    const FL = Math.round(w.ls * w.sc / nv * S * 2 ** sh), C = new Int16Array(Math.max(8, nm * K)); for (let m = 0; m < nm; m++) for (let k = 0; k < K; k++) C[m * K + k] = Math.round(C0[k * nm + m] * w.os[k] * w.es[k] * w.sc / nv * S * 2 ** sh);
    // views: contents of a place at another slot of it, seen after renaming
    const co = {}, some = {}; P.places.forEach((q) => { for (const t of q.list) for (let i = 0; i < t.length; i++) co[q.h[i] + ',' + t[i]] = [q.h, t]; }); for (let c = d - 1; c >= 0; c--) some[L.orb[c] + ',' + L.val[c]] = c;
    const tabs = [], key = {}, tw = [], tab = (l, b) => { const t = []; for (let v = 0; v < L.V[l]; v++) { const x = co[some[L.orb[L.ref[l]] + ',' + v] + ',' + L.ref[l]]; t.push(x ? L.val[x[0][x[1].indexOf(b)]] : 0); } const k = L.orb[L.ref[l]] + ':' + t.join(); if (key[k] === undefined) { key[k] = tw.length; tabs.push([tw.length, L.orb[L.ref[l]], t]); t.forEach((x) => tw.push(x)); } return key[k]; };
    const mb = [0], md = [], ms = [], mt = []; mv.forEach((m) => { const inv = P.perm[P.inv[m]]; for (let l = 0; l < L.nloc; l++) { const a = L.ref[l], b = inv[a]; if (b === a) continue; md.push(l); ms.push(L.at[b]); mt.push(tab(L.at[b], b)); } mb.push(md.length); });
    const In = [], pm = [], vb = bp.map((l) => rot.find((s) => s.sp[L.ref[l]] === f0)); vb.forEach((s, b) => {
      const inv = []; s.sp.forEach((y, x) => { inv[y] = x; }); for (let l = 0; l < L.nloc; l++) { if (l === bp[b]) continue; const l2 = L.at[s.sp[L.ref[l]]]; In.push([l, tab(l, inv[L.ref[l2]]), L.off[l2] * RW]); }
      for (let f = 0; f < nm / 4; f++) { const a = [0, 1, 2, 3].map((j) => same(s.mp[mv[4 * f + j]])), up = a.every((x, j) => x === a[0] + j), dn = a.every((x, j) => x === a[0] - j); if (!up && !dn) throw new Error('RBVIEW: turn order'); pm.push(up ? a[0] : 64 + a[3]); }
    });
    const RS = tw.length, nb = L.V[p0], ren = new Uint8Array(nb * RS); for (let h = 0; h < nb; h++) { const s = rot.find((q) => q.sp[some[base + ',' + h]] === f0); tabs.forEach((t) => t[2].forEach((v, i) => { ren[h * RS + t[0] + i] = L.val[s.sp[some[t[1] + ',' + v]]]; })); }
    const Z = new Uint32Array(L.X * 2); { let r = 88172645; for (let i = 0; i < Z.length; i++) { r ^= r << 13; r ^= r >>> 17; r ^= r << 5; Z[i] = r >>> 0; } }
    const aft = []; for (let i = 0; i <= P.nl; i++) for (let j = 0; j < P.nl; j++) aft.push(i === P.nl ? 1 : P.after[i * P.nl + j]);
    const inb = new Uint32Array(In.length * 2); In.forEach((x, i) => { inb[2 * i] = x[0] | x[1] << 16; inb[2 * i + 1] = x[2]; });
    X.v_init(L.nloc, nm, P.nl, nv, GH, sh, FL, K / 8, RS, e.put(Int8Array, T), e.put(Int16Array, C), e.put(Uint32Array, Z), e.put(Uint16Array, L.off), e.put(Uint8Array, mv.map((m) => P.lay[m])), e.put(Uint8Array, aft), e.put(Uint16Array, mb.concat(md, ms, mt)), e.put(Uint8Array, tw), e.put(Uint32Array, inb), e.put(Uint8Array, bp), e.put(Uint8Array, ren), e.put(Uint16Array, pm));
    { const hb = new Int8Array(RW); for (let g = 0; g < ng; g++) for (let k = 0; k < K; k++) hb[nm + g * K + k] = Math.max(-127, Math.min(127, Math.round(w.hb[k] / w.es[k]))); e.set(Int8Array, X.v_B(), hb); }
    for (let f = 0; f < nm / 4 && K; f++) { const by = new Map(); vb.forEach((s, b) => G.forEach((q, g) => { const k = [0, 1, 2, 3].map((j) => mg[g][same(s.mp[mv[4 * f + j]])]).join(); if (!by.has(k)) by.set(k, []); by.get(k).push((b * GH + g * K) * 2); })); const g = [...by.entries()], n = g[0][1].length, t = []; if (g.some((x) => x[1].length !== n)) throw new Error('RBVIEW: symmetries'); g.forEach((x) => { x[1].forEach((y) => t.push(y)); x[0].split(',').forEach((m) => t.push(+m * K * 2)); }); X.v_block(g.length, n, e.put(Uint16Array, t)); }
    // turns in front: contents are renamed
    const two = !!P.places && !o.one && new Set(Array.from({ length: d }, (_, s) => L.orb[s] + ',' + L.val[s])).size === d, orbs = [...new Set(L.ref.map((r) => L.orb[r]))], VO = {}; let VT = 0; orbs.forEach((x) => { VO[x] = VT; VT += L.V[L.ref.findIndex((r) => L.orb[r] === x)]; });          // (only when all contents are different: otherwise a state has no inverse)
    if (two) { const LT = new Uint8Array(nm * VT); mv.forEach((m, i) => { for (let s = 0; s < d; s++) if (VO[L.orb[s]] !== undefined) LT[i * VT + VO[L.orb[s]] + L.val[s]] = L.val[P.perm[m][s]]; }); X.b_two(e.put(Uint8Array, LT), e.put(Uint8Array, L.ref.map((r) => VO[L.orb[r]])), VT); }
    const mark = X.mark(), val = (cont) => Uint8Array.from(L.ref, (a) => L.val[cont[a]]), goals = fixed ? [val(Uint8Array.from({ length: d }, (_, i) => i))] : rot.map((s) => val(s.sp)); let speed = o.speed || (e.kind === 'simd' ? 0 : 0.1);
    const inverse = (p) => { const z = new Uint8Array(d); for (let i = 0; i < d; i++) z[p[i]] = i; return z; };
    // turns found from both sides -> one word of turns at the end: the right turns in order, then the inverse left turns in reversed order, renamed by the rotation g that the puzzle ended in
    function word(cont, a) {
      const R = a.filter((m) => m < nm).map((m) => mv[m]), F = a.filter((m) => m >= nm).map((m) => mv[m - nm]); let x = Uint8Array.from(cont); if (!F.length) return R;
      R.forEach((m) => { const p = P.perm[m], z = new Uint8Array(d); for (let i = 0; i < d; i++) z[p[i]] = x[i]; x = z; }); F.forEach((m) => { x = x.map((y) => P.perm[m][y]); }); const gi = inverse(x), T = [];
      F.reverse().forEach((m) => { const p = inverse(P.perm[m]); T.push(mv[ix.get(str(Array.from(x, (y) => gi[p[y]])))]); });
      const w = R.concat(T), out = []; for (const m of w) { const l = out[out.length - 1]; if (l === undefined || P.lay[l] !== P.lay[m]) { out.push(m); continue; } out.pop(); const p = Array.from(P.perm[l], (y) => P.perm[m][y]), k = mv.find((q) => P.lay[q] === P.lay[m] && p.every((y, i) => y === P.perm[q][i])); if (k !== undefined) out.push(k); }          // (two turns of one layer where the sides meet: one turn)
      return out;
    }
    const drive = (it) => { let r; do r = it.next(); while (!r.done); return r.value; }, beam = (start, W, maxd, until, plan) => drive(levels(start, W, maxd, until, plan));
    function* levels(start, W, maxd, until, plan) {          // the same with a pause after every level
      X.release(mark); const pv = e.put(Uint8Array, val(start.cont)), pw = e.put(Uint8Array, two ? val(inverse(start.cont)) : val(start.cont)), pg = e.put(Uint8Array, [].concat(...goals.map((g) => Array.from(g)))), po = e.al(maxd + 16), t1 = now(); let r = 0, lv = 0; if (!X.b_start(W, maxd, pg, goals.length)) return { fail: 'memory' };
      if (X.b_add(pv, pw)) return { path: [], len: 0, start: start, ms: 0, looked: 0, levels: 0 };
      while (!(r = X.b_step())) { lv++; if (until && now() > until) { r = -3; break; } if (plan) X.b_keep(plan(lv, X.b_looked())); yield null; }
      const ms = now() - t1, looked = X.b_looked(), z = { ms: ms, looked: looked, levels: lv + 1, W: W }; if (looked > 2000) speed = ms / looked; if (r !== 1) return Object.assign(z, { fail: r === -3 ? 'time' : r === -2 ? 'length' : 'empty' });
      const n = X.b_path(-1, po), path = word(start.cont, Array.from(new Uint8Array(e.buf(), po, n))); return Object.assign(z, { path: path, len: path.length, start: start });
    }
    // answer in the time o.ms, as in beam-core.js: a narrow beam (o.W0) first, also as a measure of the speed; then one that is as wide as the time left allows (o.bytes = most memory), narrowed on the way when the time runs short.
    // o.depth = most turns of a plan: a narrow beam sometimes gets stuck, then it is given up there and one of twice the width starts, for at most o.max ms.  o.limit: only plans of less than so many turns.  Returns { path, len, start, W, ms, stat } or null
    // steps(starts, o) = the same as a generator: a pause after every level, gives the best plan so far (null: none yet)
    const solve = (starts, o) => drive(steps(starts, o));
    function* steps(starts, o) {
      o = o || {}; const s0 = fixed ? starts.find((s) => s.cont[f0] === f0) : starts[0]; if (!s0) return null; const sd = two ? 2 : 1, t1 = now(), ms = o.ms || 1500, end = t1 + ms, last = t1 + (o.max || 12 * ms), stat = [], deep = o.depth || 150;          // (sd = looks at a state)
      const top = Math.floor((o.bytes || 80e6) / (2 * sd * (L.nloc + 2 * nm + 10) + 5 * deep + 1500)) & ~63, note = (r) => { stat.push([r.W, r.len === undefined ? r.fail : r.len, Math.round(r.ms)]); if (r.path && (!best || r.len < best.len)) best = r; }; let best = null;
      const run = function* (...a) { const it = levels(...a); let r; while (!(r = it.next()).done) yield best && best.path ? best : null; return r.value; };
      if (o.limit && speed) best = { len: o.limit, W: 0 };          // (a plan is there already: the whole time for one wide beam)
      else for (let W = Math.min(top, o.W0 || (speed ? Math.max(128, Math.min(512, Math.floor(ms * 0.12 / (speed * sd * 50)))) : 512));; W = Math.min(top, W * 2)) { note(yield* run(s0, W, deep, last)); if (best || now() > last) break; }
      while (best && best.len > 1 && end - now() > ms * 0.15) {
        const left = end - now(), lv = best.len * (o.gain || 0.88), w = Math.min(top, Math.floor(left * 0.97 / (speed * sd * lv))) & ~7; if (w < best.W * 1.5 || w < 8) break; const t2 = now();
        const r = yield* run(s0, w, best.len - 1, end + ms * 0.35, (l, looked) => { const g = Math.max(lv - l, 4), sp = (now() - t2) / looked; return Math.max(w >> 2, Math.min(w, Math.floor((end - now()) / (sp * sd * g)))); }); note(r); if (!r.path) break;          // (width by level: the time that is left, spread over the levels that are left, never under a quarter)
      }
      return best && best.path ? Object.assign({}, best, { ms: now() - t1, stat: stat }) : null;
    }
    return { P: P, beam: beam, solve: solve, steps: steps, kind: e.kind, buildMs: now() - t0, mv: mv, val: val, kernel: e, two: two, bytes: () => X.mark(), speed: () => speed, layout: L };
  }
  root.RBVIEW = { solver: solver, weights: {} };
})(typeof window !== 'undefined' ? window : globalThis);
