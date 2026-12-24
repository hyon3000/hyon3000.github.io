#!/usr/bin/env python3
"""kern.py [name ...]   builds the kernels of the solvers (no name: all of them): NAME.c -> ../FILE.js with window.GLOBAL = { wasm: base64, js: function } (simd: a second WebAssembly with vector instructions).
Both are kept deflated in the file (it is half as large then) and opened when they are asked for; the few lines that do this, OPEN, are written into every file.
The WebAssembly is built for speed; js is the same source as plain JavaScript for browsers without WebAssembly, built for size: the same answers, only slower.
Needs clang with wasm32 and wasm-opt / wasm2js (binaryen), and to make the plain JavaScript smaller terser and node: all of it comes with emscripten (EMSDK = its folder)."""
import base64, glob, os, re, subprocess, sys, zlib
os.chdir(os.path.dirname(os.path.abspath(__file__)))
SDK = os.environ.get('EMSDK', os.path.expanduser('~/build/emsdk')); B = SDK + '/upstream/bin/'; TERSER = SDK + '/upstream/emscripten/node_modules/terser/bin/terser'; NODE = (sorted(glob.glob(SDK + '/node/*/bin/node')) or ['node'])[-1]
MB = 1 << 20; NOMEM = '-fno-builtin-memset -fno-builtin-memcpy -fno-builtin-memcmp'; ENV = '-Wl,--allow-undefined -Wl,-z,stack-size=%d' % MB          # ENV: functions that the page gives to the kernel
K = {          # file, global name, first and largest memory, flags
    'phase':   ('phase-kern.js', 'RBPHK', 4 * MB, 1024 * MB, '-O3 -fno-builtin'),
    'beam':    ('beam-kern.js', 'RBBEAMK', 4 * MB, 1024 * MB, '-O3 -fno-builtin'),
    'vbeam':   ('vbeam-kern.js', 'RBVIEWK', 4 * MB, 1024 * MB, '-O3 -fno-builtin'),
    'insert':  ('insert-kern.js', 'RBINK', 4 * MB, 2048 * MB, '-O3 -fno-builtin'),
    'anneal':  ('anneal-kern.js', 'RBANK', 4 * MB, 1024 * MB, '-Os -fno-builtin'),
    'chop':    ('heli-solve-chop-kern.js', 'CHOPK', 4 * MB, 128 * MB, '-O3 -fno-builtin'),
    'ways':    ('ways-kern.js', 'HWAYSK', 4 * MB, 1024 * MB, '-Os -fno-builtin -Wl,--allow-undefined'),          # (the page gives it the poses and the contact rule)
    'shape':   ('heli-solve-shape-kern.js', 'HSHAPEK', 4 * MB, 1024 * MB, '-Os -fno-builtin ' + ENV),          # (way: the page gets a way that is found)
    'ff':      ('heli-solve-ff-kern.js', 'FFK', 4 * MB, 1024 * MB, '-Os -fno-builtin'),
    'solver4': ('solver4-kern.js', 'RB4K', 32 * MB, 256 * MB, '-Os ' + NOMEM + ' ' + ENV),
    'solver5': ('solver5-kern.js', 'RB5K', 32 * MB, 256 * MB, '-O3 ' + NOMEM + ' ' + ENV),
    'solver6': ('solver6-kern.js', 'RB6K', 16 * MB, 1024 * MB, '-O2 -fno-unroll-loops ' + NOMEM + ' ' + ENV),
    'pieces':  ('heli-solve-kern-wasm.js', 'HKERN_WASM', 2 * MB, 1024 * MB, '-O3 -ffp-contract=off -fno-builtin'),          # (its JavaScript is written by hand: heli-solve-kern.js)
}
SIMD = ['beam', 'vbeam', 'ways', 'shape']; ONLY_WASM = ['pieces']
def run(*a, **k): return subprocess.run([x for x in a if x], check=True, **k)
def wasm(name, flags, opt, out, feat=()):
    _, _, m0, m1, _ = K[name]
    run(B + 'clang', '--target=wasm32-unknown-unknown', *flags.split(), '-nostdlib', '-Wall', *('-Wno-' + w for w in 'empty-body unused-function unused-variable unused-but-set-global int-to-pointer-cast pointer-to-int-cast unknown-pragmas'.split()),
        '-Wl,--no-entry', '-Wl,--strip-all', '-Wl,--export-dynamic' if name not in ONLY_WASM else '', '-Wl,--initial-memory=%d' % m0, '-Wl,--max-memory=%d' % m1, '-o', out, name + '.c')
    if name not in ONLY_WASM: run(B + 'wasm-opt', opt, *feat, out, '-o', out)
    return open(out, 'rb').read()
def twin(name, flags):
    wasm(name, re.sub(r'-O\w', '-Oz', flags), '-Oz', name + '.tmp.wasm'); run(B + 'wasm2js', '-Oz', name + '.tmp.wasm', '-o', name + '.tmp.js')
    j = re.sub(r'^\s*import .*?;\n', '', open(name + '.tmp.js').read(), flags=re.M); j = 'function K(imports) {\n' + j[:j.rindex('var retasmFunc')].strip() + '\nreturn asmFunc(imports || {}); }\n'
    if os.path.exists(TERSER): j = run(NODE, TERSER, '--compress', 'passes=2', '--mangle', '--format', 'max_line_len=20000', input=j, stdout=subprocess.PIPE, text=True).stdout
    j = j.strip().rstrip(';'); assert j.startswith('function K('); return 'function ' + j[j.index('('):]
# raw deflate (RFC 1951) -> bytes; -> text
OPEN = """const open = (z, size) => {
    const s = atob(z), out = new Uint8Array(size), L = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], D = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    let p = 0, buf = 0, have = 0, n = 0, last = 0; const bits = (k) => { while (have < k) { buf |= s.charCodeAt(p++) << have; have += 8; } const v = buf & ((1 << k) - 1); buf >>>= k; have -= k; return v; };
    const tree = (len) => { const c = new Uint16Array(16), at = new Uint16Array(16), sym = new Uint16Array(len.length); len.forEach((l) => { c[l]++; }); c[0] = 0; for (let i = 1; i < 16; i++) at[i] = at[i - 1] + c[i - 1]; len.forEach((l, i) => { if (l) sym[at[l]++] = i; }); return [c, sym]; };
    const next = ([c, sym]) => { for (let l = 1, code = 0, first = 0, i = 0; ; l++) { code |= bits(1); if (code - first < c[l]) return sym[i + code - first]; i += c[l]; first = (first + c[l]) << 1; code <<= 1; } };
    do {
      last = bits(1); const type = bits(2); let lt, dt;
      if (!type) { let k = s.charCodeAt(p) | s.charCodeAt(p + 1) << 8; buf = have = 0; p += 4; while (k--) out[n++] = s.charCodeAt(p++); continue; }
      if (type === 1) { lt = tree(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))); dt = tree(Array(30).fill(5)); } else {
        const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, c = Array(19).fill(0), a = []; for (let i = 0; i < nc; i++) c[[16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15][i]] = bits(3);
        const t = tree(c); while (a.length < nl + nd) { const x = next(t); if (x < 16) a.push(x); else { const v = x === 16 ? a[a.length - 1] : 0; for (let k = x === 16 ? 3 + bits(2) : x === 17 ? 3 + bits(3) : 11 + bits(7); k; k--) a.push(v); } } lt = tree(a.slice(0, nl)); dt = tree(a.slice(nl));
      }
      for (let x; (x = next(lt)) !== 256;) { if (x < 256) { out[n++] = x; continue; } x -= 257; const m = n + L[x] + bits(x < 8 || x === 28 ? 0 : (x >> 2) - 1), y = next(dt), d = D[y] + bits(y < 4 ? 0 : (y >> 1) - 1); for (; n < m; n++) out[n] = out[n - d]; }
    } while (!last);
    let r = ''; for (let i = 0; i < size; i += 8192) r += String.fromCharCode.apply(null, out.subarray(i, i + 8192)); return r;
  };"""
def packed(b):
    c = zlib.compressobj(9, zlib.DEFLATED, -15); return "open('%s', %d)" % (base64.b64encode(c.compress(b) + c.flush()).decode(), len(b))
for name in sys.argv[1:] or K:
    f, g, _, _, flags = K[name]; w = wasm(name, flags, '-O3', name + '.tmp.wasm'); s = '// Generated by wasm-src/kern.py from wasm-src/%s.c - do not edit.\n(function (root) {\n  %s\n  root.%s = ' % (name, OPEN, g); end = ';\n})(typeof window !== \'undefined\' ? window : globalThis);\n'; size = len(w)
    if name in ONLY_WASM: s += 'btoa(' + packed(w) + ')' + end
    else:
        s += '{\n    '
        if name in SIMD: s += 'get simd() { return btoa(' + packed(wasm(name, flags + ' -msimd128 -isystem ' + run(B + 'clang', '-print-resource-dir', stdout=subprocess.PIPE, text=True).stdout.strip() + '/include', '-O3', name + '.tmp.wasm', ('--enable-simd', '--enable-bulk-memory-opt', '--enable-nontrapping-float-to-int', '--enable-sign-ext', '--enable-mutable-globals'))) + '); },\n    '
        s += 'get wasm() { return btoa(' + packed(w) + '); },\n    js: (imports) => new Function(\'return \' + ' + packed(twin(name, flags).encode('ascii')) + ')()(imports)\n  }' + end
    open('../' + f, 'w').write(s); print('%-28s %7d bytes, WebAssembly %6d' % (f, len(s), size))
    for t in (name + '.tmp.wasm', name + '.tmp.js'):
        if os.path.exists(t): os.remove(t)
