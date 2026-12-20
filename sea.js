// Sea routing over a maritime network (shared by app and tests).
// net: array of polylines [[lon,lat],...]. Builds graph, Dijkstra.
(function (root) {
  const R = 3440.065; // earth radius in nm
  const rad = Math.PI / 180;
  function hav(a, b) {
    const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function build(net) {
    const idx = new Map(), pts = [], adj = [];
    const id = p => {
      let lon = p[0];
      if (lon <= -180) lon += 360; // wrap antimeridian so the network joins up
      const k = lon.toFixed(4) + ',' + p[1].toFixed(4);
      let i = idx.get(k);
      if (i === undefined) { i = pts.length; idx.set(k, i); pts.push([lon, p[1]]); adj.push([]); }
      return i;
    };
    for (const line of net) {
      for (let j = 1; j < line.length; j++) {
        const a = id(line[j - 1]), b = id(line[j]);
        if (a === b) continue;
        const d = hav(pts[a], pts[b]);
        adj[a].push(b, d); adj[b].push(a, d);
      }
    }
    return { pts, adj };
  }
  function nearest(g, p, k) {
    // k nearest nodes
    const best = [];
    for (let i = 0; i < g.pts.length; i++) {
      const q = g.pts[i];
      if (Math.abs(q[1] - p[1]) > 25) continue;
      const d = hav(p, q);
      if (best.length < k || d < best[best.length - 1][1]) {
        best.push([i, d]); best.sort((x, y) => x[1] - y[1]); if (best.length > k) best.pop();
      }
    }
    return best;
  }
  function route(g, a, b, ok) {
    // multi-source/target dijkstra: start from several nodes near a, end at nodes near b
    const pickN = p => { const c = nearest(g, p, 14); if (!ok) return c.slice(0, 4); const good = c.filter(([i]) => ok(p, g.pts[i])).slice(0, 4); return good.length ? good : c.slice(0, 4); };
    const sa = pickN(a), sb = pickN(b);
    const n = g.pts.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
    const heap = []; // [d, i]
    const push = (d, i) => { heap.push([d, i]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
    for (const [i, d] of sa) { if (d < dist[i]) { dist[i] = d; push(d, i); } }
    const targets = new Map(sb.map(([i, d]) => [i, d]));
    let bestEnd = -1, bestTotal = Infinity;
    while (heap.length) {
      const [d, i] = pop();
      if (d > dist[i]) continue;
      if (d >= bestTotal) break;
      if (targets.has(i)) { const t = d + targets.get(i); if (t < bestTotal) { bestTotal = t; bestEnd = i; } }
      const ad = g.adj[i];
      for (let j = 0; j < ad.length; j += 2) { const nb = ad[j], nd = d + ad[j + 1]; if (nd < dist[nb]) { dist[nb] = nd; prev[nb] = i; push(nd, nb); } }
    }
    if (bestEnd < 0) return null;
    const path = []; for (let i = bestEnd; i >= 0; i = prev[i]) path.push(g.pts[i]);
    path.reverse();
    // unwrap longitudes so the line is continuous
    const out = [a];
    for (const p of path) { const last = out[out.length - 1]; let lon = p[0]; while (lon - last[0] > 180) lon -= 360; while (lon - last[0] < -180) lon += 360; out.push([lon, p[1]]); }
    const lb = out[out.length - 1]; let blon = b[0]; while (blon - lb[0] > 180) blon -= 360; while (blon - lb[0] < -180) blon += 360; out.push([blon, b[1]]);
    let len = 0; for (let i = 1; i < out.length; i++) len += hav(out[i - 1], out[i]);
    return { path: out, nm: len };
  }
  root.KSea = { build, route, hav };
})(typeof window !== 'undefined' ? window : globalThis);
