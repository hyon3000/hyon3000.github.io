// Cube - generic multi-phase solver for puzzles that are a permutation group (phase after phase into smaller and smaller cosets, every phase solved with pruning tables and many answers handed on).
// Plain script for a worker, the page or node (globalThis.window = globalThis), no DOM.  Needs phase-kern.js (the kernel: tables and search, built from wasm-src/phase.c).  Global: RBPH.
//
//  model  { d, moves: [{ l: layer, perm, w?: cost }], col, piece?, xyz? }
//         d slots; a move takes the content of slot i to slot perm[i]; the list is closed under inverses and holds every power of a layer turn (each costs 1 = one turn, or w); col = colours of the solved
//         state; piece[i] = piece the facelet i belongs to; xyz[i] = [x, y, z, nx, ny, nz] centre and normal of the facelet (only for the symmetries)
//  state  cont = Uint8Array(d): the content (its home slot in the solved state) that sits in slot i.  RBPH.contents(P, colours) reads it from the colours (equal pieces: any assignment)
//  recipe [{ mv: moves allowed in this phase (indices), end: moves allowed in the next one (a phase never ends with one of these), co: [labelling, ...], tb: [[a, b], [c], ...] }, ...]
//         labelling = array d: a label (0, 1, ...) for every content, -1 = not looked at; contents that look the same must have the same label.  A labelling must have fewer than 65536 arrangements under mv.
//         tb = pruning tables: products of one or two labellings; together they must cover all of them.  The goal of a table = every arrangement that the `end` moves make from the solved one, so the phase is
//         finished when every table says that the state can be solved with `end` moves alone (as far as the table sees); whatever the tables overlook is found out by the next phase (state not reachable: dropped)
//  const S = RBPH.solver(model, recipe); S.build(); S.solve(starts, { ms, width }) -> { path: [move, ...], len, start }
(function (root) {
  'use strict';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  // ---------------------------------------------------------------- the model
  function prep(m) {
    const d = m.d, n = m.moves.length, perm = m.moves.map((q) => Uint8Array.from(q.perm)), lay = m.moves.map((q) => q.l), w = m.moves.map((q) => q.w || 1), key = (p) => String.fromCharCode.apply(null, p), idx = {};
    if (d > 256) throw new Error('RBPH: too many slots');
    perm.forEach((p, i) => { idx[lay[i] + '|' + key(p)] = i; });
    const inv = perm.map((p, i) => { const q = new Uint8Array(d); for (let x = 0; x < d; x++) q[p[x]] = x; const j = idx[lay[i] + '|' + key(q)]; if (j === undefined) throw new Error('RBPH: move ' + i + ' has no inverse'); return j; });
    const layers = [...new Set(lay)].sort((a, b) => a - b), li = {}; layers.forEach((l, i) => { li[l] = i; });
    const L = lay.map((l) => li[l]), nl = layers.length, comm = new Uint8Array(nl * nl), rep = layers.map((l) => lay.indexOf(l));
    for (let a = 0; a < nl; a++) for (let b = 0; b < nl; b++) { const p = perm[rep[a]], q = perm[rep[b]]; let ok = 1; for (let x = 0; x < d && ok; x++) if (q[p[x]] !== p[q[x]]) ok = 0; comm[a * nl + b] = ok; }
    // after[a * nl + b] = 1: a turn of layer b may follow a turn of layer a (never the same layer; layers that commute only in ascending order)
    const after = new Uint8Array(nl * nl); for (let a = 0; a < nl; a++) for (let b = 0; b < nl; b++) after[a * nl + b] = a !== b && !(comm[a * nl + b] && b < a) ? 1 : 0;
    return { d: d, n: n, perm: perm, inv: inv, lay: L, nl: nl, comm: comm, after: after, w: w, col: Array.from(m.col), piece: m.piece ? Array.from(m.piece) : null, xyz: m.xyz || null, model: m };
  }
  // contents from colours: every piece (its facelets as a tuple) is carried to all its places by the moves; a place whose colours fit takes the piece.  Returns null when the colours fit no arrangement
  function contents(P, col) {
    const d = P.d; if (!P.places) {
      const pc = {}; for (let i = 0; i < d; i++) { const k = P.piece ? P.piece[i] : i; (pc[k] = pc[k] || []).push(i); }
      P.places = Object.keys(pc).map((k) => { const h = pc[k], seen = {}, list = [h]; seen[h.join()] = 1; for (let i = 0; i < list.length; i++) for (const p of P.perm) { const t = list[i].map((x) => p[x]), s = t.join(); if (!seen[s]) { seen[s] = 1; list.push(t); } } return { h: h, list: list }; });
    }
    const cont = new Uint8Array(d), used = new Uint8Array(d);
    for (const q of P.places) {
      let hit = null;
      for (const t of q.list) { if (used[t[0]]) continue; let ok = true; for (let j = 0; j < t.length; j++) if (used[t[j]] || col[t[j]] !== P.col[q.h[j]]) { ok = false; break; } if (ok) { hit = t; break; } }
      if (!hit) return null;
      hit.forEach((s, j) => { used[s] = 1; cont[s] = q.h[j]; });
    }
    return cont;
  }
  function applyTo(P, cont, m) { const p = P.perm[m], o = new Uint8Array(P.d); for (let i = 0; i < P.d; i++) o[p[i]] = cont[i]; return o; }

  // classes of contents that look the same (same places reachable, same colour, same colours of the whole piece): contents() may put any of them into a place
  function alike(P) {
    if (P.cls) return P.cls; const d = P.d, uf = Array.from({ length: d }, (_, i) => i), f = (x) => { while (uf[x] !== x) x = uf[x] = uf[uf[x]]; return x; }; P.perm.forEach((p) => { for (let i = 0; i < d; i++) { const a = f(i), b = f(p[i]); if (a !== b) uf[a] = b; } });
    const pc = {}; for (let i = 0; i < d; i++) { const k = P.piece ? P.piece[i] : i; (pc[k] = pc[k] || []).push(P.col[i]); } const sig = {}; for (const k in pc) sig[k] = pc[k].sort((a, b) => a - b).join();
    return (P.cls = Array.from({ length: d }, (_, i) => f(i) + '/' + P.col[i] + '/' + sig[P.piece ? P.piece[i] : i]));
  }
  // a symmetry may only be used as a view when contents that look alike stay alike: a view that parts them would depend on which of them contents() has put where, and its tables would say too much
  function keepsAlike(P, sp) { const c = alike(P), t = {}; for (let i = 0; i < P.d; i++) { const k = c[i], v = c[sp[i]]; if (t[k] === undefined) t[k] = v; else if (t[k] !== v) return false; } return true; }
  // the symmetries of the puzzle (rotations and mirror images that map the layers and the slots onto themselves): { sp: slot -> slot, mp: move -> move, cp: colour -> colour (rotations only, else null), mirror }
  function symmetries(P, mirrors, loose) {          // loose: every rotation and mirror image of the slots, also when it does not map turns onto turns
    const X = P.xyz, d = P.d, out = [], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.sqrt(dot(a, a));
    if (!X) return [{ sp: Uint8Array.from({ length: d }, (_, i) => i), mp: P.perm.map((_, i) => i), cp: null, mirror: false, id: true }];
    const c = X.map((v) => [v[0], v[1], v[2]]), i0 = c.findIndex((v) => len(v) > 1e-6), i1 = c.findIndex((v) => len(cross(c[i0], v)) > 1e-3 * len(c[i0]) * len(v) && len(v) > 1e-6), a = c[i0], b = c[i1], N = (i) => [X[i][3], X[i][4], X[i][5]];
    const frame = (u, v) => { const e1 = u.map((x) => x / len(u)), w = cross(u, v), e3 = w.map((x) => x / len(w)), e2 = cross(e3, e1); return [e1, e2, e3]; }, F0 = frame(a, b);
    const grid = {}, gk = (v) => Math.round(v[0] * 200) + ',' + Math.round(v[1] * 200) + ',' + Math.round(v[2] * 200);
    c.forEach((v, i) => { const g = gk(v); (grid[g] = grid[g] || []).push(i); });
    const near = (v, nv) => { for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const l = grid[(Math.round(v[0] * 200) + x) + ',' + (Math.round(v[1] * 200) + y) + ',' + (Math.round(v[2] * 200) + z)]; if (l) for (const j of l) { const q = c[j]; if (Math.abs(q[0] - v[0]) + Math.abs(q[1] - v[1]) + Math.abs(q[2] - v[2]) < 3e-3 && dot(nv, N(j)) > 0.99) return j; } } return -1; };
    const idx = {}; P.perm.forEach((p, i) => { idx[String.fromCharCode.apply(null, p)] = i; });
    for (let i = 0; i < d; i++) {
      if (Math.abs(len(c[i]) - len(a)) > 1e-3) continue;
      for (let j = 0; j < d; j++) {
        if (Math.abs(len(c[j]) - len(b)) > 1e-3 || Math.abs(dot(c[i], c[j]) - dot(a, b)) > 1e-3) continue;
        for (let s = 1; s >= (mirrors ? -1 : 1); s -= 2) {
          const F1 = frame(c[i], c[j]), M = [0, 1, 2].map((r) => [0, 1, 2].map((q) => F1[0][r] * F0[0][q] + F1[1][r] * F0[1][q] + s * F1[2][r] * F0[2][q])), ap = (v) => [dot(M[0], v), dot(M[1], v), dot(M[2], v)];
          const sp = new Uint8Array(d); let ok = true;
          for (let k = 0; k < d && ok; k++) { const t = near(ap(c[k]), ap(N(k))); if (t < 0) ok = false; else sp[k] = t; }
          if (!ok || !keepsAlike(P, sp)) continue;
          if (loose) { if (!out.some((o) => o.sp.every((x, k) => x === sp[k]))) out.push({ sp: sp, mirror: s < 0, id: sp.every((x, k) => x === k) }); continue; }
          const mp = []; for (let m = 0; m < P.n && ok; m++) { const q = new Uint8Array(d); for (let x = 0; x < d; x++) q[sp[x]] = sp[P.perm[m][x]]; const t = idx[String.fromCharCode.apply(null, q)]; if (t === undefined) ok = false; else mp.push(t); }
          if (!ok) continue;
          let cp = {}; for (let x = 0; x < d && cp; x++) { const u = P.col[x], v = P.col[sp[x]]; if (cp[u] === undefined) cp[u] = v; else if (cp[u] !== v) cp = null; }
          const id = sp.every((x, k) => x === k); if (!out.some((o) => o.sp.every((x, k) => x === sp[k]))) out.push({ sp: sp, mp: mp, cp: cp, mirror: s < 0, id: id });
        }
      }
    }
    out.sort((x, y) => (y.id ? 1 : 0) - (x.id ? 1 : 0) || (x.mirror ? 1 : 0) - (y.mirror ? 1 : 0));
    return out;
  }
  // the start states of a colouring: every whole-puzzle rotation as the goal (goals: true, for puzzles without fixed centres) seen from every symmetric frame (the recipe is used in all its symmetric copies)
  function starts(P, col, o) {
    o = o || {}; const sy = P.syms || (P.syms = symmetries(P, true)), out = [], d = P.d;
    const gl = o.goals ? sy.filter((s) => (!s.mirror || o.goals === 'all') && s.cp).filter((s, i) => o.goals === true || o.goals === 'all' || o.goals.includes(i)) : [null];          // o.goals: true, 'all' (mirrored arrangements of the colours too), or the list of the rotations that turns can reach (tools/goals.js)
    for (const g of gl) {
      const c = contents(P, g ? Array.from(col, (x) => g.cp[x]) : col), gi = gl.indexOf(g); if (!c) continue;
      for (let f = 0; f < (o.frames === false ? 1 : sy.length); f++) { const s = sy[f], q = new Uint8Array(d); for (let i = 0; i < d; i++) q[s.sp[i]] = s.sp[c[i]]; out.push({ cont: q, f: f, g: 0, goal: gi }); }
    }
    return out;
  }
  // the symmetric copies of a recipe that really differ (one frame for every image of its chain of move sets)
  function framesOf(P, recipe) {
    const sy = P.syms || (P.syms = symmetries(P, true)), seen = {}, out = []; sy.forEach((s, f) => { const k = recipe.map((r) => { const on = new Set(r.mv); return s.mp.map((t) => (on.has(t) ? 1 : 0)).join(''); }).join('|'); if (!seen[k]) { seen[k] = 1; out.push(f); } }); return out;
  }
  // frames for the search of one phase, also for puzzles cut through the centre, where a rotation can turn "this half" into "the other half", which is the same turn plus a turn of the whole puzzle: the frame changes on the
  // way.  h = all rotations and mirror images (slot -> slot); frame h, turn m: in the frame it is the turn rm[h * n + m] and the frame after it is rn[h * n + m].  fix = the slots that no turn moves
  function registers(P) {
    if (P.regs) return P.regs; const d = P.d, n = P.n, key = (p) => String.fromCharCode.apply(null, p), G = symmetries(P, true, true), gi = {}, mi = {}; G.forEach((g, i) => { gi[key(g.sp)] = i; }); P.perm.forEach((p, i) => { mi[key(p)] = i; });
    const back = (p) => { const q = new Uint8Array(d); for (let i = 0; i < d; i++) q[p[i]] = i; return q; }, then = (a, b) => { const q = new Uint8Array(d); for (let i = 0; i < d; i++) q[i] = b[a[i]]; return q; }, R = G.map((g, i) => i).filter((i) => !G[i].mirror), bk = G.map((g) => back(g.sp));          // then(a, b): first a, then b
    const rm = new Uint8Array(G.length * n), rn = new Uint8Array(G.length * n), ok = G.map(() => true);
    G.forEach((g, h) => { for (let m = 0; m < n && ok[h]; m++) { const q = then(then(bk[h], P.perm[m]), g.sp); let j = mi[key(q)], k = h; if (j === undefined) for (const r of R) { j = mi[key(then(q, bk[r]))]; if (j !== undefined) { k = gi[key(then(g.sp, bk[r]))]; break; } } if (j === undefined || k === undefined) ok[h] = false; else { rm[h * n + m] = j; rn[h * n + m] = k; } } });
    for (let again = true; again;) { again = false; for (let h = 0; h < G.length; h++) if (ok[h]) for (let m = 0; m < n; m++) if (!ok[rn[h * n + m]]) { ok[h] = false; again = true; } }
    const mul = (a, b) => gi[key(then(G[a].sp, G[b].sp))], fix = []; for (let i = 0; i < d; i++) if (P.perm.every((p) => p[i] === i)) fix.push(i);
    const good = R.filter((r) => fix.every((x) => P.col[bk[r][x]] === P.col[x]));          // the solved states that turns can reach as far as the unmoved slots tell
    // an unmoved slot that holds an equal piece: the two change names (they look the same), so that the tables know the state; false = another colour is there: the state does not belong to this frame
    const own = (u) => { for (const x of fix) { if (P.col[u[x]] !== P.col[x]) return false; if (u[x] !== x) { u[u.indexOf(x)] = u[x]; u[x] = x; } } return true; };
    return (P.regs = { own: own, G: G, ok: ok, rm: rm, rn: rn, R: R, bk: bk, mul: mul, fix: fix, solved: fix.length ? good : [0] });
  }
  // is the number of turns even or odd?  Looks for orbits of slots on which every turn together is an odd permutation (none: -1).  Only orbits whose contents all look different
  function parity(P, cont) {
    if (P.odd === undefined) {
      const d = P.d, uf = Array.from({ length: d }, (_, i) => i), root = (x) => { while (uf[x] !== x) x = uf[x]; return x; }; P.perm.forEach((p) => { for (let i = 0; i < d; i++) { const a = root(i), b = root(p[i]); if (a !== b) uf[a] = b; } });
      const pc = {}, orb = {}; for (let i = 0; i < d; i++) { const k = P.piece ? P.piece[i] : i; (pc[k] = pc[k] || []).push(P.col[i]); (orb[root(i)] = orb[root(i)] || []).push(i); }
      const O = Object.values(orb).filter((o) => new Set(o.map((i) => P.col[i] + ':' + pc[P.piece ? P.piece[i] : i].slice().sort().join())).size === o.length && o.length > 1), odd = (p, o) => { const seen = {}; let c = 0; for (const i of o) { let x = i, n = 0; while (!seen[x]) { seen[x] = 1; x = p[x]; n++; } if (n) c += n - 1; } return c & 1; };
      const rows = P.perm.map((p) => O.map((o) => odd(p, o)).concat(1)), nc = O.length, piv = []; let r = 0;          // x with rows * x = 1 (mod 2)
      for (let c = 0; c < nc && r < rows.length; c++) { let k = r; while (k < rows.length && !rows[k][c]) k++; if (k === rows.length) continue; [rows[r], rows[k]] = [rows[k], rows[r]]; for (let j = 0; j < rows.length; j++) if (j !== r && rows[j][c]) rows[j] = rows[j].map((x, i) => x ^ rows[r][i]); piv.push(c); r++; }
      P.odd = rows.slice(r).some((q) => q[nc]) ? null : piv.filter((_, i) => rows[i][nc]).map((c) => O[c]); P.oddOf = odd;
    }
    if (!P.odd) return -1; let t = 0; for (const o of P.odd) t ^= P.oddOf(cont, o); return t;
  }
  const drive = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };          // a generator run to its end
  // the model of P with the turns of the OTHER half for every layer that is exactly one half of the puzzle, as layers that are never turned (model.ban): with them the set of turns has all symmetries of the body (the nets of beam-core.js need that)
  function both(P) {
    const d = P.d, G = symmetries(P, false, true), has = new Set(P.perm.map((p) => p.join())), add = [], ban = [], at = {}; let nl = P.nl;
    P.perm.forEach((p, m) => {
      const on = []; for (let i = 0; i < d; i++) if (p[i] !== i) on.push(i); if (on.length * 2 !== d) return; const g = G.find((s) => !s.id && on.every((i) => s.sp[i] === p[i])); if (!g) return;          // (turning the other half = turning this one and then the whole puzzle)
      const q = Array.from({ length: d }, (_, i) => (p[i] === i ? g.sp[i] : i)); if (has.has(q.join())) return; const l = P.lay[m]; if (at[l] === undefined) { at[l] = nl++; ban.push(at[l]); } add.push({ l: at[l], perm: q });
    });
    return add.length ? Object.assign({}, P.model, { moves: P.model.moves.concat(add), ban: ban }) : P.model;
  }
  // can the turns bring this state (cont) home?  Chain of point stabilisers of the group that the turns make (randomised, without the layers of model.ban), a few ms once.  For puzzles whose pieces are all different: the way back from
  // jumbled layers may end in a lattice state of another class, which looks like all others (recipe.member).  twins (recipe.member: 2): there are pieces that look the same; they may change places, and the answer is right for them, too
  function member(P, twins) {
    if (P.member) return P.member; const d = P.d, ban = (P.model && P.model.ban) || [], id = Uint8Array.from({ length: d }, (_, i) => i), mul = (a, b) => { const r = new Uint8Array(d); for (let i = 0; i < d; i++) r[i] = b[a[i]]; return r; }, back = (a) => { const r = new Uint8Array(d); for (let i = 0; i < d; i++) r[a[i]] = i; return r; };
    const lev = [], gen = P.perm.filter((_, m) => !ban.includes(P.lay[m])), one = (p) => p.every((x, i) => x === i); let s = 12345; const rnd = (n) => { s = (s * 16807) % 2147483647; return s % n; };
    const orbit = (l) => { l.t = new Array(d).fill(null); l.t[l.b] = id; const q = [l.b]; for (let i = 0; i < q.length; i++) for (const g of l.g) { const y = g[q[i]]; if (!l.t[y]) { l.t[y] = mul(l.t[q[i]], g); q.push(y); } } l.i = l.t.map((x) => x && back(x)); };
    const sift = (p) => { for (let i = 0; i < lev.length; i++) { const l = lev[i], y = p[l.b]; if (!l.t[y]) return [p, i]; if (y !== l.b) p = mul(p, l.i[y]); } return [p, lev.length]; };
    const add = (p) => { const [r, i] = sift(p); if (one(r)) return false; if (i === lev.length) lev.push({ b: r.findIndex((x, k) => x !== k), g: [] }); for (let j = 0; j <= i; j++) if (lev.slice(0, j).every((l) => r[l.b] === l.b)) { lev[j].g.push(r); orbit(lev[j]); } return true; };
    if (twins) { const c = alike(P), pc = {}, first = new Map(); for (let i = 0; i < d; i++) { const k = P.piece ? P.piece[i] : i; (pc[k] = pc[k] || []).push(i); } for (const k in pc) { const l = pc[k].sort((x, y) => (c[x] < c[y] ? -1 : c[x] > c[y] ? 1 : x - y)), key = l.map((i) => c[i]).join(), h = first.get(key); if (!h) { first.set(key, l); continue; } const g = id.slice(); l.forEach((x, i) => { g[x] = h[i]; g[h[i]] = x; }); gen.push(g); } }
    gen.forEach(add); const pool = Array.from({ length: Math.max(12, gen.length) }, (_, i) => gen[i % gen.length]); let a = id; const step = () => { const i = rnd(pool.length), j = (i + 1 + rnd(pool.length - 1)) % pool.length, x = rnd(2) ? pool[j] : back(pool[j]); pool[i] = rnd(2) ? mul(pool[i], x) : mul(x, pool[i]); return (a = mul(a, pool[i])); };
    for (let i = 0; i < 80; i++) step(); for (let ok = 0; ok < 50;) ok = add(step()) ? 0 : ok + 1; const f = (cont) => one(sift(Uint8Array.from(cont))[0]); f.sizes = lev.map((l) => l.t.filter((x) => x).length); return (P.member = f);
  }
  function invertPath(P, path) { return path.slice().reverse().map((m) => P.inv[m]); }
  // layers that turn nothing but a loose piece (the tips of the tetrahedra): whatever the other layers do, such a piece needs one turn of its own layer or none.  loose(P, ban) -> (cont) => { cont, pre }: pre = these turns,
  // cont = the state after them.  A loose piece is right when it lies in the same way as the piece under it: the slot a that every other layer moves together with the slot t of the loose piece
  function loose(P, ban) {
    const lay = (m) => P.model.moves[m].l, all = P.perm.map((_, m) => m), rest = all.filter((m) => !ban.includes(lay(m)));
    const T = ban.map((l) => {
      const mv = all.filter((m) => lay(m) === l), on = (i) => mv.some((m) => P.perm[m][i] !== i); let t = 0; while (!on(t)) t++;
      for (let a = 0; a < P.d; a++) {
        if (on(a)) continue; const ok = new Set([t * P.d + a]), q = [...ok], A = new Set([t]), B = new Set([a]); for (let i = 0; i < q.length && q.length < 200; i++) for (const m of rest) { const x = P.perm[m][Math.floor(q[i] / P.d)], y = P.perm[m][q[i] % P.d], z = x * P.d + y; if (!ok.has(z)) { ok.add(z); q.push(z); A.add(x); B.add(y); } }
        if (A.size > 1 && A.size === ok.size && B.size === ok.size) return { mv: mv, t: t, a: a, ok: ok };
      }
      throw new Error('RBPH: layer ' + l + ' does not turn a loose piece');
    });
    return (cont) => { const pre = []; for (const o of T) for (const m of [-1].concat(o.mv)) { const c = m < 0 ? cont : applyTo(P, cont, m); if (o.ok.has(c[o.t] * P.d + c[o.a])) { if (m >= 0) pre.push(m); cont = c; break; } } return { cont: cont, pre: pre }; };
  }
  function unframe(P, f, path) { const mp = P.syms[f].mp, back = []; mp.forEach((t, m) => { back[t] = m; }); return path.map((m) => back[m]); }

  // ---------------------------------------------------------------- the kernel (phase-kern.js: WebAssembly, or the same code as plain JavaScript), one instance with its own memory per solver
  function kernel(o) {
    const src = root.RBPHK; let e = null;
    if (!(o && o.js) && typeof WebAssembly !== 'undefined') { try { const bin = typeof atob === 'function' ? atob(src.wasm) : Buffer.from(src.wasm, 'base64').toString('binary'), u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); e = new WebAssembly.Instance(new WebAssembly.Module(u), {}).exports; } catch (x) { e = null; } }
    const wasm = !!e; if (!e) e = src.js(); e.init();
    const K = { e: e, wasm: wasm, u8: (p, n) => new Uint8Array(e.memory.buffer, p, n), u16: (p, n) => new Uint16Array(e.memory.buffer, p, n), u32: (p, n) => new Uint32Array(e.memory.buffer, p, n), put: (a) => { const p = e.alloc(a.length + 16); K.u8(p, a.length).set(a); return p; } };
    K.cont = e.alloc(256); K.x = e.alloc(1024); K.sum = e.alloc(16); K.path = e.alloc(600); K.base = e.mark(); return K;
  }
  // one phase in the kernel: mv = its moves, end = the moves of the next phase
  function phaseOf(K, P, mv, end) {
    const d = P.d, nm = mv.length, pm = new Uint8Array(nm * d), en = new Set(end || []), e = K.e; mv.forEach((m, i) => pm.set(P.perm[m], i * d));
    const q = { K: K, mv: Int32Array.from(mv), nm: nm, co: [], tb: [] }, zero = mv.map((m) => (en.has(m) ? 1 : 0));
    q.p = e.phase_new(d, nm, P.nl, K.put(pm), K.put(mv.map((m) => P.lay[m])), K.put(zero.map((z) => 1 - z)), K.put(mv.map((m) => P.w[m])), K.put(zero), K.put(P.after));
    if (!q.p) throw new Error('RBPH: out of memory');
    // a labelling -> number of the coordinate (null: more than max arrangements)
    q.coord = (lab, max) => { const b = new Uint8Array(d); for (let i = 0; i < d; i++) b[i] = lab[i] < 0 ? 255 : lab[i]; K.u8(K.cont, d).set(b); const j = e.coord_new(q.p, K.cont, max || 65535); if (j === -2) throw new Error('RBPH: out of memory'); if (j < 0) return null; q.co[j] = { n: e.coord_n(q.p, j) }; return j; };
    q.table = (a, b, work, bytes) => { const t = e.table_new(q.p, a, b === undefined ? -1 : b, bytes ? 0 : 1, work || 4e7); if (t < 0) throw new Error('RBPH: out of memory'); q.tb[t] = { N: e.table_info(q.p, t, 0) >>> 0, max: e.table_info(q.p, t, 1), cut: !!e.table_info(q.p, t, 2), nb: e.table_info(q.p, t, 3), a: a, b: b }; return t; };
    q.find = (j, cont) => { K.u8(K.cont, d).set(cont); return e.coord_find(q.p, j, K.cont); };
    q.at = (t, i) => e.table_get(q.p, t, i);
    q.value = (cont) => { K.u8(K.cont, d).set(cont); const h = e.phase_eval(q.p, K.cont, K.x, K.sum); q.sum = K.u32(K.sum, 1)[0]; return h; };          // lower bound of the turns still to do in this phase, -1 = not reachable; q.sum = sum over the tables
    q.start = (cont, rem) => { q.value(cont); e.s_start(q.p, K.x, rem, -1); };
    // for the nested search: the automaton of the normal words (every part of up to n turns is the shortest and first word of its element; at most `max` elements are looked at) and the looks (table t seen from the
    // frame f, a symmetry that keeps the moves and the end moves of this phase; 0 = as it is: the same table, the moves renamed)
    q.auto = (n, max) => { q.ns = e.auto_new(q.p, n || 7, max || 50000) || e.auto_new(q.p, 2, 0); return q.ns; };
    const vw = {}, view = (j, f) => { const k = j + '/' + f; if (vw[k] === undefined) { const sy = P.syms || (P.syms = symmetries(P, true)), s = sy[f], ix = {}; mv.forEach((m, i) => { ix[m] = i; }); const mp = mv.map((m) => ix[s.mp[m]]); if (mp.some((x, i) => x === undefined || zero[x] !== zero[i])) throw new Error('RBPH: frame ' + f + ' does not keep the phase'); vw[k] = e.view_new(q.p, j, K.put(mp), K.put(s.sp)); if (vw[k] < 0) throw new Error('RBPH: too many views'); } return vw[k]; };
    q.nk = 0; q.look = (t, f) => { const b = q.tb[t], r = e.look_new(q.p, t, view(b.a, f || 0), b.b === undefined ? -1 : view(b.b, f || 0)); if (r < 0) throw new Error('RBPH: too many looks'); return (q.nk = r + 1); };
    return q;
  }

  // ---------------------------------------------------------------- the solver
  function solver(model, recipe, opt) {
    opt = opt || {}; const P = model.perm ? model : prep(model), K = opt.kernel || kernel(opt), e = K.e, ph = recipe.map((r) => ({ r: r, q: null })), ctl = { t1: Infinity, nodes: 0, drop: 0 };
    function phase(i) {
      const o = ph[i]; if (o.q) return o.q; const r = o.r, t0 = now(), q = phaseOf(K, P, r.mv, r.end); if (r.gs) { const g = registers(P), a = new Uint8Array(P.d * g.solved.length); g.solved.forEach((x, k) => { const u = Uint8Array.from(g.bk[x]); g.own(u); a.set(u, k * P.d); }); e.phase_goals(q.p, g.solved.length, K.put(a)); } r.co.forEach((lab, j) => { if (q.coord(lab) === null) throw new Error('RBPH: phase ' + i + ' labelling ' + j + ' has too many arrangements'); });
      r.tb.forEach((t) => q.table(t[0], t[1], r.work || opt.work, r.bytes)); q.ms = now() - t0; return (o.q = q);
    }
    if (!root.RBPH.Z) { const A = new Uint32Array(65536), B = new Uint32Array(65536); let r = 88172645; const f = () => { r ^= r << 13; r ^= r >>> 17; r ^= r << 5; return r >>> 0; }; for (let i = 0; i < 65536; i++) { A[i] = f(); B[i] = f(); } root.RBPH.Z = [A, B]; }
    const ZA = root.RBPH.Z[0], ZB = root.RBPH.Z[1];
    // phase i for a list of nodes { cont, g, up, mv }: all of them are searched together for the total T = lowest bound, T + 1, ... until `width` answers are there or the time of the phase (t1) is over (but never
    // without an answer, unless the limit is reached).  Only totals below `limit`; in the last phase the first answer is the best one.  A wide list costs nothing: more starts find an answer at a smaller T
    function run(i, list, width, limit, cap, t1) {
      const q = phase(i), last = i === ph.length - 1, nx = last ? null : phase(i + 1), cand = [], over = () => (now() > (t1 || Infinity) && out.length > 0) || now() > ctl.t1, out = [], seen = new Set();
      for (const nd of list) { const h = q.value(nd.cont); if (h < 0) continue; cand.push({ nd: nd, h: h, s: nd.g + h, t: nd.g + h + 0.02 * q.sum }); }
      if (!cand.length) return []; cand.sort((a, b) => a.t - b.t); let T = cand[0].s, stop = false, gmax = 0; for (const c of cand) { if (c.s < T) T = c.s; if (c.nd.g > gmax) gmax = c.nd.g; }
      if (last && i) limit = Math.min(limit, gmax + (opt.last || q.tb.reduce((a, t) => Math.max(a, t.max), 0) + 6));          // (an end that slipped through although it does not belong here has no answer: do not search for ever)
      for (; T < limit && T < 1000 && !stop && out.length < width; T++) {
        for (const c of cand) {
          if (c.s > T) continue; const nd = c.nd, rem = T - nd.g; let got = 0;
          if (rem === 0) { if (c.h === 0) { let h = 0; if (!last) h = nx.value(nd.cont); if (h >= 0) out.push({ cont: nd.cont, g: nd.g, up: nd, mv: [], h: h }); if (last) return out; } continue; }
          q.start(nd.cont, rem);
          for (;;) {
            const r = e.s_run(50000); if (r === 0) break; if (r === 2) { ctl.nodes += e.s_nodes(); if (over()) { stop = true; break; } continue; }
            let cont = nd.cont; const p = K.u8(e.s_path(), 96), n = e.s_len(), mv = []; for (let k = 0; k < n; k++) mv.push(q.mv[p[k]]); for (const m of mv) cont = applyTo(P, cont, m);
            let a = 0, b = 0; for (let k = 0; k < P.d; k++) { const z = (cont[k] << 8) + k; a = (a + ZA[z]) >>> 0; b = (b + ZB[z]) >>> 0; } const key = a * 1048576 + (b & 1048575); if (seen.has(key)) continue; seen.add(key);
            let h = 0; if (!last) { h = nx.value(cont); if (h < 0) { ctl.drop++; continue; } if (T + h >= limit) continue; }
            out.push({ cont: cont, g: T, up: nd, mv: mv, h: h }); got++; if (last || got >= cap || out.length >= width * 3) break;
          }
          ctl.nodes += e.s_nodes(); if (last && out.length) return out; if (stop || out.length >= width * 3 || over()) { stop = true; break; }
        }
      }
      if (out.length > width) { out.sort((a, b) => a.g + a.h - b.g - b.h); out.length = width; } return out;
    }
    // ---- the nested search (recipe field rs): all phases in one depth-first search in the kernel, bounded by the total length.  The level E grows by one: the phases 0 .. i together may use E - rs(i) turns (rs: turns kept
    // for the phases behind phase i, 0 for the last of them; ex = 1: the tables of the phase are exact, only the total counts), so the work grows level by level where answers are found cheapest; every answer lowers the
    // limit for the total.  It ends when the time is over or nothing shorter exists.  More fields: lk = the looks [[table, frame], ...] of a phase (default: every table once), au = [longest part, elements] for the
    // automaton, iv = 1 in phase 0: the inverse state is searched as well (only for puzzles without equal pieces).  Option quit = [a, b] of solve: enough after a ms + b times the time at which the best answer came (not during the quick passes)
    // is the state solved, by the colours (in any orientation)
    const solved = (c) => { const m = {}; for (let i = 0; i < P.d; i++) { const a = P.col[i], b = P.col[c[i]]; if (m[a] === undefined) m[a] = b; else if (m[a] !== b) return false; } return true; };
    const inverse = (c) => { const b = new Uint8Array(P.d); for (let i = 0; i < P.d; i++) b[c[i]] = i; return b; };
    let rs0 = recipe[0].rs || 0, set = false; function setup() { if (set) return; set = true; ph.forEach((o, i) => { const q = phase(i), r = o.r; if (!q.ns) q.auto(r.au && r.au[0], r.au && r.au[1]); if (r.fl) return; if (!q.nk) (r.lk || r.tb.map((_, t) => [t, 0])).forEach((l) => q.look(l[0], l[1])); if (e.n_phase(i, q.p, r.rs || 0, r.ex ? 1 : 0) < 0) throw new Error('RBPH: nested phase ' + i); }); }
    function* nested(st, o) {          // (a generator: it can be left after every few ms, see steps)
      setup(); const t0 = now(), t1 = t0 + (o.ms || 1000), t2 = o.limit ? t1 : t0 + (o.max || 20000), q0 = phase(0), r0 = recipe[0].rs || 0, list = [], stat = [], own = new Set(framesOf(P, recipe)), one = ph.length === 1; let best = null, TL = (o.limit || 900) - 1, stop = false, E = Infinity; ctl.nodes = 0; ctl.bad = 0;
      const by = {}; for (const s of st) {          // the frames that look the same to the recipe are left out; one phase: all frames of a goal are the same task, the one with the largest bound is searched
        if (!one && s.f && !own.has(s.f)) continue; for (let v = 0; v < (recipe[0].iv ? 2 : 1); v++) {
          const cont = v ? inverse(s.cont) : s.cont, h = q0.value(cont), g = s.g || 0; if (h < 0) continue; const x = { s: s, cont: cont, inv: !!v, h: g + h, z: g + h + 0.02 * q0.sum, par: parity(P, s.cont), pos: inverse(cont) }, k = s.goal + '/' + s.src;
          if (!one) list.push(x); else if (!by[k] || by[k].z < x.z) by[k] = x;
        }
      }
      if (one) for (const k in by) list.push(by[k]); if (!list.length) return null; list.sort((a, b) => a.h - b.h); E = list[0].h + r0;
      let exact = false, once = false; const level = function* (x, E) {          // one start at the level E: true = the time is over
        K.u8(K.cont, P.d).set(x.pos); if (!e.n_start(K.cont, x.s.g || 0, x.par, E, TL)) return false;
        for (;;) {
          const r = e.n_run(20000); ctl.nodes += e.s_nodes(); if (r === 0) return false; yield best;
          if (r === 1) {
            const len = e.n_path(K.path) + (x.s.g || 0); if (len > TL) continue; const b = K.u8(K.path, 600); let path = [], k = 0; for (let i = 0; i < ph.length; i++) { const n = b[k++]; for (let j = 0; j < n; j++) path.push(ph[i].q.mv[b[k++]]); }
            let c = x.cont; for (const m of path) c = applyTo(P, c, m); if (!solved(c)) { ctl.bad++; if (!best && !(ctl.bad & 63) && now() > t2) return true; continue; }          // (tables that take a foreign state for solved: not an answer)
            if (x.inv) path = invertPath(P, path); best = { path: path, len: len, start: x.s, at: now() - t0, level: E }; TL = len - 1; e.n_limit(TL); stat.push([E, Math.round(now() - t0), len]); if (once) return false;
          }
          if (now() > (!best ? t2 : o.quit && exact ? Math.min(t1, t0 + o.quit[0] + o.quit[1] * best.at) : t1)) return true;
        }
      };
      // qk = [[num, den, add, rs, first], ...] in phase 0 (rs = turns kept for the phases behind in this pass, default: the field rs; a list = the reserves of all phases; first = 1: the pass ends with its first answer): quick passes first (n_quick in phase.c), each less strict than the one before, so that there is a good answer after a few ms; the exact search then looks for a shorter one until
      // the time is over
      const h0 = list[0].h, pass = function* (ex, r, first) { exact = ex; once = !!first; const b0 = best, all = [].concat(r); if ('' + r !== '' + rs0) { rs0 = r; ph.forEach((p, i) => e.n_phase(i, p.q.p, i < all.length ? all[i] : p.r.rs || 0, p.r.ex ? 1 : 0)); } r = all[0]; for (E = h0 + r; E - r <= TL; E++) for (const x of list) { if (x.h + r > E) break; if (yield* level(x, E)) return true; if (best !== b0 && (one || !exact)) return false; } return false; };
      for (const k of recipe[0].qk || []) { e.n_quick(k[0], k[1], k[2]); yield* pass(false, k[3] === undefined ? r0 : k[3], k[4]); if (best && now() > t1) break; } e.n_quick(0, 1, 0); if (best && now() > t1) stop = true; else stop = yield* pass(true, r0);
      if (best) { best.nodes = ctl.nodes; best.ends = e.n_ends(); best.bad = ctl.bad; best.ms = now() - t0; best.stat = stat; best.level = E; best.optimal = !stop; } return best;
    }
    // ---- one phase alone (recipe field fl = most looks; gs = 1: the tables count to every solved orientation that the unmoved slots allow): iterative deepening from one start, but every state chooses the tables and frames that see it best: all of them are tried on short random ways from the state, then taken
    // one after the other, always the one that saves most nodes.  The first answer is the shortest there is
    function flat(st, o) {
      const t0 = now(), t1 = t0 + (o.limit ? o.ms || 1000 : o.max || 20000), TL = (o.limit || 90) - 1, q = phase(0), r = recipe[0], g = registers(P), nm = q.nm, most = o.looks || r.fl, b = r.growth || 5; if (!q.ns) q.auto(r.au && r.au[0], r.au && r.au[1]); if (!K.rg) K.rg = [K.put(g.rm), K.put(g.rn)]; ctl.nodes = 0; ctl.bad = 0;
      const mem = q.co.map((c, j) => K.u16(e.coord_t(q.p, j), c.n * nm)), val = (t, x, y) => q.at(t, x * q.tb[t].nb + y), W = 48, D = 3; let seed = 7; const rnd = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
      const walks = Array.from({ length: W }, () => { const w = []; for (let k = 0; w.length < D && k < 99; k++) { const m = rnd(nm); if (!w.length || P.after[P.lay[w[w.length - 1]] * P.nl + P.lay[m]]) w.push(m); } return w; }), tasks = [];
      for (const s of st) {
        if (tasks.some((x) => x.s.src === s.src && (r.gs || x.s.goal === s.goal))) continue; const c = [], u = new Uint8Array(P.d);
        for (let f = 0; f < g.G.length; f++) if (g.ok[f]) for (const w of r.gs ? g.R : [0]) {
          const h = g.mul(f, w); if (!g.ok[h]) continue; const sh = g.G[h].sp, sg = g.G[f].sp; for (let i = 0; i < P.d; i++) u[sh[i]] = sg[s.cont[i]]; if (!g.own(u)) continue;
          const x = q.co.map((_, j) => q.find(j, u)); if (x.some((y) => y < 0)) continue;
          q.tb.forEach((t, i) => { const y0 = x[t.a], z0 = t.b === undefined ? 0 : x[t.b], v = new Uint8Array(W); for (let k = 0; k < W; k++) { let y = y0, z = z0, f1 = h; for (const m of walks[k]) { const n = g.rm[f1 * nm + m]; y = mem[t.a][y * nm + n]; if (t.b !== undefined) z = mem[t.b][z * nm + n]; f1 = g.rn[f1 * nm + m]; } v[k] = val(i, y, z); } c.push({ t: i, a: y0, b: z0, h: h, v0: val(i, y0, z0), v: v }); });
        }
        if (!c.length) continue; const pw = Array.from({ length: 64 }, (_, i) => Math.pow(b, -i)), cur = new Uint8Array(W), lk = []; let lo = 0; for (const x of c) if (x.v0 > lo) lo = x.v0;
        while (lk.length < most && lk.length < c.length) { let bi = null, bx = Infinity; for (const x of c) { if (x.used) continue; let s = 0; for (let k = 0; k < W; k++) s += pw[x.v[k] > cur[k] ? x.v[k] : cur[k]]; if (s < bx) { bx = s; bi = x; } } bi.used = true; lk.push(bi); for (let k = 0; k < W; k++) if (bi.v[k] > cur[k]) cur[k] = bi.v[k]; }
        tasks.push({ s: s, lk: lk, g: s.g || 0, h: lo + (s.g || 0), par: parity(P, s.cont) });
      }
      if (!tasks.length) return null; let best = null, E = Math.min(...tasks.map((x) => x.h)); const tl = now() - t0;
      for (; !best && now() < t1 && E <= TL; E++) for (const x of tasks) {          // E = total with the turns already made
        const L = E - x.g; if (x.h > E || (x.par >= 0 && (L & 1) !== x.par)) continue; if (L === 0) { if (solved(x.s.cont)) { best = { path: [], len: E, start: x.s, at: now() - t0 }; break; } continue; } if (L > 60) return null;
        e.x_reset(q.p, K.rg[0], K.rg[1]); x.lk.forEach((l) => e.x_look(l.t, l.a, l.b, l.h)); e.x_start(L);
        for (;;) {
          const z = e.x_run(20000); ctl.nodes += e.s_nodes(); if (z === 0) break; if (z === 2) { if (now() > t1) break; continue; }
          const p = K.u8(e.s_path(), 96), path = []; for (let i = 0; i < L; i++) path.push(q.mv[p[i]]); let c = x.s.cont; for (const m of path) c = applyTo(P, c, m); if (!solved(c)) { ctl.bad++; continue; } best = { path: path, len: E, start: x.s, at: now() - t0 }; break;
        }
        if (best) break;
      }
      if (best) { best.nodes = ctl.nodes; best.bad = ctl.bad; best.ms = now() - t0; best.stat = [[E, Math.round(best.at), best.len]]; best.optimal = true; best.pick = tl; best.looks = tasks.map((x) => x.lk.length); } return best;
    }
    function trace(nd) { const p = []; for (let x = nd; x; x = x.up) if (x.mv) for (let k = x.mv.length - 1; k >= 0; k--) p.push(x.mv[k]); return p.reverse(); }
    return {
      P: P, K: K, ctl: ctl, ph: ph, phase: phase, run: run, trace: trace,
      nested: nested, flat: flat, setup: setup,
      build: (i) => { if (i === undefined) { ph.forEach((_, j) => phase(j)); if (recipe[0].fl || recipe[0].rs !== undefined) setup(); } else phase(i); },
      bytes: () => e.mark(),
      // starts: [{ cont, g?, f? }].  o.ms = time for the whole search, o.share = its parts for the phases (default: equal), o.keep = most answers handed on by each phase, o.cap = most answers from one node.
      // o.giveup = ms after which it stops without an answer (else a phase searches until it has one).  Time left after the last phase: again with wider lists and only for shorter totals.  o.limit = only answers shorter than this, and none when the time is over (a second recipe tries to beat the first one).
      // Returns the best answer { path, len, start }
      // the nested search in small steps (a few ms each): a generator that gives the best answer so far (or null) after every step, its last value is the answer of solve; null: this recipe has no nested search.  It may be left after any step, the next search starts anew
      steps: (st, o) => (!recipe[0].fl && recipe[0].rs !== undefined ? nested(st, o || {}) : null),
      solve: function (st, o) {
        o = o || {}; if (!o.old && recipe[0].fl) return flat(st, o); if (!o.old && recipe[0].rs !== undefined) return drive(nested(st, o)); const t0 = now(), n = ph.length, ms = o.ms || 1000, share = o.share || ph.map(() => 1), keep = o.keep || ph.map((_, i) => (i === n - 1 ? 1 : 200)), stat = []; let best = null, f = 1; ctl.nodes = 0; ctl.drop = 0;
        if (n === 1) { const by = new Map(), q = phase(0); for (const s of st) { const h = q.value(s.cont) + 0.02 * q.sum, k = s.goal + '/' + s.src, b = by.get(k); if (h >= 0 && (!b || h > b.h)) by.set(k, { h: h, s: s }); } st = [...by.values()].map((b) => b.s); }          // one phase: all frames of a goal are equally far away, the frame with the largest bound is searched
        for (;;) {
          const t = now(), left = Math.max(1, t0 + ms - t); let sum = 0, acc = 0; share.forEach((x) => { sum += x; }); ctl.t1 = best || o.limit ? t0 + ms : t0 + (o.giveup || Infinity); let cur = st.map((s) => ({ cont: s.cont, g: s.g || 0, up: null, mv: null, st: s }));
          for (let i = 0; i < n && cur.length; i++) { acc += share[i]; cur = run(i, cur, keep[i] * f, best ? best.len : o.limit || 1000, o.cap || Math.max(4, keep[i] * f), t + left * acc / sum); }
          if (cur.length && (!best || cur[0].g < best.len)) { let r = cur[0]; while (r.up) r = r.up; best = { path: trace(cur[0]), len: cur[0].g, start: r.st, at: now() - t0 }; }
          stat.push([f, Math.round(now() - t0), best && best.len]); if (best || o.limit ? n === 1 || now() - t0 > ms * 0.85 || f > 1000 : now() - t0 > (o.giveup || o.max || 20000) || !stat.length || f > 1e5) break; f *= 3;
        }
        if (best) { best.nodes = ctl.nodes; best.drop = ctl.drop; best.ms = now() - t0; best.stat = stat; } return best;
      },
    };
  }

  // recipe as it is stored in phase-recipes.js -> phases: L = layer sets (null: all layers), C = labellings (one character per content: . = not looked at, else the label), T = tables, B = 1: tables with one byte an
  // entry (distances over 14), W = steps for the tables
  const ABC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  function unpack(P, r) {
    const mv = r.L.map((l, i) => { const h = r.H && r.H[i], a = []; for (let m = 0; m < P.n; m++) { const y = P.model.moves[m].l; if ((!l || l.includes(y)) && (!h || P.inv[m] === m || (h.length && h.includes(y)))) a.push(m); } return a; });          // H[i] = 1: only the half turns of these layers; [layers]: half turns, and these layers by any angle
    const N = r.N || {}, at = (k, i) => (N[k] ? N[k][i] : undefined);          // N = fields of the nested / flat search, one value for every phase
    return r.L.map((_, i) => Object.assign({ mv: mv[i], end: i + 1 < r.L.length ? mv[i + 1] : [], co: r.C[i].map((s) => Int8Array.from(s, (c) => (c === '.' ? -1 : ABC.indexOf(c)))), tb: r.T[i], bytes: r.B && r.B[i], work: r.W && r.W[i] }, r.N ? { rs: at('rs', i), ex: at('ex', i), lk: at('lk', i), au: at('au', i), iv: at('iv', i), qk: at('qk', i), fl: at('fl', i), gs: at('gs', i), growth: at('growth', i) } : null));
  }
  function pack(P, ph) { const same = (a) => a.length === P.n, L = ph.map((q) => (same(q.mv) ? null : [...new Set(q.mv.map((m) => P.model.moves[m].l))])), H = ph.map((q, i) => { const f = [...new Set(q.mv.filter((m) => P.inv[m] !== m).map((m) => P.model.moves[m].l))]; return q.mv.length < P.model.moves.filter((m) => !L[i] || L[i].includes(m.l)).length ? (f.length ? f : 1) : 0; }); return Object.assign({ L: L }, H.some((x) => x) ? { H: H } : null, { C: ph.map((q) => q.co.map((l) => Array.from(l, (x) => (x < 0 ? '.' : ABC[x])).join(''))), T: ph.map((q) => q.tb) }, ph.some((q) => q.work) ? { W: ph.map((q) => q.work || 0) } : null, ph.some((q) => q.bytes) ? { B: ph.map((q) => (q.bytes ? 1 : 0)) } : null, ['rs', 'ex', 'lk', 'au', 'iv', 'qk', 'fl', 'gs', 'growth'].reduce((N, k) => { if (ph.some((q) => q[k] !== undefined) && ph.some((q) => q.rs !== undefined || q.fl)) (N.N = N.N || {})[k] = ph.map((q) => (q[k] === undefined ? null : q[k])); return N; }, {})); }

  // ---------------------------------------------------------------- recipe field like = key of a smaller puzzle: the layers of this one fall into sets that turn no slot in common.  The largest set is the smaller puzzle
  // (the slots are matched by colour, layers and turns) and is solved by its recipe, every other set has few states and gets a table of all of them.  model = the turn model of the smaller puzzle; its recipe can also be a beam search (RBBEAM and its weights have to be loaded then)
  function like(P, r, model) {
    const q = root.RBPH.recipes[r.like], Q = prep(model), S = q.beam ? root.RBBEAM.solver(Q, root.RBBEAM.weights[r.like]) : solver(Q, unpack(Q, q), { work: q.work }), at = new Int16Array(P.d).fill(-1), up = Array.from({ length: P.nl }, (_, i) => i), f = (x) => { while (up[x] !== x) x = up[x]; return x; }, by = {};
    P.perm.forEach((p, m) => p.forEach((y, i) => { if (y !== i) { if (at[i] < 0) at[i] = P.lay[m]; else up[f(at[i])] = f(P.lay[m]); } })); P.lay.forEach((l, m) => { const k = f(l); (by[k] = by[k] || []).push(m); }); const sets = Object.values(by).sort((a, b) => b.length - a.length);
    // name of a turn = axis, rank of the depth on this axis, angle; name of a slot = colour and the turns that move it
    const names = (A, mv) => {
      const c = mv.map((m) => { const v = [0, 0, 0]; let n = 0; A.perm[m].forEach((y, i) => { if (y !== i) { n++; for (let j = 0; j < 3; j++) v[j] += A.xyz[i][j]; } }); const z = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return { d: v.map((x) => Math.round(x / z * 20)).join(), z: Math.round(z / n * 1000) }; }), t = {}, s = Array.from(A.col, (x) => [x]);
      mv.forEach((m, k) => { t[m] = c[k].d + '#' + new Set(c.filter((x) => x.d === c[k].d && x.z > c[k].z).map((x) => x.z)).size + '@' + Math.round((A.model.moves[m].a || 0) * 100); }); mv.forEach((m) => A.perm[m].forEach((y, i) => { if (y !== i) s[i].push(t[m]); })); return { t: t, s: s.map((x) => x.sort().join('|')) };
    };
    const a = names(P, sets[0]), b = names(Q, Q.perm.map((_, m) => m)), to = Q.perm.map((_, m) => +Object.keys(a.t).find((k) => a.t[k] === b.t[m])), sl = new Int16Array(P.d).fill(-1), used = new Uint8Array(Q.d); if (sets[0].length !== Q.n || to.some((x) => !(x >= 0))) throw new Error('RBPH: not like ' + r.like);
    for (let i = 0; i < P.d; i++) {
      if (at[i] < 0 || sl[i] >= 0 || !sets[0].includes(P.lay.indexOf(at[i]))) continue; let ok = false;
      for (let j = 0; j < Q.d && !ok; j++) {
        if (used[j] || a.s[i] !== b.s[j]) continue; const l = [[i, j]], on = new Map([[i, j]]), im = new Set([j]); ok = true;
        for (let k = 0; k < l.length && ok; k++) for (let m = 0; m < Q.n && ok; m++) { const x = P.perm[to[m]][l[k][0]], y = Q.perm[m][l[k][1]]; if (on.has(x)) ok = on.get(x) === y; else if (used[y] || im.has(y) || a.s[x] !== b.s[y]) ok = false; else { on.set(x, y); im.add(y); l.push([x, y]); } }
        if (ok) l.forEach((e) => { sl[e[0]] = e[1]; used[e[1]] = 1; });
      }
      if (!ok) throw new Error('RBPH: not like ' + r.like);
    }
    const rest = sets.slice(1).map((mv) => {          // all states of a small set of layers, by the colours -> the turns that solve it
      const on = []; for (let i = 0; i < P.d; i++) if (at[i] >= 0 && mv.includes(P.lay.indexOf(at[i]))) on.push(i); const ix = {}; on.forEach((i, k) => { ix[i] = k; }); const T = new Map([[on.map((i) => P.col[i]).join(), []]]), l = [on.map((i) => P.col[i])];
      for (let h = 0; h < l.length; h++) { const w = T.get(l[h].join()); for (const m of mv) { const c = l[h].slice(); on.forEach((i, k) => { c[ix[P.perm[m][i]]] = l[h][k]; }); const k = c.join(); if (T.has(k)) continue; if (l.push(c) > 20000) throw new Error('RBPH: large part beside ' + r.like); T.set(k, [P.inv[m]].concat(w)); } }
      return { on: on, T: T };
    });
    return {
      K: S.K || { wasm: S.kind !== 'js' }, bytes: () => S.bytes(), build: () => S.build && S.build(), S: S, Q: Q, map: sl,
      steps: (st, o) => run(st, o), solve: (st, o) => drive(run(st, o)),
    };
    function* run(st, o) {
      const list = [], from = []; let done = null; for (const s of st) {
        let w = []; for (const p of rest) { const x = p.T.get(p.on.map((i) => P.col[s.cont[i]]).join()); w = x && w && w.concat(x); } if (!w) continue; const col = Array.from(Q.col), g = (s.g || 0) + w.length, e = { s: s, w: w }; for (let i = 0; i < P.d; i++) if (sl[i] >= 0) col[sl[i]] = P.col[s.cont[i]];
        if (col.every((x, i) => x === Q.col[i])) { if (!done || g < done.g) done = { g: g, e: e }; continue; } starts(Q, col, { goals: q.goals, frames: q.frames !== false }).forEach((x) => { x.src = from.length; x.g = g; list.push(x); }); from.push(e);
      }
      const l = Object.assign({ ms: q.ms, share: q.share, keep: q.keep, cap: q.cap, max: q.max }, q.bopt, o), lim = Math.min(l.limit || Infinity, done ? done.g : Infinity); if (lim < Infinity) l.limit = lim;
      let g0 = 0; if (q.beam && list.length) { list.sort((x, y) => x.g - y.g); g0 = list[0].g; list.forEach((x) => { x.at = x.g - g0; }); if (l.limit) l.limit -= g0; }          // (the beam counts from the shortest way back, longer ones come in later)
      const give = (b, e) => ({ word: (b ? unframe(Q, b.start.f, b.path).map((m) => to[m]) : []).concat(e.w), i: e.s.src, start: e.s, len: b ? b.len + g0 : done.g, last: { len: b ? b.len + g0 : done.g, ms: b ? Math.round(b.ms) : 0, at: b ? Math.round(b.at || 0) : 0, nodes: b ? b.nodes : 0, optimal: b ? b.optimal : true, beside: e.w.length } });
      let b = null, out = null; if (list.length && S.steps) { const it = S.steps(list, l); let z; while (!(z = it.next()).done) { if (z.value && z.value !== b) { b = z.value; out = give(b, from[b.start.src]); } yield out; } b = z.value; } else if (list.length) b = S.solve(list, l);
      return b ? give(b, from[b.start.src]) : done && !(o && o.limit <= done.g) ? give(null, done.e) : null;
    }
  }

  root.RBPH = { recipes: {}, hooks: {}, loose: loose, framesOf: framesOf, registers: registers, parity: parity, invertPath: invertPath, unpack: unpack, pack: pack, prep: prep, contents: contents, applyTo: applyTo, symmetries: symmetries, starts: starts, unframe: unframe, kernel: kernel, phaseOf: phaseOf, solver: solver, like: like, both: both, member: member };
})(typeof window !== 'undefined' ? window : globalThis);
