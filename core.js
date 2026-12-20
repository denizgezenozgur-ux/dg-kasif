// Kâşif Pasaportu — geography core: land raster, sea-route repair, plane arcs, camera.
// Works in the browser (window.KCore) and in Node for tests (globalThis.KCore).
(function (root) {
  const rad = Math.PI / 180;
  const NM_KM = 1.852;

  // ---------- land polygons ----------
  // polys: [{rings:[[ [lon,lat],... ],...], b:[minLon,minLat,maxLon,maxLat]}]
  function landFromFeatures(features) {
    const polys = [];
    for (const f of features) {
      const g = f.geometry; if (!g) continue;
      const list = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const rings of list) {
        let b = [180, 90, -180, -90];
        for (const p of rings[0]) { if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1]; }
        polys.push({ rings, b });
      }
    }
    return polys;
  }

  // Raster of land for a lon/lat box. Returns {g:Uint8Array, cols, rows, x0, y1, cell}
  // Row 0 is the north edge. Cells are 1 for land. Even-odd scanline fill per polygon.
  function raster(polys, box, cell) {
    const [x0, y0, x1, y1] = box;
    const cols = Math.max(2, Math.ceil((x1 - x0) / cell)), rows = Math.max(2, Math.ceil((y1 - y0) / cell));
    const g = new Uint8Array(cols * rows);
    const xs = [];
    for (const P of polys) {
      if (P.b[2] < x0 || P.b[0] > x1 || P.b[3] < y0 || P.b[1] > y1) continue;
      const r0 = Math.max(0, Math.floor((y1 - P.b[3]) / cell)), r1 = Math.min(rows - 1, Math.ceil((y1 - P.b[1]) / cell));
      for (let r = r0; r <= r1; r++) {
        const y = y1 - (r + 0.5) * cell;
        xs.length = 0;
        for (const ring of P.rings) {
          for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const a = ring[i], b = ring[j];
            if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
          }
        }
        if (xs.length < 2) continue;
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          let c0 = Math.ceil((xs[k] - x0) / cell - 0.5), c1 = Math.floor((xs[k + 1] - x0) / cell - 0.5);
          if (c1 < 0 || c0 >= cols) continue;
          c0 = Math.max(0, c0); c1 = Math.min(cols - 1, c1);
          g.fill(1, r * cols + c0, r * cols + c1 + 1);
        }
      }
    }
    return { g, cols, rows, x0, y1, cell };
  }
  const cellOf = (R, p) => [Math.floor((p[0] - R.x0) / R.cell), Math.floor((R.y1 - p[1]) / R.cell)];
  const posOf = (R, c, r) => [R.x0 + (c + 0.5) * R.cell, R.y1 - (r + 0.5) * R.cell];

  function hav(a, b) {
    const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  const pathNm = p => { let s = 0; for (let i = 1; i < p.length; i++) s += hav(p[i - 1], p[i]); return s; };

  // does the straight (lon/lat) segment cross land, ignoring the ends near ports?
  function crosses(polys, a, b, endSkip) {
    const box = [Math.min(a[0], b[0]) - 0.1, Math.min(a[1], b[1]) - 0.1, Math.max(a[0], b[0]) + 0.1, Math.max(a[1], b[1]) + 0.1];
    const span = Math.max(box[2] - box[0], box[3] - box[1]);
    const cell = Math.max(0.01, span / 400);
    const R = raster(polys, box, cell);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.max(2, Math.ceil(L / (cell * 0.5)));
    for (let i = 1; i < n; i++) {
      const t = i / n; const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (Math.hypot(p[0] - a[0], p[1] - a[1]) < endSkip[0] || Math.hypot(p[0] - b[0], p[1] - b[1]) < endSkip[1]) continue;
      const [c, r] = cellOf(R, p);
      if (c >= 0 && r >= 0 && c < R.cols && r < R.rows && R.g[r * R.cols + c]) return true;
    }
    return false;
  }

  // A* on a local raster between a and b. Returns lon/lat points or null.
  function localPath(polys, a, b, freeA, freeB) {
    const span = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    const pad = Math.max(0.6, span * 0.45);
    const box = [Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad, Math.max(a[0], b[0]) + pad, Math.max(a[1], b[1]) + pad];
    const W = Math.max(box[2] - box[0], box[3] - box[1]);
    const cell = Math.max(0.008, W / 420);
    const R = raster(polys, box, cell);
    const { cols, rows, g } = R;
    // free the ports' neighbourhoods (ports sit on the coast)
    const free = (p, rr) => { const [c, r] = cellOf(R, p); for (let dr = -rr; dr <= rr; dr++) for (let dc = -rr; dc <= rr; dc++) { const cc = c + dc, r2 = r + dr; if (cc >= 0 && r2 >= 0 && cc < cols && r2 < rows && dc * dc + dr * dr <= rr * rr) g[r2 * cols + cc] = 0; } };
    free(a, Math.max(2, Math.round(freeA / cell))); free(b, Math.max(2, Math.round(freeB / cell)));
    // cost near land is higher, so routes keep off the coast
    const near = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (g[r * cols + c]) for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) { const cc = c + dc, r2 = r + dr; if (cc >= 0 && r2 >= 0 && cc < cols && r2 < rows) near[r2 * cols + cc] = 1; }
    const kx = Math.cos(((a[1] + b[1]) / 2) * rad);
    const [sc, sr] = cellOf(R, a), [tc, tr] = cellOf(R, b);
    const S = sr * cols + sc, T = tr * cols + tc;
    const N = cols * rows, gs = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const h = i => { const c = i % cols, r = (i / cols) | 0; return Math.hypot((c - tc) * kx, r - tr); };
    const heap = [];
    const push = (f, i) => { heap.push([f, i]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
    gs[S] = 0; push(h(S), S);
    const D = [[1, 0, kx], [-1, 0, kx], [0, 1, 1], [0, -1, 1], [1, 1, Math.hypot(kx, 1)], [1, -1, Math.hypot(kx, 1)], [-1, 1, Math.hypot(kx, 1)], [-1, -1, Math.hypot(kx, 1)]];
    let found = false, guard = 0;
    while (heap.length && guard++ < 400000) {
      const [, i] = pop(); if (closed[i]) continue; closed[i] = 1;
      if (i === T) { found = true; break; }
      const c = i % cols, r = (i / cols) | 0;
      for (const [dc, dr, w] of D) {
        const cc = c + dc, r2 = r + dr; if (cc < 0 || r2 < 0 || cc >= cols || r2 >= rows) continue;
        const j = r2 * cols + cc; if (g[j] || closed[j]) continue;
        const ng = gs[i] + w * (near[j] ? 2.2 : 1);
        if (ng < gs[j]) { gs[j] = ng; prev[j] = i; push(ng + h(j), j); }
      }
    }
    if (!found) return null;
    const cells = []; for (let i = T; i >= 0; i = prev[i]) cells.push(i); cells.reverse();
    // string pulling with line of sight against land and near-land
    const los = (i, j) => { const c0 = i % cols, r0 = (i / cols) | 0, c1 = j % cols, r1 = (j / cols) | 0; const n = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0)) * 2; for (let k = 1; k < n; k++) { const c = Math.round(c0 + (c1 - c0) * k / n), r = Math.round(r0 + (r1 - r0) * k / n); const q = r * cols + c; if (g[q] || (near[q] && !near[i] && !near[j])) return false; } return true; };
    const keep = [cells[0]]; let k = 0;
    while (k < cells.length - 1) { let m = cells.length - 1; while (m > k + 1 && !los(cells[k], cells[m])) m--; keep.push(cells[m]); k = m; }
    const out = keep.map(i => posOf(R, i % cols, (i / cols) | 0));
    out[0] = a; out[out.length - 1] = b;
    return out;
  }

  // Repair a sea path so no segment crosses land.
  function repair(polys, path) {
    if (!polys) return path;
    const out = [path[0]];
    for (let i = 1; i < path.length; i++) {
      const a = out[out.length - 1], b = path[i];
      const ea = i === 1 ? 0.12 : 0.02, eb = i === path.length - 1 ? 0.12 : 0.02;
      if (Math.abs(b[0] - a[0]) < 40 && crosses(polys, a, b, [ea, eb])) {
        const sub = localPath(polys, a, b, ea, eb);
        if (sub) { for (let k = 1; k < sub.length; k++) out.push(sub[k]); continue; }
      }
      out.push(b);
    }
    return out;
  }

  // ---------- great-circle arc for planes ----------
  function greatCircle(a, b, n = 64) {
    const toV = p => { const l = p[0] * rad, f = p[1] * rad; return [Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f)]; };
    const A = toV(a), B = toV(b);
    const d = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])));
    if (d < 1e-9) return [a, b];
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, s1 = Math.sin((1 - t) * d) / Math.sin(d), s2 = Math.sin(t * d) / Math.sin(d);
      const x = s1 * A[0] + s2 * B[0], y = s1 * A[1] + s2 * B[1], z = s1 * A[2] + s2 * B[2];
      let lon = Math.atan2(y, x) / rad; const lat = Math.atan2(z, Math.hypot(x, y)) / rad;
      if (out.length) { const pl = out[out.length - 1][0]; while (lon - pl > 180) lon -= 360; while (lon - pl < -180) lon += 360; }
      out.push([lon, lat]);
    }
    return out;
  }

  // ---------- leg builder ----------
  function buildLeg(ctx, a, b, mode) {
    // a, b: [lon,lat]
    let path, nm;
    if (mode === 'ship' && ctx.sea) {
      const ok = ctx.land ? (p, q) => !crosses(ctx.land, p, q, [0.12, 0.01]) : null;
      const r = root.KSea.route(ctx.sea, a, b, ok);
      if (r) { path = repair(ctx.land, repair(ctx.land, r.path)); nm = pathNm(path); }
    }
    if (!path) { path = greatCircle(a, b); nm = hav(a, b); }
    return { path, nm };
  }

  // ---------- camera (Mercator, radians) ----------
  const mx = lon => lon * rad;
  const my = lat => Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, lat)) * rad / 2));
  const unmy = y => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) / rad;
  // view = [cx, cy, w] in mercator radians, w = visible width
  function fit(points, aspect, pad = 1.35, minW = 0.09) {
    const base = points[0][0];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of points) { let l = p[0]; while (l - base > 180) l -= 360; while (l - base < -180) l += 360; const x = mx(l), y = my(p[1]); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const w = Math.max(minW, (x1 - x0) * pad, (y1 - y0) * pad * aspect);
    return [(x0 + x1) / 2, (y0 + y1) / 2, w];
  }

  root.KCore = { landFromFeatures, raster, repair, crosses, localPath, greatCircle, buildLeg, hav, pathNm, fit, mx, my, unmy, NM_KM };
})(typeof window !== 'undefined' ? window : globalThis);
