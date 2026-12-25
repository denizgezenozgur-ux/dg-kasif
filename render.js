// Kâşif Pasaportu — video renderer (route film + passport film), Canvas 2D.
// All sizes are in design units u = W / 405 (frames are designed at 405 x 720).
(function (root) {
  const rad = Math.PI / 180;
  const C = root.KCore;

  // ---------- themes ----------
  const THEMES = {
    dark: {
      sea: '#0A1114', land: '#1C2427', edge: '#0A1114', line: '#BFE7EE', acc: '#FF6A3D', ink: '#EEF3F4', mute: '#8FA0A4',
      card: '#F2F5F5', cardInk: '#0E1A1D', rule: 'rgba(238,243,244,0.18)', shade: [10, 17, 20],
      visited: ['#2F8F8A', '#3E6FB0', '#B9844E', '#8A5BB0', '#B5566B', '#5E9E5A', '#C9A13B', '#4F8FBF'],
    },
    light: {
      sea: '#E6EDEF', land: '#CDD6D9', edge: '#E6EDEF', line: '#0F4E5A', acc: '#E2522B', ink: '#0E1A1D', mute: '#4F6166',
      card: '#0E1A1D', cardInk: '#F2F5F5', rule: 'rgba(14,26,29,0.18)', shade: [230, 237, 239],
      visited: ['#6FC0B9', '#86A9DA', '#E1B784', '#B99AD6', '#E39AAA', '#9CCB8F', '#E5C96E', '#8EC0E3'],
    },
  };
  const PP = { cover: '#123B3F', coverIn: '#0D2C30', brass: '#D2B46A', paper: '#F3F1EA', paper2: '#E9E5DA', ink: '#1E2B33', mute: '#6B7479', rule: '#D5D0C3',
    inks: ['#1F4E8C', '#0F6B6B', '#A33A2A', '#6A3E9A', '#2E6B3A', '#9A5B12', '#7A2E57', '#2B3F8F'] };

  const F = { disp: "'Barlow Condensed', 'Arial Narrow', sans-serif", body: "Inter, system-ui, sans-serif", mono: "'IBM Plex Mono', ui-monospace, monospace", hand: "Caveat, 'Segoe Script', cursive" };
  const font = (w, px, fam) => `${w} ${px}px ${fam}`;

  // ---------- easing / math ----------
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = t => (t = clamp(t), t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const easeOut = t => 1 - (1 - clamp(t)) ** 3;
  const back = t => { t = clamp(t); const c = 1.7; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
  const lerp = (a, b, t) => a + (b - a) * t;
  const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // ---------- text helpers ----------
  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const pd = s => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return { y, m, d }; };
  const monthYear = s => { const p = pd(s); return p ? `${MONTHS[p.m - 1]} ${p.y}` : ''; };
  const dayMon = s => { const p = pd(s); return p ? `${p.d} ${MONTHS[p.m - 1].slice(0, 3)}` : ''; };
  const dotDate = s => { const p = pd(s); return p ? `${String(p.d).padStart(2, '0')}.${String(p.m).padStart(2, '0')}.${String(p.y).slice(2)}` : ''; };
  const fmtN = n => Math.round(n).toLocaleString('tr-TR');
  const upTR = s => (s || '').toLocaleUpperCase('tr-TR');

  function fitText(ctx, text, maxW) { if (ctx.measureText(text).width <= maxW) return text; let t = text; while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  // ---------- icons (24x24 stroke paths) ----------
  const ICON = {
    ship: new Path2D('M3 17l2 3h14l2-3 M4 17l1.5-5h13L20 17 M8 12V7h8v5 M12 4v3'),
    plane: new Path2D('M10.5 3.5c0-.8.7-1.5 1.5-1.5s1.5.7 1.5 1.5V9l7 4v2l-7-2v5l2 1.5V21l-3.5-1-3.5 1v-1.5l2-1.5v-5l-7 2v-2l7-4z'),
    anchor: new Path2D('M12 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4 M12 7v14 M8 11h8 M4 14a8 8 0 0 0 16 0'),
    pin: new Path2D('M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z M12 8a2 2 0 1 0 0 4a2 2 0 1 0 0-4'),
  };
  function icon(ctx, name, x, y, size, color, lw = 1.8) { ctx.save(); ctx.translate(x, y); ctx.scale(size / 24, size / 24); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(ICON[name]); ctx.restore(); }
  const PLANE_FILL = new Path2D('M0,-11 C1.2,-11 1.6,-9 1.6,-7 L1.6,-3 L10,2.2 L10,4.4 L1.6,2 L1.2,7.4 L4,9.6 L4,11 L0,10 L-4,11 L-4,9.6 L-1.2,7.4 L-1.6,2 L-10,4.4 L-10,2.2 L-1.6,-3 L-1.6,-7 C-1.6,-9 -1.2,-11 0,-11 Z');
  const SHIP_FILL = new Path2D('M0,-11 C3,-7 3.6,-3 3.6,2 L3.6,10 L-3.6,10 L-3.6,2 C-3.6,-3 -3,-7 0,-11 Z');

  // ---------- emblem ----------
  function emblem(ctx, cx, cy, size, color) {
    const s = size / 120;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 57, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, 37, 0, Math.PI * 2); ctx.stroke();
    // ring text
    const txt = 'KÂŞİF PASAPORTU · BY DG · ';
    ctx.font = font(600, 11.5, F.disp); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const full = txt + txt; let total = 0; const ws = [...full].map(ch => { const w = ctx.measureText(ch).width + 2.2; total += w; return w; });
    const R = 47, k = (Math.PI * 2) / total; let ang = -Math.PI / 2 - Math.PI; let i = 0;
    for (const ch of full) { const w = ws[i++]; const a = ang + (w / 2) * k; ctx.save(); ctx.rotate(a + Math.PI / 2); ctx.fillText(ch, 0, -R); ctx.restore(); ang += w * k; }
    // compass
    ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
    const a0 = ctx.globalAlpha; ctx.beginPath(); ctx.moveTo(0, -32); ctx.lineTo(6, 0); ctx.lineTo(0, 32); ctx.lineTo(-6, 0); ctx.closePath(); ctx.globalAlpha = a0 * 0.18; ctx.fill(); ctx.globalAlpha = a0; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-32, 0); ctx.lineTo(0, -6); ctx.lineTo(32, 0); ctx.lineTo(0, 6); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -32); ctx.lineTo(6, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-20, 19); for (let j = 0; j < 4; j++) { ctx.quadraticCurveTo(-20 + j * 10 + 2.5, 15, -20 + j * 10 + 5, 19); ctx.quadraticCurveTo(-20 + j * 10 + 7.5, 23, -20 + j * 10 + 10, 19); }
    ctx.lineWidth = 1.4; ctx.stroke();
    ctx.restore();
  }

  // ---------- flags ----------
  function flag(ctx, S, a2, x, y, w) {
    const img = S.flags && S.flags[a2]; const h = w * 2 / 3;
    ctx.save(); rr(ctx, x, y, w, h, w * 0.08); ctx.clip();
    if (img && img.complete && img.naturalWidth) ctx.drawImage(img, x, y, w, h); else { ctx.fillStyle = '#8FA0A4'; ctx.fillRect(x, y, w, h); }
    ctx.restore();
  }

  // ---------- scene preparation ----------
  // trip: {stops:[{name, a2, lon, lat, code, kind, date}], legs:[{mode, path, nm}], title, name, profession, units, theme}
  function prepare(trip, assets) {
    const stops = trip.stops.map(s => ({ ...s }));
    const legs = [];
    // unwrap longitudes sequentially so the whole route is continuous
    let shift = 0;
    for (let i = 0; i < trip.legs.length; i++) {
      const L = trip.legs[i]; let path = L.path.map(p => [p[0], p[1]]);
      const prevEnd = i === 0 ? [stops[0].lon, stops[0].lat] : legs[i - 1].path[legs[i - 1].path.length - 1];
      let off = 0; while (path[0][0] + off - prevEnd[0] > 180) off -= 360; while (path[0][0] + off - prevEnd[0] < -180) off += 360;
      path = path.map(p => [p[0] + off, p[1]]);
      legs.push({ mode: L.mode, path, nm: L.nm });
    }
    const aspect = 720 / 405;
    const pts = [[stops[0].lon, stops[0].lat], ...legs.flatMap(l => l.path)];
    const all = C.fit(pts.length > 1 ? pts : [pts[0], [pts[0][0] + 4, pts[0][1] + 2]], aspect, 1.5, 0.16);
    const views = legs.map(l => C.fit(l.path, aspect, 1.7, 0.11));
    // timeline
    const tl = []; let t = 0;
    tl.push({ k: 'intro', t0: t, t1: (t += 2.4) });
    legs.forEach((l, i) => {
      tl.push({ k: 'fly', i, t0: t, t1: (t += 1.1), from: i === 0 ? all : views[i - 1], to: views[i] });
      const dur = clamp(1.8 + l.nm / 700, 2.0, 4.6);
      tl.push({ k: 'travel', i, t0: t, t1: (t += dur) });
      tl.push({ k: 'arrive', i, t0: t, t1: (t += 1.3) });
    });
    tl.push({ k: 'fly', i: legs.length, t0: t, t1: (t += 1.5), from: legs.length ? views[legs.length - 1] : all, to: all, out: true });
    tl.push({ k: 'end', t0: t, t1: (t += 3.6) });
    // arrivals: stop index -> time
    const arr = [0.6];
    tl.filter(s => s.k === 'travel').forEach(s => arr.push(s.t1));
    // countries in visit order
    const visits = []; const seen = new Map();
    stops.forEach((s, i) => { if (s.a2 && !seen.has(s.a2)) { seen.set(s.a2, visits.length); visits.push({ a2: s.a2, t: arr[i] || 0, stop: i }); } });
    const colorOf = a2 => { const i = visits.findIndex(v => v.a2 === a2); return (i < 0 ? hash(a2) : i) % 8; };
    const feats = assets.byA2;
    return { trip, stops, legs, views, all, tl, dur: t, arr, visits, colorOf, feats, assets, flags: assets.flags };
  }

  // ---------- projection for a view ----------
  function projFor(view, W, H) {
    const [cx, cy, w] = view; const k = W / w;
    return root.d3.geoMercator().rotate([-cx / rad, 0]).scale(k).translate([W / 2, H / 2 + k * cy]).clipExtent([[-20, -20], [W + 20, H + 20]]).precision(0.3);
  }
  function viewBox(view, W, H) {
    const [cx, cy, w] = view; const h = w * H / W;
    return { lon0: (cx - w / 2) / rad, lon1: (cx + w / 2) / rad, lat0: C.unmy(cy - h / 2), lat1: C.unmy(cy + h / 2) };
  }
  function intersects(b, vb) {
    if (b.lat1 < vb.lat0 || b.lat0 > vb.lat1) return false;
    if (b.wide) return true;
    for (const off of [-360, 0, 360]) if (b.lon1 + off >= vb.lon0 && b.lon0 + off <= vb.lon1) return true;
    return false;
  }

  // ---------- route film ----------
  function camera(S, t) {
    for (const s of S.tl) {
      if (t < s.t0 || t > s.t1) continue;
      const p = (t - s.t0) / (s.t1 - s.t0);
      if (s.k === 'intro') return S.all;
      if (s.k === 'fly') { const f = root.d3.interpolateZoom(s.from, s.to); return f(ease(p)); }
      if (s.k === 'travel' || s.k === 'arrive') { const v = S.views[s.i]; const z = s.k === 'travel' ? lerp(1, 0.965, p) : lerp(0.965, 0.95, p); return [v[0], v[1], v[2] * z]; }
      if (s.k === 'end') return [S.all[0], S.all[1], S.all[2] * lerp(1, 0.94, p)];
    }
    return S.all;
  }
  function stateAt(S, t) {
    // current leg & progress
    let cur = -1, p = 0, phase = 'intro';
    for (const s of S.tl) {
      if (t >= s.t0 && t <= s.t1) {
        phase = s.k;
        if (s.k === 'travel') { cur = s.i; p = ease((t - s.t0) / (s.t1 - s.t0)); }
        else if (s.k === 'arrive') { cur = s.i; p = 1; }
        else if (s.k === 'fly' && !s.out) { cur = s.i - 1; p = 1; }
        else if (s.k === 'fly' || s.k === 'end') { cur = S.legs.length - 1; p = 1; }
        break;
      }
    }
    if (t > S.dur) { phase = 'end'; cur = S.legs.length - 1; p = 1; }
    let dist = 0; for (let i = 0; i < S.legs.length; i++) { if (i < cur) dist += S.legs[i].nm; else if (i === cur) dist += S.legs[i].nm * p; }
    const arrived = S.arr.filter(a => t >= a).length; // stops arrived
    return { cur, p, phase, dist, arrived };
  }
  function seg(S, t) { return S.tl.find(s => t >= s.t0 && t <= s.t1) || S.tl[S.tl.length - 1]; }

  function screenPath(proj, path, mode, W) {
    const pts = path.map(p => proj(p)).filter(Boolean);
    if (mode === 'plane' && pts.length > 1) {
      const a = pts[0], b = pts[pts.length - 1]; const dx = b[0] - a[0], dy = b[1] - a[1]; const L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L, ny = dx / L; const sgn = nx * 0 + ny < 0 ? 1 : -1; // bulge upwards on screen
      const bulge = Math.min(L * 0.16, W * 0.18);
      return pts.map((q, i) => { const s = Math.sin(Math.PI * i / (pts.length - 1)); return [q[0] + nx * bulge * s * sgn, q[1] + ny * bulge * s * sgn]; });
    }
    return pts;
  }
  function strokeSmooth(ctx, pts, upto) {
    // draw polyline up to fraction (0..1) of its length, returns head {x,y,a}
    const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = L[L.length - 1] || 1, stop = total * upto;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    let head = { x: pts[0][0], y: pts[0][1], a: 0 };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      head.a = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (L[i] <= stop) { ctx.lineTo(b[0], b[1]); head.x = b[0]; head.y = b[1]; }
      else { const r = (stop - L[i - 1]) / ((L[i] - L[i - 1]) || 1); const x = a[0] + (b[0] - a[0]) * r, y = a[1] + (b[1] - a[1]) * r; ctx.lineTo(x, y); head.x = x; head.y = y; break; }
    }
    ctx.stroke();
    return head;
  }

  function drawRoute(ctx, W, H, t, S, opt = {}) {
    const th = THEMES[S.trip.theme] || THEMES.dark; const u = W / 405;
    const view = camera(S, t); const proj = projFor(view, W, H); const vb = viewBox(view, W, H);
    const path = root.d3.geoPath(proj, ctx);
    const st = stateAt(S, t); const sg = seg(S, t);
    // sea
    ctx.fillStyle = th.sea; ctx.fillRect(0, 0, W, H);
    // land
    const visitT = new Map(S.visits.map(v => [v.a2, v.t]));
    ctx.lineJoin = 'round';
    // the light map is used in the preview, and wherever the view is wide enough that detail is lost
    const lite = S.assets.lite && (S.preview ? view[2] > 0.12 : view[2] > 0.9);
    for (const f of (lite ? S.assets.lite : S.assets.features)) {
      if (!intersects(f.b, vb)) continue;
      ctx.beginPath(); path(f);
      ctx.fillStyle = th.land; ctx.fill();
      const vt = visitT.get(f.a2);
      if (vt !== undefined && t >= vt) { ctx.globalAlpha = easeOut((t - vt) / 0.7); ctx.fillStyle = th.visited[S.colorOf(f.a2)]; ctx.fill(); ctx.globalAlpha = 1; }
      ctx.strokeStyle = th.edge; ctx.lineWidth = 0.7 * u; ctx.stroke();
    }
    // routes
    ctx.lineCap = 'round';
    let head = null, headMode = null;
    S.legs.forEach((L, i) => {
      if (i > st.cur) return;
      const pts = screenPath(proj, L.path, L.mode, W); if (pts.length < 2) return;
      const active = i === st.cur && (st.phase === 'travel' || st.phase === 'arrive');
      ctx.setLineDash(L.mode === 'plane' && !active ? [1 * u, 5 * u] : []);
      ctx.strokeStyle = active ? th.acc : th.line; ctx.lineWidth = (active ? 2.6 : 1.7) * u; ctx.globalAlpha = active ? 1 : 0.9;
      const h = strokeSmooth(ctx, pts, i === st.cur ? st.p : 1);
      ctx.globalAlpha = 1; ctx.setLineDash([]);
      if (i === st.cur && st.phase === 'travel') { head = h; headMode = L.mode; }
    });
    // stops
    for (let i = 0; i < Math.min(st.arrived, S.stops.length); i++) {
      const s = S.stops[i]; const q = proj(i === 0 ? [s.lon, s.lat] : S.legs[i - 1].path[S.legs[i - 1].path.length - 1]); if (!q) continue;
      ctx.beginPath(); ctx.arc(q[0], q[1], 3.4 * u, 0, Math.PI * 2); ctx.fillStyle = th.sea; ctx.fill(); ctx.strokeStyle = th.line; ctx.lineWidth = 1.7 * u; ctx.stroke();
    }
    // vehicle
    if (head) {
      ctx.save(); ctx.translate(head.x, head.y);
      ctx.beginPath(); ctx.arc(0, 0, 14 * u, 0, Math.PI * 2); ctx.fillStyle = th.acc; ctx.globalAlpha = 0.22; ctx.fill(); ctx.globalAlpha = 1;
      ctx.rotate(head.a + Math.PI / 2); ctx.scale(u * 0.95, u * 0.95);
      ctx.fillStyle = th.acc; ctx.strokeStyle = th.sea; ctx.lineWidth = 1.2;
      const shape = headMode === 'plane' ? PLANE_FILL : SHIP_FILL; ctx.fill(shape); ctx.stroke(shape);
      ctx.restore();
    }
    // shades for text
    const [r, g, b] = th.shade;
    let gr = ctx.createLinearGradient(0, 0, 0, 200 * u); gr.addColorStop(0, `rgba(${r},${g},${b},0.94)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, 200 * u);
    gr = ctx.createLinearGradient(0, H - 210 * u, 0, H); gr.addColorStop(0, `rgba(${r},${g},${b},0)`); gr.addColorStop(0.55, `rgba(${r},${g},${b},0.94)`); gr.addColorStop(1, `rgba(${r},${g},${b},0.98)`); ctx.fillStyle = gr; ctx.fillRect(0, H - 210 * u, W, 210 * u);

    overlays(ctx, W, H, t, S, th, u, st, sg, proj);
  }

  function modeWord(m) { return m === 'plane' ? 'Uçuş' : 'Sefer'; }
  function unitOf(S) { return S.trip.units === 'km' ? { k: C.NM_KM, short: 'km', long: 'Kilometre' } : { k: 1, short: 'nm', long: 'Deniz mili' }; }
  function placeLabel(S) { const m = new Set(S.legs.map(l => l.mode)); return m.size === 1 && m.has('plane') ? 'Havalimanı' : m.size === 1 ? 'Liman' : 'Liman ve havalimanı'; }
  function dateRange(S) {
    const ds = S.stops.map(s => s.date).filter(Boolean).sort(); if (!ds.length) return `${S.stops.length} durak`;
    const a = pd(ds[0]), b = pd(ds[ds.length - 1]);
    if (a.y === b.y && a.m === b.m) return a.d === b.d ? `${a.d} ${MONTHS[a.m - 1]} ${a.y}` : `${a.d} – ${b.d} ${MONTHS[a.m - 1]} ${a.y}`;
    if (a.y === b.y) return `${a.d} ${MONTHS[a.m - 1]} – ${b.d} ${MONTHS[b.m - 1]} ${a.y}`;
    return `${MONTHS[a.m - 1]} ${a.y} – ${MONTHS[b.m - 1]} ${b.y}`;
  }

  function overlays(ctx, W, H, t, S, th, u, st, sg, proj) {
    const U = unitOf(S); const pad = 24 * u;
    const endP = sg.k === 'end' ? easeOut((t - sg.t0) / 0.7) : 0;
    const mainA = 1 - endP;
    ctx.textBaseline = 'alphabetic';
    if (mainA > 0) {
      ctx.globalAlpha = mainA;
      // top line
      ctx.fillStyle = th.mute; ctx.font = font(600, 13 * u, F.disp); ctx.textAlign = 'left';
      ctx.fillText(fitText(ctx, dateRange(S) + ' · ' + S.stops.length + ' durak', W * 0.6), pad, 38 * u);
      ctx.textAlign = 'right'; ctx.fillText('by DG', W - pad, 38 * u);
      emblem(ctx, W - pad - ctx.measureText('by DG').width - 14 * u, 33.5 * u, 22 * u, th.mute);
      // header
      const leg = st.cur >= 0 ? S.legs[st.cur] : null;
      const next = st.cur >= 0 ? S.stops[st.cur + 1] : null, from = st.cur >= 0 ? S.stops[st.cur] : S.stops[0];
      let big = S.trip.title || 'Rotam', sub = '';
      if (sg.k === 'intro') { big = S.trip.title || 'Rotam'; sub = dateRange(S); }
      else if (leg && next) { big = monthYear(next.date) || monthYear(from.date) || S.trip.title || 'Rotam'; sub = `${from.name} → ${next.name} · ${modeWord(leg.mode)}`; }
      ctx.fillStyle = th.ink; ctx.textAlign = 'left';
      let fs = 46; ctx.font = font(700, fs * u, F.disp); while (fs > 30 && ctx.measureText(big).width > W - pad * 2) { fs -= 2; ctx.font = font(700, fs * u, F.disp); }
      ctx.fillText(fitText(ctx, big, W - pad * 2), pad, 96 * u);
      if (sub) {
        ctx.font = font(400, 14 * u, F.body); ctx.fillStyle = th.mute;
        let x = pad; if (leg && sg.k !== 'intro') { icon(ctx, leg.mode === 'plane' ? 'plane' : 'ship', x, 106 * u, 16 * u, th.acc); x += 24 * u; }
        ctx.fillText(fitText(ctx, sub, W - x - pad), x, 120 * u);
      }
      // leg distance
      if (leg && (sg.k === 'travel' || sg.k === 'arrive')) {
        ctx.font = font(600, 16 * u, F.disp); ctx.fillStyle = th.acc; ctx.textAlign = 'right';
        ctx.fillText(`+${fmtN(leg.nm * st.p * U.k)} ${U.short}`, W - pad, H - 116 * u);
      }
      // stop card
      cards(ctx, W, H, t, S, th, u, sg, proj);
      // stats
      ctx.strokeStyle = th.rule; ctx.lineWidth = 1 * u; ctx.beginPath(); ctx.moveTo(pad, H - 82 * u); ctx.lineTo(W - pad, H - 82 * u); ctx.stroke();
      const nC = S.visits.filter(v => t >= v.t).length, nP = Math.min(st.arrived, S.stops.length);
      const cols = [[String(nC), 'Ülke'], [String(nP), placeLabel(S)], [fmtN(st.dist * U.k), U.long]];
      const cw = (W - pad * 2) / 3;
      cols.forEach(([v, l], i) => { ctx.textAlign = 'left'; ctx.fillStyle = th.ink; ctx.font = font(600, 36 * u, F.disp); ctx.fillText(v, pad + cw * i, H - 44 * u); ctx.fillStyle = th.mute; ctx.font = font(400, 11 * u, F.body); ctx.fillText(fitText(ctx, l, cw - 6 * u), pad + cw * i, H - 28 * u); });
      ctx.globalAlpha = 1;
    }
    if (sg.k === 'intro') introCard(ctx, W, H, t, S, th, u);
    if (endP > 0) endCard(ctx, W, H, endP, S, th, u, st);
  }

  function introCard(ctx, W, H, t, S, th, u) {
    // a subtle "start" pin on first stop handled by cards; here only a fade-in vignette
    const a = 1 - easeOut(t / 0.5); if (a <= 0) return;
    ctx.fillStyle = th.sea; ctx.globalAlpha = a; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  }

  function cards(ctx, W, H, t, S, th, u, sg, proj) {
    // show card of the stop just reached: during intro (stop 0) and arrive (stop i+1), fade during next fly
    let idx = -1, a = 0;
    if (sg.k === 'intro') { idx = 0; a = easeOut((t - 0.8) / 0.4); }
    else if (sg.k === 'arrive') { idx = sg.i + 1; a = easeOut((t - sg.t0) / 0.35); }
    else if (sg.k === 'fly' && !sg.out) { idx = sg.i; a = 1 - easeOut((t - sg.t0) / 0.4); }
    if (idx < 0 || a <= 0 || !S.stops[idx]) return;
    const s = S.stops[idx];
    const ll = idx === 0 ? [s.lon, s.lat] : S.legs[idx - 1].path[S.legs[idx - 1].path.length - 1];
    const q = proj(ll); if (!q) return;
    const mode = idx === 0 ? (S.legs[0] && S.legs[0].mode) : S.legs[idx - 1].mode;
    const subParts = [s.code, dayMon(s.date), idx === 0 ? 'Kalkış' : (mode === 'plane' ? 'Uçak' : 'Gemi')].filter(Boolean);
    ctx.font = font(700, 18 * u, F.disp); const w1 = ctx.measureText(s.name).width;
    ctx.font = font(400, 11 * u, F.body); const sub = subParts.join(' · '); const w2 = ctx.measureText(sub).width;
    const cw = Math.min(W - 36 * u, Math.max(w1, w2) + 54 * u), ch = 44 * u;
    let x = q[0] - cw / 2, y = q[1] - ch - 18 * u;
    x = clamp(x, 18 * u, W - 18 * u - cw); y = clamp(y, 140 * u, H - 230 * u);
    const pop = back(clamp(a * 1.0));
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x + cw / 2, y + ch); ctx.scale(0.9 + 0.1 * pop, 0.9 + 0.1 * pop); ctx.translate(-(x + cw / 2), -(y + ch));
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 18 * u; ctx.shadowOffsetY = 6 * u;
    rr(ctx, x, y, cw, ch, 6 * u); ctx.fillStyle = th.card; ctx.fill(); ctx.shadowColor = 'transparent';
    flag(ctx, S, s.a2, x + 10 * u, y + (ch - 18 * u) / 2, 24 * u);
    ctx.fillStyle = th.cardInk; ctx.textAlign = 'left'; ctx.font = font(700, 18 * u, F.disp); ctx.fillText(fitText(ctx, s.name, cw - 52 * u), x + 42 * u, y + 21 * u);
    ctx.globalAlpha = a * 0.75; ctx.font = font(400, 11 * u, F.body); ctx.fillText(fitText(ctx, sub, cw - 52 * u), x + 42 * u, y + 35 * u);
    ctx.restore();
  }

  function endCard(ctx, W, H, p, S, th, u, st) {
    const [r, g, b] = th.shade; const U = unitOf(S); const pad = 28 * u;
    ctx.fillStyle = `rgba(${r},${g},${b},${0.82 * p})`; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = p; ctx.textAlign = 'left';
    const y0 = 40 * u + (1 - p) * 20 * u;
    ctx.fillStyle = th.mute; ctx.font = font(600, 13 * u, F.disp); ctx.fillText(dateRange(S), pad, y0 + 32 * u);
    ctx.fillStyle = th.ink; ctx.font = font(700, 54 * u, F.disp);
    const lines = wrap(ctx, S.trip.title || 'Rotam', W - pad * 2).slice(0, 3);
    lines.forEach((l, i) => ctx.fillText(l, pad, y0 + (90 + i * 56) * u));
    let y = y0 + (90 + (lines.length - 1) * 56 + 26) * u;
    // flags
    const fw = 28 * u; let x = pad;
    S.visits.forEach(v => { if (x + fw > W - pad) { x = pad; y += fw * 0.75 + 8 * u; } flag(ctx, S, v.a2, x, y, fw); x += fw + 8 * u; });
    y += fw * 0.75 + 26 * u;
    ctx.strokeStyle = th.rule; ctx.lineWidth = 1 * u; ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
    const cw = (W - pad * 2) / 3; const vals = [[String(S.visits.length), 'Ülke', th.ink], [String(S.stops.length), placeLabel(S), th.ink], [fmtN(S.legs.reduce((a, l) => a + l.nm, 0) * U.k), U.long, th.acc]];
    vals.forEach(([v, l, c], i) => { ctx.fillStyle = c; ctx.font = font(600, 40 * u, F.disp); ctx.fillText(v, pad + cw * i, y + 50 * u); ctx.fillStyle = th.mute; ctx.font = font(400, 11 * u, F.body); ctx.fillText(fitText(ctx, l, cw - 6 * u), pad + cw * i, y + 68 * u); });
    const nS = S.legs.filter(l => l.mode === 'ship').length, nF = S.legs.length - nS; let ix = pad; const iy = y + 96 * u;
    ctx.font = font(400, 13 * u, F.body);
    if (nS) { icon(ctx, 'ship', ix, iy - 12 * u, 16 * u, th.line); ix += 22 * u; ctx.fillStyle = th.mute; const s1 = `${nS} sefer`; ctx.fillText(s1, ix, iy); ix += ctx.measureText(s1).width + 18 * u; }
    if (nF) { icon(ctx, 'plane', ix, iy - 12 * u, 16 * u, th.line); ix += 22 * u; ctx.fillStyle = th.mute; ctx.fillText(`${nF} uçuş`, ix, iy); }
    // signature
    const by = H - 32 * u;
    ctx.strokeStyle = th.rule; ctx.beginPath(); ctx.moveTo(pad, by - 70 * u); ctx.lineTo(W - pad, by - 70 * u); ctx.stroke();
    emblem(ctx, pad + 26 * u, by - 26 * u, 52 * u, th.ink);
    ctx.fillStyle = th.ink; ctx.font = font(700, 22 * u, F.disp); ctx.fillText('KÂŞİF PASAPORTU', pad + 66 * u, by - 28 * u);
    ctx.fillStyle = th.mute; ctx.font = font(400, 12 * u, F.body); ctx.fillText('Dünyada izini bırak · by DG', pad + 66 * u, by - 10 * u);
    if (S.trip.name) { ctx.textAlign = 'right'; ctx.fillStyle = th.ink; ctx.font = font(600, 16 * u, F.disp); ctx.fillText(fitText(ctx, S.trip.name.split(' ')[0], 90 * u), W - pad, by - 20 * u); }
    ctx.globalAlpha = 1;
  }
  function wrap(ctx, text, maxW) {
    const words = text.split(/\s+/); const lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur); return lines;
  }

  // ======================= PASSPORT FILM =======================
  function preparePassport(S) {
    // stamps: first stop per country, in visit order
    const stamps = S.visits.map(v => {
      const s = S.stops[v.stop]; const mode = v.stop === 0 ? (S.legs[0] ? S.legs[0].mode : 'ship') : S.legs[v.stop - 1].mode;
      const h = hash(v.a2 + s.name);
      return { a2: v.a2, country: upTR(countryName(v.a2)), place: upTR(s.name), date: dotDate(s.date) || (s.code || ''), mode, shape: ['circle', 'rect', 'oct', 'oval'][(h >>> 5) % 4], color: PP.inks[(h >>> 9) % PP.inks.length], rot: ((h >>> 13) % 17) - 8, h };
    });
    const pages = []; for (let i = 0; i < stamps.length; i += 4) pages.push(stamps.slice(i, i + 4));
    const tl = []; let t = 0;
    tl.push({ k: 'cover', t0: t, t1: (t += 1.5) });
    tl.push({ k: 'open', t0: t, t1: (t += 0.9) });
    tl.push({ k: 'id', t0: t, t1: (t += 2.6) });
    pages.forEach((pg, i) => {
      tl.push({ k: 'turn', from: i === 0 ? 'id' : i - 1, to: i, t0: t, t1: (t += 0.75) });
      const t0 = t; t += 0.25 + pg.length * 0.55 + 0.9;
      tl.push({ k: 'page', i, t0, t1: t, stampT: pg.map((_, j) => t0 + 0.25 + j * 0.55) });
    });
    tl.push({ k: 'close', t0: t, t1: (t += 0.8) });
    tl.push({ k: 'final', t0: t, t1: (t += 4.6) });
    return { stamps, pages, tl, dur: t, cache: new Map() };
  }
  let DN = null;
  function countryName(a2) {
    if (a2 === 'CY-N') return 'Kuzey Kıbrıs'; if (a2 === 'SO-S') return 'Somaliland';
    try { DN = DN || new Intl.DisplayNames(['tr'], { type: 'region' }); return DN.of(a2) || a2; } catch (e) { return a2; }
  }

  function stampCanvas(S, P, st, px) {
    const key = st.a2 + ':' + px;
    if (P.cache.has(key)) return P.cache.get(key);
    const size = Math.round(150 * px), cv = document.createElement('canvas'); cv.width = cv.height = size;
    const c = cv.getContext('2d'); c.translate(size / 2, size / 2); c.scale(px, px);
    c.strokeStyle = st.color; c.fillStyle = st.color; c.lineWidth = 2.6;
    const shape = (inset) => {
      c.beginPath();
      if (st.shape === 'circle') c.arc(0, 0, 62 - inset, 0, Math.PI * 2);
      else if (st.shape === 'oval') c.ellipse(0, 0, 70 - inset, 52 - inset, 0, 0, Math.PI * 2);
      else if (st.shape === 'rect') { const w = 69 - inset, h = 50 - inset; c.rect(-w, -h, w * 2, h * 2); }
      else { const r = 62 - inset, k = r * 0.41; c.moveTo(-k, -r); c.lineTo(k, -r); c.lineTo(r, -k); c.lineTo(r, k); c.lineTo(k, r); c.lineTo(-k, r); c.lineTo(-r, k); c.lineTo(-r, -k); c.closePath(); }
    };
    shape(0); c.stroke(); c.lineWidth = 1.1; shape(6); c.stroke();
    // texts
    const tall = st.shape === 'circle' || st.shape === 'oct';
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    const cmax = tall ? 92 : 112; let cs = 14; c.font = font(700, cs, F.disp); while (cs > 9 && c.measureText(spaced(st.country)).width > cmax) { cs -= 0.5; c.font = font(700, cs, F.disp); }
    c.fillText(fitText(c, spaced(st.country), cmax), 0, tall ? -30 : -24);
    // silhouette
    const f = S.feats.get(st.a2);
    if (f) {
      const sil = mainland(f);
      const pr = root.d3.geoMercator().fitExtent([[-22, -20], [22, 20]], sil);
      const gp = root.d3.geoPath(pr, c); c.beginPath(); gp(sil); c.globalAlpha = 0.5; c.fill(); c.globalAlpha = 1; c.lineWidth = 0.9; c.stroke();
    }
    let ps = 12; c.font = font(600, ps, F.disp); while (ps > 8.5 && c.measureText(st.place).width > (tall ? 78 : 100)) { ps -= 0.5; c.font = font(600, ps, F.disp); }
    const place = fitText(c, st.place, tall ? 78 : 100); const pw = c.measureText(place).width;
    c.save(); c.translate(-pw / 2 - 9, tall ? 23 : 21); c.scale(0.55, 0.55); c.translate(-12, -12); c.lineWidth = 2.6; c.stroke(ICON[st.mode === 'plane' ? 'plane' : 'anchor']); c.restore();
    c.fillText(place, 7, tall ? 32 : 30);
    c.font = font(500, 9.5, F.mono); c.fillText(st.date, 0, tall ? 45 : 42);
    // ink texture: knock out specks
    const R = rng(st.h); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 900; i++) { c.globalAlpha = 0.15 + R() * 0.6; c.beginPath(); c.arc(R() * size, R() * size, (0.3 + R() * 1.3) * px, 0, Math.PI * 2); c.fill(); }
    // a few lighter streaks
    for (let i = 0; i < 5; i++) { c.globalAlpha = 0.18; c.beginPath(); c.ellipse(R() * size, R() * size, (20 + R() * 40) * px, (2 + R() * 4) * px, R() * Math.PI, 0, Math.PI * 2); c.fill(); }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    P.cache.set(key, cv); return cv;
  }
  const spaced = s => s.split('').join('\u200A');
  function mainland(f) {
    const g = f.geometry; if (g.type !== 'MultiPolygon') return f;
    const areas = g.coordinates.map(p => root.d3.geoArea({ type: 'Polygon', coordinates: p }));
    const max = Math.max(...areas);
    // keep polygons near the largest one (drops far territories)
    const big = g.coordinates[areas.indexOf(max)]; const bc = root.d3.geoCentroid({ type: 'Polygon', coordinates: big });
    const keep = g.coordinates.filter((p, i) => areas[i] > max * 0.02 && root.d3.geoDistance(bc, root.d3.geoCentroid({ type: 'Polygon', coordinates: p })) < 0.25);
    return { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: keep.length ? keep : [big] } };
  }

  function bookRect(W, H, u) { const w = 340 * u, h = 480 * u; return { x: (W - w) / 2, y: (H - h) / 2 - 10 * u, w, h }; }

  function drawCover(ctx, B, u, S) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 50 * u; ctx.shadowOffsetY = 24 * u;
    ctx.beginPath(); ctx.moveTo(B.x + 6 * u, B.y); ctx.lineTo(B.x + B.w - 16 * u, B.y); ctx.arcTo(B.x + B.w, B.y, B.x + B.w, B.y + 16 * u, 16 * u); ctx.lineTo(B.x + B.w, B.y + B.h - 16 * u); ctx.arcTo(B.x + B.w, B.y + B.h, B.x + B.w - 16 * u, B.y + B.h, 16 * u); ctx.lineTo(B.x + 6 * u, B.y + B.h); ctx.arcTo(B.x, B.y + B.h, B.x, B.y, 6 * u); ctx.arcTo(B.x, B.y, B.x + 6 * u, B.y, 6 * u); ctx.closePath();
    ctx.fillStyle = PP.cover; ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(B.x, B.y, 9 * u, B.h);
    // leather grain
    const R = rng(7); ctx.globalAlpha = 0.05; ctx.fillStyle = '#000'; for (let i = 0; i < 500; i++) ctx.fillRect(B.x + R() * B.w, B.y + R() * B.h, 1.4 * u, 1.4 * u); ctx.globalAlpha = 1;
    const cx = B.x + B.w / 2;
    ctx.fillStyle = PP.brass; ctx.textAlign = 'center';
    ctx.font = font(600, 14 * u, F.disp); ctx.fillText(spacedWide('SEYAHAT KAYDI'), cx, B.y + 58 * u);
    emblem(ctx, cx, B.y + 172 * u, 150 * u, PP.brass);
    ctx.font = font(700, 40 * u, F.disp); ctx.fillText(spacedWide('KÂŞİF'), cx, B.y + 316 * u);
    ctx.font = font(600, 20 * u, F.disp); ctx.fillText(spacedWide('PASAPORTU', 2), cx, B.y + 344 * u);
    ctx.globalAlpha = 0.85; ctx.font = font(400, 14 * u, F.body); ctx.fillText(S.trip.name || '', cx, B.y + 382 * u);
    ctx.globalAlpha = 0.8; ctx.font = font(600, 13 * u, F.disp); const ys = yearsOf(S); ctx.fillText(spacedWide(`${ys} · BY DG`), cx, B.y + B.h - 34 * u);
    ctx.restore();
  }
  const spacedWide = (s, n = 1) => s.split('').join('\u200A'.repeat(n * 2));
  function yearsOf(S) { const ds = S.stops.map(s => s.date).filter(Boolean).sort(); if (!ds.length) return String(new Date().getFullYear()); const a = ds[0].slice(0, 4), b = ds[ds.length - 1].slice(0, 4); return a === b ? a : `${a} – ${b}`; }

  function paper(ctx, B, u, shadow = true) {
    ctx.save(); if (shadow) { ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 50 * u; ctx.shadowOffsetY = 24 * u; }
    rr(ctx, B.x, B.y, B.w, B.h, 10 * u); ctx.fillStyle = PP.paper; ctx.fill(); ctx.restore();
    // guilloche pattern
    ctx.save(); rr(ctx, B.x, B.y, B.w, B.h, 10 * u); ctx.clip(); ctx.strokeStyle = 'rgba(18,59,63,0.05)'; ctx.lineWidth = 0.8 * u;
    for (let i = 0; i < 26; i++) { ctx.beginPath(); for (let x = 0; x <= B.w; x += 6 * u) { const y = B.y + i * 19 * u + Math.sin((x / u) / 18 + i) * 6 * u; x === 0 ? ctx.moveTo(B.x + x, y) : ctx.lineTo(B.x + x, y); } ctx.stroke(); }
    ctx.restore();
  }

  function drawIdPage(ctx, B, u, S, P, t0, t) {
    paper(ctx, B, u, false);
    const p = 22 * u, x = B.x + p; let y = B.y + p;
    ctx.save(); ctx.globalAlpha = 0.07; emblem(ctx, B.x + B.w - 90 * u, B.y + 250 * u, 260 * u, PP.cover); ctx.restore();
    ctx.fillStyle = PP.cover; ctx.font = font(600, 12 * u, F.disp); ctx.textAlign = 'left'; ctx.fillText(spacedWide('KÂŞİF PASAPORTU'), x, y + 10 * u);
    ctx.textAlign = 'right'; ctx.fillText(spacedWide('SEYAHAT KAYDI'), B.x + B.w - p, y + 10 * u); ctx.textAlign = 'left';
    y += 28 * u;
    // photo
    const pw = 104 * u, ph = 132 * u;
    ctx.save(); rr(ctx, x, y, pw, ph, 4 * u); ctx.clip(); ctx.fillStyle = '#DCD8CC'; ctx.fillRect(x, y, pw, ph);
    if (S.photo) { const im = S.photo; const s = Math.max(pw / im.width, ph / im.height); ctx.filter = 'grayscale(0.25) contrast(1.05)'; ctx.drawImage(im, x + (pw - im.width * s) / 2, y + (ph - im.height * s) / 2, im.width * s, im.height * s); ctx.filter = 'none'; }
    else { ctx.fillStyle = '#C3BEB0'; ctx.beginPath(); ctx.arc(x + pw / 2, y + 52 * u, 22 * u, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.ellipse(x + pw / 2, y + ph + 6 * u, 44 * u, 48 * u, 0, Math.PI, 0); ctx.fill(); }
    ctx.restore();
    const nm = (S.trip.name || 'Kâşif').trim().split(/\s+/); const sur = nm.length > 1 ? nm.pop() : ''; const giv = nm.join(' ');
    const prof = profOf(S.trip.profession);
    const first = S.stops.map(s => s.date).filter(Boolean).sort();
    const rows = [['SOYADI / SURNAME', upTR(sur || '—')], ['ADI / NAME', upTR(giv)], ['MESLEK / PROFESSION', prof.name], ['İLK DAMGA', first[0] ? longDate(first[0]) : '—']];
    let ry = y + 6 * u; const rx = x + pw + 16 * u;
    rows.forEach(([k, v]) => { ctx.fillStyle = PP.mute; ctx.font = font(400, 9 * u, F.body); ctx.fillText(k, rx, ry + 4 * u); ctx.fillStyle = PP.ink; ctx.font = font(600, 13 * u, F.body); ctx.fillText(fitText(ctx, v, B.x + B.w - p - rx), rx, ry + 20 * u); ry += 33 * u; });
    y += ph + 16 * u;
    ctx.strokeStyle = PP.rule; ctx.lineWidth = 1 * u; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(B.x + B.w - p, y); ctx.stroke();
    // counters animate in
    const k = easeOut((t - t0 - 0.3) / 1.2);
    const U = unitOf(S); const ps = passportStats(S);
    const total = (S.trip.distManualNm != null ? S.trip.distManualNm : ps.nm) * U.k; // typed values win over the route's own
    const nEntry = S.trip.entryManual != null ? S.trip.entryManual : ps.entries;
    const cw = (B.w - p * 2) / 3;
    const stats = [[Math.round(S.visits.length * k), ' / 197', 'Ülke'], [Math.round(nEntry * k), '', prof.entryLabel], [fmtN(total * k), '', U.k === 1 ? prof.distNm : prof.distKm]];
    stats.forEach(([v, suf, l], i) => { const sx = x + cw * i; ctx.fillStyle = PP.cover; ctx.font = font(700, 30 * u, F.disp); ctx.fillText(String(v), sx, y + 40 * u); if (suf) { const w = ctx.measureText(String(v)).width; ctx.fillStyle = PP.mute; ctx.font = font(700, 15 * u, F.disp); ctx.fillText(suf, sx + w, y + 40 * u); } ctx.fillStyle = PP.mute; ctx.font = font(400, 10 * u, F.body); ctx.fillText(fitText(ctx, l, cw - 6 * u), sx, y + 55 * u); });
    y += 78 * u;
    // last stamp + flags
    const lastDate = first[first.length - 1]; const lastStop = S.stops[S.stops.length - 1];
    ctx.fillStyle = PP.mute; ctx.font = font(400, 9 * u, F.body); ctx.fillText('SON DAMGA', x, y);
    ctx.fillStyle = PP.ink; ctx.font = font(600, 13 * u, F.body); ctx.fillText(fitText(ctx, [lastDate ? longDate(lastDate) : '', lastStop ? lastStop.name : ''].filter(Boolean).join(' · '), 150 * u), x, y + 16 * u);
    let fx = B.x + B.w - p - 24 * u; const shown = S.visits.slice(-6).reverse();
    shown.forEach(v => { flag(ctx, S, v.a2, fx, y - 2 * u, 24 * u); fx -= 29 * u; });
    y += 52 * u;
    // signature, written progressively
    const sig = S.trip.name || '';
    ctx.save(); ctx.font = font(600, 30 * u, F.hand); const sw = ctx.measureText(sig).width; const reveal = easeOut((t - t0 - 0.6) / 1.4);
    ctx.beginPath(); ctx.rect(x - 4 * u, y - 34 * u, (sw + 8 * u) * reveal, 50 * u); ctx.clip(); ctx.fillStyle = '#2C4A6B'; ctx.fillText(sig, x, y); ctx.restore();
    // MRZ
    const fold = s => upTR(s).replace(/[ÇĞİÖŞÜÂÎÛ]/g, ch => ({ 'Ç': 'C', 'Ğ': 'G', 'İ': 'I', 'Ö': 'O', 'Ş': 'S', 'Ü': 'U', 'Â': 'A', 'Î': 'I', 'Û': 'U' }[ch])).replace(/[^A-Z]/g, '<');
    const l1 = ('P<KSF' + fold(sur) + '<<' + fold(giv)).padEnd(44, '<').slice(0, 44);
    const fd = (first[0] || '').replace(/-/g, '').slice(2) || '000000';
    const l2 = ('DG' + String(hash(S.trip.name || '') % 1e7).padStart(7, '0') + '<4KSF' + fd + '<<<<' + String(Math.round(total)).padStart(6, '0')).padEnd(44, '<').slice(0, 44);
    ctx.fillStyle = PP.ink; ctx.font = font(500, 10.5 * u, F.mono);
    ctx.save(); const mw = ctx.measureText(l1).width; const s = Math.min(1, (B.w - p * 2) / mw); ctx.translate(x, B.y + B.h - 38 * u); ctx.scale(s, 1); ctx.fillText(l1, 0, 0); ctx.fillText(l2, 0, 15 * u); ctx.restore();
  }
  const longDate = s => { const p = pd(s); return p ? `${p.d} ${MONTHS[p.m - 1]} ${p.y}` : ''; };
  // profession is free text; its labels follow the kind of work it names
  const OLD_PROF = { denizci: 'Denizci', pilot: 'Pilot', kabin: 'Kabin ekibi', gezgin: 'Gezgin' };
  const profName = v => OLD_PROF[v] || (v == null ? 'Denizci' : String(v));
  const fold = s => (s || '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // the passport's own counts, worked out from the route
  function passportStats(S) {
    const prof = profOf(S.trip.profession);
    const entries = prof.entries === 'ship' ? S.legs.filter(l => l.mode === 'ship').length : prof.entries === 'plane' ? S.legs.filter(l => l.mode === 'plane').length : S.stops.length;
    return { entries, nm: S.legs.reduce((a, l) => a + l.nm, 0), entryLabel: prof.entryLabel, distNm: prof.distNm, distKm: prof.distKm };
  }
  function profOf(v) {
    const name = profName(v).trim(), k = fold(name);
    const sea = { entries: 'ship', entryLabel: 'Liman girişi', distNm: 'Seyir mili', distKm: 'Seyir (km)' };
    const air = { entries: 'plane', entryLabel: 'Uçuş', distNm: 'Uçulan mil', distKm: 'Uçulan km' };
    const any = { entries: 'all', entryLabel: 'Durak', distNm: 'Deniz mili', distKm: 'Kilometre' };
    const base = /deniz|kaptan|zabit|makin|muhendis|gemi|lostromo|usta|tayfa|kilavuz|marin|sailor|seafar|captain|officer|engineer|bosun|cadet|harbiye|yat/.test(k) ? sea
      : /pilot|kabin|host|ucus|havaci|flight|cabin|crew|aviat/.test(k) ? air : any;
    return { name: name || '—', ...base };
  }

  function stampSlots(n, B, u, seed) {
    const R = rng(seed); const cx = [B.x + B.w * 0.28, B.x + B.w * 0.72], cy = [B.y + B.h * 0.33, B.y + B.h * 0.7];
    const out = []; for (let i = 0; i < n; i++) out.push([cx[i % 2] + (R() - 0.5) * 14 * u, cy[(i / 2) | 0] + (R() - 0.5) * 18 * u]);
    return out;
  }
  function drawStampPage(ctx, B, u, S, P, i, t, tl, px) {
    paper(ctx, B, u, false);
    const p = 20 * u;
    ctx.fillStyle = PP.mute; ctx.font = font(600, 12 * u, F.disp); ctx.textAlign = 'left'; ctx.fillText(spacedWide('GİRİŞLER · ENTRIES'), B.x + p, B.y + p + 10 * u);
    ctx.textAlign = 'right'; ctx.fillText(String(i + 2).padStart(2, '0'), B.x + B.w - p, B.y + p + 10 * u); ctx.textAlign = 'left';
    const pg = P.pages[i]; const slots = stampSlots(pg.length, B, u, i + 11);
    pg.forEach((st, j) => {
      const ts = tl ? tl.stampT[j] : -1; if (tl && t < ts) return;
      const k = tl ? clamp((t - ts) / 0.2) : 1;
      const sc = lerp(1.7, 1, easeOut(k)); const al = 0.9 * clamp(k * 1.4);
      const cv = stampCanvas(S, P, st, px);
      const sz = 150 * u;
      ctx.save(); ctx.translate(slots[j][0], slots[j][1]); ctx.rotate(st.rot * rad); ctx.scale(sc, sc); ctx.globalAlpha = al; ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(cv, -sz / 2, -sz / 2, sz, sz); ctx.restore();
    });
  }

  function passportShake(P, t) {
    // small jolt when a stamp lands
    for (const s of P.tl) if (s.k === 'page') for (const ts of s.stampT) { const d = t - ts - 0.17; if (d > 0 && d < 0.18) return Math.sin(d * 90) * (1 - d / 0.18) * 3; }
    return 0;
  }

  function drawPassport(ctx, W, H, t, S, P) {
    const u = W / 405; const px = u * (S.pxBoost || 1);
    ctx.fillStyle = '#0A1114'; ctx.fillRect(0, 0, W, H);
    // soft light
    const gl = ctx.createRadialGradient(W / 2, H * 0.4, 10, W / 2, H * 0.45, H * 0.7); gl.addColorStop(0, 'rgba(60,90,95,0.35)'); gl.addColorStop(1, 'rgba(10,17,20,0)'); ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
    const B = bookRect(W, H, u);
    const sg = P.tl.find(s => t >= s.t0 && t <= s.t1) || P.tl[P.tl.length - 1];
    const q = clamp((t - sg.t0) / (sg.t1 - sg.t0));
    const shake = passportShake(P, t) * u;
    ctx.save(); ctx.translate(0, shake);
    if (sg.k === 'cover') { const s = lerp(0.94, 1, easeOut(q)); ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.translate(-W / 2, -H / 2); ctx.globalAlpha = easeOut(q * 2); drawCover(ctx, B, u, S); ctx.restore(); }
    else if (sg.k === 'open') {
      const idT = P.tl.find(s => s.k === 'id');
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 50 * u; ctx.shadowOffsetY = 24 * u; rr(ctx, B.x, B.y, B.w, B.h, 10 * u); ctx.fillStyle = PP.paper; ctx.fill(); ctx.restore();
      drawIdPage(ctx, B, u, S, P, idT.t0, idT.t0);
      flip(ctx, B, u, ease(q), (c) => drawCover(c, B, u, S), PP.coverIn);
    } else if (sg.k === 'id') { paperShadow(ctx, B, u); drawIdPage(ctx, B, u, S, P, sg.t0, t); }
    else if (sg.k === 'turn') {
      paperShadow(ctx, B, u);
      drawStampPage(ctx, B, u, S, P, sg.to, t, null, px, true);
      // hide stamps of the incoming page until they are stamped
      ctx.save(); rr(ctx, B.x, B.y, B.w, B.h, 10 * u); ctx.clip(); paper(ctx, B, u, false); ctx.fillStyle = PP.mute; ctx.font = font(600, 12 * u, F.disp); ctx.textAlign = 'left'; ctx.fillText(spacedWide('GİRİŞLER · ENTRIES'), B.x + 20 * u, B.y + 30 * u); ctx.textAlign = 'right'; ctx.fillText(String(sg.to + 2).padStart(2, '0'), B.x + B.w - 20 * u, B.y + 30 * u); ctx.restore();
      const idT = P.tl.find(s => s.k === 'id');
      flip(ctx, B, u, ease(q), (c) => { if (sg.from === 'id') drawIdPage(c, B, u, S, P, idT.t0, idT.t1); else drawStampPage(c, B, u, S, P, sg.from, t, null, px); }, PP.paper2);
    } else if (sg.k === 'page') { paperShadow(ctx, B, u); drawStampPage(ctx, B, u, S, P, sg.i, t, sg, px); }
    else if (sg.k === 'close' || sg.k === 'final') {
      const a = sg.k === 'close' ? 1 - ease(q) : 0;
      if (a > 0) { ctx.globalAlpha = a; paperShadow(ctx, B, u); const last = P.pages.length ? P.pages.length - 1 : -1; if (last >= 0) drawStampPage(ctx, B, u, S, P, last, t, null, px); else drawIdPage(ctx, B, u, S, P, 0, 99); ctx.globalAlpha = 1; }
      if (sg.k === 'final') finalCard(ctx, W, H, u, S, P, t - sg.t0);
    }
    ctx.restore();
  }
  function paperShadow(ctx, B, u) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 50 * u; ctx.shadowOffsetY = 24 * u; rr(ctx, B.x, B.y, B.w, B.h, 10 * u); ctx.fillStyle = PP.paper; ctx.fill(); ctx.restore(); }
  // page flip around the left edge: draws `front` squashed, then its back
  function flip(ctx, B, u, q, front, backColor) {
    const sx = Math.cos(q * Math.PI);
    ctx.save(); ctx.translate(B.x, 0); ctx.transform(sx, 0, sx > 0 ? -0.06 * (1 - sx) : 0.06 * (1 + sx), 1, 0, 0); ctx.translate(-B.x, 0);
    if (sx > 0) { front(ctx); ctx.fillStyle = `rgba(0,0,0,${0.35 * (1 - sx)})`; rr(ctx, B.x, B.y, B.w, B.h, 10 * u); ctx.fill(); }
    else { rr(ctx, B.x, B.y, B.w, B.h, 10 * u); ctx.fillStyle = backColor; ctx.fill(); ctx.fillStyle = `rgba(0,0,0,${0.3 * (1 + sx)})`; ctx.fill(); }
    ctx.restore();
    // shadow cast on the page underneath
    ctx.save(); const gw = B.w * Math.abs(sx) * 0.5 + 10 * u; const g = ctx.createLinearGradient(B.x + B.w * Math.max(0, sx), 0, B.x + B.w * Math.max(0, sx) + gw, 0); g.addColorStop(0, `rgba(0,0,0,${0.25 * Math.sin(q * Math.PI)})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.rect(B.x, B.y, B.w, B.h); ctx.clip(); ctx.fillRect(B.x, B.y, B.w, B.h); ctx.restore();
  }
  // closing card: countries out of the world's 197, one stamp per country, share of the world, every flag
  function finalCard(ctx, W, H, u, S, P, el) {
    const WORLD = 197, n = S.visits.length, a = easeOut(el / 0.5);
    const k = easeOut((el - 0.3) / 1.4); // counters and bar fill
    ctx.globalAlpha = a; ctx.textAlign = 'center';
    emblem(ctx, W / 2, 118 * u, 104 * u, PP.brass);
    // visited / world
    const nv = Math.round(n * k);
    ctx.font = font(700, 64 * u, F.disp); const big = String(nv), w1 = ctx.measureText(big).width;
    ctx.font = font(600, 30 * u, F.disp); const rest = ` / ${WORLD}`, w2 = ctx.measureText(rest).width;
    const x0 = W / 2 - (w1 + w2) / 2;
    ctx.textAlign = 'left'; ctx.fillStyle = '#EEF3F4'; ctx.font = font(700, 64 * u, F.disp); ctx.fillText(big, x0, 262 * u);
    ctx.fillStyle = '#8FA0A4'; ctx.font = font(600, 30 * u, F.disp); ctx.fillText(rest, x0 + w1, 262 * u);
    ctx.textAlign = 'center'; ctx.fillStyle = '#8FA0A4'; ctx.font = font(400, 13 * u, F.body); ctx.fillText('ülke ziyaret edildi', W / 2, 284 * u);
    // stamps and share of the world
    const pct = n / WORLD * 100;
    const pctTxt = '%' + (pct * k).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const cw = (W - 64 * u) / 2, cy = 334 * u;
    ctx.fillStyle = '#EEF3F4'; ctx.font = font(700, 34 * u, F.disp); ctx.fillText(String(Math.round(P.stamps.length * k)), 32 * u + cw / 2, cy);
    ctx.fillStyle = PP.brass; ctx.fillText(pctTxt, 32 * u + cw * 1.5, cy);
    ctx.fillStyle = '#8FA0A4'; ctx.font = font(400, 12 * u, F.body); ctx.fillText('damga', 32 * u + cw / 2, cy + 18 * u); ctx.fillText('dünyanın tamamlandı', 32 * u + cw * 1.5, cy + 18 * u);
    // progress bar
    const bx = 32 * u, bw = W - 64 * u, by = cy + 36 * u, bh = 8 * u;
    rr(ctx, bx, by, bw, bh, bh / 2); ctx.fillStyle = 'rgba(238,243,244,0.14)'; ctx.fill();
    const fwid = Math.max(bh, bw * Math.min(1, pct / 100) * k); rr(ctx, bx, by, fwid, bh, bh / 2); ctx.fillStyle = PP.brass; ctx.fill();
    // every flag, sized so that all of them fit
    const top = by + bh + 26 * u, bottom = H - 92 * u, areaW = W - 48 * u, areaH = bottom - top;
    let fw = 46 * u, gap = 6 * u, cols = 1, rows = 1;
    for (; fw > 8 * u; fw -= 1 * u) { gap = Math.max(3 * u, fw * 0.2); cols = Math.max(1, Math.floor((areaW + gap) / (fw + gap))); rows = Math.ceil(n / cols); if (rows * (fw * 2 / 3 + gap) - gap <= areaH) break; }
    const fh = fw * 2 / 3, rowsUsed = Math.ceil(n / cols);
    let y = top + Math.max(0, (areaH - (rowsUsed * (fh + gap) - gap)) / 2);
    S.visits.forEach((v, i) => {
      const r = Math.floor(i / cols), c = i % cols, inRow = Math.min(cols, n - r * cols);
      const rowW = inRow * (fw + gap) - gap, x = W / 2 - rowW / 2 + c * (fw + gap);
      const pop = easeOut((el - 0.6 - i * Math.min(0.06, 1.6 / Math.max(1, n))) / 0.3); if (pop <= 0) return;
      ctx.save(); ctx.globalAlpha = a * pop; ctx.translate(x + fw / 2, y + r * (fh + gap) + fh / 2); ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
      flag(ctx, S, v.a2, -fw / 2, -fh / 2, fw); ctx.restore();
    });
    ctx.globalAlpha = a; ctx.textAlign = 'center';
    ctx.fillStyle = '#8FA0A4'; ctx.font = font(400, 12 * u, F.body); ctx.fillText(yearsOf(S) + (S.trip.name ? ' · ' + S.trip.name : ''), W / 2, H - 70 * u);
    ctx.fillStyle = PP.brass; ctx.font = font(700, 18 * u, F.disp); ctx.fillText(spacedWide('KÂŞİF PASAPORTU'), W / 2, H - 44 * u);
    ctx.fillStyle = '#8FA0A4'; ctx.font = font(400, 11 * u, F.body); ctx.fillText('Dünyada izini bırak · by DG', W / 2, H - 27 * u);
    ctx.globalAlpha = 1; ctx.textAlign = 'left';
  }

  root.KRender = { profName, passportStats, THEMES, prepare, drawRoute, preparePassport, drawPassport, countryName, emblem, monthYear, dayMon };
})(window);
