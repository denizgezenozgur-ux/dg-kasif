// Kâşif Pasaportu — "Uydu" route film: NASA Blue Marble imagery, tilted camera, 3D bulk carrier.
// Needs maplibregl and THREE (loaded on demand). Everything is a function of time t, so preview and export match.
(function (root) {
  const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg';
  const TINTS = ['#F2C94C', '#6FCF97', '#56CCF2', '#E0A1F0', '#F2994A', '#FF7A7A', '#9BE15D', '#7FB6FF'];
  const RED = '#E3242B';
  const rad = Math.PI / 180;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = t => (t = clamp(t), t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const easeOut = t => 1 - (1 - clamp(t)) ** 3;
  const lerp = (a, b, t) => a + (b - a) * t;
  const fmtN = n => Math.round(n).toLocaleString('tr-TR');
  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const F = { disp: "'Barlow Condensed', 'Arial Narrow', sans-serif", body: "Inter, system-ui, sans-serif" };
  const font = (w, px, fam) => `${w} ${px}px ${fam}`;
  const mercY = lat => Math.log(Math.tan(Math.PI / 4 + clamp(lat, -85, 85) * rad / 2));

  // ---------- path helpers ----------
  function prepPath(path) {
    const cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + root.KCore.hav(path[i - 1], path[i]));
    return { path, cum, len: cum[cum.length - 1] || 1e-9 };
  }
  function at(P, d) {
    d = clamp(d, 0, P.len); const c = P.cum; let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= d) lo = m; else hi = m; }
    const seg = c[hi] - c[lo] || 1e-9, r = (d - c[lo]) / seg, a = P.path[lo], b = P.path[hi];
    return [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r];
  }
  function upto(P, d) {
    const out = []; for (let i = 0; i < P.path.length && P.cum[i] < d; i++) out.push(P.path[i]);
    out.push(at(P, d)); return out;
  }
  function heading(P, d) {
    const k = Math.max(P.len * 0.01, 3);
    const a = at(P, d - k), b = at(P, d + k);
    return Math.atan2(mercY(b[1]) - mercY(a[1]), (b[0] - a[0]) * rad); // radians, east = 0, north = +90°
  }

  // ---------- 3D models (x forward/east, y left/north, z up; length 1) ----------
  function shipModel(T) {
    const g = new T.Group();
    const shape = new T.Shape();
    const W = 0.075;
    shape.moveTo(-0.5, -W); shape.lineTo(0.3, -W); shape.quadraticCurveTo(0.47, -W * 0.9, 0.5, 0); shape.quadraticCurveTo(0.47, W * 0.9, 0.3, W); shape.lineTo(-0.5, W); shape.closePath();
    const hull = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false }), new T.MeshLambertMaterial({ color: 0x2b2f33 }));
    g.add(hull);
    const boot = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: false }), new T.MeshLambertMaterial({ color: 0x8a2a24 }));
    boot.scale.set(1.002, 1.02, 1); boot.position.z = -0.004; g.add(boot);
    const deckShape = new T.Shape(); const w2 = W * 0.92;
    deckShape.moveTo(-0.49, -w2); deckShape.lineTo(0.3, -w2); deckShape.quadraticCurveTo(0.455, -w2 * 0.9, 0.485, 0); deckShape.quadraticCurveTo(0.455, w2 * 0.9, 0.3, w2); deckShape.lineTo(-0.49, w2); deckShape.closePath();
    const deck = new T.Mesh(new T.ExtrudeGeometry(deckShape, { depth: 0.004, bevelEnabled: false }), new T.MeshLambertMaterial({ color: 0x3fbf8a }));
    deck.position.z = 0.07; g.add(deck);
    const hatchM = new T.MeshLambertMaterial({ color: 0x2f9e70 }), coamM = new T.MeshLambertMaterial({ color: 0x9fdcc0 });
    for (let i = 0; i < 7; i++) {
      const x = -0.27 + i * 0.092;
      const co = new T.Mesh(new T.BoxGeometry(0.074, 0.104, 0.014), coamM); co.position.set(x, 0, 0.081); g.add(co);
      const h = new T.Mesh(new T.BoxGeometry(0.068, 0.098, 0.016), hatchM); h.position.set(x, 0, 0.084); g.add(h);
      if (i % 2 === 1 && i < 6) { // deck cranes between holds
        const post = new T.Mesh(new T.CylinderGeometry(0.006, 0.007, 0.07, 8), new T.MeshLambertMaterial({ color: 0xf2f2ee })); post.rotation.x = Math.PI / 2; post.position.set(x + 0.046, 0.05, 0.11); g.add(post);
        const jib = new T.Mesh(new T.BoxGeometry(0.1, 0.006, 0.006), new T.MeshLambertMaterial({ color: 0xf2f2ee })); jib.position.set(x + 0.08, 0.035, 0.14); jib.rotation.y = -0.45; jib.rotation.z = -0.5; g.add(jib);
      }
    }
    const white = new T.MeshLambertMaterial({ color: 0xf4f4f0 });
    const fore = new T.Mesh(new T.BoxGeometry(0.05, 0.12, 0.022), white); fore.position.set(0.43, 0, 0.085); g.add(fore);
    const house = new T.Mesh(new T.BoxGeometry(0.1, 0.13, 0.085), white); house.position.set(-0.42, 0, 0.115); g.add(house);
    const bridge = new T.Mesh(new T.BoxGeometry(0.05, 0.17, 0.018), white); bridge.position.set(-0.385, 0, 0.165); g.add(bridge);
    const win = new T.Mesh(new T.BoxGeometry(0.002, 0.15, 0.008), new T.MeshLambertMaterial({ color: 0x1b2a33 })); win.position.set(-0.359, 0, 0.165); g.add(win);
    const funnel = new T.Mesh(new T.BoxGeometry(0.04, 0.05, 0.06), white); funnel.position.set(-0.46, 0, 0.19); g.add(funnel);
    const band = new T.Mesh(new T.BoxGeometry(0.042, 0.052, 0.012), new T.MeshLambertMaterial({ color: 0xd8382b })); band.position.set(-0.46, 0, 0.205); g.add(band);
    g.userData.funnel = new T.Vector3(-0.46, 0, 0.23);
    return g;
  }
  function planeModel(T) {
    const g = new T.Group(); const white = new T.MeshLambertMaterial({ color: 0xf6f7f8 }), grey = new T.MeshLambertMaterial({ color: 0xc9d0d6 });
    const fus = new T.Mesh(new T.CylinderGeometry(0.045, 0.04, 0.9, 16), white); fus.rotation.z = Math.PI / 2; g.add(fus);
    const nose = new T.Mesh(new T.SphereGeometry(0.045, 16, 10), white); nose.scale.set(1.8, 1, 1); nose.position.x = 0.45; g.add(nose);
    const wing = new T.Mesh(new T.BoxGeometry(0.16, 0.9, 0.012), grey); wing.position.set(0.02, 0, -0.01); g.add(wing);
    const tail = new T.Mesh(new T.BoxGeometry(0.08, 0.3, 0.01), grey); tail.position.set(-0.4, 0, 0.01); g.add(tail);
    const fin = new T.Mesh(new T.BoxGeometry(0.1, 0.01, 0.14), grey); fin.position.set(-0.4, 0, 0.08); g.add(fin);
    for (const s of [-1, 1]) { const eng = new T.Mesh(new T.CylinderGeometry(0.022, 0.022, 0.08, 12), grey); eng.rotation.z = Math.PI / 2; eng.position.set(0.08, s * 0.2, -0.04); g.add(eng); }
    g.userData.funnel = null;
    return g;
  }
  function puffTexture(T) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(235,235,235,0.95)'); gr.addColorStop(1, 'rgba(235,235,235,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const t = new T.CanvasTexture(c); return t;
  }

  // ---------- the film ----------
  class SatFilm {
    constructor(container, opts = {}) {
      this.T = root.THREE; this.ml = root.maplibregl; this.container = container; this.exportMode = !!opts.exportMode;
      this.scene = null; this.ready = this.init(opts);
    }
    init(opts) {
      const ml = this.ml;
      return new Promise((res, rej) => {
        const map = this.map = new ml.Map({
          container: this.container, interactive: false, attributionControl: false, fadeDuration: 0,
          pixelRatio: opts.pixelRatio || Math.min(2, window.devicePixelRatio || 1), maxTileCacheSize: 400,
          canvasContextAttributes: { antialias: true, preserveDrawingBuffer: true },
          style: { version: 8, sources: {
            sat: { type: 'raster', tiles: [GIBS], tileSize: 256, maxzoom: 8, attribution: 'NASA GIBS' },
            countries: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, promoteId: 'a2' },
            sea: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
            air: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          }, layers: [
            { id: 'bg', type: 'background', paint: { 'background-color': '#04090f' } },
            { id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-contrast': 0.08, 'raster-saturation': 0.08, 'raster-fade-duration': 0 } },
            { id: 'visited', type: 'fill', source: 'countries', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['*', 0.2, ['coalesce', ['feature-state', 'v'], 0]] } },
            { id: 'borders', type: 'line', source: 'countries', paint: { 'line-color': 'rgba(255,255,255,0.28)', 'line-width': 0.7 } },
            { id: 'air', type: 'line', source: 'air', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#FFFFFF', 'line-width': 2.4, 'line-dasharray': [1, 2.2], 'line-opacity': 0.95 } },
            { id: 'sea-glow', type: 'line', source: 'sea', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': RED, 'line-width': 7, 'line-blur': 4, 'line-opacity': 0.35 } },
            { id: 'sea', type: 'line', source: 'sea', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': RED, 'line-width': 3 } },
          ] },
          center: [20, 40], zoom: 3,
        });
        map.on('error', e => { this.lastError = e && e.error; });
        map.on('load', () => { this.addModels(); res(); });
        setTimeout(() => rej(new Error('map timeout')), 30000);
      });
    }
    addModels() {
      const T = this.T, self = this;
      const scene = this.scene = new T.Scene();
      scene.add(new T.HemisphereLight(0xffffff, 0x445566, 1.05));
      const sun = new T.DirectionalLight(0xffffff, 0.85); sun.position.set(-0.6, -0.8, 1.2); scene.add(sun);
      this.ship = shipModel(T); this.plane = planeModel(T); scene.add(this.ship); scene.add(this.plane);
      // the model matrix mirrors y (mercator y points south), so draw both faces
      for (const o of [this.ship, this.plane]) o.traverse(n => { if (n.material) n.material.side = T.DoubleSide; });
      this.puffs = []; const pg = new T.IcosahedronGeometry(1, 1);
      for (let i = 0; i < 14; i++) { const s = new T.Mesh(pg, new T.MeshLambertMaterial({ color: 0xe9e9e6, transparent: true, depthWrite: false, side: T.DoubleSide })); s.visible = false; s.matrixAutoUpdate = true; scene.add(s); this.puffs.push(s); }
      this.camera = new T.Camera();
      this.map.addLayer({
        id: 'models', type: 'custom', renderingMode: '3d',
        onAdd(map, gl) { self.renderer = new T.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true }); self.renderer.autoClear = false; },
        render(gl, args) {
          if (!self.model) return;
          const m = new T.Matrix4().fromArray(args.defaultProjectionData.mainMatrix);
          self.camera.projectionMatrix = m;
          self.renderer.resetState(); self.renderer.render(scene, self.camera);
        },
      });
    }
    // trip data from KRender.prepare scene
    setScene(S, assets) {
      this.S = S; this.assets = assets;
      this.legs = S.legs.map(l => ({ ...l, P: prepPath(l.path) }));
      // country polygons with a tint per visit order
      const order = new Map(S.visits.map((v, i) => [v.a2, i]));
      const feats = [];
      for (const f of assets.features) { if (!f.a2) continue; feats.push({ type: 'Feature', id: f.a2, properties: { a2: f.a2, color: TINTS[(order.get(f.a2) ?? 0) % TINTS.length] }, geometry: f.geometry }); }
      this.map.getSource('countries').setData({ type: 'FeatureCollection', features: feats });
      // line widths follow the frame size, so the export (1080 px wide) matches the preview
      const k = (this.map.getCanvas().clientWidth || 405) / 405;
      this.map.setPaintProperty('sea', 'line-width', 3.2 * k); this.map.setPaintProperty('sea-glow', 'line-width', 9 * k); this.map.setPaintProperty('sea-glow', 'line-blur', 5 * k);
      this.map.setPaintProperty('air', 'line-width', 2.6 * k); this.map.setPaintProperty('borders', 'line-width', 0.8 * k);
      this.lastV = new Map();
      // label points: largest polygon centre of each country
      this.labels = [];
      for (const f of assets.lite || assets.features) {
        if (!f.a2 || f.a2.includes('-')) continue;
        const g = f.geometry; const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates; let best = null, ba = -1;
        for (const p of polys) { const a = root.d3.geoArea({ type: 'Polygon', coordinates: p }); if (a > ba) { ba = a; best = p; } }
        if (ba < 2e-4) continue;
        this.labels.push({ a2: f.a2, ll: root.d3.geoCentroid({ type: 'Polygon', coordinates: best }), area: ba, name: root.KRender.countryName(f.a2) });
      }
      this.buildTimeline();
    }
    buildTimeline() {
      const S = this.S, legs = this.legs, tl = []; let t = 0;
      const zoomFor = nm => clamp(7.3 - Math.log2(Math.max(nm, 40) / 120) * 0.75, 3.9, 7.2);
      const allPts = [[S.stops[0].lon, S.stops[0].lat], ...legs.flatMap(l => l.path)];
      this.overview = this.fitView(allPts.length > 1 ? allPts : [allPts[0], [allPts[0][0] + 6, allPts[0][1] + 3]]);
      tl.push({ k: 'intro', t0: t, t1: (t += 2.6) });
      legs.forEach((L, i) => {
        const z = zoomFor(L.nm), dur = clamp(3 + L.nm / 260, 3.2, 10);
        tl.push({ k: 'dep', i, z, t0: t, t1: (t += 1.0) });
        tl.push({ k: 'travel', i, z, t0: t, t1: (t += dur) });
        tl.push({ k: 'arr', i, z, t0: t, t1: (t += 1.3) });
      });
      tl.push({ k: 'out', t0: t, t1: (t += 2.0) });
      tl.push({ k: 'end', t0: t, t1: (t += 3.6) });
      this.tl = tl; this.dur = t;
      // arrival times per stop (for flags and country tints)
      this.arr = [1.6]; tl.filter(s => s.k === 'travel').forEach(s => this.arr.push(s.t1));
      this.visitT = new Map(); S.stops.forEach((s, i) => { if (s.a2 && !this.visitT.has(s.a2)) this.visitT.set(s.a2, this.arr[i] ?? 0); });
    }
    fitView(pts) {
      const W = this.map.getCanvas().clientWidth || 405, H = this.map.getCanvas().clientHeight || 720;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; const base = pts[0][0];
      for (const p of pts) { let l = p[0]; while (l - base > 180) l -= 360; while (l - base < -180) l += 360; const x = l * rad, y = mercY(p[1]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const w = Math.max((x1 - x0) * 1.35, (y1 - y0) * 1.45 * W / H, 0.12);
      const zoom = Math.log2((W / 512) * (2 * Math.PI) / w);
      const cy = (y0 + y1) / 2; const lat = (2 * Math.atan(Math.exp(cy)) - Math.PI / 2) / rad;
      return { center: [((x0 + x1) / 2) / rad, lat], zoom: clamp(zoom, 1, 8), pitch: 0, bearing: 0 };
    }
    shipPos(i, d) { const L = this.legs[i]; return { ll: at(L.P, d), h: heading(L.P, d) }; }
    segAt(t) { return this.tl.find(s => t >= s.t0 && t <= s.t1) || this.tl[this.tl.length - 1]; }
    // ---------- state for time t ----------
    state(t) {
      const sg = this.segAt(t); const q = clamp((t - sg.t0) / ((sg.t1 - sg.t0) || 1));
      const S = this.S, legs = this.legs; const st = { sg, q, cur: -1, d: 0, cam: null, vehicle: null };
      const follow = (i, d, z) => { const p = this.shipPos(i, d); return { center: p.ll, zoom: z, pitch: 56, bearing: 0, ship: p }; };
      if (sg.k === 'intro') {
        if (!legs.length) { st.cam = this.overview; return st; }
        const a = this.overview, b = follow(0, 0, this.tl[1].z); const e = ease(clamp((t - 1.0) / 1.6));
        st.cam = { center: [lerp(a.center[0], b.center[0], e), lerp(a.center[1], b.center[1], e)], zoom: lerp(a.zoom, b.zoom, e), pitch: lerp(0, 56, e), bearing: 0 };
        st.cur = 0; st.d = 0; st.vehicle = e > 0.6 ? { i: 0, ...b.ship } : null; return st;
      }
      if (sg.k === 'dep' || sg.k === 'travel' || sg.k === 'arr') {
        const i = sg.i, L = legs[i]; let d = sg.k === 'dep' ? 0 : sg.k === 'arr' ? L.P.len : L.P.len * ease(q);
        let z = sg.z;
        if (sg.k === 'dep' && i > 0) { const pz = this.tl.find(s => s.k === 'arr' && s.i === i - 1).z; z = lerp(pz, sg.z, ease(q)); }
        const c = follow(i, d, z); st.cam = c; st.cur = i; st.d = d; st.vehicle = { i, ...c.ship }; return st;
      }
      if (sg.k === 'out') {
        const i = legs.length - 1, L = legs[i]; const a = follow(i, L.P.len, this.tl.find(s => s.k === 'arr' && s.i === i).z), b = this.overview, e = ease(q);
        st.cam = { center: [lerp(a.center[0], b.center[0], e), lerp(a.center[1], b.center[1], e)], zoom: lerp(a.zoom, b.zoom, e), pitch: lerp(56, 0, e), bearing: 0 };
        st.cur = i; st.d = L.P.len; st.vehicle = e < 0.5 ? { i, ...a.ship } : null; return st;
      }
      st.cam = this.overview; st.cur = legs.length - 1; st.d = legs.length ? legs[legs.length - 1].P.len : 0; return st;
    }
    // ---------- apply to the map ----------
    apply(t) {
      const st = this.state(t); this.st = st; this.t = t;
      const map = this.map; map.jumpTo(st.cam);
      // routes so far
      const sea = [], air = [];
      for (let i = 0; i <= st.cur && i < this.legs.length; i++) {
        const L = this.legs[i]; const line = i < st.cur ? L.path : upto(L.P, st.d);
        if (line.length > 1) (L.mode === 'plane' ? air : sea).push(line);
      }
      const key = st.cur + ':' + Math.round(st.d * 10);
      if (key !== this.lineKey) {
        this.lineKey = key;
        map.getSource('sea').setData({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: sea } });
        map.getSource('air').setData({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: air } });
      }
      // country tints fade in after arrival
      for (const [a2, ta] of this.visitT) {
        const v = Math.round(easeOut((t - ta) / 0.8) * 20) / 20;
        if (this.lastV.get(a2) !== v) { this.lastV.set(a2, v); map.setFeatureState({ source: 'countries', id: a2 }, { v }); }
      }
      this.placeModel(st, t);
      map.triggerRepaint();
      return st;
    }
    placeModel(st, t) {
      const T = this.T; const V = st.vehicle;
      if (!V) { this.model = null; this.ship.visible = this.plane.visible = false; this.puffs.forEach(p => p.visible = false); return; }
      const L = this.legs[V.i]; const isPlane = L.mode === 'plane';
      const obj = isPlane ? this.plane : this.ship; this.ship.visible = !isPlane; this.plane.visible = isPlane; this.model = obj;
      const W = this.map.getCanvas().clientWidth || 405;
      const z = this.map.getZoom();
      const lenPx = W * (isPlane ? 0.26 : 0.4);
      const s = lenPx / (512 * 2 ** z); // mercator units per model unit
      const mc = this.ml.MercatorCoordinate.fromLngLat(V.ll, 0);
      const lift = isPlane ? s * 0.6 : 0;
      obj.matrixAutoUpdate = false;
      const bob = isPlane ? 0 : Math.sin(t * 2.1) * 0.012;
      obj.matrix = new T.Matrix4().makeTranslation(mc.x, mc.y, mc.z + lift).multiply(new T.Matrix4().makeScale(s, -s, s)).multiply(new T.Matrix4().makeRotationZ(V.h)).multiply(new T.Matrix4().makeRotationX(bob));
      // smoke puffs from the funnel, determined by time
      const fun = obj.userData.funnel;
      this.puffs.forEach((p, k) => {
        if (!fun) { p.visible = false; return; }
        const period = 0.22, age = ((t - k * period) % (this.puffs.length * period) + this.puffs.length * period) % (this.puffs.length * period);
        const life = this.puffs.length * period, a = age / life;
        const pos = new T.Vector3(fun.x - a * 0.35, fun.y + Math.sin(k * 1.7) * 0.02 * a, fun.z + a * 0.22).applyMatrix4(obj.matrix);
        p.position.copy(pos); const sz = s * (0.022 + a * 0.07); p.scale.set(sz, sz, sz);
        p.material.opacity = (1 - a) * 0.75 * clamp(a * 8); p.visible = true;
      });
    }
    // wait until the frame is drawn with all tiles
    settle(timeout = 6000) {
      const map = this.map;
      return new Promise(res => { let done = false; const fin = () => { if (!done) { done = true; res(); } }; map.once('idle', fin); setTimeout(fin, timeout); map.triggerRepaint(); });
    }
    // ---------- 2D overlay drawn over the map image ----------
    overlay(ctx, W, H, t) {
      const st = this.st || this.state(t), S = this.S, u = W / 405, map = this.map;
      const cw = map.getCanvas().clientWidth || W, k = W / cw; // map css px -> overlay px
      const P = ll => { const p = map.project(ll); return [p.x * k, p.y * k]; };
      ctx.save(); ctx.textBaseline = 'alphabetic';
      // country names (Turkish), fewer when zoomed out
      const zoom = map.getZoom(); const minArea = zoom > 5.5 ? 2e-4 : zoom > 4 ? 1.5e-3 : 6e-3;
      ctx.textAlign = 'center';
      for (const L of this.labels) {
        if (L.area < minArea) continue; const p = P(L.ll); if (p[0] < -50 || p[0] > W + 50 || p[1] < 100 * u || p[1] > H - 40 * u) continue;
        const fs = clamp(9 + Math.log10(L.area * 1e4) * 3, 9, 16) * u * (map.getPitch() > 20 ? clamp(0.55 + p[1] / H * 0.7, 0.6, 1.15) : 1);
        ctx.font = font(600, fs, F.body); ctx.lineWidth = 3 * u; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.strokeText(L.name, p[0], p[1]); ctx.fillText(L.name, p[0], p[1]);
      }
      // stop dots and names
      S.stops.forEach((s, i) => {
        if (t < (this.arr[i] ?? 0) - 0.01) return;
        const ll = i === 0 ? [s.lon, s.lat] : this.legs[i - 1].path[this.legs[i - 1].path.length - 1];
        const p = P(ll); ctx.beginPath(); ctx.arc(p[0], p[1], 4 * u, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2 * u; ctx.strokeStyle = RED; ctx.stroke();
      });
      // gulls around the ship
      const V = st.vehicle;
      if (V && this.legs[V.i].mode === 'ship') {
        const c = P(V.ll);
        for (let g = 0; g < 4; g++) {
          const sp = 0.35 + g * 0.11, ph = g * 1.9, R = (70 + g * 26) * u;
          const x = c[0] + Math.cos(t * sp + ph) * R - 30 * u, y = c[1] - (40 + g * 18) * u + Math.sin(t * sp * 1.3 + ph) * R * 0.45;
          gull(ctx, x, y, (11 + g * 1.5) * u, t * (7 + g) + ph, Math.cos(t * sp + ph) < 0 ? -1 : 1);
        }
      }
      // departure / arrival pills
      const sg = st.sg;
      const pill = (label, place, ll, a) => {
        if (a <= 0) return; const p = P(ll); ctx.globalAlpha = a; ctx.font = font(600, 12 * u, F.body);
        const txt = `${label} ${place}`; const w = ctx.measureText(txt).width + 16 * u, h = 22 * u; const x = clamp(p[0] - w / 2, 8 * u, W - 8 * u - w), y = p[1] - h - 14 * u;
        ctx.fillStyle = 'rgba(255,255,255,0.94)'; rr(ctx, x, y, w, h, 5 * u); ctx.fill();
        ctx.beginPath(); ctx.moveTo(p[0] - 5 * u, y + h); ctx.lineTo(p[0], y + h + 6 * u); ctx.lineTo(p[0] + 5 * u, y + h); ctx.fill();
        ctx.fillStyle = '#6B7479'; ctx.textAlign = 'left'; ctx.fillText(label, x + 8 * u, y + 15 * u);
        ctx.fillStyle = '#0E1A1D'; ctx.font = font(700, 12 * u, F.body); ctx.fillText(place, x + 8 * u + ctx.measureText(label + ' ').width * 0.98, y + 15 * u);
        ctx.globalAlpha = 1;
      };
      if (sg.k === 'intro') pill('Kalkış', S.stops[0].name, [S.stops[0].lon, S.stops[0].lat], easeOut((t - 1.4) / 0.4));
      if (sg.k === 'dep' && sg.i > 0) { const s = S.stops[sg.i]; pill('Kalkış', s.name, this.legs[sg.i].path[0], 1 - easeOut((t - sg.t0 - 0.6) / 0.4)); }
      if (sg.k === 'dep' && sg.i === 0) pill('Kalkış', S.stops[0].name, [S.stops[0].lon, S.stops[0].lat], 1 - easeOut((t - sg.t0 - 0.5) / 0.4));
      if (sg.k === 'arr') { const s = S.stops[sg.i + 1]; pill('Varış', s.name, this.legs[sg.i].path[this.legs[sg.i].path.length - 1], easeOut((t - sg.t0) / 0.3)); }
      // caption top-left: leg and distance so far
      const U = S.trip.units === 'km' ? [root.KCore.NM_KM, 'km'] : [1, 'nm'];
      let dist = 0; for (let i = 0; i < this.legs.length; i++) { if (i < st.cur) dist += this.legs[i].nm; else if (i === st.cur) dist += this.legs[i].nm * (st.d / this.legs[i].P.len); }
      const endA = sg.k === 'end' ? easeOut((t - sg.t0) / 0.6) : 0;
      ctx.globalAlpha = 1 - endA;
      const gr = ctx.createLinearGradient(0, 0, 0, 120 * u); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, 120 * u);
      ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = font(700, 26 * u, F.disp);
      let cap = S.trip.title || 'Rotam';
      if (st.cur >= 0 && sg.k !== 'intro' && sg.k !== 'out' && sg.k !== 'end') cap = `${S.stops[st.cur].name} → ${S.stops[st.cur + 1].name}`;
      ctx.fillText(fit(ctx, cap, W - 48 * u), 22 * u, 44 * u);
      ctx.font = font(500, 13 * u, F.body); ctx.fillStyle = 'rgba(255,255,255,0.8)';
      const leg = this.legs[st.cur]; const next = S.stops[st.cur + 1];
      const sub = [next && monthYear(next.date), leg && (leg.mode === 'plane' ? 'Uçuş' : 'Sefer'), `${fmtN(dist * U[0])} ${U[1]}`].filter(Boolean).join(' · ');
      ctx.fillText(sub, 22 * u, 64 * u);
      ctx.globalAlpha = 1;
      // flags collected, bottom right
      const shown = S.visits.filter(v => t >= (this.visitT.get(v.a2) ?? 0));
      const fw = 22 * u, fh = fw * 2 / 3; let fx = W - 14 * u - fw;
      shown.slice().reverse().forEach((v, j) => {
        const pop = easeOut((t - this.visitT.get(v.a2)) / 0.35); const im = S.flags && S.flags[v.a2];
        ctx.save(); ctx.globalAlpha = pop; ctx.translate(fx + fw / 2, H - 16 * u - fh / 2); ctx.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop);
        ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 4 * u; rr(ctx, -fw / 2, -fh / 2, fw, fh, 2 * u); ctx.fillStyle = '#888'; ctx.fill(); ctx.shadowColor = 'transparent';
        if (im && im.complete && im.naturalWidth) { ctx.save(); rr(ctx, -fw / 2, -fh / 2, fw, fh, 2 * u); ctx.clip(); ctx.drawImage(im, -fw / 2, -fh / 2, fw, fh); ctx.restore(); }
        ctx.restore(); fx -= fw + 5 * u;
      });
      // credit
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = font(400, 8.5 * u, F.body); ctx.textAlign = 'left'; ctx.fillText('Görüntü: NASA GIBS · Blue Marble', 12 * u, H - 12 * u);
      if (endA > 0) this.endPanel(ctx, W, H, u, endA);
      ctx.restore();
    }
    endPanel(ctx, W, H, u, a) {
      const S = this.S, U = S.trip.units === 'km' ? [root.KCore.NM_KM, 'Kilometre'] : [1, 'Deniz mili'];
      const total = this.legs.reduce((s, l) => s + l.nm, 0);
      ctx.globalAlpha = a; const ph = 190 * u, y = H - ph - 36 * u + (1 - a) * 20 * u;
      const gr = ctx.createLinearGradient(0, y - 60 * u, 0, H); gr.addColorStop(0, 'rgba(4,9,15,0)'); gr.addColorStop(0.35, 'rgba(4,9,15,0.82)'); gr.addColorStop(1, 'rgba(4,9,15,0.95)'); ctx.fillStyle = gr; ctx.fillRect(0, y - 60 * u, W, H - y + 60 * u);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.font = font(700, 38 * u, F.disp); ctx.fillText(fit(ctx, S.trip.title || 'Rotam', W - 48 * u), 24 * u, y + 30 * u);
      const cols = [[String(S.visits.length), 'Ülke'], [String(S.stops.length), 'Durak'], [fmtN(total * U[0]), U[1]]]; const cwid = (W - 48 * u) / 3;
      cols.forEach(([v, l], i) => { ctx.fillStyle = i === 2 ? '#FF6A3D' : '#fff'; ctx.font = font(600, 34 * u, F.disp); ctx.fillText(v, 24 * u + cwid * i, y + 78 * u); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = font(400, 11 * u, F.body); ctx.fillText(l, 24 * u + cwid * i, y + 94 * u); });
      root.KRender.emblem(ctx, 24 * u + 22 * u, y + 138 * u, 44 * u, '#fff');
      ctx.fillStyle = '#fff'; ctx.font = font(700, 19 * u, F.disp); ctx.fillText('KÂŞİF PASAPORTU', 24 * u + 54 * u, y + 136 * u);
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = font(400, 11 * u, F.body); ctx.fillText('Dünyada izini bırak · by DG', 24 * u + 54 * u, y + 152 * u);
      ctx.globalAlpha = 1;
    }
    resize() { this.map.resize(); if (this.S) this.overview = this.fitView([[this.S.stops[0].lon, this.S.stops[0].lat], ...this.legs.flatMap(l => l.path)]); }
    destroy() { try { this.map.remove(); } catch (e) { } }
  }
  function monthYear(s) { if (!s) return ''; const [y, m] = s.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; }
  function fit(ctx, s, w) { if (ctx.measureText(s).width <= w) return s; while (s.length > 1 && ctx.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function gull(ctx, x, y, s, ph, dir) {
    const f = Math.sin(ph) * 0.55; // wing flap
    ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(s * 0.8, s * 2.2, s * 0.9, s * 0.18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = 'rgba(40,50,60,0.55)'; ctx.lineWidth = Math.max(0.8, s * 0.06);
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-s * 0.6, -s * (0.5 + f), -s * 1.25, -s * (0.15 + f * 1.2));
    ctx.quadraticCurveTo(-s * 0.55, -s * (0.15 + f * 0.4), 0, s * 0.12);
    ctx.quadraticCurveTo(s * 0.55, -s * (0.15 + f * 0.4), s * 1.25, -s * (0.15 + f * 1.2));
    ctx.quadraticCurveTo(s * 0.6, -s * (0.5 + f), 0, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2b3138'; ctx.beginPath(); ctx.ellipse(-s * 1.18, -s * (0.16 + f * 1.15), s * 0.1, s * 0.05, 0, 0, Math.PI * 2); ctx.ellipse(s * 1.18, -s * (0.16 + f * 1.15), s * 0.1, s * 0.05, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  root.KSat = { SatFilm };
})(window);
