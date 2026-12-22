// WASM (SIMD) version of the matrix loops of the falling-block auto-solver networks, shared by ai-nd.js (3D/4D) and
// ../polynomino/web/ai.js (2D). Source of the binary: ../wasm-src/ (ai-wasm.js is generated from it). It gives bit-identical
// results to the JS loops, which stay in those files as the reference and as the fallback: every function here returns null
// when it cannot be used (no WebAssembly / SIMD, still compiling, unexpected input, any error), and the caller then runs JS.
// Exp / tanh and everything after the matrices stay in JS. Weights are the ones the player loaded from the model file.
(function (root) {
  'use strict';
  var mod = null;
  try {
    var bin = root.atob(root.POLY_AI_WASM_B64), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    root.WebAssembly.compile(u).then(function (m) { mod = m; }, function () {});
  } catch (e) { }

  function f32(a, n) { return a instanceof Float32Array && a.length >= n; }

  // model: the object built by load()/loadModel() of the players: {nin, nout, wt ([i][o]), emb, b1, g, wm ([o][i]), wmIn, ln, layers, cd, ih}
  function bind(model) {
    var X = new root.WebAssembly.Instance(mod).exports, mem = X.memory, top = X.__heap_base.value;
    function alloc(n) {                      // n floats, 16-byte aligned; returns the byte address
      var p = (top + 15) & ~15; top = p + 4 * n;
      if (top > mem.buffer.byteLength) mem.grow(Math.ceil((top - mem.buffer.byteLength) / 65536));
      return p;
    }
    function put(a) { var p = alloc(a.length); new Float32Array(mem.buffer, p, a.length).set(a); return p; }
    function columns(w, nout, nin) {         // row-major [o][i] -> column-major [i][o]
      var t = new Float32Array(nin * nout);
      for (var o = 0; o < nout; o++) for (var i = 0; i < nin; i++) t[i * nout + o] = w[o * nin + i];
      return put(t);
    }
    function layer(l) { return { nin: l.nin, nout: l.nout, w: columns(l.w, l.nout, l.nin), b: put(l.b) }; }

    var nout = model.nout, nin = model.nin, wmIn = model.wmIn, g = model.g, hid = g.hid, gin = g.in, embN = model.emb.length / nout;
    var M = { wt: put(model.wt), emb: put(model.emb), b1: put(model.b1), wm: columns(model.wm, nout, wmIn), lw: put(model.ln.w), lb: put(model.ln.b),
      wih: columns(g.w_ih, 3 * hid, gin), whh: columns(g.w_hh, 3 * hid, hid), bih: put(g.b_ih), bhh: put(g.b_hh),
      layers: model.layers.map(layer), ih: model.ih ? model.ih.map(layer) : null,
      cdw: model.cd ? columns(model.cd.w, nout, model.cd.nin) : 0, cdb: model.cd ? put(model.cd.b) : 0 };
    // scratch buffers
    var wide = nout, list = M.layers.concat(M.ih || []);
    list.forEach(function (l) { wide = Math.max(wide, l.nout, l.nin); });
    var pIn = alloc(Math.max(nin, wmIn, gin, hid, model.cd ? model.cd.nin : 0)), pHc = alloc(Math.max(wmIn, hid)), pCv = alloc(nout),
      pA = alloc(wide), pB = alloc(wide), pGi = alloc(3 * hid), pGh = alloc(3 * hid);
    var buf = null, F = null;
    function heap() { if (buf !== mem.buffer) { buf = mem.buffer; F = new Float32Array(buf); } return F; }
    function set(p, a, n) { heap().set(a.length === n ? a : a.subarray(0, n), p >> 2); }
    function get(p, n) { return heap().slice(p >> 2, (p >> 2) + n); }

    // first layer: b1 + dense(x) [+ embeddings] + wm(hc) [+ cv], LayerNorm, ReLU -> pA
    function encode(x, ids, hc, cv) {
      heap().copyWithin(pA >> 2, M.b1 >> 2, (M.b1 >> 2) + nout);
      set(pIn, x, nin);
      X.matf(pA, pIn, nin, M.wt, nout);
      if (ids) for (var i = 0; i < ids.length; i++) { if (ids[i] < 0) break; X.addrow(pA, M.emb + 4 * nout * ids[i], nout); }
      set(pHc, hc, wmIn);
      if (cv) set(pCv, cv, nout);
      X.matd(pA, pA, pHc, wmIn, M.wm, nout, 0, 0, 0, cv ? pCv : 0);
      X.lnrelu(pA, nout, M.lw, M.lb);
    }
    function head(layers) {                  // the MLP after the first layer; returns the address of its output
      var src = pA, dst = pB;
      for (var li = 0; li < layers.length; li++) {
        var l = layers[li];
        X.matd(dst, l.b, src, l.nin, l.w, l.nout, 0, 0, li < layers.length - 1 ? 1 : 0, 0);
        var t = src; src = dst; dst = t;
      }
      return src;
    }
    return {
      // output 0 of the value head (before vscale / clipping)
      value: function (x, ids, hc, cv) {
        if (!f32(x, nin) || !f32(hc, wmIn) || !(ids instanceof Int16Array) || (cv && !f32(cv, nout))) return null;
        for (var i = 0; i < ids.length && ids[i] >= 0; i++) if (ids[i] >= embN) return null;
        encode(x, ids, hc, cv);
        return heap()[head(M.layers) >> 2];
      },
      // outputs of the item head (before "minus wait, times vscale")
      item: function (x, hc, cv) {
        if (!M.ih || !f32(x, nin) || !f32(hc, wmIn) || !f32(cv, nout)) return null;
        encode(x, null, hc, cv);
        return get(head(M.ih), M.ih[M.ih.length - 1].nout);
      },
      // cdense(context)
      ctx: function (c) {
        if (!model.cd || !f32(c, model.cd.nin)) return null;
        set(pIn, c, model.cd.nin);
        X.matd(pCv, M.cdb, pIn, model.cd.nin, M.cdw, nout, 1, 0, 0, 0);
        return get(pCv, nout);
      },
      // the two matrix products of one GRU step: gi = b_ih + w_ih clip(x), gh = b_hh [+ w_hh h]
      gru: function (h, x) {
        if (!f32(x, gin) || (h && !f32(h, hid))) return null;
        set(pIn, x, gin);
        X.matd(pGi, M.bih, pIn, gin, M.wih, 3 * hid, 1, 1, 0, 0);
        if (h) { set(pHc, h, hid); X.matd(pGh, M.bhh, pHc, hid, M.whh, 3 * hid, 0, 0, 0, 0); }
        return { gi: get(pGi, 3 * hid), gh: h ? get(pGh, 3 * hid) : get(M.bhh, 3 * hid) };
      }
    };
  }

  // the kernel of a loaded model, or null. Call as PolyKernel.run(model, 'value', args...).
  function run(model, name, a, b, c, d) {
    if (!mod || !model || model.kernel === null) return null;
    try {
      if (!model.kernel) model.kernel = bind(model);
      return model.kernel[name](a, b, c, d);
    } catch (e) { model.kernel = null; return null; }      // never again for this model: plain JS from now on
  }
  root.PolyKernel = { run: run, ready: function () { return !!mod; } };
})(typeof window !== 'undefined' ? window : globalThis);
