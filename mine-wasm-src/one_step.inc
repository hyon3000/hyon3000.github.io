// Port of Minefield.prototype.solveonestep. kind: 0 none, 1 open, 2 markMine.
enum { O_TRUE0 = 1, O_U1ZERO, O_U1EXACT, O_RULEA, O_NEQU, O_CAP, O_SUBONE0, O_SUBONE, O_SUB0, O_SUBCAP,
       O_GBOUNDS0, O_BOUNDS0, O_GBOUNDS, O_BOUNDS, O_GAC0, O_GAC };

extern "C" int *one_step(int cb, int cw, int num_white) {
  int hw = num_white > 0 && cw > 0, classic = !hw && imax(1, cb) == 1;
  for (int k = 0; k < N; k++) {                                   // (A) true zeros
    if (!ioOpen[k] || ioNear[k] != 0) continue;
    int bad = 0;
    for (int i = 0; i < adjN[k]; i++) if (ioFlags[adj[k * 8 + i]]) { bad = 1; break; }
    if (bad) continue;
    for (int i = 0; i < adjN[k]; i++) { int a = adj[k * 8 + i]; if (ioOpen[a] || ioFlags[a]) continue; return oneRes(1, a, O_TRUE0, 0); }
  }
  nVars = 0; nCons = 0; int nv = 0;                               // (B) constraints
  memset(varIdx, 0xff, N * sizeof(int));
  for (int k = 0; k < N; k++) {
    if (!ioOpen[k]) continue;
    int raw = ioNear[k]; if (raw == 0) continue;
    int target = raw == 1000 ? 0 : raw, isAbs = raw == 1000, absFixed = 0, off = nv;
    for (int i = 0; i < adjN[k]; i++) {
      int a = adj[k * 8 + i];
      if (ioOpen[a]) continue;
      int f = ioFlags[a];
      if (f) { target -= f; absFixed += iabs(f); continue; }
      if (varIdx[a] < 0) { varIdx[a] = nVars; vars[nVars++] = a; }
      consVars[nv++] = varIdx[a];
    }
    if (isAbs && absFixed > 0) isAbs = 0;
    if (nv > off || isAbs) cons[nCons++] = {off, nv - off, target, isAbs};
  }
  if (!nVars || !nCons) return oneRes(0, 0, 0, 0);
  for (int ci = 0; ci < nCons; ci++) {                            // (2-1) single constraint
    const Con &c = cons[ci]; const int *vs = consVars + c.off; int U = c.len, T = c.target;
    if (U <= 0) continue;
    if (U == 1) {
      int k = vars[vs[0]];
      if (c.isAbs && T == 0) continue;
      if (T == 0 && !c.isAbs) return oneRes(1, k, O_U1ZERO, 0);
      if (T != 0) { if (T < -cw || T > cb) continue; return oneRes(2, k, O_U1EXACT, T); }
    }
    if (!hw) {
      if (!c.isAbs && T == 0) return oneRes(1, vars[vs[0]], O_RULEA, 0);
      if (classic && !c.isAbs && T == U) return oneRes(2, vars[vs[0]], O_NEQU, 1);
      if (!classic && !c.isAbs && T == U * cb) return oneRes(2, vars[vs[0]], O_CAP, cb);
    }
  }
  {                                                              // (2-2) subsets
    int ns = 0;
    for (int ci = 0; ci < nCons; ci++) if (!cons[ci].isAbs && cons[ci].len > 0 && cons[ci].len <= 8) smallIds[ns++] = ci;
    int *vcStart = alloc<int>(nVars + 1), *fill = alloc<int>(nVars + 1);
    for (int i = 0; i < ns; i++) { const Con &c = cons[smallIds[i]]; for (int k = 0; k < c.len; k++) vcStart[consVars[c.off + k] + 1]++; }
    for (int v = 0; v < nVars; v++) vcStart[v + 1] += vcStart[v];
    int *vcList = alloc<int>(vcStart[nVars] + 1);
    for (int i = 0; i < ns; i++) { const Con &c = cons[smallIds[i]]; for (int k = 0; k < c.len; k++) { int v = consVars[c.off + k]; vcList[vcStart[v] + fill[v]++] = i; } }
    for (int i = 0; i < ns; i++) {
      const Con &A = cons[smallIds[i]]; const int *av = consVars + A.off;
      for (int q = vcStart[av[0]]; q < vcStart[av[0] + 1]; q++) {
        int j = vcList[q]; if (j == i) continue;
        const Con &B = cons[smallIds[j]]; const int *bv = consVars + B.off;
        int subset = 1;
        for (int a = 0; a < A.len && subset; a++) { int f = 0; for (int b = 0; b < B.len; b++) if (bv[b] == av[a]) { f = 1; break; } subset = f; }
        if (!subset) continue;
        int S[8], nS = 0;
        for (int b = 0; b < B.len; b++) { int f = 0; for (int a = 0; a < A.len; a++) if (av[a] == bv[b]) { f = 1; break; } if (!f) S[nS++] = bv[b]; }
        if (!nS) continue;
        int delta = B.target - A.target;
        if (nS == 1) {
          int k = vars[S[0]];
          if (delta == 0) return oneRes(1, k, O_SUBONE0, 0);
          if (delta < -cw || delta > cb) continue;
          return oneRes(2, k, O_SUBONE, delta);
        }
        if (!hw && (delta == 0 || delta == nS * cb)) {
          int best = vars[S[0]];
          for (int s = 1; s < nS; s++) if (vars[S[s]] < best) best = vars[S[s]];   // smallest (y, x)
          return delta == 0 ? oneRes(1, best, O_SUB0, 0) : oneRes(2, best, O_SUBCAP, cb);
        }
      }
    }
  }
  {                                                              // (2-3) bounds
    shrinkBounds(hw ? -cw : 0, cb, 10, 1);
    int best = -1, bv = 0;
    for (int id = 0; id < nVars; id++) if (vmin[id] == vmax[id] && (best < 0 || vars[id] < best)) { best = vars[id]; bv = vmin[id]; }
    if (best >= 0) return bv == 0 ? oneRes(1, best, hw ? O_GBOUNDS0 : O_BOUNDS0, 0) : oneRes(2, best, hw ? O_GBOUNDS : O_BOUNDS, bv);
  }
  if (nVars <= 48) {                                             // (3) GAC
    int r = enforceGAC(nVars, cons, nCons, consVars, cb, cw);
    if (r >= 0 && nDec) {
      int best = -1, bv = 0;
      for (int d = 0; d < nDec; d++) if (best < 0 || vars[decK[d]] < best) { best = vars[decK[d]]; bv = decV[d]; }
      return bv == 0 ? oneRes(1, best, O_GAC0, 0) : oneRes(2, best, O_GAC, bv);
    }
  }
  return oneRes(0, 0, 0, 0);
}
