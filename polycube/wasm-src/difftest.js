// node difftest.js <dim 2|3|4> <battle 0|1> [cases] — the players' own JS loops vs the WASM kernel, bit for bit
const fs = require('fs'), W = __dirname + '/..';   // the polycube folder
const dim = +process.argv[2], bat = +process.argv[3], N = +(process.argv[4] || 3000);
const mk = () => ({ atob: (s) => Buffer.from(s, 'base64').toString('latin1'), WebAssembly, performance });
const load = (root, f) => new Function('window', fs.readFileSync(f, 'utf8'))(root);
const P = dim === 2 ? 'polynomino/web/' : 'web/', ai = dim === 2 ? 'ai.js' : 'ai-nd.js';
const mf = dim === 2 ? (bat ? 'polynomino/web/ai-battle.js' : 'polynomino/web/ai-model.js')
  : (dim === 3 ? 'web/' : 'polytesseract/web/') + (bat ? 'ai-battle-' : 'ai-model-') + dim + 'd.js';
const mroot = {}; load(mroot, W + '/' + mf); const M = mroot[Object.keys(mroot)[0]];
const A = mk(), B = mk();
load(A, W + '/' + P + ai);             // no PolyKernel here: the JS reference
load(B, W + '/web/ai-wasm.js'); load(B, W + '/web/ai-kernel.js'); load(B, W + '/' + P + ai);
(async () => {
  while (!B.PolyKernel.ready()) await new Promise((r) => setTimeout(r, 5));
  let used = 0; const run = B.PolyKernel.run; B.PolyKernel.run = (...a) => { const r = run(...a); if (r !== null) used++; else fail.fallback++; return r; };
  const fail = { fallback: 0, mism: 0 }, cnt = {};
  const api = (R) => dim === 2 ? R.PolyAI : R.PolyND;
  const a = api(A), b = api(B);
  (dim === 2 ? a.load : a._loadModel)(M); (dim === 2 ? b.load : b._loadModel)(M);
  let s = 12345; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const nin = M.dense.in, hid = M.gru.hid, gin = M.gru.in, embN = M.emb.n, cin = M.cdense ? M.cdense.in : 0;
  const special = [0, -0, 1, -1, 3, -3, 3.0000002, -3.5, 7, 1e-40, 1e30, -1e30, Infinity, -Infinity, NaN];
  function vec(n, i) {
    const v = new Float32Array(n), kind = i % 8, dens = kind === 0 ? 0 : kind === 1 ? 1 : rnd() * 0.6;
    for (let k = 0; k < n; k++) if (rnd() < dens) v[k] = kind === 2 ? 1 : kind === 3 ? (rnd() - 0.5) * 10 : rnd();
    if (i % 41 === 7) for (let k = 0; k < 3; k++) v[(rnd() * n) | 0] = special[(rnd() * special.length) | 0];
    return v;
  }
  function eq(what, x, y) {
    cnt[what] = (cnt[what] || 0) + 1;
    const xs = typeof x === 'number' ? [x] : x, ys = typeof y === 'number' ? [y] : y;
    let ok = xs.length === ys.length && (typeof x === 'number' || x.constructor.name === y.constructor.name);
    for (let k = 0; ok && k < xs.length; k++) ok = Object.is(xs[k], ys[k]);
    if (!ok && fail.mism++ < 5) console.log('MISMATCH', what, cnt[what], Array.from(xs).slice(0, 4), Array.from(ys).slice(0, 4));
  }
  let ha = null, hb = null;
  for (let i = 0; i < N; i++) {
    const x = vec(gin, i), big = i % 50 === 3 ? null : 1;
    if (i % 97 === 0 || (ha && !Number.isFinite(ha[0]))) ha = hb = null;
    const fresh = i % 5 === 4 ? vec(hid, i) : null;
    const na = dim === 2 ? a.hiddenStep(fresh || ha, x) : a._gru(fresh || ha, x), nb = dim === 2 ? b.hiddenStep(fresh || hb, x) : b._gru(fresh || hb, x);
    eq('gru', na, nb); ha = na; hb = nb;
    const f = vec(nin, i + 1), K = dim === 2 ? 64 : 48, ids = new Int16Array(K).fill(-1), nid = i % 13 === 0 ? K : (rnd() * 20) | 0;
    for (let k = 0; k < nid; k++) ids[k] = i % 29 === 0 ? embN - 1 - k : (rnd() * embN) | 0;
    const hc = i % 11 === 0 ? vec(hid, i + 2) : na, ctx = cin && i % 3 ? vec(cin, i + 3) : null;
    const feat = { f, ids };
    if (dim === 2) {
      a.setCtx(ctx); b.setCtx(ctx);
      const c = [{ dead: false, lines: (rnd() * 3) | 0, gain: (rnd() * 900) | 0, feat, sum: vec(gin, i + 4) }, { dead: i % 7 === 0, lines: 0, gain: 0, feat: { f: vec(nin, i + 5), ids }, sum: vec(gin, i + 6) }];
      eq('value(qValues)', a.qValues(c, na), b.qValues(c, nb));
      if (ctx) eq('itemAdv', a.itemAdv(f, hc, ctx), b.itemAdv(f, hc, ctx));
    } else {
      eq('value', a._forwardCtx(feat, hc, ctx), b._forwardCtx(feat, hc, ctx));
      if (ctx) eq('itemAdv', a._itemAdv(f, hc, ctx), b._itemAdv(f, hc, ctx));
    }
  }
  console.log(mf, 'compared', JSON.stringify(cnt), 'kernel calls', used, 'fallbacks', fail.fallback, 'mismatches', fail.mism);
  process.exit(fail.mism ? 1 : 0);
})();
