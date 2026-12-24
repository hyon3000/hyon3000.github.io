// Web Worker of the searches of heli-solve-box.js (they took up to a minute on the main thread).  {id, n, shape, job, pieces, ang} -> {id, result}.  Runs the WASM kernel, or the JS search when the
// kernel cannot be used.
self.window = self;
importScripts('heli-core.js');
try { importScripts('heli-solve-kern-wasm.js', 'heli-solve-kern.js'); } catch (e) { /* JS searches */ }
importScripts('heli-solve-box.js');
self.onmessage = function (ev) {
  const m = ev.data;
  try {
    if (m.shape === 'cubemix' && m.n > 4 && m.n % 2 && self.HMIXN === undefined) try { importScripts('heli-solve-mixn.js'); } catch (e) { self.HMIXN = null; }
    const H = self.HELI, S = H.create(m.n, m.shape);
    if (S.pieces.length !== m.pieces.length) throw new Error('puzzle differs');
    m.pieces.forEach((q, i) => { const pc = S.pieces[i]; pc.R = q.R; pc.T = q.T; if (q.lg) pc.lg = q.lg; H._refresh(S, i); });
    S.ang = m.ang;
    self.postMessage({ id: m.id, result: self.__hbox.run(S, m.job) });
  } catch (e) { self.postMessage({ id: m.id, error: String(e && e.message || e) }); }
};
