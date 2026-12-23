
(function mineModule() {   // named: its source is also what the JavaScript workers run
  var Minefield;

  var NOPICK_TIME_BUDGET = 5000;   // ms
  var NOPICK_MAX_ADDITIONAL = 10;  // further successful boards to compare after the first one
  /* 지뢰칸이 모두 최대 개수일 수밖에 없는 판(칸당 검은 지뢰 1개, 흰 지뢰 0~1개)은 품질(꽉 찬 칸의 비율)이 늘 같아서
   * 더 만들어 비교해도 첫 판이 그대로 뽑힌다. 그런 판은 추가로 만들지 않는다. */
  function additionalBoards(field) {
    const oneBlack = (field.max_mines | 0) <= 1, oneWhite = (field.num_mines_white | 0) <= 0 || (field.max_mines_white | 0) <= 1;
    // 아주 큰 판은 꽉 찬 칸의 비율이 판마다 거의 같아서 더 만들어 볼 것이 없다. 3D 판은 고르지 않는다
    return (oneBlack && oneWhite) || field.layer || field.columns * field.rows > 50000 ? 0 : NOPICK_MAX_ADDITIONAL;
  }

  /* 칸 (x, y) 의 이웃마다 fn(nx, ny). 3D 판은 층(field.layer 줄씩)을 아래로 이어 붙인 판으로 다룬다: 위층과 아래층의 칸도
   * 이웃이라는 것만 다르고(26칸), 나머지는 2D 와 같다 */
  function eachNear(field, x, y, fn) {
    const W = field.columns, H = field.rows, L = field.layer || H, top = y - y % L;       // top: 이 층의 첫 줄
    for (let nx = Math.max(0, x - 1); nx <= Math.min(W - 1, x + 1); nx++)
      for (let ny = Math.max(top, y - 1); ny <= Math.min(top + L - 1, y + 1); ny++)
        for (let ty = ny - L; ty <= ny + L; ty += L)
          if (ty >= 0 && ty < H && (nx !== x || ty !== y)) fn(nx, ty);
  }
  // 생성 엔진 (mine-wasm.js, mine-engine.js): WASM 워커 → WASM 분할 → JS 워커 → JS 분할 순으로 되는 것을 사용
  var engineInstance;
  function getEngine() {
    if (engineInstance === undefined) {
      engineInstance = null;
      try {
        if (window.MineEngine) {
          engineInstance = window.MineEngine.create(window.MINE_WASM_B64, { jsSource: mineModule, jsSearch: nopickSearch });
        }
      } catch (e) { console.warn("[mine] generation engine unavailable:", e.message); }
    }
    return engineInstance;
  }

  /* ----- 생성기와 solveonestep 이 함께 쓰는 추론 도구 ----- */
  // 연결요소로 쪼개기(변수-제약 이분그래프)
  function splitComponents(vars, cons) {
    const nV = vars.length, nC = cons.length;
    const adj = Array.from({ length: nV + nC }, () => []);
    for (let ci = 0; ci < nC; ci++) {
      const vs = cons[ci].vars;
      for (let k = 0; k < vs.length; k++) {
        const v = vs[k];
        adj[v].push(nV + ci);
        adj[nV + ci].push(v);
      }
    }
    const comp = new Int32Array(nV + nC).fill(-1);
    const comps = [];
    let id = 0;
    for (let s = 0; s < comp.length; s++) {
      if (comp[s] !== -1) continue;
      const q = [s]; comp[s] = id; const nodes = [s];
      while (q.length) {
        const u = q.pop();
        const au = adj[u];
        for (let i = 0; i < au.length; i++) {
          const w = au[i];
          if (comp[w] !== -1) continue;
          comp[w] = id; q.push(w); nodes.push(w);
        }
      }
      const vIdx = [], cIdx = [];
      for (const u of nodes) {
        if (u < nV) vIdx.push(u);
        else cIdx.push(u - nV);
      }
      comps.push({ vIdx, cIdx });
      id++;
    }
    return comps;
  }

  // 제약마다 나머지 변수들의 최소/최대 합으로 변수의 범위를 더 줄지 않을 때까지 좁힌다. cons: { vars, target, isAbs }
  // ok: false 는 모순(잘못 꽂은 깃발)을 만나 그만두었다는 뜻
  function shrinkBounds(n, cons, from, to, skipAbs) {
    const vmin = new Int16Array(n).fill(from), vmax = new Int16Array(n).fill(to);
    for (let iter = 0, any = true; any && iter < 200; iter++) {
      any = false;
      for (const { vars, target, isAbs } of cons) {
        if (skipAbs && isAbs) continue;
        let sumMin = 0, sumMax = 0;
        for (const v of vars) { sumMin += vmin[v]; sumMax += vmax[v]; }
        for (const v of vars) {
          const newMin = Math.max(vmin[v], target - (sumMax - vmax[v])), newMax = Math.min(vmax[v], target - (sumMin - vmin[v]));
          if (newMin > newMax) return { vmin, vmax, ok: false };
          if (newMin > vmin[v]) { vmin[v] = newMin; any = true; }
          if (newMax < vmax[v]) { vmax[v] = newMax; any = true; }
        }
      }
    }
    return { vmin, vmax, ok: true };
  }

  /* 3D: 숫자 하나가 26칸에 걸쳐 있어 숫자 한두 개로는 정해지는 칸이 드물다. 그래서 둘레의 숫자들을 방정식으로 보고 서로 빼서
   * (가우스 소거) 칸이 적은 식을 만든 뒤, 원래 식과 함께 값의 범위를 좁힌다. 같은 숫자들에 닿는 칸은 합만 중요하므로 한 묶음으로 센다.
   * assume: 그래도 정해지는 것이 없으면 묶음마다 하나 더 많거나 적다고 해 보고, 모순이 생기면 그 값을 지운다.
   * 변수마다 하나로 정해진 값이나 null 을 담아 주고, 정해진 것이 없으면(모순일 때도) null 을 준다. from/to: 한 변수의 범위 */
  const LINEAR_MAX = 16383;                    // 계수가 이보다 커진 식은 버린다
  function linearPinned(n, cons, from, to, assume) {
    const of = Array.from({ length: n }, () => []), group = new Map(), groupOf = [], size = [], members = [];
    cons.forEach((c, i) => { for (const v of c.vars) of[v].push(i); });
    for (let v = 0; v < n; v++) {
      const key = of[v].join();
      let g = group.get(key);
      if (g === undefined) { group.set(key, g = size.length); size.push(0); members.push(of[v]); }
      groupOf.push(g); size[g]++;
    }
    const G = size.length, lo = size.map(k => from * k), hi = size.map(k => to * k);
    const rows = cons.map(c => { const r = new Int32Array(G + 1); r[G] = c.target; return r; });
    members.forEach((list, g) => { for (const c of list) rows[c][g] = 1; });
    const sparse = r => {
      const e = { g: [], c: [], target: r[G] };
      for (let j = 0; j < G; j++) if (r[j]) { e.g.push(j); e.c.push(r[j]); }
      return e;
    };
    const original = rows.map(sparse);
    const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
    const used = new Uint8Array(rows.length);
    for (let g = 0; g < G; g++) {              // 묶음 g 를 식 하나에만 남긴다
      let p = -1;
      for (let i = 0; i < rows.length; i++) if (!used[i] && rows[i][g] && (p < 0 || Math.abs(rows[i][g]) < Math.abs(rows[p][g]))) p = i;
      if (p < 0) continue;
      used[p] = 1;
      const P = rows[p], nz = [];
      for (let j = 0; j <= G; j++) if (P[j]) nz.push(j);
      for (let i = 0; i < rows.length; i++) {
        const R = rows[i];
        if (i === p || !R[g]) continue;
        const d = gcd(R[g], P[g]) * Math.sign(P[g]), x = R[g] / d, y = P[g] / d;
        let e = 0;
        if (y === 1) for (const j of nz) R[j] -= x * P[j];
        else for (let j = 0; j <= G; j++) { R[j] = R[j] * y - x * P[j]; e = gcd(e, R[j]); }
        if (e > 1) for (let j = 0; j <= G; j++) R[j] /= e;
        if (R.some(a => Math.abs(a) > LINEAR_MAX)) R.fill(0);
      }
    }
    const equations = rows.map(sparse).concat(original).filter(e => e.g.length), m = equations.length;
    const narrow = (lo, hi) => {               // 묶음마다의 범위를 좁힌다. false: 모순(잘못 꽂은 깃발, 틀린 가정)
      for (let i = m, at = 0; i > 0; i--, at = (at + 1) % m) {        // 한 바퀴 동안 바뀌는 것이 없을 때까지
        const { g: gs, c: cs, target } = equations[at];
        let low = target, high = target, any = false;                 // 식의 값에서 왼쪽의 최대 / 최소를 뺀 것
        for (let q = 0; q < gs.length; q++) { const a = cs[q], g = gs[q]; low -= a * (a > 0 ? hi[g] : lo[g]); high -= a * (a > 0 ? lo[g] : hi[g]); }
        if (low > 0 || high < 0) return false;
        for (let q = 0; q < gs.length; q++) {
          const a = cs[q], g = gs[q];
          const x0 = Math.ceil((a > 0 ? low : high) / a + hi[g]), x1 = Math.floor((a > 0 ? high : low) / a + lo[g]);
          if (x0 > lo[g]) { if (a > 0) high -= a * (x0 - lo[g]); else low -= a * (x0 - lo[g]); lo[g] = x0; any = true; }
          if (x1 < hi[g]) { if (a > 0) low -= a * (x1 - hi[g]); else high -= a * (x1 - hi[g]); hi[g] = x1; any = true; }
        }
        if (any) i = m + 1;
      }
      return true;
    };
    const settled = () => {
      const pinned = groupOf.map(g => lo[g] !== hi[g] ? null : lo[g] === from * size[g] ? from : lo[g] === to * size[g] ? to : size[g] === 1 ? lo[g] : null);
      return pinned.some(v => v !== null) ? pinned : null;
    };
    if (!narrow(lo, hi)) return null;
    let found = settled();
    for (let g = 0; assume && g < G && !found; g++) {
      if (lo[g] === hi[g]) continue;
      for (const side of [0, 1]) {
        const lo2 = lo.slice(), hi2 = hi.slice();
        if (side) hi2[g]--; else lo2[g]++;
        if (!narrow(lo2, hi2)) { if (side) lo[g] = hi[g]; else hi[g] = lo[g]; narrow(lo, hi); break; }
      }
      if (lo[g] === hi[g]) found = settled();
    }
    return found;
  }

  /* 생성기의 추론 기록 [칸 번호, 이유 + 256 * 지뢰 값, ...] (증명된 순서) 을 힌트·자동풀기가 쓰는 객체로 바꾼다 */
  const TRACE_REASONS = [null, "seed", "flood-neighbor", "RuleA N==0", "RuleB U==1,N==0", "subset Δ=0", "bounds min==max==0",
    "bounds (general) ==0", "GAC domain=={0}", "exist(range=={0})", "RuleB N==U", "RuleB cap", "RuleB U==1 exact",
    "subset Δ=|S|*cap", "subset single exact", "bounds exact", "bounds (general) exact", "GAC singleton", "exist", "linear==0", "linear"];
  function decodeTrace(trace, W) {
    const out = [], texts = new Map();
    for (let i = 0; i < trace.length; i += 2) {
      const k = trace[i], info = trace[i + 1], val = info >> 8;
      let reason = texts.get(info);
      if (!reason) {
        reason = TRACE_REASONS[info & 255];
        if (val) reason = reason === "exist" ? `exist(range=={${val}})` : `${reason} count=${val}`;
        texts.set(info, reason);
      }
      out.push({ kind: val ? "markMine" : "open", x: k % W, y: (k / W) | 0, reason });
    }
    return out;
  }

  /* 한 구역에서 가능한 모든 배치에 걸쳐 값이 하나뿐인 변수를 wanted 순서로 찾아 첫 번째를 { v, val } 로 준다(없으면 null).
   * 변수에서 가까운 제약부터 EXACT_NEAR 개씩 넓혀 가며, 그 제약들만으로 불가능한 값을 지운다. 일부 제약만 보아도
   * 불가능한 값은 정말 불가능하므로 하나만 남으면 확정이다. lo/hi: 변수마다 이미 아는 값의 범위 */
  var EXACT_NEAR = [6, 12, 20, 30, 50], EXACT_TRY = 10000, EXACT_NODES = 5000000;
  function exactPinned(n, allCons, lo, hi, wanted) {
    const seen = new Set(), cons = allCons.filter(c => {   // 같은 제약은 하나만
      const k = c.vars + "|" + c.target + "|" + c.isAbs;
      return !seen.has(k) && !!seen.add(k);
    });
    const nc = cons.length, of = Array.from({ length: n }, () => []);
    for (let c = 0; c < nc; c++) for (const v of cons[c].vars) of[v].push(c);
    const farthest = EXACT_NEAR[EXACT_NEAR.length - 1];
    let nodes = 0;

    /* use 의 제약만 지키면서 변수 v 가 가질 수 있는 values. 가능한 값이 둘 나오면 나머지는 보지 않고 남긴다. */
    function possibleValues(v, values, use) {
      const inUse = new Uint8Array(nc); for (const c of use) inUse[c] = 1;
      // 묶음: v 하나, 그리고 use 의 같은 제약들에만 닿는 변수들은 합만 중요하므로 하나로 센다
      const touch = [], gLo = [], gHi = [], pos = [], neg = [], both = [], byKey = new Map(), isLocal = new Uint8Array(n);
      const join = u => {
        if (isLocal[u]) return;
        isLocal[u] = 1;
        const t = of[u].filter(c => inUse[c]), key = t.join();
        let g = byKey.get(key);
        if (g === undefined) {
          g = touch.length; if (u !== v) byKey.set(key, g);
          touch.push(t); gLo.push(0); gHi.push(0); pos.push(0); neg.push(0); both.push(0);
        }
        gLo[g] += lo[u]; gHi[g] += hi[u];
        if (hi[u] > 0) pos[g]++; if (lo[u] < 0) neg[g]++; if (hi[u] > 0 && lo[u] < 0) both[g]++;
      };
      join(v);
      for (const c of use) for (const u of cons[c].vars) join(u);
      const m = touch.length;
      // 합이 0 이어도 0 이 아닌 칸이 있을 수 있는 묶음(+a 와 -a): 서로 다른 두 변수가 양수와 음수가 될 수 있을 때
      const mixed = touch.map((_, g) => pos[g] > 0 && neg[g] > 0 && !(pos[g] === 1 && neg[g] === 1 && both[g] === 1));
      // 순서: v 부터, 열려 있는 제약이 늘 적도록 (새로 여는 제약은 적게, 끝내는 제약은 많게, 같으면 앞의 묶음)
      const size = new Int32Array(nc); for (const t of touch) for (const c of t) size[c]++;
      const left = size.slice(), started = new Uint8Array(nc), used = new Uint8Array(m), order = [], active = [];
      for (let p = 0; p < m; p++) {
        active.push(use.filter(c => started[c] && left[c]));
        let best = p ? -1 : 0, bs = 0;
        for (let i = 0; p && i < m; i++) {
          if (used[i]) continue;
          let s = 0;
          for (const c of touch[i]) { if (!started[c]) s += 16; if (left[c] === 1) s -= 17; }
          if (best < 0 || s < bs) { best = i; bs = s; }
        }
        used[best] = 1; order.push(best);
        for (const c of touch[best]) { started[c] = 1; left[c]--; }
      }
      const need = cons.map(c => c.target), unk = size.slice(), nonzero = new Int32Array(nc);
      const restLo = cons.map(c => c.vars.reduce((t, u) => t + lo[u], 0)), restHi = cons.map(c => c.vars.reduce((t, u) => t + hi[u], 0));
      const failed = Array.from({ length: m }, () => new Set());   // 남은 제약이 같으면 같은 상황: 불가능한 상황을 기억
      let tries = 0, only = 0;
      function rec(p) {                    // 1 배치가 있음, 0 불가능, -1 포기
        if (p === m) return 1;
        if (++tries > EXACT_TRY) return -1;
        let key = "";
        for (const c of active[p]) key += need[c] + (cons[c].isAbs && nonzero[c] ? "+," : ",");
        if (p && failed[p].has(key)) return 0;
        const g = order[p], list = touch[g];
        let from = gLo[g], to = gHi[g], no0 = false, r = 0;
        for (const c of list) {
          restLo[c] -= gLo[g]; restHi[c] -= gHi[g]; unk[c]--;
          from = Math.max(from, need[c] - restHi[c]); to = Math.min(to, need[c] - restLo[c]);
          if (!unk[c] && cons[c].isAbs && !nonzero[c]) no0 = true;
        }
        const mid = (from + to) >> 1;      // 가운데 값부터: 남은 제약에 여유가 많아 배치를 빨리 찾는다
        for (let i = 0; i <= to - from && !r; i++) {
          const x = i & 1 ? mid + ((i + 1) >> 1) : mid - (i >> 1);
          const z = x || mixed[g] ? 1 : 0;
          if ((no0 && !z) || (!p && x !== only)) continue;
          for (const c of list) { need[c] -= x; nonzero[c] += z; }
          r = rec(p + 1);
          for (const c of list) { need[c] += x; nonzero[c] -= z; }
        }
        for (const c of list) { restLo[c] += gLo[g]; restHi[c] += gHi[g]; unk[c]++; }
        if (!r && p) failed[p].add(key);
        return r;
      }
      const kept = [];
      for (let i = 0; i < values.length; i++) {
        if (kept.length < 2 && tries <= EXACT_TRY) { only = values[i]; if (!rec(0)) continue; }
        kept.push(values[i]);
      }
      nodes += tries;
      return kept;
    }

    for (const v of wanted) {
      if (nodes > EXACT_NODES) return null;
      const near = of[v].slice(), inNear = new Uint8Array(nc); for (const c of near) inNear[c] = 1;
      for (let i = 0; i < near.length && near.length < farthest; i++)
        for (const u of cons[near[i]].vars) for (const c of of[u]) if (!inNear[c]) { inNear[c] = 1; near.push(c); }
      const mid = (lo[v] + hi[v]) >> 1;
      let values = [];
      for (let i = 0; i <= hi[v] - lo[v]; i++) values.push(i & 1 ? mid + ((i + 1) >> 1) : mid - (i >> 1));
      for (const size of EXACT_NEAR) {
        values = possibleValues(v, values, near.slice(0, size));
        if (values.length < 2 || near.length <= size) break;
      }
      if (values.length === 1) return { v: v, val: values[0] };
    }
    return null;
  }

  /* 자바스크립트 생성기의 탐색 하나. 화면과 무관한 별도 Minefield 위에서 돌므로 중간에 취소해도 게임판은 그대로다.
   * attempt() 는 시도 하나를 돌려주고, step() 은 조금씩 진행해 끝나면 결과를(그 전엔 null) 준다. */
  function nopickSearch(cfg) {
    var field = new Minefield(null);
    field.columns = cfg.w; field.rows = cfg.h; field.layer = cfg.layer;
    field.num_mines = cfg.black; field.max_mines = cfg.maxBlack;
    field.num_mines_white = cfg.white; field.max_mines_white = cfg.maxWhite;
    field.use_nopick = true; field.infinite_reloc = false;
    field._ensureWorkBuffers();
    field.opened = field.new_table();
    field.mine_sweeper_game_board = field.new_table();
    var generate = field._nopickGenerator();
    return {
      attempt: function () {
        var run = generate(cfg.x, cfg.y);
        return {
          step: function () {
            var s = run.next();
            if (!s.done) return null;
            return s.value ? { ok: true, mines: s.value.mines, trace: s.value.trace, quality: s.value.quality } : { ok: false };
          }
        };
      }
    };
  }
  window.mineNopickSearch = nopickSearch;

  /* 제너레이터를 끝까지 (나누지 않고) 실행 */
  function runToEnd(generator) {
    var s;
    do s = generator.next(); while (!s.done);
    return s.value;
  }

  /* ---------- 칸 모양 ----------
   * 칸의 모양은 CSS 클래스 이름("near-3", "flag-1", "pressed" …, 닫힌 칸은 null)이다.
   * 판에는 이름의 번호만 적어 둔다: this._look[y * 열 수 + x] */
  const LOOK_NAMES = [null], LOOK_OPENED = [false], LOOK_FLAGGED = [false], lookIds = new Map([["", 0]]);
  function lookId(name) {
    if (name === null) return 0;
    let id = lookIds.get(name);
    if (id === undefined) {
      lookIds.set(name, id = LOOK_NAMES.length);
      LOOK_NAMES.push(name);
      LOOK_OPENED.push(name === "empty" || name === "pressed" || /^near-/.test(name));
      LOOK_FLAGGED.push(name !== "flag-0" && /^flag-/.test(name));
    }
    return id;
  }

  // 열린 칸의 모양: 1000(상쇄 0) → 숫자 0, 0 → 빈칸, 양수 → near-#, 음수 → near-m#
  const openedLooks = {};
  function openedLook(near) {
    return openedLooks[near] || (openedLooks[near] = lookId(near === 0 ? "empty" : near === 1000 ? "near-0" : near > 0 ? "near-" + near : "near-m" + -near));
  }
  // 지뢰·깃발의 모양: 음수 지뢰는 개수 앞에 minus 를 붙인다 ("flag-3" / "flag-m3")
  function signedLook(prefix, count, minus) {
    return lookId(prefix + (count < 0 ? minus + -count : count));
  }

  /* ---------- 판 그리기 ----------
   * 칸은 `table.minetable td.<모양>` 이고 생김새는 모두 mine.css 가 정한다.
   * 640×480 판의 30만 칸을 전부 요소로 두면 새 판, 칸 열기, 스크롤이 느려지므로, 큰 판은
   * 16×16칸짜리 조각 표로 나누고 화면에 보이는 곳과 그 둘레의 조각만 문서에 둔다. */
  const CELL = 16;                   // 칸 한 변 (px, mine.css 와 같다)
  const TILE = 16;                   // 조각 한 변의 칸 수
  const WHOLE_BOARD = 10000;         // 이 칸 수까지는 나누지 않고 표 하나로 둔다
  const NEAR = 640;                  // 화면 밖으로 이만큼은 늘 있게 한다: 빨리 스크롤해도 빈 곳이 보이지 않게 (px)
  const GROW = 1;                    // 모자란 쪽은 조각을 이만큼 더 만들어, 조각을 바꾸는 횟수를 줄인다

  // 모두 닫힌 w×h 칸짜리 표
  function cellTable(w, h) {
    const table = document.createElement("table"), row = document.createElement("tr");
    table.className = "minetable";
    for (let i = 0; i < w; i++) row.appendChild(document.createElement("td"));
    for (let i = 0; i < h; i++) table.appendChild(row.cloneNode(true));
    return table;
  }

  function BoardView(field) {
    const W = this.columns = field.columns, H = this.rows = field.rows;
    this.look = field._look;
    this.whole = W * H <= WHOLE_BOARD;
    this.tileW = this.whole ? W : TILE;
    this.tileH = this.whole ? H : TILE;
    this.tilesX = Math.ceil(W / this.tileW);
    this.tilesY = Math.ceil(H / this.tileH);
    this.tiles = new Map();          // 조각 번호 → { table, tds, shown, x, y, w } (문서에 있는 조각만)
    this.live = null;                // 있는 조각의 범위: [왼쪽, 오른쪽, 위, 아래] 줄 번호
    this.blanks = {};                // 크기 → 모두 닫힌 조각(복사해서 쓴다)

    // 조각은 격자에 놓는다. 줄의 폭은 정해 두지 않고 아래의 숨은 칸들이 정한다: 확대 비율에 따라 브라우저가
    // 칸 너비를 조금씩 줄여 쌓기도 하는데, 그래도 모든 칸이 표 하나일 때와 똑같은 자리에 온다
    const el = this.element = document.createElement("div");
    el.style.cssText = "display:grid;place-items:start;width:" + W * CELL + "px;height:" + H * CELL + "px" +
      ";grid-template:repeat(" + this.tilesY + ",max-content)/repeat(" + this.tilesX + ",max-content)";
    if (this.whole) return;

    // 스크롤하면 바로, 그 밖에(창 끌기, 확대, 숨겼다 보이기 …) 조각 한 줄이 화면 근처로 들어올 때도 update 를 부른다
    this.onScroll = () => this.update();
    window.addEventListener("scroll", this.onScroll, { capture: true, passive: true });
    this.watcher = new IntersectionObserver(this.onScroll, { rootMargin: NEAR + "px" });
    const strip = (area, w, h) => {
      const s = document.createElement("div");
      s.style.cssText = "visibility:hidden;place-self:stretch;grid-area:" + area;
      s.appendChild(cellTable(w, h));
      el.appendChild(s);
      this.watcher.observe(s);
    };
    for (let i = 0; i < this.tilesX; i++) strip("1/" + (i + 1) + "/-1/" + (i + 2), Math.min(TILE, W - i * TILE), 1);
    for (let i = 0; i < this.tilesY; i++) strip((i + 1) + "/1/" + (i + 2) + "/-1", 1, Math.min(TILE, H - i * TILE));
  }

  /* 화면과 그 둘레(NEAR)에 걸치는 조각의 범위. 판이 숨어 있으면(3D 판을 보는 중) null */
  BoardView.prototype.range = function () {
    if (this.whole) return [0, 0, 0, 0];
    const box = this.element.getBoundingClientRect(), page = document.documentElement;
    // 새 판이 바로 뜨도록 처음에는 보이는 곳만 만든다. 둘레는 update 가 다음 프레임에 채운다
    const step = box.width / this.columns * TILE, near = this.live ? NEAR + step / 4 : 0;
    return step > 0 ? [
      Math.max(0, Math.floor((-near - box.left) / step)),
      Math.min(this.tilesX - 1, Math.floor((Math.max(innerWidth, page.clientWidth) + near - box.left) / step)),
      Math.max(0, Math.floor((-near - box.top) / step)),
      Math.min(this.tilesY - 1, Math.floor((Math.max(innerHeight, page.clientHeight) + near - box.top) / step))
    ] : null;
  };

  /* 화면 근처에 조각이 모두 있게 한다. 멀어진 조각은 새 자리로 옮겨 다시 쓰고, 남으면 없앤다 */
  BoardView.prototype.update = function () {
    const need = this.range(), live = this.live;
    if (!need || (live && need[0] >= live[0] && need[1] <= live[1] && need[2] >= live[2] && need[3] <= live[3])) return;
    if (!live && !this.whole) requestAnimationFrame(this.onScroll);
    const low = (i) => Math.max(need[i] < live[i] ? 0 : live[i], need[i] - GROW);
    const high = (i, last) => Math.min(need[i] > live[i] ? last : live[i], need[i] + GROW);
    const [left, right, top, bottom] = this.live = live ? [low(0), high(1, this.tilesX - 1), low(2), high(3, this.tilesY - 1)] : need;
    const spare = {};                // 크기 → 멀어진 조각들
    for (const [at, tile] of this.tiles) {
      const tx = at % this.tilesX, ty = (at - tx) / this.tilesX;
      if (tx >= left && tx <= right && ty >= top && ty <= bottom) continue;
      this.tiles.delete(at);
      (spare[tile.size] || (spare[tile.size] = [])).push(tile);
    }
    for (let ty = top; ty <= bottom; ty++) for (let tx = left; tx <= right; tx++) {
      const at = ty * this.tilesX + tx;
      if (this.tiles.has(at)) continue;
      const x = tx * this.tileW, y = ty * this.tileH;
      const w = Math.min(this.tileW, this.columns - x), h = Math.min(this.tileH, this.rows - y), size = w + "x" + h;
      const tile = spare[size] && spare[size].pop() || this.createTile(w, h, size);
      tile.x = tile.table.boardX = x;
      tile.y = tile.table.boardY = y;
      tile.table.style.gridArea = (ty + 1) + "/" + (tx + 1);
      this.tiles.set(at, tile);
      this.paint(tile);
      if (!tile.table.parentNode) this.element.appendChild(tile.table);
    }
    for (const size in spare) for (const tile of spare[size]) tile.table.remove();
  };

  BoardView.prototype.createTile = function (w, h, size) {
    const table = (this.blanks[size] || (this.blanks[size] = cellTable(w, h))).cloneNode(true);
    return { table: table, tds: Array.from(table.getElementsByTagName("td")), shown: new Uint16Array(w * h), size: size, x: 0, y: 0, w: w };
  };

  /* 조각의 칸들을 지금 모양으로 맞춘다 */
  BoardView.prototype.paint = function (tile) {
    const tds = tile.tds, shown = tile.shown, w = tile.w;
    for (let k = 0; k < tds.length; k++) {
      const id = this.look[(tile.y + ((k / w) | 0)) * this.columns + tile.x + k % w];
      if (shown[k] !== id) this.put(tile, k, id);
    }
  };

  BoardView.prototype.put = function (tile, k, id) {
    tile.shown[k] = id;
    if (id === 0) tile.tds[k].removeAttribute("class");
    else tile.tds[k].className = LOOK_NAMES[id];
  };

  BoardView.prototype.repaint = function () {
    for (const tile of this.tiles.values()) this.paint(tile);
  };

  /* 칸 하나의 모양이 바뀌었다 */
  BoardView.prototype.refresh = function (x, y) {
    const tile = this.tiles.get(((y / this.tileH) | 0) * this.tilesX + ((x / this.tileW) | 0));
    if (tile) this.put(tile, (y - tile.y) * tile.w + x - tile.x, this.look[y * this.columns + x]);
  };

  BoardView.prototype.destroy = function () {
    if (this.watcher) {
      this.watcher.disconnect();
      window.removeEventListener("scroll", this.onScroll, true);
    }
    this.element.remove();
    this.tiles.clear();
  };

  Minefield = (function () {
    function Minefield(window, game_status_changed_func, game_status_changed_func2) {
      this.window = window;
      this.question = true;
      this.game_status_changed_func = game_status_changed_func != null ? game_status_changed_func : null;
      this.game_status_changed_func2 = game_status_changed_func2 != null ? game_status_changed_func2 : null;
      this.game_status = -1;
      this.game_status2 = 0;
      this.table = null;
      this.on_click_func = null;
      this.on_rclick_func = null;

      // ★ 하얀지뢰(음수) 지원: 기본 0으로(하위호환)
      this.num_mines_white = 0;
      this.max_mines_white = 0;

      // ★ 흰/검 깃발 카운터(별도)
      this.num_flags_white = 0;
      
      // ★ 지뢰 이동 시 롤백 필요 스텝 추적
      this._buildGen = 0;
    }

    /* ---------- 분석/이론값 ---------- */
    Minefield.prototype.theoretical_max_zero_cells = function () {
      var C = this.columns, R = this.rows;
      var total = C * R;
      if (this.num_mines <= 0 && this.num_mines_white <= 0) return total;

      var black = Math.max(0, this.num_mines | 0);
      var white = Math.max(0, this.num_mines_white | 0);
      var M_black = Math.max(1, this.max_mines || 1);
      var M_white = Math.max(0, this.max_mines_white || 0);

      var M = Math.max(M_black, M_white || 1);
      var needed = Math.ceil((black + white) / (M || 1));

      function influenceArea(w, h) {
        var areaW = Math.min(C, w + 1);
        var areaH = Math.min(R, h + 1);
        return areaW * areaH;
      }

      var bestA = Infinity;
      var hMax = Math.min(R, needed);
      for (var h = 1; h <= hMax; h++) {
        var w = Math.ceil(needed / h);
        if (w > C) continue;
        var area = influenceArea(w, h);
        if (area < bestA) bestA = area;
      }

      var bestB = Infinity;
      if (C <= R) {
        var wB = Math.min(C, needed);
        var hB = Math.ceil(needed / wB);
        if (hB <= R) bestB = influenceArea(wB, hB);
      } else {
        var hB2 = Math.min(R, needed);
        var wB2 = Math.ceil(needed / hB2);
        if (wB2 <= C) bestB = influenceArea(wB2, hB2);
      }

      var best = Math.min(bestA, bestB);
      if (!isFinite(best)) {
        best = influenceArea(Math.min(C, needed), Math.ceil(needed / Math.min(C, needed)));
      }

      var zeroMax = total - best;
      return zeroMax < 0 ? 0 : zeroMax;
    };

    // ★ parts → near_mines 합성(0 vs 1000(상쇄0) 구분)
    Minefield.prototype._near_from_parts = function (x, y) {
      var b = this._near_black[x][y] | 0;
      var w = this._near_white[x][y] | 0;
      // 흰지뢰 있을 때만 1000 사용
      return (this.num_mines_white | 0) > 0 && b === w && b > 0 ? 1000 : b - w;
    };
    Minefield.prototype._rebuild_near_from_parts = function () {
      this.near_mines = this.new_table();
      for (var x = 0; x < this.columns; x++) {
        for (var y = 0; y < this.rows; y++) this.near_mines[x][y] = this._near_from_parts(x, y);
      }
    };

    // (x,y)의 지뢰 수가 바뀌었을 때 둘레 칸만 고친다
    Minefield.prototype._adjustNearAroundColors = function (x, y, dBlack, dWhite) {
      var adj = this.near_positions(x, y);
      for (var i = 0; i < adj.length; i++) {
        var nx = adj[i][0], ny = adj[i][1];
        if (dBlack) this._near_black[nx][ny] += dBlack;
        if (dWhite) this._near_white[nx][ny] += dWhite;
        this.near_mines[nx][ny] = this._near_from_parts(nx, ny);
      }
    };
    // (x,y)의 지뢰를 옮기고, 옵션에 따라 주변 8칸도 가능한 한 비우는 베스트-에포트
    Minefield.prototype._relocateFirstClick = function (x, y, clearNeighbors /*=false*/) {
      const W = this.columns, H = this.rows;
      const capB = Math.max(1, this.max_mines | 0);
      const capW = Math.max(0, this.max_mines_white | 0);

      // 3x3 금지영역(첫 클릭 주변)
      const forbid = {};
      forbid[x + "," + y] = true;
      if (clearNeighbors) {
        const adj = this.near_positions(x, y);
        for (let i = 0; i < adj.length; i++) forbid[adj[i][0] + "," + adj[i][1]] = true;
      }

      const inForbid = (cx, cy) => !!forbid[cx + "," + cy];

      // 대상칸이 주어진 색(signNeg) 지뢰를 추가 수용 가능한지(혼합 금지+CAP)
      function roomFor(self, cx, cy, signNeg) {
        const v = self.mines[cx][cy] | 0;
        if (signNeg) {                   // 흰 지뢰
          if (v > 0) return 0;          // 혼합 불가
          return Math.max(0, capW - Math.abs(v));
        } else {                         // 검은 지뢰
          if (v < 0) return 0;
          return Math.max(0, capB - Math.abs(v));
        }
      }

      const adjust = (cx, cy, dB, dW) => this._adjustNearAroundColors(cx, cy, dB, dW);

      // (sx,sy)에서 countSigned(부호 포함)를 바깥 후보로 분산 이동
      const moveOut = (sx, sy, countSigned) => {
        if (!countSigned) return 0;
        let left = Math.abs(countSigned);
        const isWhite = countSigned < 0;

        // 위에서부터 받을 자리가 있는 칸에 차례로 넣는다(3x3 바깥)
        for (let ty = 0; ty < H && left > 0; ty++) for (let tx = 0; tx < W && left > 0; tx++) {
          if (inForbid(tx, ty)) continue;
          const room = roomFor(this, tx, ty, isWhite);
          if (room <= 0) continue;

          const vSrc = this.mines[sx][sy] | 0;
          const take = Math.min(room, left);

          // src 감소, dst 증가 (증분 near 갱신)
          if (isWhite) {
            // 흰 이동
            this.mines[sx][sy] = vSrc + take;            // (vSrc는 음수→0에 가까워짐)
            this.mines[tx][ty] = (this.mines[tx][ty] | 0) - take;
            adjust(sx, sy, 0, -take);
            adjust(tx, ty, 0, +take);
          } else {
            // 검은 이동
            this.mines[sx][sy] = vSrc - take;            // (vSrc는 양수→0에 가까워짐)
            this.mines[tx][ty] = (this.mines[tx][ty] | 0) + take;
            adjust(sx, sy, -take, 0);
            adjust(tx, ty, +take, 0);
          }

          // remaining 보정: 0→지뢰 or 지뢰→0 변화만 반영
          if (vSrc !== 0 && this.mines[sx][sy] === 0) this.remaining += 1;
          if (this.mines[tx][ty] !== 0 && ((this.mines[tx][ty] - (isWhite ? -take : +take)) === 0)) {
            // 이전이 0이었다면 이제 지뢰가 생김
            this.remaining -= 1;
          }

          left -= take;
        }
        return (Math.abs(countSigned) - left); // 실제로 옮긴 개수
      };

      // 1) 클릭 칸은 반드시 비움(전량 이동 성공해야 true)
      const m0 = this.mines[x][y] | 0;
      if (m0 !== 0) {
        const moved = moveOut(x, y, m0);
        if (moved !== Math.abs(m0)) {
          // 클릭 칸 비우기 실패 → 되돌리진 않고 false만 반환(호출측에서 폴백)
          // 안전을 위해 마지막에 near 재합성
          this._rebuild_near_from_parts();
          return false;
        }
      }

      // 2) 주변 8칸은 "가능한 한" 비우기(요구사항: 시도만)
      if (clearNeighbors) {
        const adj = this.near_positions(x, y);
        for (let i = 0; i < adj.length; i++) {
          const nx = adj[i][0], ny = adj[i][1];
          const mv = this.mines[nx][ny] | 0;
          if (mv === 0) continue;
          // 전량 이동을 시도하되, 일부만 옮겨도 OK (best-effort)
          moveOut(nx, ny, mv);
        }
      }

      // 안전망: 합성(1000 처리 포함)
      this._rebuild_near_from_parts();
      return true;
    };


    // 현재 판에서 "주변 지뢰 합 0" & 자기칸 0
    Minefield.prototype.count_zero_no_neighbor = function () {
      var cnt = 0;
      for (var x = 0; x < this.columns; x++) {
        for (var y = 0; y < this.rows; y++) {
          if (this.mines[x][y] === 0 && this.near_mines[x][y] === 0) cnt++;
        }
      }
      return cnt;
    };

    // 흰/검 인접 체크
    Minefield.prototype.has_neighbor_mine = function (x, y, signNeg) {
      var adj = this.near_positions(x, y);

      var wantSign = signNeg ? -1 : +1; // 우리가 놓으려는 지뢰의 부호
      var hasSame = false;

      for (var i = 0; i < adj.length; i++) {
        var nx = adj[i][0], ny = adj[i][1];
        var v = this.mines[nx][ny] | 0;
        if (v === 0 || v === BLOCKED) continue;
        var s = (v > 0) ? +1 : -1;

        // 1) 다른 색 발견 → 즉시 false
        if (s !== wantSign) return false;

        // 2) 같은 색 기록
        hasSame = true;
      }

      // 2,3 규칙 통합: 같은 색 있으면 true, 아니면 false
      return hasSame;
    };

    /* ---------- 기본 테이블 유틸 ---------- */
    Minefield.prototype.new_table = function () {
      return Array.from({ length: this.columns }, () => new Array(this.rows).fill(0));
    };

    /* ---------- 초기화 ---------- */
    // 흰지뢰 인자 추가(하위호환 OK)
    Minefield.prototype.init_board = function (columns, rows, num_mines, max_mines, num_mines_white, max_mines_white, nopick_level) {
      this._set_board(columns, rows, num_mines, max_mines, num_mines_white, max_mines_white, nopick_level);
      return this.reset_board();
    };
    // 3D: 층을 아래로 이어 붙인 판(eachNear 참고). 지뢰와 풀이만 맡고, 화면은 3dmine.html 이 그린다
    Minefield.prototype.init_layers = function (columns, rows, depth, num_mines, max_mines, num_mines_white, max_mines_white, nopick_level) {
      this.cancel_generation();
      this._nopick_trace = null;
      this.layer = depth > 1 ? rows : 0;       // 한 층뿐이면 2D 판과 같다
      this._set_board(columns, rows * depth, num_mines, max_mines, num_mines_white, max_mines_white, nopick_level);
    };
    Minefield.prototype._set_board = function (columns, rows, num_mines, max_mines, num_mines_white, max_mines_white, nopick_level) {
      this._adj = null; this._adjW = this._adjH = -1;
      this.use_nopick = (nopick_level === 2);
      this.infinite_reloc = (nopick_level === 1);
      this.columns = columns;
      this.rows = rows;
      this.num_mines = num_mines | 0;
      this.max_mines = (max_mines != null ? max_mines : 1) | 0;
      this.num_mines_white = Math.max(0, (num_mines_white | 0) || 0);
      this.max_mines_white = Math.max(0, (max_mines_white | 0) || 0);

      this._ensureWorkBuffers();
    };

    Minefield.prototype._ensureWorkBuffers = function () {
      const size = this.columns * this.rows;
      if (!this._visit || this._visit.length !== size) {
        this._visit = new Uint32Array(size);
        this._visitGen = 1;
        this._queueX = new Int32Array(size);
        this._queueY = new Int32Array(size);
      }
    };

    // 닫힌 칸을 눌린 모양으로 바꾼다(깃발과 열린 칸은 그대로). 바뀌었으면 true
    Minefield.prototype._show_pressed = function (x, y) {
      var cls = this.get_class(x, y);
      if (cls !== null && cls !== "flag-0") return false;
      this.set_class(x, y, cls === null ? "pressed" : "flag-0 flag0pressed");
      return true;
    };

    // ★ [수정] Chording 프리뷰 표시 (안 열린 칸에서도 시각적 효과 발생)
    Minefield.prototype.preview_chord = function (x, y) {
      this.clear_chord_preview();

      // 대상: 주변 8칸 + 자기 자신 = 총 9칸
      var targets = this.near_positions(x, y).concat([[x, y]]);
      for (var i = 0; i < targets.length; i++) {
        if (this._show_pressed(targets[i][0], targets[i][1])) this._chord_preview_cells.push(targets[i]);
      }
    };

    // ★ [추가] Chording 프리뷰 해제
    Minefield.prototype.clear_chord_preview = function () {
      var cells = this._chord_preview_cells || [];
      this._chord_preview_cells = [];
      for (var i = 0; i < cells.length; i++) {
        var x = cells[i][0], y = cells[i][1], cls = this.get_class(x, y);
        if (cls === "pressed") this.set_class(x, y, null);
        else if (cls === "flag-0 flag0pressed") this.set_class(x, y, "flag-0");
      }
    };

    // ★ [수정] Chording 실행 (로직은 그대로두되, 안 열린 칸 방어 코드 확인)
    Minefield.prototype.execute_chord = function (x, y) {
      this.clear_chord_preview(); // 프리뷰 해제 (눌린 모양 복구)
      if (this.deferWhileGenerating(function () { this.execute_chord(x, y); })) return;
      if (this.game_status === 1) {
        if (this._startInWorkers(x, y, function () { this.start(x, y); this.on_game_status_changed(); })) return;
        // 맵 생성 (status가 0으로 변경됨)
        this.start(x, y);
        // 상태 변경 알림 (타이머 시작)
        this.on_game_status_changed();
        // 맵만 생성하고 타이머만 올린 뒤 실제 칸은 열지 않고 종료
        return;
      }

      // 1. 중심이 열린 칸이어야만 기능 동작 (안 열린 칸에서 떼면 여기서 리턴되어 아무 일도 없음)
      if (!this.is_opened(x, y)) return;

      // 2. 주변 깃발 개수 계산 (검은:+1, 흰:-1)
      var flagSum = 0;
      var anyFlag = false;
      var adj = this.near_positions(x, y);

      for (var i = 0; i < adj.length; i++) {
        var nx = adj[i][0], ny = adj[i][1];
        var f = this.flags[nx][ny] || 0;
        if (f !== 0) {
          anyFlag = true;
          flagSum += f;
        }
      }

      // 3. 중심 숫자(near_mines)와 비교
      var centerVal = this.near_mines[x][y];
      var target = (centerVal === 1000) ? 0 : centerVal;

      var match = (flagSum === target);
      if (centerVal === 1000 && !anyFlag) match = false;

      if (match) {
        // 주변 모두 열기
        for (var i = 0; i < adj.length; i++) {
          var nx = adj[i][0], ny = adj[i][1];
          if ((this.flags[nx][ny] || 0) !== 0) continue;
          if (!this.is_opened(nx, ny)) {
            if (this.expand(nx, ny) < 0) {
              this.gameover(nx, ny);
              break;
            }
          }
        }
        if (this.remaining === 0) this.gameclear();
      }
    };

    // ★ [교체] 이벤트 핸들러 로직 전면 재작성
// ★ [교체] 이벤트 핸들러 로직 전면 재작성
Minefield.prototype._attachDelegatedEvents = function () {
  if (!this.table) return;
  var tbl = this.table;
  var self = this;

  if (this._delegated) this._detachDelegatedEvents();

  function getXYFrom(td) {
    var tile = td.closest('table');              // 판의 조각 하나 (BoardView)
    return [tile.boardX + td.cellIndex, tile.boardY + td.parentNode.rowIndex];
  }

  // ===== [NEW] 버튼 상태를 "물리/가상"으로 분리 =====
  var leftDown = false;        // 물리 좌버튼
  var rightDown = false;       // 물리 우버튼
  var midDown = false;         // 물리 중버튼
  var shiftMidDown = false;    // ★ Shift+좌클릭(눌림 순간 shiftKey=true) 을 "가상 중버튼"으로 취급

  function midAnyDown() { return midDown || shiftMidDown; }
  function stateBits() {
    return (leftDown ? 1 : 0) | (rightDown ? 2 : 0) | (midAnyDown() ? 4 : 0);
  }
  var isChording = false;
// ★ [NEW] 이번 제스처에서 chording이 한번이라도 실행되었는지
  //    실행되면, 우클릭 제외(좌/중) 버튼이 모두 올라갈 때까지 좌클릭 일반클릭을 무시
  var chordConsumed = false;
  // ★ [추가됨] 우클릭 딜레이 처리를 위한 타이머 변수
  var rightClickTimer = null;

  // 우클릭은 칸을 누르지 않는다. 그런데 Chrome 은 어느 버튼으로 눌러도 :active 를 거니, 그 칸에 표시해 mine.css 가 뗀 모양을 그리게 한다
  var rightTd = null;
  function markRight(td) {
    if (rightTd) rightTd.removeAttribute('data-right');
    rightTd = td;
    if (td) td.setAttribute('data-right', '');
  }

  // --- 터치 관련 상태 ---
  var touchTimer = null;
  var lastTapTime = 0;
  var lastTapPos = null;
  var touchStartPos = null;
  var isLongPress = false;

  // ★ 이동 취소용 상태
  var touchStartClient = null;
  var touchMovedTooFar = false;
  var MOVE_CANCEL_DIST = 10; // px 이상 움직이면 클릭/깃발 취소

  // --- 마우스 이벤트 핸들러 ---

  var onMouseDown = function (e) {
    if (e.button === 1) {
      e.preventDefault();
    }

    var td = e.target.closest('td');
    if (!td || !tbl.contains(td)) return;
    var pos = getXYFrom(td);
    var x = pos[0], y = pos[1];
    if (Number.isNaN(x)) return;

    // 판 밖에서 뗀 버튼은 mouseup 이 판에 오지 않는다. 이 버튼 말고 지금 실제로 눌려 있는 것만 남긴다
    var held = e.buttons & ~[1, 4, 2][e.button];
    if (!(held & 1)) leftDown = shiftMidDown = false;
    if (!(held & 2)) rightDown = false;
    if (!(held & 4)) midDown = false;
    if (!leftDown && !midAnyDown()) chordConsumed = false;

    markRight(e.button === 2 && !leftDown && !midAnyDown() ? td : null);

    // 버튼 상태 업데이트
    // ★ Shift+좌클릭을 "중클릭처럼" 처리하는 것은
    //   "좌 버튼 다운 순간에 shiftKey가 true" AND "다른 버튼이 이미 눌려있지 않을 때"만.
    //   (규칙 1,4 반영: 좌->shift는 무시, shift+우/중도 무시)
    if (e.button === 0) {
      // 우클릭 딜레이 취소(기존 로직 유지: 동시 클릭 의도)
      if (rightClickTimer !== null) {
        clearTimeout(rightClickTimer);
        rightClickTimer = null;
      }

      if (e.shiftKey && !leftDown && !rightDown && !midAnyDown()) {
        // 규칙 2,3: shift->좌클릭은 가상 중클릭
        shiftMidDown = true;
      } else {
        // 규칙 1: 좌클릭 먼저면 shift 무시
        leftDown = true;
      }
    }
    if (e.button === 2) {
    rightDown = true;

      // 좌/중(가상중 포함) 중 하나라도 이미 눌려있으면 깃발 동작 스킵(기존의 "좌 눌림이면 스킵" 확장)
      if (!(leftDown)) {
        // ★ [수정됨] 1. 우클릭 Press 처리 (20ms 딜레이 추가)
        rightClickTimer = setTimeout(function () {
          self.on_rclick(x, y);
          rightClickTimer = null;
        }, 20);
      }  
    }
    if (e.button === 1) midDown = true;


    // ★ [수정됨] 2. 좌클릭 Press 처리 (우클릭 딜레이 취소 로직)
    if (e.button === 0) {
      // 만약 대기 중인 우클릭 타이머가 있다면 취소! (동시 클릭 의도로 간주)
      if (rightClickTimer !== null) {
        clearTimeout(rightClickTimer);
        rightClickTimer = null;
        // 여기서 우클릭 깃발 꽂기는 취소되지만, 
        // mouseState에는 이미 Left(1)와 Right(2)가 모두 들어있으므로
        // 아래 로직에서 자연스럽게 Chording으로 넘어갑니다.
      }
    }

    // 3. Chording 조건 체크
    var bits = stateBits();
    isChording = (bits & 3) === 3 || (bits & 4) !== 0;
    if (isChording) self.preview_chord(x, y);

    self.on_down(x, y, e.button === 2);
  };

  var onMouseUp = function (e) {
    if (e.button === 1) e.preventDefault();

    var td = e.target.closest('td');
    var pos = td ? getXYFrom(td) : [-1, -1];
    var x = pos[0], y = pos[1];
    // ★ 현재 up 이벤트 전에 어떤 버튼이 눌려있었는지 스냅샷
    var wasLeft = leftDown;
    var wasShiftMid = shiftMidDown;
    var wasMid = midDown;
    // 코딩 실행 조건: "좌+우 눌린 상태에서 하나라도 뗌" 또는 "중클릭 뗌"
    if (isChording) {
      if (x !== -1) self.execute_chord(x, y);
      self.clear_chord_preview();
      isChording = false;
      chordConsumed = true;
    }
    else {
      // 일반 클릭 처리 (좌클릭 release)
      if (x !== -1) {
        var isRealLeftRelease = (e.button === 0 && wasLeft && !wasShiftMid);
        if (isRealLeftRelease && !rightDown) {
          if (!chordConsumed) {
            self.on_click(x, y);
          }
        }
      }
    }

    // 상태 비트 해제
    if (e.button === 0) {
      // 좌 버튼 up가 왔을 때:
      // - shiftMidDown이 켜져 있었다면 "가상 중버튼"을 내리는 것으로 처리 (규칙 3)
      if (wasShiftMid) shiftMidDown = false;
      else leftDown = false;
    } else if (e.button === 1) {
      midDown = false;
    } else if (e.button === 2) {
      rightDown = false;
    }
if (chordConsumed && !leftDown && !midAnyDown()) {
      chordConsumed = false;
    }
    self.on_up(x, y);
  };

  var onMouseOut = function (e) {
    self.clear_chord_preview();
  };

  var onContextMenu = function (e) { e.preventDefault(); };

  // --- 터치 이벤트 핸들러 ---

  var onTouchStart = function (e) {
    if (e.touches.length > 1) return;
    var td = e.target.closest('td');
    if (!td) return;
    var pos = getXYFrom(td);
    var x = pos[0], y = pos[1];

    touchStartPos = [x, y];
    isLongPress = false;
    markRight(null);

    // ★ 처음 터치한 화면 좌표 저장 (드래그 감지용)
    var t = e.touches[0];
    touchStartClient = { x: t.clientX, y: t.clientY };
    touchMovedTooFar = false;

    self.on_down(x, y, false);

    touchTimer = setTimeout(function () {
      // ★ 이동이 이미 너무 멀어졌으면 롱프레스도 무시
      if (touchMovedTooFar) return;

      isLongPress = true;
      if (navigator.vibrate) navigator.vibrate(50);
     // self.on_rclick(x, y);
    }, 500);
  };

  // ★ 새로 추가: 이동 중 거리 체크 (드래그 시 클릭/깃발 취소)
  var onTouchMove = function (e) {
    if (!touchStartClient || e.touches.length !== 1) return;

    var t = e.touches[0];
    var dx = t.clientX - touchStartClient.x;
    var dy = t.clientY - touchStartClient.y;
    var dist2 = dx * dx + dy * dy;

    if (!touchMovedTooFar && dist2 > MOVE_CANCEL_DIST * MOVE_CANCEL_DIST) {
      // 임계값 넘어가면 이 제스처는 "스크롤/드래그"로 취급
      touchMovedTooFar = true;

      // 롱프레스 취소
      if (touchTimer) {
        clearTimeout(touchTimer);
        touchTimer = null;
      }
      isLongPress = false;

      // 눌림 상태 해제
      self.on_up();
    }
  };

  var onTouchEnd = function (e) {
    if (touchTimer) {
      clearTimeout(touchTimer);
      touchTimer = null;
    }

    // ★ 이동이 너무 많았으면 이 터치는 게임판에 아무 영향도 주지 않음
    if (touchMovedTooFar) {
      touchStartPos = null;
      touchStartClient = null;
      touchMovedTooFar = false;
      isLongPress = false;
      self.on_up();
      return;
    }

    self.on_up();

    var td = document.elementFromPoint(
      e.changedTouches[0].clientX,
      e.changedTouches[0].clientY
    );
    if (!td) return;
    td = td.closest('td');
    if (!td || !tbl.contains(td)) return;

    var pos = getXYFrom(td);
    var x = pos[0], y = pos[1];

    if (!touchStartPos || touchStartPos[0] !== x || touchStartPos[1] !== y) return;

    if (isLongPress) {
      self.on_rclick(x, y);
      e.preventDefault();
      return;
    }

    var currentTime = new Date().getTime();
    var tapLength = currentTime - lastTapTime;

    if (lastTapPos && lastTapPos[0] === x && lastTapPos[1] === y && tapLength < 300 && tapLength > 0) {
      if (self.is_opened(x, y)) {
        self.execute_chord(x, y);
      } else {
        self.on_click(x, y);
      }
      lastTapTime = 0;
    } else {
      if (!self.is_opened(x, y)) {
        self.on_click(x, y);
      }
      lastTapTime = currentTime;
      lastTapPos = [x, y];
    }

    e.preventDefault();
  };

  tbl.addEventListener('mousedown', onMouseDown);
  tbl.addEventListener('mouseup', onMouseUp);
  tbl.addEventListener('mouseout', onMouseOut);
  tbl.addEventListener('contextmenu', onContextMenu);

  tbl.addEventListener('touchstart', onTouchStart, { passive: false });
  tbl.addEventListener('touchmove', onTouchMove, { passive: false });
  tbl.addEventListener('touchend', onTouchEnd, { passive: false });

  this._delegated = {
    onMouseDown,
    onMouseUp,
    onMouseOut,
    onContextMenu,
    onTouchStart,
    onTouchMove,
    onTouchEnd
  };
};

Minefield.prototype._detachDelegatedEvents = function () {
  if (!this.table || !this._delegated) return;
  var d = this._delegated;
  this.table.removeEventListener('mousedown', d.onMouseDown);
  this.table.removeEventListener('mouseup', d.onMouseUp);
  this.table.removeEventListener('mouseout', d.onMouseOut);
  this.table.removeEventListener('contextmenu', d.onContextMenu);
  this.table.removeEventListener('touchstart', d.onTouchStart);
  this.table.removeEventListener('touchmove', d.onTouchMove);
  this.table.removeEventListener('touchend', d.onTouchEnd);
  this._delegated = null;
};

    // reset_board
    Minefield.prototype.reset_board = function () {
      this.cancel_generation();
      if (this.use_nopick === true) { var engine = getEngine(); if (engine) engine.warm(this._generationConfig(0, 0)); }
      // ▼▼▼ [추가] 리셋 시 이전 자동 풀이 데이터와 매크로 상태를 강제 초기화 ▼▼▼
      this._nopick_trace = null;      // 이전 풀이 경로 삭제
      // 자동 풀기 중이면 페이지의 정지 처리를 거쳐 버튼 글자와 로그도 정리
      if (this._macro_timer && this === window.minefield && typeof window.stop2DAutoSolve === 'function') window.stop2DAutoSolve();
      this._macro_running = false;    // 자동 풀기 매크로 중지
      if (this._macro_timer) { clearInterval(this._macro_timer); this._macro_timer = null; }
      // ▲▲▲▲▲▲
      this.opened_cells = 0;
      this.reloc_used = 0;
      this.opened_safe = 0;
      this.total_safe = 0;
      // 모드1에서도 보너스는 0으로 시작 (열린 칸 수로만 허용량 증가)
      this.bonus_reloc_count = 0;
      // 모드1 전용: 연속 구제 횟수 제한(최대 2)
      this._consecutive_reloc = 0;
      this.bonus_thresholds = this.compute_bonus_thresholds();

      this.num_flags = 0;
      this.num_flags_white = 0;
      this.flags = this.new_table();     // 부호 있는 깃발값(>0 검은, <0 흰)
      this.near_flags = this.new_table();     // 합(부호 포함)
      this._look = new Uint16Array(this.columns * this.rows);   // 칸 모양 번호(0 = 닫힘)
      this._chord_preview_cells = [];

      this._ensureWorkBuffers();

      if (this._view) {
        this._detachDelegatedEvents();
        this._view.destroy();
        this._view = this.table = null;
      }
      this.game_status = -1;             // 새 판이 놓일 때까지는 입력을 받지 않는다

      const gen = ++this._buildGen;
      requestAnimationFrame(function () {
        if (gen !== this._buildGen) return; // 새 reset_board가 호출됨 → 이전 것은 취소
        // 후보 여러 판 생성 후 best 선택
        var bestZero = -1;
        var bestMines = null;
        var bestNearB = null, bestNearW = null;
        var bestNear = null;
        var bestRemaining = 0;

        var retryMap = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 12, 6: 18 };
        if (this.use_nopick === true) retryMap = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1 };
        var retries = retryMap[Math.min(this.max_mines + this.max_mines_white, 6)] || 1;

        for (var attempt = 0; attempt < retries; attempt++) {

          this.init_mines(); // mines/near_mines/_near_black/_near_white/remaining 갱신
          var curZero = this.count_zero_no_neighbor();
          if (curZero > bestZero) {
            bestZero = curZero;
            bestMines = this.mines;            // init_mines 는 부를 때마다 새 표를 만든다
            bestNearB = this._near_black;
            bestNearW = this._near_white;
            bestNear = this.near_mines;
            bestRemaining = this.remaining;
          }
        }

        if (bestMines) {
          this.mines = bestMines;
          this._near_black = bestNearB;
          this._near_white = bestNearW;
          this.near_mines = bestNear;
          this.remaining = bestRemaining;
          this.game_status = 1;
        }

        this._view = new BoardView(this);
        this.table = this._view.element;
        this.window.appendChild(this.table);
        this._view.update();

        this.on_game_status_changed();
        this._attachDelegatedEvents();
      }.bind(this));
    };

    /* ---------- 상태 체크 ---------- */
    Minefield.prototype.is_opened = function (x, y) {
      return LOOK_OPENED[this._look[y * this.columns + x]];
    };

    Minefield.prototype.has_opened_neighbor = function (x, y) {
      var adj = this.near_positions(x, y);
      for (var i = 0; i < adj.length; i++) {
        var nx = adj[i][0], ny = adj[i][1];
        if (this.is_opened(nx, ny)) return true;
      }
      return false;
    };

    /* ---------- 조합/후보 선택(지뢰 재배치) ---------- */
    Minefield.prototype._combinations_pick = function (candidates, m) {
      var res = [];
      function dfs(start, path) {
        if (path.length === m) { res.push(path.slice()); return; }
        for (var i = start; i <= candidates.length - (m - path.length); i++) {
          path.push(candidates[i]);
          dfs(i + 1, path);
          path.pop();
        }
      }
      if (m <= candidates.length && m > 0) dfs(0, []);
      return res;
    };

    // 색상 구분 후보 추출
    // 후보 추출: 성능 튜닝(랜덤 샘플 → 실패 많으면 선형 스캔), 총 10칸 제한
    // - 소스 8방향은 예외/최우선 후보(조건 맞으면 모두 포함)
    // - 그 외는 "열린 칸 인접 아님" + 색 혼합 금지 + CAP 미만
    // - 총 반환 개수: 최대 10개(소스 우선)
    Minefield.prototype._pick_reloc_candidates = function (srcX, srcY, isWhite) {
      var cap = isWhite ? this.max_mines_white : this.max_mines;
      var LIMIT_TOTAL = 10;

      function canAccept(self, cx, cy) {
        var v = self.mines[cx][cy];
        if ((isWhite && v > 0) || (!isWhite && v < 0)) return false; // 색 혼합 금지
        return Math.abs(v) < cap; // CAP 미만
      }
      function isUnopenedOrFlag(self, cx, cy) {
        var cls = self.get_class(cx, cy);
        return (cls === null) || /^flag/.test(cls) || (cls === "flag-0");
      }

      // 소스 8방향(예외/최우선)
      var nearSrc = this.near_positions(srcX, srcY);
      var nearSrcSet = {};
      for (var i = 0; i < nearSrc.length; i++) {
        nearSrcSet[nearSrc[i][0] + "," + nearSrc[i][1]] = true;
      }

      // 1) 소스 8방향에서 조건 충족 전부 수집
      var priority0 = [];
      for (var i0 = 0; i0 < nearSrc.length; i0++) {
        var nx = nearSrc[i0][0], ny = nearSrc[i0][1];
        if (!isUnopenedOrFlag(this, nx, ny)) continue;
        if (!canAccept(this, nx, ny)) continue;
        priority0.push([nx, ny]);
      }

      // 총 한도에서 소스 후보만큼 먼저 차감
      var remainSlots = Math.max(0, LIMIT_TOTAL - priority0.length);
      if (remainSlots === 0) {
        // 10개 꽉 찼으면 소스 8방향만 반환(랜덤 약간 섞기)
        shuffle(priority0);
        return priority0;
      }

      // 2) 그 외 후보는…
      //    - 소스 8방향 제외
      //    - 소스 셀 자체 제외
      //    - 이미 열린 칸 인접(X)
      //    - 위 조건 + 수용 가능
      function isEligibleRest(self, cx, cy) {
        if (cx === srcX && cy === srcY) return false;
        if (nearSrcSet[cx + "," + cy]) return false;
        if (!isUnopenedOrFlag(self, cx, cy)) return false;
        if (!canAccept(self, cx, cy)) return false;
        // 열린 칸에 인접하면 제외
        if (self.has_opened_neighbor(cx, cy)) return false;
        return true;
      }

      // 전체 안 열린 칸 수(소스 제외)를 파악(10개보다 작으면 그 수만큼만 뽑게)
      var unopenedCount = this.columns * this.rows - this.opened_cells - 1;
      // 남은 슬롯 상한을 전체 안 열린 칸 수로도 한 번 더 클램프
      remainSlots = Math.min(remainSlots, Math.max(0, unopenedCount));

      // 랜덤 샘플링으로 시도
      var rest = [];
      var used = {}; // 중복 방지
      var tries = 0;
      var FAIL_LIMIT = Math.max(1000, remainSlots * 200); // 실패 많이 나면 선형 스캔 전환
      while (rest.length < remainSlots && tries < FAIL_LIMIT) {
        var rx = (Math.random() * this.columns) | 0;
        var ry = (Math.random() * this.rows) | 0;
        var key = rx + "," + ry;
        if (used[key]) { tries++; continue; }
        used[key] = 1;

        if (isEligibleRest(this, rx, ry)) {
          rest.push([rx, ry]);
        } else {
          tries++;
        }
      }

      // 랜덤으로 충분히 못 채웠다면, 선형 스캔으로 보충(앞에서부터 차곡차곡)
      if (rest.length < remainSlots) {
        for (var cy = 0; cy < this.rows && rest.length < remainSlots; cy++) {
          for (var cx = 0; cx < this.columns && rest.length < remainSlots; cx++) {
            var k2 = cx + "," + cy;
            if (used[k2]) continue; // 랜덤에서 이미 시도한 좌표면 패스
            if (isEligibleRest(this, cx, cy)) {
              rest.push([cx, cy]);
            }
          }
        }
        // 만약 조건에 맞는 칸이 부족하면, 그냥 있는 만큼만 사용(규칙대로)
      }

      shuffle(priority0);
      shuffle(rest);

      // 총 10칸(또는 그보다 적은 수)으로 합치기
      // 소스 8방향(우선) + 나머지
      var out = priority0.slice(0, LIMIT_TOTAL);
      var need = LIMIT_TOTAL - out.length;
      for (var i2 = 0; i2 < rest.length && need > 0; i2++, need--) {
        out.push(rest[i2]);
      }
      return out;

      // ---- 유틸: 셔플 ----
      function shuffle(a) {
        for (var i = a.length - 1; i > 0; i--) {
          var j = (Math.random() * (i + 1)) | 0;
          var t = a[i]; a[i] = a[j]; a[j] = t;
        }
      }
    };


    /* ---------- 구제 규칙 ---------- */
    Minefield.prototype.get_reloc_allowed = function () {
      // ★ 모드1(무한구제)일 때: 열린 칸 20개마다 1회 허용
      if (this.infinite_reloc === true) {
        var opened = this.opened_cells | 0;
        return Math.floor(opened / 20) * 1;
      }
      else{
        var mm = Math.max(1, (this.max_mines + this.max_mines_white) || 1);
        if (mm == 1) mm = 10000;
        else if (mm == 2) mm = 2000;
        else if (mm == 3) mm = 400;
        else if (mm == 4) mm = 300;
        else if (mm == 5) mm = 225;
        else if (mm == 6) mm = 167;
        else mm = 126;

        var base = Math.floor(this.opened_cells / mm);
        var bonus = this.bonus_reloc_count || 0;
        return base + bonus;
      }
    };

    Minefield.prototype.compute_bonus_thresholds = function () {
      var mm = Math.max(1, (this.max_mines + this.max_mines_white) || 1);
      if (mm <= 2) return [0.997];
      else if (mm <= 4) return [0.99, 0.997];
      else if (mm <= 6) return [0.95, 0.99, 0.999];
      else if (mm <= 8) return [0.93, 0.99, 0.993, 0.999];
      else if (mm <= 10) return [0.9, 0.93, 0.99, 0.993, 0.999];
      else return [0.7, 0.9, 0.93, 0.99, 0.993, 0.999];
    };

    /* ---------- 지뢰 재배치(구제) ---------- */
    Minefield.prototype.try_relocate_from = function (x, y) {
      var mSigned = this.mines[x][y];
      var m = Math.abs(mSigned);
      if (m <= 0) return false;

      var isWhite = (mSigned < 0);
      var cap = isWhite ? this.max_mines_white : this.max_mines;

      var cand = this._pick_reloc_candidates(x, y, isWhite);
      if (cand.length < m) return false;

      var affected = {};
      var self = this;

      function addNeighbors(px, py) {
        var adj = self.near_positions(px, py);
        for (var i = 0; i < adj.length; i++) {
          var nx = adj[i][0], ny = adj[i][1];
          if (self.is_opened(nx, ny)) affected[nx + "," + ny] = [nx, ny];
        }
      }
      addNeighbors(x, y);
      for (var c = 0; c < cand.length; c++) addNeighbors(cand[c][0], cand[c][1]);

      var combos = this._combinations_pick(cand, m);

      for (var ci = 0; ci < combos.length; ci++) {
        var picks = combos[ci];

        var okSlots = true;
        for (var p = 0; p < picks.length; p++) {
          var px = picks[p][0], py = picks[p][1];
          var next = this.mines[px][py] + (isWhite ? -1 : +1);
          if (Math.sign(this.mines[px][py]) !== 0 && Math.sign(next) !== Math.sign(this.mines[px][py])) { okSlots = false; break; }
          if (Math.abs(next) > cap) { okSlots = false; break; }
        }
        if (!okSlots) continue;

        var allSame = true;

        // --- (직전 코드 동일) ---
        var allSame = true;

        // 소스 이웃(합/절댓값에 공통으로 빠질 대상) 표시
        var decNeighbors = {};
        var adjXY = this.near_positions(x, y);
        for (var i2 = 0; i2 < adjXY.length; i2++) {
          decNeighbors[adjXY[i2][0] + "," + adjXY[i2][1]] = true;
        }

        // 타깃별 이웃에 “몇 개” 들어가는지 카운트
        var incCount = {};
        for (var q = 0; q < picks.length; q++) {
          var ax = picks[q][0], ay = picks[q][1];
          var adjA = this.near_positions(ax, ay);
          for (var r = 0; r < adjA.length; r++) {
            var key = adjA[r][0] + "," + adjA[r][1];
            incCount[key] = (incCount[key] || 0) + 1;
          }
        }

        // 유틸: 현재 절댓값 합(near_abs) 계산
        function currentAbsAt(self, cx, cy) {
          var adj = self.near_positions(cx, cy);
          var s = 0;
          for (var u = 0; u < adj.length; u++) {
            var vx = adj[u][0], vy = adj[u][1];
            s += Math.abs(self.mines[vx][vy]);
          }
          return s;
        }

        // 공개된(열린) 영향 칸들 확인
        for (var key in affected) {
          var pos = affected[key];
          var ox = pos[0], oy = pos[1];

          var origSent = this.near_mines[ox][oy];        // 1000 / 0 / ±n
          var origSum = (origSent === 1000 ? 0 : origSent);
          var curAbs = currentAbsAt(this, ox, oy);

          // 합 변화량
          var deltaSum = 0;
          if (decNeighbors[key]) deltaSum -= mSigned; // 소스 제거(부호 포함)
          var incC = incCount[key] || 0;              // 타깃 추가 개수
          deltaSum += isWhite ? -incC : incC;

          // 절댓값 합 변화량(색 불문 동일하게 증가/감소)
          var deltaAbs = 0;
          if (decNeighbors[key]) deltaAbs -= Math.abs(mSigned);
          deltaAbs += incC;

          var finalSum = origSum + deltaSum;
          var finalAbs = curAbs + deltaAbs;

          var ok = true;
          if (origSent === 1000) {
            // 상쇄0은 "보이는 값 0" + "실존 지뢰 존재"
            ok = (finalSum === 0 && finalAbs > 0);
          } else if (origSent === 0) {
            // 진짜0은 인접 지뢰가 아예 없어야 함
            ok = (finalSum === 0 && finalAbs === 0);
          } else {
            // 숫자칸은 숫자 보존(부호/값 동일)
            ok = (finalSum === origSum);
          }

          if (!ok) { allSame = false; break; }
        }
        // --- (이후 기존 코드 흐름 동일) ---

        if (!allSame) continue;

        // 커밋: 옮긴 칸들 둘레의 near 만 고친다
        this.mines[x][y] = 0;
        this.remaining += 1;
        this._adjustNearAroundColors(x, y, isWhite ? 0 : -m, isWhite ? -m : 0);
        for (var s = 0; s < picks.length; s++) {
          var tx = picks[s][0], ty = picks[s][1];
          if (this.mines[tx][ty] === 0) this.remaining -= 1;
          this.mines[tx][ty] += (isWhite ? -1 : +1);
          this._adjustNearAroundColors(tx, ty, isWhite ? 0 : 1, isWhite ? 1 : 0);
        }
        this._nopick_trace = null;   // 지뢰가 옮겨졌으므로 생성 때의 추론 기록은 더 이상 맞지 않는다

        return true;
      }
      return false;
    };

    /* ---------- 지뢰 뿌리기 ---------- */
    // ★ 지뢰 배치: 1) 원본 랜덤(n2/클러스터) → 2) 선형 보충 → 3) 강제 통합/비우기
    // + 마지막에 "최소 1칸 비워두기" 보장
    // avoid: 비워 둘 칸 [x, y] 들. 3D 판은 첫 클릭 때 만들면서 그 둘레를 비워 둔다
    const BLOCKED = -1000;           // 놓는 동안 그 칸들의 값: 어느 색으로도 찬 칸이라 아무것도 놓이지 않는다
    Minefield.prototype.init_mines = function (avoid = []) {
      var x, y;

      // 공용 상태 초기화
      this.mines = this.new_table();
      this.remaining = this.rows * this.columns;
      this._near_black = this.new_table();
      this._near_white = this.new_table();

      const W = this.columns, H = this.rows;
      const capBlack = Math.max(1, this.max_mines | 0);
      const capWhite = Math.max(0, this.max_mines_white | 0);
      const totalBlack = Math.max(0, this.num_mines | 0);
      const totalWhite = Math.max(0, this.num_mines_white | 0);
      for (const [ax, ay] of avoid) this.mines[ax][ay] = BLOCKED;

      // ----- 유틸리티 -----
      const val = (xx, yy) => this.mines[xx][yy];
      const set = (xx, yy, v) => { this.mines[xx][yy] = v; };
      function canAdd(self, xx, yy, signNeg) {
        const v = self.mines[xx][yy];
        if (signNeg) {
          if (v > 0) return false;                 // 혼합 금지
          return Math.abs(v) < capWhite;
        } else {
          if (v < 0) return false;                 // 혼합 금지
          return Math.abs(v) < capBlack;
        }
      }
      function addOne(self, xx, yy, signNeg) {
        const v = self.mines[xx][yy];
        if (v === 0) self.remaining -= 1;          // 새로 지뢰 생기는 칸
        self.mines[xx][yy] = v + (signNeg ? -1 : +1);
      }
      const hasZeroCell = () => {
        for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) if (this.mines[xx][yy] === 0) return true;
        return false;
      };
      const oppSignNeg = (neg) => !neg;
      const signCap = (neg) => neg ? capWhite : capBlack;

      // 1단계에서 무한루프 방지용(“막히기 전까지”만 1단계 유지)
      const randStallLimit = Math.max(2000, Math.floor(W * H * 8));

      // ----- 3단계 포함한 증강 배치 루틴 -----
      const placeColorEnhanced = (TOTAL, CAP, signNeg) => {
        let created = 0;

        // ===== 1) 원본 랜덤 뿌리기 (요청: n2/클러스터링 로직 그대로) =====
        //  - 단, 혼합 금지/용량 체크는 색별 규칙으로 반영
        let n2 = (W * H - avoid.length) * 220 / 480;      // 전체칸수 * 220/480
        let stall = 0;
        while (created < TOTAL && stall < randStallLimit) {
          x = (Math.random() * W) | 0;
          y = (Math.random() * H) | 0;

          const cur = this.mines[x][y];
          // 색 혼합 금지
          if ((signNeg && cur > 0) || (!signNeg && cur < 0)) { stall++; continue; }
          // 용량 체크
          let curAbs = Math.abs(cur);
          if (curAbs >= CAP) { stall++; continue; }

          let n_max = Math.min(CAP - curAbs, TOTAL - created);
          let n;
          if ((TOTAL - created) > n2) { n = n_max; n2 -= 0.5; }   // 비율만큼은 최대치로 채우기
          else { n = Math.floor(Math.random() * n_max) + 1; }

          // 클러스터링 확률(주변에 지뢰 없으면 건너뜀)
          if (n >= 2) {
            var p = (n === 2 ? 0.2 :
              n === 3 ? 0.5 :
                n === 4 ? 0.5 :
                  n === 5 ? 0.5 :
                    n === 6 ? 0.5 : 0);
            if (Math.random() < p) {
              if (!this.has_neighbor_mine(x, y, signNeg)) {
                stall++; continue;
              }
            }
          }

          if (this.mines[x][y] === 0) this.remaining -= 1;
          this.mines[x][y] += (signNeg ? -n : +n);
          created += n;
          stall = 0; // 성공했으니 stall 리셋
        }
        if (created >= TOTAL) return created;

        // ===== 2) 선형 스윕으로 보충 =====
        for (let yy = 0; yy < H && created < TOTAL; yy++) {
          for (let xx = 0; xx < W && created < TOTAL; xx++) {
            while (created < TOTAL && canAdd(this, xx, yy, signNeg)) {
              addOne(this, xx, yy, signNeg);
              created++;
            }
          }
        }
        if (created >= TOTAL) return created;

        // ===== 3) 강제 통합/비우기(상대색 재배치로 빈칸 만든 뒤 내 색 채워 넣기) =====
        let safety = W * H * 4; // 무한루프 방지
        while (created < TOTAL && safety-- > 0) {
          // 3-a) 비울 상대색 칸(작은 수량부터) 찾기
          let freedX = -1, freedY = -1, freedHad = 0;
          find_source:
          for (let want = 1; want <= signCap(oppSignNeg(signNeg)); want++) {
            for (let yy = 0; yy < H; yy++) {
              for (let xx = 0; xx < W; xx++) {
                const v = val(xx, yy);
                if (signNeg ? v <= 0 : v >= 0) continue; // 상대색만
                if (Math.abs(v) !== want) continue;

                // 이 칸의 상대색 지뢰를 다른 곳(CAP 범위 내)으로 전부 옮길 수 있는지 확인
                let remain = Math.abs(v);
                for (let y2 = 0; y2 < H && remain > 0; y2++) {
                  for (let x2 = 0; x2 < W && remain > 0; x2++) {
                    if (x2 === xx && y2 === yy) continue;
                    const vv = val(x2, y2);
                    const cap = signCap(oppSignNeg(signNeg));
                    if (signNeg ? vv < 0 : vv > 0) {
                      const room = cap - Math.abs(vv);
                      if (room > 0) remain -= Math.min(room, remain);
                    } else if (vv === 0) {
                      // 빈칸도 상대색으로 채워 수용 가능
                      remain -= Math.min(cap, remain);
                    }
                  }
                }
                if (remain <= 0) { freedX = xx; freedY = yy; freedHad = Math.abs(v); break find_source; }
              }
            }
          }
          if (freedX === -1) break; // 더는 불가

          // 3-b) 실제로 상대색을 분산해 freed 칸 비우기
          {
            const oppNeg = oppSignNeg(signNeg);
            let remain = freedHad;

            // 기존 상대색 칸부터 CAP까지 채우기
            for (let yy = 0; yy < H && remain > 0; yy++) {
              for (let xx = 0; xx < W && remain > 0; xx++) {
                if (xx === freedX && yy === freedY) continue;
                const vv = val(xx, yy);
                if (oppNeg ? vv < 0 : vv > 0) {
                  const cap = signCap(oppNeg);
                  const room = cap - Math.abs(vv);
                  if (room > 0) {
                    const mv = Math.min(room, remain);
                    set(xx, yy, vv + (oppNeg ? -mv : +mv));
                    remain -= mv;
                  }
                }
              }
            }
            // 부족하면 빈칸을 상대색으로 신규 채우기
            for (let yy = 0; yy < H && remain > 0; yy++) {
              for (let xx = 0; xx < W && remain > 0; xx++) {
                if (xx === freedX && yy === freedY) continue;
                const vv = val(xx, yy);
                if (vv !== 0) continue;
                const cap = signCap(oppNeg);
                const mv = Math.min(cap, remain);
                set(xx, yy, (oppNeg ? -mv : +mv));
                this.remaining -= 1; // 새로 지뢰 생김
                remain -= mv;
              }
            }

            // 원본 칸 비우기
            if (val(freedX, freedY) !== 0) {
              set(freedX, freedY, 0);
              this.remaining += 1;
            }
          }

          // 3-c) 비워진 칸에 내 색으로 채우기
          while (created < TOTAL && canAdd(this, freedX, freedY, signNeg)) {
            addOne(this, freedX, freedY, signNeg);
            created++;
          }
        }

        return created;
      };

      // 배치 순서: 검은 → 흰 (검은 우선)
      placeColorEnhanced(totalBlack, capBlack, /*signNeg=*/false);
      if (totalWhite > 0 && capWhite > 0) {
        placeColorEnhanced(totalWhite, capWhite, /*signNeg=*/true);
      }
      for (const [ax, ay] of avoid) this.mines[ax][ay] = 0;

      // ===== ★ 최종 보정: "최소 1칸은 비워 두기" 보장 =====
      if (!hasZeroCell()) {
        const tryFreeOneCellBySign = (signNeg) => {
          const cells = [];
          for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
            const v = val(xx, yy);
            if (v === 0) continue;
            if (signNeg ? (v < 0) : (v > 0)) cells.push([xx, yy, Math.abs(v)]);
          }
          cells.sort((a, b) => a[2] - b[2]); // 적은 수부터

          for (let idx = 0; idx < cells.length; idx++) {
            const [sx, sy, need] = cells[idx];
            const cap = signCap(signNeg);
            let remain = need;

            // 수용 가능성 체크
            for (let yy = 0; yy < H && remain > 0; yy++) {
              for (let xx = 0; xx < W && remain > 0; xx++) {
                if (xx === sx && yy === sy) continue;
                const vv = val(xx, yy);
                if (signNeg) {
                  if (vv > 0) continue;
                  const room = cap - Math.abs(vv);
                  if (room > 0) remain -= Math.min(room, remain);
                } else {
                  if (vv < 0) continue;
                  const room = cap - Math.abs(vv);
                  if (room > 0) remain -= Math.min(room, remain);
                }
              }
            }
            if (remain > 0) continue;

            // 실제 분산
            let left = need;
            for (let yy = 0; yy < H && left > 0; yy++) {
              for (let xx = 0; xx < W && left > 0; xx++) {
                if (xx === sx && yy === sy) continue;
                const vv = val(xx, yy);
                const room = cap - Math.abs(vv);
                if (room > 0 && (signNeg ? vv <= 0 : vv >= 0)) {
                  const mv = Math.min(room, left);
                  set(xx, yy, vv + (signNeg ? -mv : +mv));
                  if (vv === 0 && mv > 0) this.remaining -= 1;
                  left -= mv;
                }
              }
            }
            // 원본 비우기
            if (val(sx, sy) !== 0) {
              set(sx, sy, 0);
              this.remaining += 1;
            }
            return true;
          }
          return false;
        };

        if (!tryFreeOneCellBySign(false)) { // 검은
          if (!tryFreeOneCellBySign(true)) { // 흰
            // (매우 드묾) 상대색을 재배치해 빈칸을 만든다 — 생략 안전가드
            for (let sign of [true, false]) {
              let done = false;
              const cap = signCap(sign);
              outer:
              for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
                const v = val(xx, yy);
                if (v === 0) { done = true; break outer; }
                if (sign ? v < 0 : v > 0) {
                  let remain = Math.abs(v);
                  for (let y2 = 0; y2 < H && remain > 0; y2++)
                    for (let x2 = 0; x2 < W && remain > 0; x2++) {
                      if (x2 === xx && y2 === yy) continue;
                      const vv = val(x2, y2);
                      if (sign ? (vv > 0) : (vv < 0)) continue;
                      const room = cap - Math.abs(vv);
                      if (room > 0) remain -= Math.min(room, remain);
                    }
                  if (remain === 0) {
                    let left = Math.abs(v);
                    for (let y2 = 0; y2 < H && left > 0; y2++)
                      for (let x2 = 0; x2 < W && left > 0; x2++) {
                        if (x2 === xx && y2 === yy) continue;
                        const vv = val(x2, y2);
                        if (sign ? (vv > 0) : (vv < 0)) continue;
                        const room = cap - Math.abs(vv);
                        if (room > 0) {
                          const mv = Math.min(room, left);
                          set(x2, y2, vv + (sign ? -mv : +mv));
                          if (vv === 0 && mv > 0) this.remaining -= 1;
                          left -= mv;
                        }
                      }
                    set(xx, yy, 0);
                    this.remaining += 1;
                    done = true;
                    break outer;
                  }
                }
              }
              if (done) break;
            }
          }
        }
      }

      // --- parts(근방 수) 재계산 ---
      this._refresh_parts_from_mines();

      // total_safe
      this.total_safe = 0;
      for (var i = 0; i < this.columns; i++) {
        for (var j = 0; j < this.rows; j++) {
          if (this.mines[i][j] === 0) this.total_safe++;
        }
      }

      this.game_status = 1;
      return this.game_status;
    };
    // ★ 붙여넣기용: "no-pick(찍기 없음) 보드" 생성기 (빠른판)
    // 조건:
    //  - 무작위 보드는 기존 this.init_mines()를 그대로 사용해 생성
    //  - 첫 클릭 (firstX, firstY) 및 주변 8칸은 반드시 지뢰 0(=진짜 0, 상쇄0 금지)
    //  - 보드가 '추론만으로' 풀리는지 빠른 검증(경량 규칙 + 존재성 DFS)
    //  - fallback(폴백) 금지: solvable한 보드를 찾을 때까지 '무한히' 시도
    //  - solvable 보드가 나오면, 추론 근거 트리를 console에 로그로 출력
    //  - 음수지뢰 존재하면 일부규칙(delta) 사용불가(1인 칸이 2검은지뢰+1하얀지뢰 가능)
    // ★ 붙여넣기용: "no-pick(찍기 없음) 보드" 생성기 (빠른판)
    /* =========================
     * [NEW] 서명 있는 정수 도메인 전파 (GAC via bitset DP)
     *  - vars: [ [x,y], ... ]
     *  - cons: [ { vars:[idx...], target:int, isAbs:bool }, ... ]
     *  - capB, capW: 각 색 최대치
     * 반환: { progressed, decided: [{x,y,type:"open"|"fix", val:0|k}] }
     * ========================= */
    Minefield.prototype._enforceGACSigned = function (vars, cons, capB, capW) {
      if (!vars.length || !cons.length) return { progressed: false, decided: [] };

      const n = vars.length;
      const OFF = capW;                  // 음수 오프셋
      const MINV = -capW, MAXV = capB;   // 값 범위
      const RANGE = MAXV - MINV + 1;     // 도메인 길이

      // 도메인: 각 변수의 값 가능여부를 불리언 배열로
      const dom = Array.from({ length: n }, () => new Uint8Array(RANGE).fill(1));

      // 초기 도메인(이미 확정된 게 있으면 반영)
      // - 이 블록은 안전: 없으면 그대로 둡니다.
      // - 필요 시 외부 fixedKnown/fixedVal를 참고하려면 훅 연결
      //   (여기서는 solve 루프가 setFixed로 반영하므로, dom은 full로 시작)
      let changed = false;

      // 비트셋 DP 유틸
      function dpAchievableSum(varIds, excludeIdx) {
        // 결과: { any: Uint8Array, allZero: Uint8Array }
        // any[s+SHIFT] = 나머지 합 s 가능(어떤 값이든)
        // allZero[...] = 나머지 변수 전부 0만 써서 합 s 가능 (즉 s==0인 원소만 true일 수 있음)
        const SHIFT = OFF * (varIds.length - (excludeIdx >= 0 ? 1 : 0));
        const width = (capB * (varIds.length - (excludeIdx >= 0 ? 1 : 0))) + (capW * (varIds.length - (excludeIdx >= 0 ? 1 : 0))) + 1;
        const any = new Uint8Array(width);
        const zro = new Uint8Array(width);
        any[OFF * (varIds.length - (excludeIdx >= 0 ? 1 : 0))] = 1; // 합 0
        zro[OFF * (varIds.length - (excludeIdx >= 0 ? 1 : 0))] = 1; // 모두 0일 때 합 0

        function convolveAdd(dst, src, valMask) {
          // 값 마스크를 한 번에 밀어넣기 (작은 도메인 범위이므로 단순 이중루프가 충분히 빠름)
          const W = dst.length;
          const tmp = new Uint8Array(W);
          for (let v = MINV; v <= MAXV; v++) {
            if (!valMask[v - MINV]) continue;
            const sh = v;
            for (let i = 0; i < W; i++) {
              const j = i + sh;
              if (j >= 0 && j < W && src[i]) tmp[j] = 1;
            }
          }
          for (let i = 0; i < W; i++) dst[i] = tmp[i];
        }

        let idxPos = 0;
        for (let k = 0; k < varIds.length; k++) {
          if (k === excludeIdx) continue;
          const id = varIds[k];
          // any
          const any2 = new Uint8Array(any.length);
          convolveAdd(any2, any, dom[id]);
          any.set(any2);

          // allZero(=모두 0만 허용) 업데이트: 해당 변수가 0을 허용할 때만 유지
          const allowsZero = !!dom[id][-MINV]; // v==0 → index -MINV
          if (!allowsZero) {
            zro.fill(0);
          } else {
            // 0 더하기는 그대로 유지(합 이동 없음)
            // zro 그대로
          }
          idxPos++;
        }
        return { any, allZero: zro };
      }

      // 제약마다 prefix/suffix로 others 합을 빠르게 계산
      function pruneByConstraint(c) {
        const ids = c.vars, m = ids.length;
        if (!m || m > 8) return false;            // 3D 는 26칸까지: 많으면 알 수 있는 것이 없다
        let localChanged = false;

        // prefix/suffix DP: Z = 전부 0으로 만들 수 있는 합, NZ = 0 아닌 값이 하나 이상 있는 조합으로 만들 수 있는 합
        const baseLen = capB * m + capW * m + 1;
        const baseShift = capW * m;               // index = 합 + baseShift
        const step = (z, nz, mask) => {           // 변수 하나를 더한다
          const dz = new Uint8Array(baseLen), dnz = new Uint8Array(baseLen);
          for (let v = MINV; v <= MAXV; v++) {
            if (!mask[v - MINV]) continue;
            for (let s = 0; s < baseLen; s++) {
              const t = s + v; if (t < 0 || t >= baseLen) continue;
              if (nz[s] || (v !== 0 && z[s])) dnz[t] = 1;
              if (v === 0 && z[s]) dz[t] = 1;
            }
          }
          return [dz, dnz];
        };
        const empty = () => { const z = new Uint8Array(baseLen); z[baseShift] = 1; return [z, new Uint8Array(baseLen)]; };
        const pref = new Array(m + 1), suf = new Array(m + 1);
        pref[0] = empty();
        for (let i = 0; i < m; i++) pref[i + 1] = step(pref[i][0], pref[i][1], dom[ids[i]]);
        suf[m] = empty();
        for (let i = m - 1; i >= 0; i--) suf[i] = step(suf[i + 1][0], suf[i + 1][1], dom[ids[i]]);

        // 각 변수별로 “나머지 합의 가능집합”을 얻고, 값별로 생존성 체크
        const T = c.target | 0;
        for (let i = 0; i < m; i++) {
          const id = ids[i];
          const cur = dom[id];
          if (!cur) continue;

          // others = prefix(i) 의 합 + suffix(i+1) 의 합
          const [pz, pnz] = pref[i], [sz, snz] = suf[i + 1];
          // sum 이 두 쪽 합으로 만들어지는가 (needNonZero: 어느 한쪽에 0 아닌 값이 있어야 함)
          const sumsTo = (pos, needNonZero) => {
            for (let s1 = 0; s1 < baseLen; s1++) {
              const s2 = pos + baseShift - s1;
              if (s2 < 0 || s2 >= baseLen || !(pz[s1] || pnz[s1]) || !(sz[s2] || snz[s2])) continue;
              if (!needNonZero || pnz[s1] || snz[s2]) return true;
            }
            return false;
          };

          // 값별 생존성 확인. isAbs(상쇄 0) 칸은 v==0 이면 나머지에 0 아닌 값이 있어야 한다
          for (let v = MINV; v <= MAXV; v++) {
            const idx = v - MINV;
            if (!cur[idx]) continue; // 이미 배제됨
            const pos = T - v + baseShift;
            const ok = pos >= 0 && pos < baseLen && sumsTo(pos, c.isAbs && v === 0);
            if (!ok) { cur[idx] = 0; localChanged = true; }
          }

          // 도메인이 전부 날아가면 이 제약에서 fail → 상위 루프에서 처리
          let anyLeft = false; for (let t = 0; t < RANGE; t++) if (cur[t]) { anyLeft = true; break; }
          if (!anyLeft) return { fail: true };
        }

        return localChanged;
      }

      // 고정점까지 반복
      for (let iter = 0; iter < 12; iter++) {
        let any = false;
        for (let ci = 0; ci < cons.length; ci++) {
          const r = pruneByConstraint(cons[ci]);
          if (r && r.fail) return { progressed: false, decided: [], fail: true };
          if (r) any = any || r;
        }
        if (!any) break;
        changed = changed || any;
      }

      // 결론 적용
      const decided = [];
      for (let id = 0; id < n; id++) {
        let cnt = 0, last = -9999;
        for (let i = 0; i < RANGE; i++) if (dom[id][i]) { cnt++; last = i; }
        if (cnt === 0) return { progressed: false, decided: [], fail: true };
        if (cnt === 1) {
          const v = (last + MINV) | 0;
          const [x, y] = vars[id];
          if (v === 0) {
            decided.push({ x, y, type: "open", val: 0 });
          } else {
            decided.push({ x, y, type: "fix", val: v });
          }
        }
      }

      return { progressed: changed || decided.length > 0, decided };
    };

    Minefield.prototype._refresh_parts_from_mines = function () {
      this._near_black = this.new_table();
      this._near_white = this.new_table();
      const W = this.columns, H = this.rows;

      for (let x = 0; x < W; x++) {
        for (let y = 0; y < H; y++) {
          const v = this.mines[x][y];
          if (v === 0) continue;
          const part = v > 0 ? this._near_black : this._near_white, n = Math.abs(v);
          eachNear(this, x, y, (nx, ny) => { part[nx][ny] += n; });
        }
      }
      this._rebuild_near_from_parts();
    };
    Minefield.prototype._dumpNopickTrace = function (Trace) {
        const BATCH_SIZE = 30; // 30줄씩 묶어 출력
        const total = Trace.length;
        if (total === 0) return;

        console.groupCollapsed(`[Minesweeper] 추론 근거 트리 (${total} entries)`);

        let buffer = [];
        const flush = () => {
          if (buffer.length > 0) {
            console.log(buffer.join(" | ")); // 한 줄로 묶어 출력
            buffer.length = 0;
          }
        };

        for (let i = 0; i < total; i++) {
          const t = Trace[i];
          let msg = "";
          switch (t.kind) {
            case "open":
              msg = `OPEN(${t.x},${t.y})-${t.reason}`; break;
            case "markMine":
              msg = `FLAG(${t.x},${t.y})-${t.reason}`; break;
            case "done":
              msg = `DONE opens=${t.opens}`; break;
            default:
              msg = JSON.stringify(t);
          }
          buffer.push(msg);
          if (buffer.length >= BATCH_SIZE) flush();
        }
        flush(); // 남은 것 출력
        console.groupEnd();
    };

    /* 완성된 no-pick 보드를 인스턴스에 반영 (JS 생성기와 WASM/워커 엔진이 함께 사용) */
    Minefield.prototype._applyNopickBoard = function (board) {
      const W = this.columns | 0, H = this.rows | 0;
      this.mines = this.new_table();
      this.remaining = 0;
      for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (!(this.mines[x][y] = board.mines[y * W + x])) this.remaining++;
      this._refresh_parts_from_mines();
      this.total_safe = this.remaining;
      this.game_status = 1;
      const trace = decodeTrace(board.trace, W);       // 빈칸은 모두 들어 있다
      trace.push({ kind: "done", opens: this.remaining });
      if (trace.length <= 10000 && !this.layer) try { this._dumpNopickTrace(trace); } catch (e) { }
      this._nopick_trace = trace;                      // 힌트와 자동풀기가 그대로 재생한다
    };

    /* 첫 클릭의 둘레(3x3, 3D 는 3x3x3)를 뺀 칸의 share 만큼에 지뢰가 다 들어가는지. 검은 지뢰와 흰 지뢰는 같은 칸을 못 쓴다 */
    Minefield.prototype._mines_fit = function (x, y, share) {
      const cells = (total, cap) => total <= 0 ? 0 : cap <= 0 ? Infinity : Math.ceil(total / cap);
      return cells(this.num_mines | 0, Math.max(1, this.max_mines | 0)) + cells(this.num_mines_white | 0, this.max_mines_white | 0)
        <= (this.columns * this.rows - this.near_positions(x, y).length - 1) * share;
    };
    /* 찍기 없는 판을 만들 수 없는 설정인지 */
    Minefield.prototype._nopickInfeasible = function (firstX, firstY) {
      return !this._mines_fit(firstX, firstY, this.layer ? 0.5 : 0.7);
    };

    /* 판 크기·지뢰 설정에 묶인 생성기를 만든다. 반환값(firstX, firstY) 는 시도 하나를 하는 제너레이터: 조금씩 하고 yield 하며, 끝나면
     * { mines, trace, quality } 를(실패면 null) return 한다. 칸 번호는 y*W+x, trace 는 decodeTrace 참고. */
    Minefield.prototype._nopickGenerator = function () {
      const W = this.columns | 0, H = this.rows | 0, N = W * H, is3D = !!this.layer, NB = is3D ? 26 : 8;   // NB: 이웃은 많아야
      const capB = Math.max(1, this.max_mines | 0);        // 칸당 검은 지뢰 최대
      const capW = this.num_mines_white > 0 ? Math.max(0, this.max_mines_white | 0) : 0;   // 칸당 흰 지뢰 최대
      const lo = 0 - capW, hasWhite = capW > 0, classicMode = !hasWhite && capB === 1;
      const mines = new Int32Array(N), forbid = new Uint8Array(N);                // forbid: 첫 클릭 3x3
      const adj = new Int32Array(N * NB), adjN = new Uint8Array(N);                // 이웃 칸 번호
      for (let k = 0; k < N; k++) eachNear(this, k % W, (k / W) | 0, (x, y) => { adj[k * NB + adjN[k]++] = y * W + x; });

      // ===== 풀이 =====
      // 둘레가 바뀐 숫자만 대기열에 넣고 본다: 숫자 하나 -> 숫자 두 개 -> 이어진 구역 전체. 앞 대기열이 비어야 다음으로 가므로
      // 칸당 드는 시간이 판 크기와 무관하다.
      const CLOSED = 0, OPEN = 1, KNOWN = 2;                                      // KNOWN: 값이 증명된 지뢰칸
      const ONE = 0, PAIR = 1, COMPONENT = 2, STUCK = 3, EXAMINED = 16, COLLECTED = 32;   // 대기열(STUCK: 듣는 규칙이 없음), 그 옆의 표시
      const R_SEED = 1, R_FLOOD = 2, R_RULEA = 3, R_U1ZERO = 4, R_SUB0 = 5, R_BOUNDS0 = 6, R_GBOUNDS0 = 7, R_GAC0 = 8, R_EXIST0 = 9,
        S_NEQU = 10, S_CAP = 11, S_U1 = 12, S_SUBCAP = 13, S_SUBONE = 14, S_BOUNDS = 15, S_GBOUNDS = 16, S_GAC = 17, S_EXIST = 18,
        R_LINEAR0 = 19, S_LINEAR = 20;                                            // TRACE_REASONS
      const state = new Uint8Array(N), unk = new Uint8Array(N), around = new Uint8Array(N);   // 칸 상태, 이웃의 닫힌 칸 수, 이웃의 지뢰칸 수
      const need = new Int32Array(N);                                             // 이웃의 닫힌 칸들 값의 합
      const trace = new Int32Array(N * 2);                                        // 증명된 칸마다 [칸, 이유 + 256*값], 증명된 순서
      const Q = [0, 1, 2, 3].map(() => ({ a: new Int32Array(N), head: 0, n: 0 }));
      const inQ = new Uint8Array(N), localId = new Int32Array(N);
      let first = 0, trLen = 0, left = 0, clean = true, wrong = false, moves = 0;   // left: 아직 닫힌 빈칸, clean: 이번 풀이에서 지뢰를 안 옮김

      const push = (q, k) => {
        if (inQ[k] >> q & 1) return;
        inQ[k] |= 1 << q;
        const c = Q[q], at = c.head + c.n++;
        c.a[at < N ? at : at - N] = k;
      };
      const pop = q => {
        const c = Q[q], k = c.a[c.head];
        if (++c.head === N) c.head = 0;
        c.n--; inQ[k] &= ~(1 << q);
        return k;
      };
      const changed = k => { if (state[k] === OPEN && unk[k]) { inQ[k] &= ~EXAMINED; push(ONE, k); } };
      const decide = (k, v, reason) => {                    // 닫힌 칸 k 의 값이 v 로 증명됨
        if (v !== mines[k]) wrong = true;                   // 있을 수 없는 일: 이 판은 버린다
        state[k] = v ? KNOWN : OPEN;
        if (!v) left--;
        if (clean) { trace[trLen++] = k; trace[trLen++] = reason + v * 256; }
        for (let j = k * NB, e = j + adjN[k]; j < e; j++) { const a = adj[j]; unk[a]--; need[a] -= v; changed(a); }
        changed(k);
      };
      const ruleOne = k => {
        const U = unk[k], T = need[k];
        let v, r;
        if (!U) return;
        if (!around[k]) { v = 0; r = R_FLOOD; }             // 빈칸: 게임이 이웃을 저절로 연다
        else if (T === U * lo) { v = lo; r = v ? S_CAP : R_RULEA; }
        else if (T === U * capB) { v = capB; r = classicMode ? S_NEQU : S_CAP; }
        else if (U === 1) { v = T; r = v ? S_U1 : R_U1ZERO; }
        else return push(is3D ? COMPONENT : PAIR, k);
        for (let j = k * NB, e = j + adjN[k]; j < e; j++) if (state[adj[j]] === CLOSED) decide(adj[j], v, r);
      };
      // 숫자 A, B: B 가 A 의 닫힌 이웃을 모두 가지고 n 칸을 더 가지면, 두 숫자의 차이가 그 n 칸의 합이다
      const rulePair = k => {
        const x = k % W, y = (k / W) | 0;
        if (!unk[k]) return;
        if (unk[k] <= 5) for (let bx = Math.max(0, x - 2); bx <= Math.min(W - 1, x + 2); bx++) for (let by = Math.max(0, y - 2); by <= Math.min(H - 1, y + 2); by++) {
          const b = by * W + bx;
          if (state[b] !== OPEN || !unk[b] || unk[b] > 5 || unk[b] === unk[k]) continue;
          const more = unk[b] > unk[k], A = more ? k : b, B = more ? b : k, n = unk[B] - unk[A], T = need[B] - need[A];
          if (n > 1 && T !== n * lo && T !== n * capB) continue;
          const S = [], ax = A % W, ay = (A / W) | 0;
          for (let j = B * NB, e = j + adjN[B]; j < e; j++) {
            const a = adj[j];
            if (state[a] === CLOSED && (Math.abs(a % W - ax) > 1 || Math.abs(((a / W) | 0) - ay) > 1)) S.push(a);
          }
          if (S.length !== n) continue;                     // A 의 닫힌 이웃 중 B 의 이웃이 아닌 칸이 있다
          const v = T === n * lo ? lo : T === n * capB ? capB : T, r = !v ? R_SUB0 : n === 1 ? S_SUBONE : S_SUBCAP;
          for (const a of S) decide(a, v, r);
          return push(PAIR, k);                             // 이 결과를 다 반영한 뒤 더 있는지 본다
        }
        push(COMPONENT, k);
      };
      // 숫자 k 와 닫힌 칸으로 이어진 숫자들(가까운 것부터). 칸이 limit 개를 넘으면 그만둔다(all: false)
      const collect = (k, limit) => {
        const numbers = [k], cells = [], cons = [];
        inQ[k] |= COLLECTED;
        while (cons.length < numbers.length && cells.length <= limit) {
          const c = numbers[cons.length], vars = [];
          let mine = false;
          for (let j = c * NB, e = j + adjN[c]; j < e; j++) {
            const a = adj[j];
            if (state[a] === KNOWN) mine = true;
            if (state[a] !== CLOSED) continue;
            if (!localId[a]) {
              localId[a] = cells.push(a);
              for (let q = a * NB, f = q + adjN[a]; q < f; q++) { const b = adj[q]; if (state[b] === OPEN && !(inQ[b] & COLLECTED)) { inQ[b] |= COLLECTED; numbers.push(b); } }
            }
            vars.push(localId[a] - 1);
          }
          cons.push({ vars, target: need[c], isAbs: hasWhite && !need[c] && !mine });   // isAbs: 상쇄된 0 이라 지뢰가 하나 이상 있다
        }
        for (const c of numbers) inQ[c] &= ~COLLECTED;
        for (const a of cells) localId[a] = 0;
        return { numbers, cells, cons, all: cons.length === numbers.length };
      };
      // 한 구역의 배치를 깊이 우선으로 훑어 변수마다 [최소, 최대] 를 준다. 쓸모 있는 것은 값이 하나뿐인 변수라서 나머지는 전체 범위로 둔다.
      // 결과는 제약만으로 정해지고 지뢰를 옮기는 동안 같은 구역이 되풀이되므로 기억해 둔다.
      const memo = new Map(), NODES = 60000;                // 적게 찾으면 아주 어려운 자리를 못 풀어서 판에서 없애 버린다
      function summarizeComponentBounds(n, cons) {
        const key = JSON.stringify(cons), known = memo.get(key);
        if (known) return known;
        const of = Array.from({ length: n }, () => []);
        cons.forEach((c, i) => { for (const v of c.vars) of[v].push(i); });
        const order = [...of.keys()].sort((a, b) => of[b].length - of[a].length);
        const sum = new Int32Array(cons.length), absSum = new Int32Array(cons.length), rest = cons.map(c => c.vars.length);
        const val = new Int32Array(n), mn = new Int32Array(n).fill(1 << 30), mx = new Int32Array(n).fill(-(1 << 30));
        let node = 0, stopped = false, found = false, nOpen = 0;
        const dfs = p => {
          if (++node > NODES) { stopped = true; return; }
          if (p === n) {
            found = true;
            for (let v = 0; v < n; v++) {
              const x = val[v], was = mn[v] < mx[v];
              if (x < mn[v]) mn[v] = x;
              if (x > mx[v]) mx[v] = x;
              if (!was && mn[v] < mx[v]) nOpen++;
            }
            if (nOpen === n) stopped = true;                // 확정될 수 있는 변수가 없다
            return;
          }
          const vid = order[p], list = of[vid];
          let from = lo, to = capB, nonzero = false;     // 이 변수의 모든 제약이 아직 허용하는 값만
          for (const c of list) {
            const T = cons[c].target - sum[c], others = rest[c] - 1;
            from = Math.max(from, T - capB * others); to = Math.min(to, T - lo * others);
            if (!others && cons[c].isAbs && !absSum[c]) nonzero = true;
          }
          for (let x = from; x <= to; x++) {
            if (nonzero && x === 0) continue;
            val[vid] = x;
            for (const c of list) { sum[c] += x; absSum[c] += Math.abs(x); rest[c]--; }
            dfs(p + 1);
            for (const c of list) { sum[c] -= x; absSum[c] -= Math.abs(x); rest[c]++; }
            if (stopped) return;
          }
        };
        dfs(0);
        const pinned = v => !stopped && found && mn[v] === mx[v];
        const result = order.map((_, v) => pinned(v) ? [mn[v], mx[v]] : [lo, capB]);
        if (memo.size >= 5000) memo.clear();
        memo.set(key, result);
        return result;
      }
      const ruleComponent = k => {
        if (!unk[k] || inQ[k] & EXAMINED) return;
        const { numbers, cells, cons, all } = collect(k, classicMode && !is3D ? 40 : 400), n = cells.length;
        let any = false;
        if (!classicMode) {                                 // 칸당 지뢰가 하나면 이 둘은 ruleOne 이 찾은 것 말고는 못 찾는다
          const { vmin, vmax } = shrinkBounds(n, cons, lo, capB, false);
          for (let i = 0; i < n; i++) if (vmin[i] === vmax[i]) {
            any = true; decide(cells[i], vmin[i], vmin[i] ? (hasWhite ? S_GBOUNDS : S_BOUNDS) : (hasWhite ? R_GBOUNDS0 : R_BOUNDS0));
          }
          if (any) return;
          if (hasWhite && all && n <= 48) {
            const r = this._enforceGACSigned(cells.map(a => [a % W, (a / W) | 0]), cons, capB, capW);
            for (const d of r.decided) { const v = d.type === "open" ? 0 : d.val; decide(d.y * W + d.x, v, v ? S_GAC : R_GAC0); }
            if (r.decided.length) return;
          }
        }
        if (all && n <= (classicMode ? 40 : 20) && cons.length <= 576) {
          summarizeComponentBounds(n, cons).forEach(([from, to], i) => { if (from === to) { any = true; decide(cells[i], from, from ? S_EXIST : R_EXIST0); } });
          if (any) return;
        }
        if (is3D) {
          const pinned = linearPinned(n, cons, lo, capB, false);
          if (pinned) return pinned.forEach((v, i) => { if (v !== null) decide(cells[i], v, v ? S_LINEAR : R_LINEAR0); });
        }
        // 무언가 바뀔 때까지는 더 볼 것이 없다. 3D 에서 다 못 본 구역은 k 에 가까운 숫자들도 거의 같은 것을 보게 되므로 함께 넘긴다
        const seen = all ? cons.length : is3D ? Math.ceil(cons.length / 3) : 1;
        for (const c of numbers.slice(0, seen)) { inQ[c] |= EXAMINED; push(STUCK, c); }
      };

      // ===== 생성 =====
      // 풀다가 막히면 그 자리의 지뢰를 판 아무 데로나 옮기고 이어서 푼다. 옮긴 지뢰가 앞서 푼 곳을 망칠 수 있으므로 첫 클릭부터 다시
      // 풀기를, 한 번도 옮기지 않고 끝까지 풀릴 때까지 되풀이한다. 그 마지막 풀이가 trace 다.
      const below = n => Math.floor(Math.random() * n);
      const startPass = () => {
        state.fill(0); inQ.fill(0); around.fill(0); need.fill(0); unk.set(adjN);
        for (const c of Q) c.head = c.n = 0;
        left = trLen = 0; clean = true;
        for (let k = 0; k < N; k++) {
          const v = mines[k];
          if (!v) left++;
          else for (let j = k * NB, e = j + adjN[k]; j < e; j++) { around[adj[j]]++; need[adj[j]] += v; }
        }
        decide(first, 0, R_SEED);
      };
      const freeCell = () => {                              // 첫 3x3 밖의 아무 빈칸, 못 찾으면 -1
        for (let i = 0; i < 20; i++) { const k = below(N); if (!mines[k] && !forbid[k]) return k; }
        return -1;
      };
      // 지뢰칸 f 를 통째로 옮긴다(이미 열린 칸으로 가기도 한다). 절반 넘게 찬 판은 지뢰가 고르게 퍼져 있으면 풀 수 없으므로,
      // 칸 수의 2배를 옮긴 뒤로는 후보를 점점 늘려 다른 지뢰가 많은 곳으로 보낸다
      const moveMine = f => {
        const v = mines[f];
        let t = freeCell();
        if (t < 0) return;
        for (let i = Math.floor(moves / N) - 1; i > 0; i--) { const k = freeCell(); if (k >= 0 && around[k] > around[t]) t = k; }
        mines[f] = 0; mines[t] = v;
        const near = k => adj.subarray(k * NB, k * NB + adjN[k]);
        for (const a of near(f)) { around[a]--; if (state[f] === KNOWN) unk[a]++; else need[a] -= v; }
        for (const a of near(t)) { around[a]++; if (state[t] === CLOSED) need[a] += v; }
        if (state[t] === OPEN) { state[t] = KNOWN; left++; }                      // 아는 지뢰: 둘레 숫자가 뜻하는 바는 그대로다
        state[f] = CLOSED;
        for (const a of near(f)) changed(a);
        for (const a of near(t)) changed(a);
      };
      // 막힌 숫자 16 개를 아무거나 골라, 이웃을 열지 못하게 막는 지뢰가 가장 적은 것에서 하나를 옮긴다.
      // 막는 지뢰: 닫힌 칸의 지뢰. 흰 지뢰가 있으면 합이 0 이어도 못 여니 둘레의 모든 지뢰
      const repair = () => {
        const stuck = Q[STUCK];
        let best = NB + 1, from = 0;
        clean = false; moves++;
        for (let i = 0; i < 16 && stuck.n;) {
          const at = below(stuck.n), k = stuck.a[at], f = [];
          let empty = false;
          if (state[k] === OPEN) for (let j = k * NB, e = j + adjN[k]; j < e; j++) {
            const a = adj[j];
            if (!mines[a]) empty = empty || state[a] === CLOSED;
            else if (hasWhite || state[a] === CLOSED) f.push(a);
          }
          if (!empty) { inQ[k] &= ~(1 << STUCK); stuck.a[at] = stuck.a[--stuck.n]; continue; }
          if (f.length < best) { best = f.length; from = f[below(best)]; }
          i++;
        }
        if (best <= NB) return moveMine(from);
        // 나머지는 지뢰에 둘러싸여 있다: 거기 닿은 지뢰 하나를, 되도록 열린 칸에도 닿은 것으로
        let list = [];
        best = 0;
        for (let k = 0; k < N; k++) if (mines[k]) {
          let closed = 0, open = 0;
          for (let j = k * NB, e = j + adjN[k]; j < e; j++) { const a = adj[j]; if (state[a] === OPEN) open = 1; else if (!mines[a]) closed = 2; }
          if (!closed || closed + open < best) continue;
          if (closed + open > best) { best = closed + open; list = []; }
          list.push(k);
        }
        moveMine(list[below(list.length)]);
      };

      const attempt = function* (firstX, firstY) {
        const start = this.near_positions(firstX, firstY).concat([[firstX, firstY]]);
        this.init_mines(is3D ? start : []);
        first = firstY * W + firstX; wrong = false; moves = trLen = 0;
        for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) mines[y * W + x] = this.mines[x][y];
        forbid.fill(0); for (const [x, y] of start) forbid[y * W + x] = 1;
        for (let k = 0; k < N; k++) if (forbid[k] && mines[k]) {                  // 첫 3x3 의 지뢰는 밖으로
          const t = freeCell();
          if (t < 0) return null;
          mines[t] = mines[k]; mines[k] = 0;
        }
        startPass();
        for (let work = 0; ; work++) {
          if (work >= 20000) { work = 0; yield; }           // 여기서 끊길 수 있다
          if (Q[ONE].n) ruleOne(pop(ONE));
          else if (Q[PAIR].n) rulePair(pop(PAIR));
          else if (Q[COMPONENT].n) { ruleComponent(pop(COMPONENT)); work += 100; }
          else if (!left) { if (clean) break; startPass(); work += N; }
          else if (moves < N * 12 + 1000) { repair(); work += 100; }
          else return null;
        }
        if (wrong) return null;
        // 품질: 지뢰칸 중 최대 개수를 채운 칸의 비율(낮을수록 좋음)
        const cells = mines.filter(v => v), full = cells.filter(v => v === capB || v === lo);
        return { mines: mines.slice(), trace: trace.slice(0, trLen), quality: cells.length ? full.length / cells.length : 0 };
      };
      return (firstX, firstY) => attempt.call(this, firstX, firstY);
    };

    /* 주의: init_mines, _nopickGenerator, _enforceGACSigned, solveonestep 의 로직은
     * mine-wasm-src/mine_core.cpp 에 그대로 이식되어 있다. 고치면 C++ 도 함께 고치고
     * mine-wasm-src/build.sh 로 다시 빌드한 뒤 node mine-wasm-src/difftest.js . 로 일치를 확인할 것. */
    Minefield.prototype.init_mines_nopick = function (firstX, firstY) {
      // WASM/워커 엔진이 이 첫 클릭용으로 이미 만든 보드가 있으면 그대로 사용
      const pre = this._pregen;
      this._pregen = null;
      if (pre && pre.x === firstX && pre.y === firstY) {
        this._applyNopickBoard(pre.board);
        return 1;
      }
  if (this._nopickInfeasible(firstX, firstY)) {
    console.warn("[nopick] impossible config for 3x3-safe first click. fallback.");

    // ✅ 폴백 1: 찍기없음 모드 규칙(3x3 보장)을 포기하고 일반 보드로 진행
    // (원하면 여기서 '첫칸만 안전' 같은 완화 규칙으로 바꿀 수도 있음)
    this.use_nopick = false;
    this.init_mines();
    this._rebuild_near_from_parts();
    // start/expand가 어차피 첫 클릭 구제를 처리하므로 여기서 return
    return 1;
  }
      const generate = this._nopickGenerator();
      const generateSingleBoard = (x, y) => runToEnd(generate(x, y));

      // ====== 메인: 최적 보드 생성 ======
      const GENERATION_TIME_BUDGET = NOPICK_TIME_BUDGET; // 5초
      const startTime = Date.now();
      
      let bestBoard = null;
      let firstBoardTime = 0;
      
      // 첫 번째 보드 생성 시도
      for (let attempt = 1; ; attempt++) {
        const board = generateSingleBoard(firstX, firstY);
        if (board) {
          bestBoard = board;
          firstBoardTime = Date.now() - startTime;
          break;
        }
      }
      
      // 첫 번째 보드 생성이 5초 이내에 완료되었다면 더 많은 보드를 시도
      if (firstBoardTime < GENERATION_TIME_BUDGET) {
        const remainingTime = GENERATION_TIME_BUDGET - firstBoardTime;
        const additionalDeadline = Date.now() + remainingTime;
        const MAX_ADDITIONAL_ATTEMPTS = additionalBoards(this); // 최대 추가 시도 횟수 제한
        
        let additionalAttempts = 0;
        let successfulAttempts = 0;
        while (Date.now() < additionalDeadline && successfulAttempts < MAX_ADDITIONAL_ATTEMPTS) {
          const board = generateSingleBoard(firstX, firstY);
          additionalAttempts++;
          if (board) {
            successfulAttempts++;
            // 더 좋은 품질의 보드를 찾았다면 교체
            if (board.quality < bestBoard.quality) {
              bestBoard = board;
            }
          }
        }
        
        console.log(`[Board Generation] First board: ${firstBoardTime}ms, Additional attempts: ${additionalAttempts}, Successful boards: ${successfulAttempts}, Best quality: ${bestBoard.quality}`);
      }
      
      this._applyNopickBoard(bestBoard);
      return 1;
    };

    Minefield.prototype.generate_near_mines = function (mines) {
      var near_sum = this.new_table();
      var near_abs = this.new_table();

      for (var x = 0; x < this.columns; x++) {
        for (var y = 0; y < this.rows; y++) {
          var v = mines[x][y];
          if (v === 0) continue;
          var adj = this.near_positions(x, y);
          for (var k = 0; k < adj.length; k++) {
            var nx = adj[k][0], ny = adj[k][1];
            near_sum[nx][ny] += v;
            near_abs[nx][ny] += Math.abs(v);
          }
        }
      }

      var near_mines = this.new_table();
      const hasWhite = (this.num_mines_white | 0) > 0;   // ← 가드 추가
      for (var i = 0; i < this.columns; i++) {
        for (var j = 0; j < this.rows; j++) {
          if (hasWhite && near_sum[i][j] === 0 && near_abs[i][j] > 0) { // ← 가드
            near_mines[i][j] = 1000;
          } else {
            near_mines[i][j] = near_sum[i][j];
          }
        }
      }
      return near_mines;
    };

    Minefield.prototype.shift_table = function (table, dx, dy) {
      var new_table, new_x, new_y, nx, ny, _i, _j, _ref, _ref1;
      new_table = this.new_table();
      for (ny = _i = 0, _ref = this.rows - 1; 0 <= _ref ? _i <= _ref : _i >= _ref; ny = 0 <= _ref ? ++_i : --_i) {
        for (nx = _j = 0, _ref1 = this.columns - 1; 0 <= _ref1 ? _j <= _ref1 : _j >= _ref1; nx = 0 <= _ref1 ? ++_j : --_j) {
          new_x = (nx + dx + 2 * this.columns) % this.columns;
          new_y = (ny + dy + 2 * this.rows) % this.rows;
          new_table[new_x][new_y] = table[nx][ny];
        }
      }
      return new_table;
    };

    /* ---------- 칸 모양 ---------- */
    Minefield.prototype.get_class = function (x, y) {
      return LOOK_NAMES[this._look[y * this.columns + x]];
    };

    Minefield.prototype.set_class = function (x, y, val) {
      this._set_look(x, y, lookId(val));
    };

    Minefield.prototype._set_look = function (x, y, id) {
      this._look[y * this.columns + x] = id;
      if (this._view) this._view.refresh(x, y);
    };

    // === 인접 좌표: 처음 쓸 때 만들어 재사용 ===
    Minefield.prototype.near_positions = function (x, y) {
      if (!this._adj || this._adjW !== this.columns || this._adjH !== this.rows) {
        this._adjW = this.columns | 0; this._adjH = this.rows | 0;
        this._adj = Array.from({ length: this._adjW }, () => Array(this._adjH));
      }
      let a = this._adj[x][y];
      if (!a) {
        a = this._adj[x][y] = [];
        eachNear(this, x, y, (nx, ny) => a.push([nx, ny]));
      }
      return a;
    };
    /* mine.js 파일 내용 중 해당 함수들을 찾아 교체하거나 수정하세요 */

    // 1. on_up 수정: 생성 중(_is_generating)일 때는 상태 변경(얼굴 리셋)을 막음
    Minefield.prototype.on_up = function (x, y) {
      // ★ [수정] 생성 중이라면 상태를 리셋하지 않고 유지
      if (this._is_generating) return;

      this.game_status2 = 0;
      this.on_game_status_changed2();
      return 0;
    };

    Minefield.slowNote = function () {
      return (navigator.language || '').toLowerCase().indexOf('ko') === 0
        ? '아직 찾는 중입니다. F2를 누르면 새로 시작합니다.'
        : 'Still searching. Press F2 to start over.';
    };

    // 2. on_click 수정: 비동기 처리 로직 개선
    /* 보드 생성 중에 들어온 입력은 생성이 끝난 뒤 순서대로 실행 (동기 생성 때 이벤트가 밀리던 것과 같음) */
    Minefield.prototype.deferWhileGenerating = function (fn) {
      if (!this._is_generating) return false;
      (this._genQueue || (this._genQueue = [])).push(fn);
      return true;
    };

    Minefield.prototype._showGenerating = function (x, y, pressCell) {
      var overlay = document.getElementById('loading-overlay');
      var faceIcon = document.querySelector(".mine-reset-button .mine-reset-button-inner");

      // 1. 생성 상태 플래그 설정 (on_up 방어용)
      this._is_generating = true;

      // 2. 시각적 피드백
      clearTimeout(this._slowTimer);
      if (overlay && this.use_nopick === true) {
        // 5초가 넘으면 계속 찾는 중이라는 안내 한 줄
        this._slowTimer = setTimeout(function () {
          var note = document.createElement('div');
          note.id = 'loading-overlay-note';
          note.textContent = Minefield.slowNote();
          (overlay.firstElementChild || overlay).appendChild(note);
        }, 5000);
      }
      if (overlay) {
        overlay.style.display = 'block';
        // ★ [수정] delayed-show 클래스를 '추가'해야 CSS delay(1s)가 적용됨.
        // 1초 미만으로 끝나면 opacity:0 인 상태에서 display:none이 되므로 안 보임.
        overlay.classList.add('delayed-show');
        overlay.style.opacity = ''; // CSS 애니메이션에 맡김
      }

      // 클릭한 셀 눌린 모양 유지
      if (pressCell) this._show_pressed(x, y);

      // 얼굴: 눌린 표정(-48px) 강제 적용
      if (faceIcon) faceIcon.style.setProperty("background-position", "-48px 0", "important");
    };

    Minefield.prototype._hideGenerating = function () {
      var overlay = document.getElementById('loading-overlay');
      var faceIcon = document.querySelector(".mine-reset-button .mine-reset-button-inner");
      this._is_generating = false; // 플래그 해제
      clearTimeout(this._slowTimer);
      var note = document.getElementById('loading-overlay-note');
      if (note) note.parentNode.removeChild(note);
      if (overlay) {
        overlay.style.display = 'none';
        overlay.classList.remove('delayed-show'); // 다음을 위해 초기화
      }
      // 얼굴 표정 복구 (게임이 끝나지 않았다면 기본 얼굴로)
      if (faceIcon && this.game_status >= 0) {
        faceIcon.style.removeProperty("background-position");
        // self.on_up()을 수동 호출하여 상태 동기화
        this.game_status2 = 0;
        this.on_game_status_changed2();
      }
    };

    /* 무거운 첫 클릭 처리: prepare(워커 생성)가 끝난 뒤 work 를 실행 */
    Minefield.prototype._runGenerating = function (x, y, prepare, work, pressCell) {
      var self = this;
      var token = this._genToken = (this._genToken || 0) + 1;
      this._showGenerating(x, y, pressCell);
      var run = function () {
        if (token !== self._genToken) return; // 새 게임 등으로 취소됨
        try {
          work.call(self);
        } catch (e) {
          console.error(e);
          alert("오류: " + e);
        } finally {
          self._pregen = null;
          self._hideGenerating();
          var queue = self._genQueue || [];
          self._genQueue = [];
          queue.forEach(function (fn) { if (token === self._genToken) fn.call(self); });
        }
      };
      // UI 렌더링 확보 후 연산 시작
      if (!prepare) { setTimeout(run, 50); return; }
      prepare.then(run, function (e) {
        if (token !== self._genToken || (e && e.cancelled)) return;
        // 모든 방법이 실패한 경우(정상 환경에서는 없음): 화면이 멈추더라도 no-guess 약속은 지킨다
        console.error("[mine] board generation failed, generating directly:", e && e.message);
        setTimeout(run, 50);
      });
    };

    Minefield.prototype._generationConfig = function (x, y) {
      return {
        w: this.columns, h: this.rows, black: this.num_mines, maxBlack: this.max_mines,
        white: this.num_mines_white, maxWhite: this.max_mines_white, x: x, y: y,
        layer: this.layer, budget: NOPICK_TIME_BUDGET, maxExtra: additionalBoards(this)
      };
    };

    /* no-pick 보드를 엔진(워커 또는 분할 실행)으로 만들기 시작한다. 끝나면 init_mines_nopick(x, y) 가 그 보드를 쓴다.
     * null 은 no-pick 이 아니거나, 불가능한 설정이거나(일반 보드로 대체), mine-engine.js 가 없는 경우 */
    Minefield.prototype._pregenerate = function (x, y) {
      var engine = this.use_nopick === true ? getEngine() : null;
      if (!engine || this._nopickInfeasible(x, y)) return null;
      var self = this;
      return engine.generate(this._generationConfig(x, y)).then(function (r) {
        r.x = x; r.y = y;
        self._pregen = r;
        console.log(`[Board Generation] ${r.mode}. First board: ${r.firstBoardTime}ms, Additional attempts: ${r.additionalAttempts}, Successful boards: ${r.successfulAttempts}, Best quality: ${r.board.quality}`);
      });
    };
    // 그 보드로 work() 를 하기로 하면 true
    Minefield.prototype._startInWorkers = function (x, y, work, pressCell) {
      var prepare = this._pregenerate(x, y);
      if (prepare) this._runGenerating(x, y, prepare, work, pressCell);
      return !!prepare;
    };

    /* 3D: 첫 클릭 (x, y) 에서 지뢰를 놓는다. 찍기 없는 판이면 풀이 순서 _nopick_trace 도 생긴다.
     * 금방 되면 null, 오래 걸리면 다 놓였을 때 이행되는 Promise 를 준다(그 사이 새 판이 되면 이행되지 않는다) */
    const AT_ONCE_MS = 100;
    Minefield.prototype.start_layers = function (x, y) {
      if (this.use_nopick !== true || this._nopickInfeasible(x, y)) {
        const around = this._mines_fit(x, y, 1) ? this.near_positions(x, y) : [];      // 자리가 모자라면 그 칸만 비운다
        this.init_mines(around.concat([[x, y]]));
        return null;
      }
      const engine = getEngine(), board = engine && engine.generateNow(this._generationConfig(x, y), AT_ONCE_MS);
      if (board) { this._applyNopickBoard(board); return null; }
      const place = () => { this.init_mines_nopick(x, y); };
      if (!engine) { place(); return null; }
      return this._pregenerate(x, y).then(place, e => {
        if (e && e.cancelled) return new Promise(() => {});
        console.error("[mine] board generation failed, generating directly:", e && e.message);
        place();
      });
    };
    // 풀이 순서에서 아직 하지 않은 첫 단계(없으면 null). at({ i })을 주면 지난번에 본 곳부터 이어서 찾는다(자동 풀기)
    Minefield.prototype.next_traced = function (done, at) {
      const tr = this._nopick_trace || [];
      const from = i => { while (i < tr.length && done(tr[i])) i++; return i; };
      let i = from(at ? at.i : 0);
      if (i === tr.length && at && at.i > 0) i = from(0);        // 지나온 칸 중에 되돌려진 것이 있는지 한 번 더
      if (at) at.i = i;
      return tr[i] || null;
    };

    /* 진행 중인 생성을 버린다 (새 게임, 난이도 변경, 3D 전환) */
    Minefield.prototype.cancel_generation = function () {
      this._genToken = (this._genToken || 0) + 1;
      this._genQueue = [];
      this._pregen = null;
      if (engineInstance) engineInstance.cancel();
      if (this._is_generating) {
        this._hideGenerating();
        var faceIcon = document.querySelector(".mine-reset-button .mine-reset-button-inner");
        if (faceIcon) faceIcon.style.removeProperty("background-position");
      }
    };

    Minefield.prototype.on_click = function (x, y) {
      if (this.deferWhileGenerating(function () { this.on_click(x, y); })) return;
      var old_game_status = this.game_status;
      if (this.game_status < 0) return;

      // 깃발 처리 등 기존 로직 유지...
      var td_class = this.get_class(x, y);
      var is_flagged = (td_class !== null && td_class !== "flag-0" && /^flag-/.test(td_class));
      var is_qmark = (td_class === "flag-0");
      if (is_flagged) {
        this.cycle_flag_leftclick(x, y);
        if (this.on_rclick_func) this.on_rclick_func(x, y);
        if (this.game_status != 1) return;
      }

      // ★ [수정] 무거운 연산(첫 클릭) 비동기 처리 로직
      if (this.game_status === 1 && (this.use_nopick || (this.max_mines_white | 0) + (this.max_mines | 0) > 500)) {
        var work = function () {
          this.start(x, y); // 워커가 만든 보드 적용, 또는 JS 무거운 연산
          if (!is_flagged) {
            if (this.expand(x, y) < 0) this.gameover(x, y);
            if (this.remaining === 0) this.gameclear();
          }
          if (this.on_click_func) this.on_click_func(x, y);
          if (old_game_status !== this.game_status) this.on_game_status_changed();
        };
        if (!this._startInWorkers(x, y, work, true)) this._runGenerating(x, y, null, work, true);
        return; // 비동기 분기 종료
      }

      // --- 기존 동기 처리 (가벼운 클릭) ---
      if (this.game_status === 1) this.start(x, y);
      if (this.expand(x, y) < 0) this.gameover(x, y);
      if (this.remaining === 0)
        this.gameclear();
      if (this.on_click_func) this.on_click_func(x, y);
      if (old_game_status !== this.game_status) return this.on_game_status_changed();
    };
    Minefield.prototype.on_rclick = function (x, y) {
      if (this.deferWhileGenerating(function () { this.on_rclick(x, y); })) return;
      var old_game_status = this.game_status;
      if (this.game_status < 0) return;
      //if (this.game_status === 1) this.game_status = 0;
      this.flag(x, y);
      if (this.on_rclick_func) this.on_rclick_func(x, y);
      if (old_game_status !== this.game_status) return this.on_game_status_changed();
    };

    // 좌클릭일 때: 깃발 상태에서 검은→…→검은Max→(흰 있으면)흰1→…→흰Max→검은1
    Minefield.prototype.cycle_flag_leftclick = function (x, y) {
      var cur = this.flags[x][y] || 0;
      if (cur === 0) return;

      var wMax = this.max_mines_white | 0;
      var bMax = this.max_mines | 0;

      var next, deltaSigned = 0;

      if (cur > 0) { // 검은 깃발 증가
        next = cur + 1;
        if (next > bMax) {
          if (wMax > 0) { next = -1; } else { next = 1; }
        }
        deltaSigned = next - cur;
      } else { // 흰 깃발 증가
        var abs = -cur;
        var absNext = abs + 1;
        if (absNext > wMax) {
          next = 1; // 검은1로
        } else {
          next = -absNext;
        }
        deltaSigned = next - cur;
      }

      // 카운터 갱신
      if (cur > 0) this.num_flags -= cur; else if (cur < 0) this.num_flags_white -= (-cur);
      if (next > 0) this.num_flags += next; else if (next < 0) this.num_flags_white += (-next);

      // near_flags(부호합)
      var adj = this.near_positions(x, y);
      for (var i = 0; i < adj.length; i++) {
        var nx = adj[i][0], ny = adj[i][1];
        this.near_flags[nx][ny] += deltaSigned;
      }

      this.flags[x][y] = next;
      if (next > 0) this.set_class(x, y, "flag-" + next);
      else this.set_class(x, y, "flag-m" + (-next));
    };

    Minefield.prototype.on_game_status_changed = function () {
      if (this.game_status_changed_func) return this.game_status_changed_func(this.game_status);
    };
    Minefield.prototype.on_game_status_changed2 = function () {
      if (this.game_status_changed_func2) return this.game_status_changed_func2(this.game_status2);
    };

    Minefield.prototype.start = function (x, y) {
      this.game_status = 0;
      if (this.use_nopick === true) { this.init_mines_nopick(x, y); this.game_status = 0; }
      // ★ 무한구제 모드(nopick_level===1): 첫 클릭에서 3×3 비우기 "시도"
      if (this.infinite_reloc === true) {
        // 클릭칸+주변 8칸을 가능한 한 비우도록 재배치 시도
        if (this._relocateFirstClick(x, y, /*clearNeighbors=*/true)) return;
        // (클릭 칸을 못 비웠다면 아래의 기존 폴백을 진행)
      } else {
        // 기본: 클릭 칸만 비우는 기존 동작
        if (this.mines[x][y] === 0) return;
        if (this._relocateFirstClick(x, y, /*clearNeighbors=*/false)) return;
      }



      // 실패 시 시프트 폴백: 첫 번째 빈 칸이 클릭 칸에 오도록 보드를 한 번만 민다.
      // (빈 칸마다 계속 밀면 클릭 칸에 다시 지뢰가 올 수 있다)
      for (let nx = 0; nx < this.columns; nx++) {
        for (let ny = 0; ny < this.rows; ny++) {
          if (this.mines[nx][ny] !== 0) continue;
          this.mines = this.shift_table(this.mines, x - nx, y - ny);

          // ★ 시프트 후 parts와 near를 전부 재구성
          this._refresh_parts_from_mines();
          return;
        }
      }
    };

    // 우클릭 사이클
    //  흰=0: null→flag-1..bMax→flag-0(?)→null
    //  흰>0: null→flag-1..bMax→flag-m1..mW→flag-0(?)→null
    Minefield.prototype.flag = function (x, y) {
      var td_class = this.get_class(x, y);
      if (td_class !== null && !/^flag/.exec(td_class)) return;

      var wMax = this.max_mines_white | 0;
      var bMax = this.max_mines | 0;
      var cur = this.flags[x][y] || 0;

      function applyClass(self, xx, yy, val) {
        if (val === 0) self.set_class(xx, yy, "flag-0"); // ?
        else if (val > 0) self.set_class(xx, yy, "flag-" + val);
        else self.set_class(xx, yy, "flag-m" + (-val));
      }

      var next, deltaSigned = 0;
      if (td_class === null) { // null → black1
        next = 1;
        deltaSigned = +1;
        this.num_flags += 1;
      } else if (td_class === "flag-0") { // ? → null
        this.set_class(x, y, null);
        this.flags[x][y] = 0;
        return;
      } else {
        // 현재 깃발에서 다음 단계
        if (cur > 0) {
          if (cur < bMax) { next = cur + 1; }
          else { // cur==bMax
            if (wMax > 0) { next = -1; }
            else if (this.question === true) { next = 0; } // 흰 없으면 ? 로
            else {
              this.set_class(x, y, null);
              this.flags[x][y] = 0;
              return;
            }
          }
        } else if (cur < 0) {
          var abs = -cur;
          if (abs < wMax) next = -(abs + 1);
          else if (this.question === true) { next = 0; } // 흰 없으면 ? 로
          else {
            this.set_class(x, y, null);
            this.flags[x][y] = 0;
            return;
          } // ? 로
        } else {
          next = 1;
        }

        // 카운터 갱신/near_flags 델타
        if (cur > 0) this.num_flags -= cur;
        if (cur < 0) this.num_flags_white -= (-cur);

        if (next > 0) this.num_flags += next;
        if (next < 0) this.num_flags_white += (-next);

        deltaSigned = next - cur;
      }

      // near_flags 반영( ? 는 합산 제외 → deltaSigned=0)
      var adj = this.near_positions(x, y);
      for (var i = 0; i < adj.length; i++) {
        var nx = adj[i][0], ny = adj[i][1];
        this.near_flags[nx][ny] += deltaSigned;
      }

      this.flags[x][y] = next;
      applyClass(this, x, y, next);
    };

    // 지뢰는 (양수/음수) 모두 게임오버 트리거
    Minefield.prototype.press = function (x, y) {
      var cls = this.get_class(x, y);
      if (this.mines[x][y] !== 0) {
        return -1;
      } else if (cls !== null && cls !== "flag-0" && cls !== "pressed") {
        return 1;
      }

      this.remaining -= 1;

      this.opened_cells = (this.opened_cells || 0) + 1;
      this.opened_safe = (this.opened_safe || 0) + 1;

      var ratio = this.opened_safe / this.total_safe;
      if (!this.bonus_thresholds) this.bonus_thresholds = this.compute_bonus_thresholds();
      while ((this.bonus_reloc_count || 0) < this.bonus_thresholds.length &&
        ratio >= this.bonus_thresholds[this.bonus_reloc_count]) {
        this.bonus_reloc_count += 1;
      }

      this._set_look(x, y, openedLook(this.near_mines[x][y]));
      return 0;
    };

    /* ---------- 고속 확장(BFS) ---------- */
    Minefield.prototype.expand = function (start_x, start_y) {
      if (!this._visit || this._visit.length !== this.columns * this.rows) {
        this._ensureWorkBuffers();
      }

      var td_class = this.get_class(start_x, start_y);
      if (td_class !== null && (td_class !== "flag-0" &&td_class !== "flag-0 flag0pressed" && td_class !== "flag0pressed flag-0" && /^flag/.exec(td_class))) {
        return 1;
      }
      //td_class가 flag-0이나 flag0pressed 중 하나 이상을포함하면 setclass를 모두삭제
      if (td_class === "flag-0" || td_class === "flag-0 flag0pressed" || td_class === "flag0pressed flag-0") {
        this.set_class(start_x, start_y, null);
      }

      // 첫 클릭 보호(검/흰 모두)
      if (this.opened_cells === 0 && this.mines[start_x][start_y] !== 0) {
        if (!this._relocateFirstClick(start_x, start_y)) {
          this.start(start_x, start_y);
        }
      }

      var pr = this.press(start_x, start_y);
      if (pr < 0) {
        var allowed = this.get_reloc_allowed();
      // 모드1이면 연속 구제 1회 제한 추가
      var canConsecutive = (this.infinite_reloc === true) ? ((this._consecutive_reloc | 0) < 1) : true;
      if ((this.reloc_used || 0) < allowed && canConsecutive) {
          if (this.try_relocate_from(start_x, start_y)) {
            this.reloc_used = (this.reloc_used || 0) + 1;
            if (this.infinite_reloc === true) {
              this._consecutive_reloc = (this._consecutive_reloc | 0) + 1; // 최대 1까지 누적
            }
            pr = this.press(start_x, start_y);
            if (pr < 0) return -1;
          } else {
            return -1;
          }
        } else {
          return -1;
        }
      }
      else {
        // 시작 칸이 애초에 안전(구제 안함) → 연속 구제 카운터 리셋
        if (this.infinite_reloc === true) this._consecutive_reloc = 0;
      }
      // ★ 시작 칸이 "진짜 0"일 때만 확장 허용 (상쇄0=1000은 확장 금지)
      var v0 = this.near_mines[start_x][start_y];
      if (v0 !== 0) {
        return 0; // 숫자칸(양/음수/상쇄0)은 확장하지 않음
      }

      const W = this.columns, H = this.rows;
      const visit = this._visit;
      const qx = this._queueX;
      const qy = this._queueY;

      const gen = (this._visitGen = (this._visitGen | 0) + 1) || (this._visitGen = 1);

      function idx(x, y) { return y * W + x; }
      function markVisited(x, y) { visit[idx(x, y)] = gen; }
      function isVisited(x, y) { return visit[idx(x, y)] === gen; }

      let head = 0, tail = 0;
      qx[tail] = start_x; qy[tail] = start_y; tail++;
      markVisited(start_x, start_y);

      // 시작칸 자동 오픈 규칙 (XP 유사): 0일 때만 인접한 칸들 검사 시작
      var neighbors = this.near_positions(start_x, start_y);
      for (var i = 0; i < neighbors.length; i++) {
        var nx = neighbors[i][0], ny = neighbors[i][1];
        var c = this.get_class(nx, ny);

        if (c === null || c === "flag-0" || c === "pressed"|| c === "flag0pressed") {
          if (this.press(nx, ny) < 0) return -1;
          if (!isVisited(nx, ny)) {
            qx[tail] = nx; qy[tail] = ny; tail++;
            markVisited(nx, ny);
          }
        }
      }

      // BFS 확장: "진짜 0"만 계속 퍼짐 (상쇄0은 퍼지지 않음)
      while (head < tail) {
        var x = qx[head], y = qy[head]; head++;

        var v = this.near_mines[x][y];
        if (v === 0) { // 오직 0만 확장
          var adj = this.near_positions(x, y);
          for (var j = 0; j < adj.length; j++) {
            var ax = adj[j][0], ay = adj[j][1];
            var cls = this.get_class(ax, ay);
            if (cls === null || cls === "flag-0" || cls === "pressed" || cls === "flag0pressed") {
              if (this.press(ax, ay) < 0) return -1;

              if (!isVisited(ax, ay)) {
                qx[tail] = ax; qy[tail] = ay; tail++;
                markVisited(ax, ay);
              }
            }
          }
        }
      }
      return 0;
    };

    /* ---------- 게임 종료 ---------- */
    Minefield.prototype.gameover = function (fail_x, fail_y) {
      this.game_status = -1;
      this.on_game_status_changed();

      const look = this._look;
      for (let y = 0, i = 0; y < this.rows; y++) {
        for (let x = 0; x < this.columns; x++, i++) {
          const mine = this.mines[x][y], flag = this.flags[x][y];
          if (mine === 0) look[i] = flag !== 0 ? signedLook("mine-wrong", flag, "-m") : openedLook(this.near_mines[x][y]);
          else if (LOOK_FLAGGED[look[i]]) continue;   // 지뢰 위의 깃발은 그대로 둔다
          else look[i] = x === fail_x && y === fail_y ? signedLook("mine-exploded", mine, "-m") : signedLook("mine-", mine, "m");
        }
      }
      this._view.repaint();
      return true;
    };

    Minefield.prototype.gameclear = function () {
      this.num_flags = 0;
      this.num_flags_white = 0;

      const look = this._look;
      for (let y = 0, i = 0; y < this.rows; y++) {
        for (let x = 0; x < this.columns; x++, i++) {
          const mine = this.mines[x][y], near = this.near_mines[x][y];
          this.flags[x][y] = mine;                             // 모든 지뢰에 맞는 깃발을 세운다
          this.near_flags[x][y] = near === 1000 ? 0 : near;
          if (mine > 0) this.num_flags += mine;
          else this.num_flags_white -= mine;
          look[i] = mine !== 0 ? signedLook("flag-", mine, "m") : openedLook(near);
        }
      }
      this._view.repaint();

      // 상태는 다음 프레임에 바꾼다: 부른 쪽(on_click)의 처리가 끝난 뒤에 한 번만 알리기 위해
      const gen = this._buildGen;
      requestAnimationFrame(() => {
        if (gen !== this._buildGen) return;                    // 그 사이에 새 게임을 시작했다
        this.game_status = -2;
        this.on_game_status_changed();                         // 타이머를 멈춘다
      });
      return this.game_status;
    };

    /* ---------- 마우스 프레스 표시 ---------- */
    Minefield.prototype.on_down = function (x, y, isRightClick) {
      this.game_status2 = 1;
      if (!isRightClick) this.on_game_status_changed2();
      return 1;
    };


    /* ---------- 디버그 ---------- */
    Minefield.prototype.stringify = function () {
      return JSON.stringify(this.mines);
    };

    return Minefield;
  })();
/* =========================================================
 * solveonestep(input?)
 *  - 한 스텝(오픈 or 깃발)만 논리적으로 100% 확정 가능한지 검사
 *  - 확정 가능하면 "첫 번째" 동작(좌상단 우선)을 nopick-trace 타입으로 반환
 *  - 없으면 null
 *
 * input(선택):
 * {
 *   columns, rows,
 *   near_mines: 2D [x][y] (0, 1000, ±n),
 *   flags: 2D [x][y] (0, ±k)  // flag-0(?)는 0으로 두면 됨
 *   opened: 2D [x][y] boolean | 1D(Uint8Array 등) | (x,y)=>boolean
 *   max_mines, max_mines_white,
 *   num_mines_white
 * }
 * ========================================================= */
Minefield.prototype.solveonestep = function (input) {
  const self = this;

  const W = (input && input.columns != null ? input.columns : this.columns) | 0;
  const H = (input && input.rows != null ? input.rows : this.rows) | 0;

  const near = (input && input.near_mines) ? input.near_mines : this.near_mines;
  const flags = (input && input.flags) ? input.flags : this.flags;

  const capB = (input && input.max_mines != null ? input.max_mines : this.max_mines) | 0;
  const capW = (input && input.max_mines_white != null ? input.max_mines_white : this.max_mines_white) | 0;

  const numWhite = (input && input.num_mines_white != null ? input.num_mines_white : this.num_mines_white) | 0;
  const hasWhites = (numWhite > 0) && (capW > 0);
  const classicMode = (!hasWhites) && (Math.max(1, capB) === 1);

  const idx = (x, y) => (y * W + x) | 0;

  // --- opened 판정(입력 우선, 없으면 DOM 기반 this.is_opened 사용) ---
  let openedFn = null;
  if (input && input.opened != null) {
    if (typeof input.opened === "function") {
      openedFn = input.opened;
    } else {
      // 2D or 1D
      const op = input.opened;
      if (Array.isArray(op) && Array.isArray(op[0])) {
        openedFn = (x, y) => !!op[x][y];
      } else {
        // 1D typed array or flat array
        openedFn = (x, y) => !!op[idx(x, y)];
      }
    }
  } else {
    openedFn = (x, y) => self.is_opened(x, y);
  }

  // WASM 구현(같은 입력 → 같은 결과). 지원 범위 밖이거나 실패하면 아래 JS 로 계속
  if (!(input && typeof input.near_positions === "function")) {
    const engine = getEngine();
    if (engine) {
      try {
        const step = engine.solveOneStep(W, H, near, flags, openedFn, capB, capW, numWhite, this.layer);
        if (step !== undefined) return step;
      } catch (e) { console.warn("[mine] WASM solver failed, using JavaScript:", e.message); }
    }
  }

  // --- flag 값(부호 포함) ---
  function flagVal(x, y) {
    const v = (flags && flags[x]) ? (flags[x][y] | 0) : 0;
    return v | 0;
  }

  // --- 인접 좌표 ---
  function neigh(x, y) {
    // input이 별도 near_positions 제공하면 그걸 쓰고, 없으면 this.near_positions(캐시)
    if (input && typeof input.near_positions === "function") return input.near_positions(x, y);
    return self.near_positions(x, y);
  }

  // =========================================================
  // 1) 제약(열린 숫자칸)에서 frontier(vars/cons) 구성
  //    - "열린칸 또는 깃발 주변" 범위는 결국 '열린 숫자칸의 인접 미지'가 핵심
  // =========================================================
  const varIndex = new Map();      // "x,y" -> id
  const vars = [];                // id -> [x,y]
  const cons = [];                // { vars:[id...], target:int, isAbs:bool, isTrueZero:bool }
  const conAt = new Map();        // 숫자칸 번호 -> 그 제약
  // isTrueZero: near_mines==0 (진짜0) → 인접은 반드시 0이어야 함 (whites 있어도 안전)

  function addVar(x, y) {
    const key = x + "," + y;
    let id = varIndex.get(key);
    if (id == null) { id = vars.length; varIndex.set(key, id); vars.push([x, y]); }
    return id;
  }

  // (A) 먼저 "진짜 0(near_mines==0) 열린 칸"으로부터 즉시 안전 오픈 찾기
  //     - near_mines==0은 abs==0이므로 흰지뢰가 있어도 인접은 전부 0 확정
  //     - 단, 주변에 이미 nonzero flag가 꽂혀 있으면 모순 상태(사용자가 잘못 꽂은 것) → 여기선 안전 동작 없음
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!openedFn(x, y)) continue;
    const v0 = near[x][y] | 0;
    if (v0 !== 0) continue; // true-zero만
    const adj = neigh(x, y);

    // fixed(nonzero flag)가 하나라도 있으면 이 정보 자체가 깨진 상태라서 "완전 타당" 오픈을 제안하지 않음
    let bad = false;
    for (let i = 0; i < adj.length; i++) {
      const nx = adj[i][0], ny = adj[i][1];
      const f = flagVal(nx, ny);
      if (f !== 0) { bad = true; break; }
    }
    if (bad) continue;

    // 인접 미지(열리지 않았고, nonzero flag 아님) 중 첫 번째를 오픈 제안
    for (let i = 0; i < adj.length; i++) {
      const nx = adj[i][0], ny = adj[i][1];
      if (openedFn(nx, ny)) continue;
      if (flagVal(nx, ny) !== 0) continue;
      // "주변 열린칸/깃발 주변" 조건도 만족
      return { kind: "open", x: nx, y: ny, reason: "RuleA N==0 (true 0)" };
    }
  }

  // (B) 일반 숫자칸(±n 또는 1000) 제약 수집
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!openedFn(x, y)) continue;

    const raw = near[x][y] | 0;
    if (raw === 0) continue; // true-zero는 위에서 처리

    let target = (raw === 1000 ? 0 : raw) | 0;
    let isAbs = (raw === 1000);
    let absFixed = 0;

    const adj = neigh(x, y);
    const vs = [];
    for (let i = 0; i < adj.length; i++) {
      const nx = adj[i][0], ny = adj[i][1];
      if (openedFn(nx, ny)) continue;

      const f = flagVal(nx, ny);
      if (f !== 0) {
        target -= f;
        absFixed += Math.abs(f);
        continue;
      }
      vs.push(addVar(nx, ny));
    }

    // 1000(상쇄0)의 abs>0 조건은 "전체 이웃 중 하나라도 nonzero"인데
    // 이미 fixed(nonzero flag)가 있으면 남은 변수는 모두 0이어도 abs>0 만족이므로 isAbs를 끈다.
    if (isAbs && absFixed > 0) isAbs = false;

    // 변수 없고 isAbs도 아니면 제약 의미 없음
    if (vs.length > 0 || isAbs) { conAt.set(idx(x, y), cons.length); cons.push({ vars: vs, target: target | 0, isAbs: !!isAbs }); }
  }

  if (vars.length === 0 || cons.length === 0) return null;

  // =========================================================
  // 2) "흰지뢰 없음"일 때 더 강한 로컬 규칙 (RuleA/B + subset + bounds)
  // =========================================================
  // 공통: 제약을 y,x 순서대로 스캔해서 "첫 번째" 결정만 반환(요구사항)
  function returnFirstOpenFromList(list, reason) {
    // list는 [varId...] 혹은 [[x,y]...]
    for (let k = 0; k < list.length; k++) {
      const item = list[k];
      const x = Array.isArray(item) ? item[0] : vars[item][0];
      const y = Array.isArray(item) ? item[1] : vars[item][1];
      // 주변 조건(열리지 않았고 nonzero flag 아님) 재확인
      if (openedFn(x, y)) continue;
      if (flagVal(x, y) !== 0) continue;
      return { kind: "open", x, y, reason };
    }
    return null;
  }
  function returnFirstFixFromList(list, val, reason) {
    for (let k = 0; k < list.length; k++) {
      const item = list[k];
      const x = Array.isArray(item) ? item[0] : vars[item][0];
      const y = Array.isArray(item) ? item[1] : vars[item][1];
      if (openedFn(x, y)) continue;
      if (flagVal(x, y) !== 0) continue;
      return { kind: "markMine", x, y, reason, val: val | 0 };
    }
    return null;
  }

  // ---- (2-1) RuleA/B: 한 제약만으로 확정되는 것 ----
  // - true-zero는 이미 처리됨
  // - no-whites에서만: target==0 → 모두 0
  // - classic: target==U → 모두 1
  // - capB>1: target==U*capB → 모두 capB
  // - U==1: var==target (부호 포함)
  {
    // y,x 순서로 가장 먼저 걸리는 제약의 가장 먼저 걸리는 var를 반환하기 위해:
    // cons를 만든 순서(스캔 순서) 그대로 돌고, vars도 id순서(좌상단에 가까움)로 처리
    for (let ci = 0; ci < cons.length; ci++) {
      const c = cons[ci];
      const vs = c.vars;
      const U = vs.length | 0;
      const N = c.target | 0;

      if (U <= 0) continue;

      // U==1: 부호 포함 정확
      if (U === 1) {
        const [x, y] = vars[vs[0]];
        // 1000(상쇄0)에서 U==1,target==0 이면서 abs>0이면 모순 → 확정 move 없음
        if (c.isAbs && N === 0) continue;

        if (N === 0 && !c.isAbs) {
          if (!openedFn(x, y) && flagVal(x, y) === 0) return { kind: "open", x, y, reason: "RuleB U==1,N==0" };
        } else {
          // N이 음수면 흰 확정, 양수면 검은 확정
          if (N !== 0 && !openedFn(x, y) && flagVal(x, y) === 0) {
            // cap 범위 밖이면 이 보드는 이미 모순 상태라서 제안 없음
            if (N < -capW || N > capB) continue;
            return { kind: "markMine", x, y, reason: "RuleB U==1 exact", val: N | 0 };
          }
        }
      }

      if (!hasWhites) {
        // target==0 → 전부 안전
        if (!c.isAbs && N === 0) {
          const r = returnFirstOpenFromList(vs, "RuleA N==0");
          if (r) return r;
        }

        // classic: target==U → 전부 1
        if (classicMode && !c.isAbs && N === U) {
          const r = returnFirstFixFromList(vs, 1, "RuleB N==U");
          if (r) return r;
        }

        // capB>1: target==U*capB → 전부 capB
        if (!classicMode && !c.isAbs && N === (U * capB)) {
          const r = returnFirstFixFromList(vs, capB, "RuleB cap");
          if (r) return r;
        }
      }
    }
  }

  // ---- (2-2) Subset(부분집합) ----
  // - no-whites일 때는 Δ=0 → 차집합 안전, Δ=|S|*capB → 차집합 capB
  // - whites가 있어도 |S|==1 이면 v==Δ는 항상 성립(부호 포함) → 정확 고정 가능
  {
    // 작은 제약만 사용(성능/의미)
    const small = [];
    for (let ci = 0; ci < cons.length; ci++) {
      const c = cons[ci];
      if (c.isAbs) continue;           // abs 제약은 subset에 섞지 않음(안전 우선)
      if (!c.vars || c.vars.length === 0) continue;
      if (c.vars.length > 8) continue; // 과도하면 스킵
      const s = new Set(c.vars);
      small.push({ s, t: c.target | 0 });
    }

    // set 포함 체크
    function isSubset(A, B) {
      for (const v of A) if (!B.has(v)) return false;
      return true;
    }

    // 반환을 "첫 번째 셀"로 맞추기 위해:
    // 파생 결과를 좌표 순으로 정렬 후 첫 번째를 택한다.
    function pickFirstCoord(coords) {
      coords.sort((p, q) => (p[1] - q[1]) || (p[0] - q[0]));
      return coords[0];
    }

    for (let i = 0; i < small.length; i++) {
      for (let j = 0; j < small.length; j++) {
        if (i === j) continue;
        const A = small[i], B = small[j];
        if (!isSubset(A.s, B.s)) continue;

        // S = B \ A
        const S = [];
        for (const v of B.s) if (!A.s.has(v)) S.push(v);
        if (S.length === 0) continue;

        const delta = (B.t - A.t) | 0;

        // |S|==1: var == delta (부호 포함) → 항상 안전한 결론
        if (S.length === 1) {
          const [x, y] = vars[S[0]];
          if (openedFn(x, y) || flagVal(x, y) !== 0) continue;
          if (delta === 0) return { kind: "open", x, y, reason: "subset single exact (0)" };
          // cap 밖이면 모순이거나 불신 → 여기선 제안 안 함
          if (delta < -capW || delta > capB) continue;
          return { kind: "markMine", x, y, reason: "subset single exact", val: delta | 0 };
        }

        // no-whites에서만 다원 subset 오픈/강제
        if (!hasWhites) {
          if (delta === 0) {
            const coords = S.map(id => vars[id]).filter(([x, y]) => !openedFn(x, y) && flagVal(x, y) === 0);
            if (coords.length) {
              const [x, y] = pickFirstCoord(coords);
              return { kind: "open", x, y, reason: "subset Δ=0" };
            }
          } else if (delta === (S.length * capB)) {
            const coords = S.map(id => vars[id]).filter(([x, y]) => !openedFn(x, y) && flagVal(x, y) === 0);
            if (coords.length) {
              const [x, y] = pickFirstCoord(coords);
              return { kind: "markMine", x, y, reason: "subset Δ=|S|*cap", val: capB | 0 };
            }
          }
        }
      }
    }
  }

  let vmin, vmax;   // 변수마다 가능한 값의 범위
  // ---- (2-3) Bounds 전파(약식 선형 하한/상한) ----
  // - no-whites: v in [0..capB]
  // - whites:    v in [-capW..capB]
  // 결과로 vmin==vmax이면 확정(0이면 open, 아니면 markMine)
  {
    const n = vars.length | 0;
    if (n > 0 && cons.length > 0) {
      // abs 제약은 bounds로 다루기 애매하니 제외(안전 우선)
      let ok;
      ({ vmin, vmax, ok } = shrinkBounds(n, cons, hasWhites ? -capW : 0, capB, true));

      // "첫 번째 셀" 반환: 좌표순으로 가장 먼저 확정되는 것을 반환
      let best = null;
      for (let id = 0; ok && id < n; id++) {
        if (vmin[id] !== vmax[id]) continue;
        const [x, y] = vars[id];
        if (openedFn(x, y) || flagVal(x, y) !== 0) continue;

        const v = vmin[id] | 0;
        const cand = (v === 0)
          ? { kind: "open", x, y, reason: hasWhites ? "bounds (general) ==0" : "bounds min==max==0" }
          : { kind: "markMine", x, y, reason: hasWhites ? "bounds (general) exact" : "bounds exact", val: v | 0 };

        if (!best || (cand.y < best.y) || (cand.y === best.y && cand.x < best.x)) best = cand;
      }
      if (best) return best;
    }
  }

  // ---- (2-4) 3D: 가까운 숫자들을 서로 뺀다(생성기의 collect 처럼 400칸쯤씩). 어디에서도 안 되면 가정도 해 본다 ----
  if (this.layer) for (const assume of [false, true]) {
    const done = new Uint8Array(cons.length);
    for (let ci = 0; ci < cons.length; ci++) {
      if (done[ci]) continue;
      const list = [ci], inList = new Set(list), id = new Map(), sub = [];
      while (sub.length < list.length && id.size <= 400) {
        const c = cons[list[sub.length]];
        sub.push({ target: c.target, vars: c.vars.map(v => {
          if (!id.has(v)) {
            id.set(v, id.size);
            for (const [x, y] of neigh(vars[v][0], vars[v][1])) { const d = conAt.get(idx(x, y)); if (d !== undefined && !inList.has(d)) { inList.add(d); list.push(d); } }
          }
          return id.get(v);
        }) });
      }
      const cells = [...id.keys()], pinned = linearPinned(cells.length, sub, hasWhites ? -capW : 0, capB, assume);
      if (pinned) {
        const at = i => idx(vars[cells[i]][0], vars[cells[i]][1]), why = assume ? "contradiction" : "linear";
        let best = -1;
        pinned.forEach((val, i) => { if (val !== null && (best < 0 || at(i) < at(best))) best = i; });
        const [x, y] = vars[cells[best]], val = pinned[best];
        return val === 0 ? { kind: "open", x, y, reason: why + "==0" } : { kind: "markMine", x, y, reason: why, val };
      }
      for (const c of sub.length === list.length ? list : list.slice(0, Math.ceil(sub.length / 3))) done[c] = 1;
    }
  }

  // =========================================================
  // 3) 서로 무관한 구역(연결요소)마다: GAC(도메인 단일화), 그래도 없으면 가능한 배치를 모두 따져 확정되는 칸
  //    - 생성기의 _enforceGACSigned (변수 48개 이하인 구역) + exactPinned
  // =========================================================
  {
    const lowCap = hasWhites ? capW : 0;
    const parts = splitComponents(vars, cons)
      .filter(p => p.vIdx.length > 0)
      .map(p => {
        const idMap = new Map(p.vIdx.map((old, i) => [old, i]));
        return {
          vars: p.vIdx.map(id => vars[id]), lo: p.vIdx.map(id => vmin[id]), hi: p.vIdx.map(id => vmax[id]),
          cons: p.cIdx.map(ci => ({ vars: cons[ci].vars.map(v => idMap.get(v)), target: cons[ci].target, isAbs: cons[ci].isAbs }))
        };
      });
    let best = null;                     // 좌표순 첫 번째
    const offer = (x, y, val, reason0, reason) => {
      if (best && (best.y < y || (best.y === y && best.x < x))) return;
      best = val === 0 ? { kind: "open", x, y, reason: reason0 } : { kind: "markMine", x, y, reason, val };
    };
    for (const p of parts) {
      if (p.vars.length > 48) continue;
      const r = this._enforceGACSigned(p.vars, p.cons, capB, lowCap);
      p.broken = r.fail;                 // 모순(잘못 꽂은 깃발 등): 이 구역에서는 아무것도 제안하지 않음
      if (!r.fail) for (const d of r.decided || []) offer(d.x, d.y, d.type === "open" ? 0 : d.val | 0, "GAC domain=={0}", "GAC singleton");
    }
    if (best) return best;
    for (const p of parts) {
      if (p.broken || (this.layer && p.vars.length > 48)) continue;      // 3D 의 큰 구역은 이 탐색으로 다 못 본다
      const cell = i => idx(p.vars[i][0], p.vars[i][1]);
      const wanted = p.vars.map((_, i) => i).sort((i, j) => cell(i) - cell(j)).filter(i => !best || cell(i) < idx(best.x, best.y));
      const r = wanted.length ? exactPinned(p.vars.length, p.cons, p.lo, p.hi, wanted) : null;
      if (r) offer(p.vars[r.v][0], p.vars[r.v][1], r.val, "exist(range=={0})", `exist(range=={${r.val}})`);
    }
    if (best) return best;
  }

  // 여기까지 왔으면 "완전 타당"한 1스텝이 없음 = 찍기(guess) 필요
  return null;
};

  window.Minefield = Minefield;
}).call(this);