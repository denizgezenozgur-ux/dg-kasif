// Kâşif Pasaportu — app: data loading, search, trip editing, preview, MP4 export.
{
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const norm = s => (s || '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // ---------- state ----------
  const SAMPLE = {
    title: "Ege'den Karadeniz'e", name: 'Özgür Denizgezen', profession: 'Denizci', units: 'nm', theme: 'dark', fps: 30, style: 'sade',
    stops: [
      { name: 'İstanbul', a2: 'TR', lon: 28.981, lat: 41.025, code: 'TRIST', kind: 'p', date: '2026-03-03' },
      { name: 'Pire', a2: 'GR', lon: 23.627, lat: 37.942, code: 'GRPIR', kind: 'p', date: '2026-03-06' },
      { name: 'İskenderiye', a2: 'EG', lon: 29.873, lat: 31.187, code: 'EGALY', kind: 'p', date: '' },
      { name: 'İstanbul', a2: 'TR', lon: 28.752, lat: 41.275, code: 'IST', kind: 'a', date: '2026-03-14' },
      { name: 'Batum', a2: 'GE', lon: 41.638, lat: 41.650, code: 'GEBUS', kind: 'p', date: '2026-03-19' },
    ],
    modes: ['ship', 'ship', 'plane', 'ship'], sample: true,
  };
  let trip = JSON.parse(JSON.stringify(SAMPLE));
  let nextMode = 'ship';
  let editIdx = -1, insIdx = -1;
  let film = 'route';
  const assets = { features: [], byA2: new Map(), flags: {} };
  let worker = null, workerReady = false;
  const pendingLegs = new Set();
  let scene = null, pscene = null, photoImg = null;
  let t = 0, playing = true, last = 0;
  const legCache = new Map();

  const r4 = v => Math.round(v * 1e4) / 1e4;
  const legKey = (a, b, mode) => `${a.lon},${a.lat}>${b.lon},${b.lat}:${mode}`;
  function currentLegs() {
    const out = [];
    for (let i = 1; i < trip.stops.length; i++) {
      const k = legKey(trip.stops[i - 1], trip.stops[i], trip.modes[i - 1] || 'ship'); const L = legCache.get(k);
      if (L) out.push({ k, mode: L.mode, nm: Math.round(L.nm * 10) / 10, path: L.path.map(p => [r4(p[0]), r4(p[1])]) });
    }
    return out;
  }
  function seedLegs(list) {
    if (!Array.isArray(list)) return;
    for (const L of list) if (L && typeof L.k === 'string' && Array.isArray(L.path) && L.path.length > 1 && L.path.every(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])) && isFinite(L.nm)) legCache.set(L.k, { mode: L.mode === 'plane' ? 'plane' : 'ship', nm: +L.nm, path: L.path.map(p => [+p[0], +p[1]]) });
  }
  const tripData = () => ({ title: trip.title, name: trip.name, profession: trip.profession, units: trip.units, theme: trip.theme, fps: trip.fps, style: trip.style, entryManual: trip.entryManual ?? null, distManualNm: trip.distManualNm ?? null, stops: trip.stops, modes: trip.modes });
  const save = () => {
    try { localStorage.setItem('kasif.v1', JSON.stringify(trip)); localStorage.setItem('kasif.legs', JSON.stringify(currentLegs())); } catch (e) { }
  };
  const load = () => {
    try { const s = JSON.parse(localStorage.getItem('kasif.v1') || 'null'); if (s && Array.isArray(s.stops)) return s; } catch (e) { }
    return null;
  };

  // ---------- loading ----------
  async function fetchJSON(url, label) {
    const r = await fetch(url); if (!r.ok) throw new Error(url);
    const reader = r.body.getReader(); const chunks = []; let got = 0;
    for (; ;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; $('loadmsg').textContent = `${label} yükleniyor… ${(got / 1e6).toFixed(1)} MB`; }
    const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
    return JSON.parse(new TextDecoder().decode(buf));
  }
  function startWorker() {
    worker = new Worker('worker.js');
    worker.onmessage = e => {
      const m = e.data;
      if (m.type === 'ready') { workerReady = true; $('q').disabled = false; renderEditor(); if ($('q').value.trim().length >= 2) search(); }
      else if (m.type === 'error') { $('calc').textContent = 'Liman listesi yüklenemedi. Sayfayı yenileyin.'; }
      else if (m.type === 'search') { if (m.seq === searchSeq) showResults(m.results); }
      else if (m.type === 'leg') {
        pendingLegs.delete(m.key);
        if (!m.failed) legCache.set(m.key, { mode: m.mode, path: m.path, nm: m.nm });
        else legCache.set(m.key, { mode: m.mode, ...draftLeg(m.key) });
        clearTimeout(legTimer); legTimer = setTimeout(() => { rebuild(); renderEditor(); }, 60);
      }
    };
  }
  let legTimer = 0;
  async function boot() {
    try {
      startWorker();
      const fontsP = Promise.all(["700 40px 'Barlow Condensed'", "600 20px 'Barlow Condensed'", "400 14px Inter", "600 14px Inter", "500 12px 'IBM Plex Mono'", "600 30px Caveat"].map(f => document.fonts.load(f).catch(() => { })));
      const world = await fetchJSON('data/world.json', 'Dünya haritası');
      const feats = topojson.feature(world, world.objects.countries).features;
      for (const f of feats) {
        const b = d3.geoBounds(f); const a2 = f.properties.a2;
        f.a2 = a2; f.b = { lon0: b[0][0], lon1: b[1][0], lat0: b[0][1], lat1: b[1][1], wide: b[0][0] > b[1][0] };
        assets.features.push(f); if (a2 && !assets.byA2.has(a2)) assets.byA2.set(a2, f);
      }
      try {
        const w110 = await fetchJSON('data/world110.json', 'Dünya haritası');
        assets.lite = topojson.feature(w110, w110.objects.countries).features.map(f => { const b = d3.geoBounds(f); f.a2 = f.properties.a2; f.b = { lon0: b[0][0], lon1: b[1][0], lat0: b[0][1], lat1: b[1][1], wide: b[0][0] > b[1][0] }; return f; });
      } catch (e) { assets.lite = null; }
      await fontsP;
      $('loading').hidden = true;
      rebuild(); renderEditor(); syncStyle(); requestAnimationFrame(loop);
    } catch (e) {
      $('loadmsg').textContent = 'Veriler yüklenemedi. Sayfayı yenileyip tekrar deneyin.'; console.error(e);
    }
  }

  // ---------- flags ----------
  const flagJobs = [];
  function flagImg(a2) {
    if (!a2 || !/^[A-Z]{2}$/.test(a2)) return null;
    if (assets.flags[a2]) return assets.flags[a2];
    const im = new Image(); assets.flags[a2] = im;
    if (window.KASIF_LOCAL) { flagJobs.push(new Promise(res => { im.onload = im.onerror = res; im.src = `flags/${a2}.svg`; })); return im; }
    flagJobs.push(import(`https://cdn.jsdelivr.net/npm/country-flag-icons@1.6.20/string/3x2/${a2}.js`)
      .then(m => new Promise(res => { im.onload = im.onerror = res; im.src = URL.createObjectURL(new Blob([m.default], { type: 'image/svg+xml' })); }))
      .catch(() => { }));
    return im;
  }
  function flagsReady() { return Promise.all(flagJobs); }

  // ---------- trip -> scene ----------
  const draftKeys = new Map();
  function draftLeg(k) { const [a, b] = draftKeys.get(k); return { path: KCore.greatCircle(a, b), nm: KCore.hav(a, b) }; }
  // a leg comes from the cache; a new one is drawn straight for a moment while the worker finds the sea route
  function legOf(a, b, mode) {
    const k = legKey(a, b, mode);
    if (legCache.has(k)) return legCache.get(k);
    const A = [a.lon, a.lat], B = [b.lon, b.lat]; draftKeys.set(k, [A, B]);
    if (mode === 'plane') { const L = { mode, path: KCore.greatCircle(A, B), nm: KCore.hav(A, B) }; legCache.set(k, L); return L; }
    if (!pendingLegs.has(k)) { pendingLegs.add(k); worker.postMessage({ type: 'leg', key: k, a: A, b: B, mode }); }
    return { mode, draft: true, ...draftLeg(k) };
  }
  function legsReady() { return pendingLegs.size ? new Promise(res => { const iv = setInterval(() => { if (!pendingLegs.size) { clearInterval(iv); setTimeout(res, 80); } }, 100); }) : Promise.resolve(); }
  function rebuild() {
    document.documentElement.dataset.ktheme = trip.theme;
    trip.stops.forEach(s => flagImg(s.a2));
    if (!trip.stops.length) { scene = null; pscene = null; drawEmpty(); return; }
    const legs = []; for (let i = 1; i < trip.stops.length; i++) legs.push(legOf(trip.stops[i - 1], trip.stops[i], trip.modes[i - 1] || 'ship'));
    const T = { ...trip, stops: trip.stops, legs };
    scene = KRender.prepare(T, assets); scene.photo = photoImg;
    pscene = KRender.preparePassport(scene);
    satScene();
    t = Math.min(t, dur());
    updateTime(); save(); dirty = true;
    $('calc').textContent = pendingLegs.size ? 'Gemi rotası hesaplanıyor…' : '';
    try { window.claude?.hot?.snapshot?.(() => ({ trip })); } catch (e) { }
  }
  const dur = () => film === 'route' ? (satOn() ? sat.dur : scene ? scene.dur : 0) : (pscene ? pscene.dur : 0);

  // ---------- satellite style (phone app only: the map tiles come from NASA over the internet) ----------
  let sat = null, satLoading = null;
  const satWanted = () => film === 'route' && trip.style === 'uydu' && !!window.KASIF_LOCAL;
  const satOn = () => satWanted() && sat && sat.S && sat.tl;
  const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(src)); document.head.appendChild(s); });
  function loadSatLibs() {
    if (!satLoading) {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'lib/maplibre-gl.css'; document.head.appendChild(l);
      satLoading = loadScript('lib/maplibre-gl.js').then(() => loadScript('lib/three.min.js')).then(() => loadScript('sat.js'));
      satLoading.catch(() => { satLoading = null; });
    }
    return satLoading;
  }
  async function ensureSat() {
    if (sat) { await sat.ready; return sat; }
    await loadSatLibs();
    const box = $('satmap'); box.hidden = false;
    const s = new KSat.SatFilm(box, { pixelRatio: Math.min(1.5, window.devicePixelRatio || 1) });
    sat = s;
    try { await s.ready; } catch (e) { sat = null; s.destroy(); throw e; }
    satScene(); return sat;
  }
  function satScene() { if (sat && sat.scene && scene) { sat.setScene(scene, assets); dirty = true; } }
  function syncStyle() {
    const on = satWanted(); $('satmap').hidden = !on;
    document.querySelectorAll('[data-style]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.style === (trip.style || 'sade'))));
    $('styleRow').hidden = film !== 'route';
    if (!window.KASIF_LOCAL) { $('styleNote').textContent = 'Uydu stili telefon uygulamasında çalışır: denizgezenozgur-ux.github.io/dg-kasif'; }
    else $('styleNote').textContent = on ? 'NASA uydu görüntüsü internetten yüklenir.' : '';
    if (on) {
      $('styleNote').textContent = 'Uydu haritası hazırlanıyor…';
      ensureSat().then(() => { $('styleNote').textContent = 'NASA uydu görüntüsü internetten yüklenir.'; t = Math.min(t, dur()); dirty = true; updateTime(); })
        .catch(() => { $('styleNote').textContent = 'Uydu haritası yüklenemedi. İnternet bağlantınızı kontrol edip tekrar deneyin.'; trip.style = 'sade'; syncStyle(); dirty = true; });
    }
    dirty = true; updateTime();
  }

  // ---------- preview ----------
  const cv = $('stage'), ctx = cv.getContext('2d');
  function sizeCanvas() {
    const r = cv.getBoundingClientRect(); const dpr = Math.min(2, window.devicePixelRatio || 1, 540 / Math.max(1, r.width));
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  }
  function drawEmpty() {
    sizeCanvas(); const W = cv.width, H = cv.height; const th = KRender.THEMES[trip.theme];
    ctx.fillStyle = th.sea; ctx.fillRect(0, 0, W, H); ctx.fillStyle = th.mute; ctx.textAlign = 'center';
    ctx.font = `400 ${W / 405 * 15}px Inter, sans-serif`; ctx.fillText('İlk durağı ekleyin', W / 2, H / 2);
  }
  function frame(c, W, H, tt, preview) {
    if (!scene) return;
    scene.preview = !!preview;
    if (film === 'route' && satOn() && c === ctx) { sat.apply(tt); c.clearRect(0, 0, W, H); sat.overlay(c, W, H, tt); return; }
    if (film === 'route') KRender.drawRoute(c, W, H, tt, scene); else KRender.drawPassport(c, W, H, tt, scene, pscene);
  }
  let drawnAt = -1;
  function loop(now) {
    requestAnimationFrame(loop);
    if (now - drawnAt < 30) return; // about 30 frames a second is enough for the preview
    drawnAt = now;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
    if (playing && scene && !exporting) { t += dt; if (t > dur() + 0.6) t = 0; }
    if (!exporting && (playing || dirty)) { dirty = false; sizeCanvas(); if (scene) frame(ctx, cv.width, cv.height, Math.min(t, dur()), true); else drawEmpty(); updateTime(); }
  }
  let dirty = true;
  addEventListener('resize', () => { dirty = true; if (sat) sat.resize(); });
  function updateTime() {
    const d = dur(); $('scrub').max = String(d); $('scrub').value = String(Math.min(t, d));
    const f = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    $('time').textContent = `${f(Math.min(t, d))} / ${f(d)}`;
    $('play').setAttribute('aria-label', playing ? 'Duraklat' : 'Oynat'); $('play').dataset.on = playing ? '1' : '0';
  }

  // ---------- editor ----------
  const KIND = { p: 'Liman', a: 'Havalimanı', c: 'Şehir' };
  const svgI = { ship: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17l2 3h14l2-3M4 17l1.5-5h13L20 17M8 12V7h8v5M12 4v3"/></svg>', plane: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 3.5c0-.8.7-1.5 1.5-1.5s1.5.7 1.5 1.5V9l7 4v2l-7-2v5l2 1.5V21l-3.5-1-3.5 1v-1.5l2-1.5v-5l-7 2v-2l7-4z"/></svg>', anchor: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 11h8M4 14a8 8 0 0 0 16 0"/></svg>', pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/></svg>', x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>', edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/></svg>', plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>' };
  const unitK = () => trip.units === 'km' ? KCore.NM_KM : 1;
  function renderEditor() {
    $('title').value = trip.title || ''; $('name').value = trip.name || ''; $('prof').value = KRender.profName(trip.profession);
    manualFields();
    $('fps').value = String(trip.fps || 30);
    document.querySelectorAll('[data-units]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.units === trip.units)));
    $('themebtn').setAttribute('aria-label', trip.theme === 'dark' ? 'Aydınlık temaya geç' : 'Koyu temaya geç');
    $('sampleNote').hidden = !trip.sample;
    const total = scene ? scene.legs.reduce((a, l) => a + l.nm, 0) : 0;
    $('total').textContent = trip.stops.length > 1 ? `${Math.round(total * unitK()).toLocaleString('tr-TR')} ${trip.units}` : '';
    const rows = [];
    trip.stops.forEach((s, i) => {
      if (i > 0) {
        const L = scene && scene.legs[i - 1]; const m = trip.modes[i - 1];
        rows.push(`<li class="leg${i === insIdx ? ' inserting' : ''}"><span class="rail"></span><div class="seg" role="group" aria-label="${i}. bacak için ulaşım">
          <button type="button" data-leg="${i - 1}" data-m="ship" aria-pressed="${m === 'ship'}">${svgI.ship}Gemi</button>
          <button type="button" data-leg="${i - 1}" data-m="plane" aria-pressed="${m === 'plane'}">${svgI.plane}Uçak</button></div>
          <span class="dist">${L ? Math.round(L.nm * unitK()).toLocaleString('tr-TR') + ' ' + trip.units : ''}</span>
          <button type="button" class="ins" data-ins="${i}" aria-label="${esc(trip.stops[i - 1].name)} ile ${esc(s.name)} arasına durak ekle">${svgI.plus}<span class="t">Araya ekle</span></button></li>`);
      }
      rows.push(`<li class="stop${i === editIdx ? ' editing' : ''}"${i === editIdx ? ' aria-current="true"' : ''}><span class="num">${i + 1}</span><div class="who"><b>${esc(s.name)}</b><span>${esc([KRender.countryName(s.a2), KIND[s.kind] || ''].filter(Boolean).join(' · '))}</span></div>
        <label class="date"><span class="sr">${esc(s.name)} tarihi</span><input type="date" id="d${i}" data-date="${i}" value="${esc(s.date || '')}"></label>
        <span class="code">${esc(s.code || '')}</span>
        <button type="button" class="del" data-edit="${i}" aria-label="${esc(s.name)} durağını değiştir" title="Değiştir">${svgI.edit}</button>
        <button type="button" class="del" data-del="${i}" aria-label="${esc(s.name)} durağını sil" title="Sil">${svgI.x}</button></li>`);
    });
    $('stops').innerHTML = rows.join('');
    const editing = editIdx >= 0 && editIdx < trip.stops.length;
    if (!editing) editIdx = -1;
    const inserting = !editing && insIdx > 0 && insIdx < trip.stops.length;
    if (!inserting) insIdx = -1;
    $('modeRow').hidden = trip.stops.length === 0 || editing;
    $('editBar').hidden = !(editing || inserting);
    $('moveRow').hidden = !editing || trip.stops.length < 2;
    if (editing) { $('editWhat').textContent = `${editIdx + 1}. durak: ${trip.stops[editIdx].name}`; $('moveUp').disabled = editIdx === 0; $('moveDown').disabled = editIdx === trip.stops.length - 1; }
    if (inserting) $('editWhat').textContent = `${insIdx + 1}. sıraya yeni durak · ${trip.stops[insIdx - 1].name} ile ${trip.stops[insIdx].name} arası`;
    $('modeLabel').textContent = inserting ? `${trip.stops[insIdx - 1].name} çıkışı, yeni durağa nasıl gidilecek?` : '';
    $('modeLabel').hidden = !inserting;
    document.querySelector('.add').classList.toggle('editmode', editing || inserting);
    document.querySelectorAll('[data-next]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.next === nextMode)));
    $('q').placeholder = editing ? 'Yeni yer: liman, havalimanı kodu veya şehir' : inserting ? 'Araya girecek yer: liman, havalimanı kodu veya şehir' : trip.stops.length ? 'Sonraki yer: liman, havalimanı kodu veya şehir' : 'Başlangıç: liman, havalimanı kodu veya şehir';
    $('addLabel').textContent = editing ? 'Yerine gelecek yer (değiştirmek için arayın)' : inserting ? 'Araya girecek yer' : trip.stops.length ? 'Sonraki yer' : 'Başlangıç yeri';
    $('customAdd').textContent = editing ? 'Durağı değiştir' : inserting ? 'Durağı araya ekle' : 'Durağı ekle';
  }
  function changed() { trip.sample = false; rebuild(); renderEditor(); }

  $('stops').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const focusAdd = () => { document.querySelector('.add').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); $('q').focus({ preventScroll: true }); };
    if (b.dataset.ins !== undefined) {
      insIdx = +b.dataset.ins; editIdx = -1; nextMode = trip.modes[insIdx - 1] || 'ship'; $('q').value = ''; $('qdate').value = ''; renderEditor(); focusAdd(); return;
    }
    if (b.dataset.edit !== undefined) {
      editIdx = +b.dataset.edit; insIdx = -1; renderEditor();
      $('qdate').value = trip.stops[editIdx].date || ''; $('q').value = '';
      document.querySelector('.add').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      $('q').focus({ preventScroll: true }); return;
    }
    if (b.dataset.del !== undefined) { const i = +b.dataset.del; insIdx = -1; if (editIdx === i) editIdx = -1; else if (editIdx > i) editIdx--; trip.stops.splice(i, 1); trip.modes.splice(Math.max(0, i - 1), 1); if (trip.modes.length > Math.max(0, trip.stops.length - 1)) trip.modes.length = Math.max(0, trip.stops.length - 1); changed(); }
    if (b.dataset.leg !== undefined) { trip.modes[+b.dataset.leg] = b.dataset.m; changed(); }
  });
  $('stops').addEventListener('change', e => { const i = e.target.dataset.date; if (i !== undefined) { trip.stops[+i].date = e.target.value; changed(); } });
  document.querySelectorAll('[data-next]').forEach(b => b.addEventListener('click', () => { nextMode = b.dataset.next; renderEditor(); search(); $('q').focus(); }));
  $('title').addEventListener('input', e => { trip.title = e.target.value; trip.sample = false; rebuild(); });
  $('name').addEventListener('input', e => { trip.name = e.target.value; trip.sample = false; rebuild(); });
  $('prof').addEventListener('input', e => { trip.profession = e.target.value; trip.sample = false; rebuild(); manualFields(true); });
  // typed passport counts: empty means automatic. Turkish style numbers: 2.310 or 2310, decimals with a comma
  const parseNum = s => { s = (s || '').trim().replace(/\s/g, ''); if (!s) return null; s = s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); const v = Number(s); return Number.isFinite(v) && v >= 0 ? v : NaN; };
  function manualFields(labelsOnly) {
    const ps = scene ? KRender.passportStats(scene) : { entries: 0, nm: 0, entryLabel: 'Liman girişi', distNm: 'Seyir mili', distKm: 'Seyir (km)' };
    const k = trip.units === 'km' ? KCore.NM_KM : 1;
    $('entryLbl').textContent = ps.entryLabel; $('distLbl').textContent = trip.units === 'km' ? ps.distKm : `${ps.distNm} (nm)`;
    $('entryManual').placeholder = `Otomatik: ${ps.entries}`;
    $('distManual').placeholder = `Otomatik: ${Math.round(ps.nm * k).toLocaleString('tr-TR')}`;
    if (labelsOnly) return;
    if (document.activeElement !== $('entryManual')) $('entryManual').value = trip.entryManual != null ? String(trip.entryManual) : '';
    if (document.activeElement !== $('distManual')) $('distManual').value = trip.distManualNm != null ? Math.round(trip.distManualNm * k).toLocaleString('tr-TR') : '';
  }
  $('entryManual').addEventListener('input', e => { const v = parseNum(e.target.value); if (Number.isNaN(v)) return; trip.entryManual = v == null ? null : Math.round(v); trip.sample = false; rebuild(); });
  $('distManual').addEventListener('input', e => { const v = parseNum(e.target.value); if (Number.isNaN(v)) return; trip.distManualNm = v == null ? null : v / (trip.units === 'km' ? KCore.NM_KM : 1); trip.sample = false; rebuild(); });
  for (const id of ['entryManual', 'distManual']) $(id).addEventListener('blur', () => manualFields());
  $('fps').addEventListener('change', e => { trip.fps = +e.target.value; save(); });
  document.querySelectorAll('[data-units]').forEach(b => b.addEventListener('click', () => { trip.units = b.dataset.units; rebuild(); renderEditor(); }));
  $('themebtn').addEventListener('click', () => { trip.theme = trip.theme === 'dark' ? 'light' : 'dark'; rebuild(); renderEditor(); });
  $('clear').addEventListener('click', () => { $('confirmClear').hidden = false; $('confirmYes').focus(); });
  $('confirmNo').addEventListener('click', () => { $('confirmClear').hidden = true; });
  $('confirmYes').addEventListener('click', () => { $('confirmClear').hidden = true; editIdx = -1; insIdx = -1; trip = { ...trip, title: '', stops: [], modes: [], sample: false }; t = 0; rebuild(); renderEditor(); $('q').focus(); });
  $('loadSample').addEventListener('click', () => { const keep = { name: trip.name, profession: trip.profession, units: trip.units, theme: trip.theme, fps: trip.fps }; trip = { ...JSON.parse(JSON.stringify(SAMPLE)), ...keep }; t = 0; rebuild(); renderEditor(); });
  // ---------- route files ----------
  async function saveBlob(blob, name, msgEl) {
    const dl = await getDl();
    if (dl) { try { await dl.save({ filename: name, data: blob }); msgEl.textContent = `${name} kaydedildi.`; } catch (e) { msgEl.textContent = e && e.code === 'declined' ? 'Kaydetme iptal edildi.' : 'Kaydedilemedi, tekrar deneyin.'; } return; }
    if (window.claude) { msgEl.textContent = 'Bu görünümde dosya kaydedilemiyor.'; return; }
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = name; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000); msgEl.textContent = `${name} İndirilenler klasörüne kaydedildi.`;
  }
  $('routeSave').addEventListener('click', () => {
    if (!trip.stops.length) { $('fileMsg').textContent = 'Kaydedilecek durak yok.'; return; }
    const doc = { app: 'kasif-pasaportu', v: 1, saved: new Date().toISOString(), trip: tripData(), legs: currentLegs() };
    const slug = norm(trip.title || 'rota').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'rota';
    saveBlob(new Blob([JSON.stringify(doc)], { type: 'application/json' }), `kasif-rota-${slug}.json`, $('fileMsg'));
  });
  $('routeOpen').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const doc = JSON.parse(await f.text());
      const T = doc && doc.trip;
      const okStop = s => s && typeof s.name === 'string' && isFinite(s.lon) && isFinite(s.lat) && Math.abs(s.lat) <= 90;
      if (!T || !Array.isArray(T.stops) || !T.stops.length || !T.stops.every(okStop)) throw new Error('bad');
      const stops = T.stops.map(s => ({ name: String(s.name).slice(0, 80), a2: typeof s.a2 === 'string' ? s.a2.slice(0, 5) : '', lon: +s.lon, lat: +s.lat, code: typeof s.code === 'string' ? s.code.slice(0, 12) : '', kind: ['p', 'a', 'c'].includes(s.kind) ? s.kind : 'p', date: /^\d{4}-\d{2}-\d{2}$/.test(s.date || '') ? s.date : '' }));
      const modes = stops.slice(1).map((_, i) => (Array.isArray(T.modes) && T.modes[i] === 'plane') ? 'plane' : 'ship');
      seedLegs(doc.legs);
      trip = { ...trip, title: typeof T.title === 'string' ? T.title.slice(0, 80) : '', name: typeof T.name === 'string' ? T.name.slice(0, 60) : trip.name, profession: typeof T.profession === 'string' ? T.profession.slice(0, 30) : trip.profession, units: T.units === 'km' ? 'km' : 'nm', theme: T.theme === 'light' ? 'light' : 'dark', fps: T.fps === 60 ? 60 : 30, style: T.style === 'uydu' ? 'uydu' : 'sade', entryManual: Number.isFinite(T.entryManual) && T.entryManual >= 0 ? Math.round(T.entryManual) : null, distManualNm: Number.isFinite(T.distManualNm) && T.distManualNm >= 0 ? T.distManualNm : null, stops, modes, sample: false };
      editIdx = -1; insIdx = -1; t = 0; playing = true; $('result').hidden = true; rebuild(); renderEditor();
      $('fileMsg').textContent = `"${trip.title || f.name}" açıldı · ${stops.length} durak.`;
    } catch (er) { $('fileMsg').textContent = 'Bu dosya bir Kâşif rota dosyası değil ya da bozuk.'; }
  });

  $('photo').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const bmp = await createImageBitmap(f); const s = Math.min(1, 480 / Math.max(bmp.width, bmp.height)); const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); photoImg = c; setPhotoThumb(c); try { localStorage.setItem('kasif.photo', c.toDataURL('image/jpeg', 0.85)); } catch (er) { } rebuild(); } catch (er) { $('photoMsg').textContent = 'Bu fotoğraf açılamadı.'; }
  });
  $('photoDel').addEventListener('click', () => { photoImg = null; setPhotoThumb(null); try { localStorage.removeItem('kasif.photo'); } catch (e) { } rebuild(); });
  function setPhotoThumb(c) { const th = $('photoThumb'); th.innerHTML = ''; if (c) { const im = new Image(); im.src = c.toDataURL('image/jpeg', 0.8); im.alt = 'Seçilen fotoğraf'; th.appendChild(im); } $('photoDel').hidden = !c; }

  // ---------- search ----------
  let results = [], active = -1;
  let searchSeq = 0;
  function search() {
    const q = $('q').value.trim(); const box = $('results');
    if (norm(q).length < 2) { box.hidden = true; results = []; $('q').setAttribute('aria-expanded', 'false'); return; }
    if (!workerReady) { box.innerHTML = '<li class="none">Liman listesi yükleniyor…</li>'; box.hidden = false; return; }
    worker.postMessage({ type: 'search', seq: ++searchSeq, q, mode: nextMode, hasStops: trip.stops.length > 0 });
  }
  function showResults(list) {
    const box = $('results'); if (norm($('q').value.trim()).length < 2) return;
    results = list; active = results.length ? 0 : -1;
    box.innerHTML = results.length ? results.map((p, i) => `<li role="option" id="r${i}" aria-selected="${i === active}" data-i="${i}">
      <span class="ic">${p.type === 'p' ? svgI.anchor : p.type === 'a' ? svgI.plane : svgI.pin}</span>
      <span class="nm"><b>${esc(p.type === 'a' ? (p.show + ' · ' + p.name) : p.show)}</b><span>${esc([p.country, KIND[p.type]].join(' · '))}</span></span>
      <span class="cd">${esc(p.code || '')}</span></li>`).join('') : '<li class="none">Bulunamadı. Aşağıdaki "Listede yok mu?" bölümünden koordinatla ekleyebilirsiniz.</li>';
    box.hidden = false; $('q').setAttribute('aria-expanded', 'true'); $('q').setAttribute('aria-activedescendant', active >= 0 ? 'r0' : '');
  }
  // in edit mode the chosen place replaces that stop; its legs keep their ship or plane
  function placeStop(stop) {
    if (insIdx > 0 && insIdx < trip.stops.length) {
      // the leg into the new stop takes the chosen mode; the leg out of it keeps the old one
      const i = insIdx; insIdx = -1;
      trip.stops.splice(i, 0, stop); trip.modes.splice(i - 1, 0, nextMode);
      $('q').value = ''; $('qdate').value = ''; $('results').hidden = true; $('q').setAttribute('aria-expanded', 'false');
      changed(); t = scene ? Math.max(0, scene.tl.filter(s => s.k === 'fly')[i - 1]?.t0 ?? 0) : 0; playing = true;
      $('fileMsg').textContent = `"${stop.name}" ${i + 1}. sıraya eklendi; sonraki duraklar bir sıra kaydı.`;
      const row = document.querySelectorAll('#stops .stop')[i]; if (row) row.scrollIntoView({ block: 'nearest' });
      return true;
    }
    if (editIdx < 0 || editIdx >= trip.stops.length) return false;
    const i = editIdx; editIdx = -1;
    trip.stops[i] = { ...stop, date: stop.date || trip.stops[i].date || '' };
    $('q').value = ''; $('qdate').value = ''; $('results').hidden = true; $('q').setAttribute('aria-expanded', 'false');
    const leg = Math.max(0, i - 1);
    changed(); t = scene ? Math.max(0, scene.tl.filter(s => s.k === 'fly')[leg]?.t0 ?? 0) : 0; playing = true;
    $('fileMsg').textContent = `${i + 1}. durak "${stop.name}" olarak değiştirildi.`;
    const row = document.querySelectorAll('#stops .stop')[i]; if (row) row.scrollIntoView({ block: 'nearest' });
    return true;
  }
  function pick(p) {
    if (!p) return;
    const stop = { name: p.show, a2: p.a2, lon: p.lon, lat: p.lat, code: p.code || '', kind: p.type, date: $('qdate').value || '' };
    if (placeStop(stop)) return;
    if (trip.stops.length) trip.modes.push(nextMode);
    trip.stops.push(stop); $('q').value = ''; $('qdate').value = ''; $('results').hidden = true; $('q').setAttribute('aria-expanded', 'false');
    changed(); t = Math.max(0, scene ? scene.dur - 6 : 0); playing = true;
    $('q').focus();
  }
  // custom stop by coordinates: accepts 41.02, 41°01'N, 4101N, 41 01.5 N
  function parseCoord(s, isLat) {
    s = (s || '').trim().toUpperCase().replace(',', '.'); if (!s) return NaN;
    const hemi = (s.match(/[NSEWKGDB]/) || [''])[0]; // K/G = kuzey/güney, D/B = doğu/batı
    const neg = /[SWGB]/.test(hemi) || /^-/.test(s);
    let v;
    const compact = s.match(/^-?(\d{2,3})(\d{2})\s*[NSEWKGDB]$/);
    if (compact) v = +compact[1] + +compact[2] / 60;
    else { const n = s.replace(/[^\d.]+/g, ' ').trim().split(/\s+/).map(Number); if (!n.length || isNaN(n[0])) return NaN; v = n[0] + (n[1] || 0) / 60 + (n[2] || 0) / 3600; }
    v = neg ? -v : v; if (isLat ? Math.abs(v) > 90 : Math.abs(v) > 180) return NaN; return v;
  }
  function countryAt(lon, lat) {
    for (const f of assets.features) { const b = f.b; if (!b.wide && (lon < b.lon0 - 0.5 || lon > b.lon1 + 0.5 || lat < b.lat0 - 0.5 || lat > b.lat1 + 0.5)) continue; if (d3.geoContains(f, [lon, lat])) return f.a2; }
    // at sea: nearest country within ~60 nm
    // at sea: country with the nearest coastline (within ~90 nm)
    let best = '', bd = 1.5 * 1.5; const k = Math.cos(lat * Math.PI / 180);
    for (const f of assets.features) {
      const b = f.b; if (b.wide || lon < b.lon0 - 1.5 || lon > b.lon1 + 1.5 || lat < b.lat0 - 1.5 || lat > b.lat1 + 1.5) continue;
      const g = f.geometry; const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      for (const P of polys) for (const p of P[0]) { const dx = (p[0] - lon) * k, dy = p[1] - lat, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = f.a2; } }
    }
    return best;
  }
  $('customAdd').addEventListener('click', () => {
    const name = $('cName').value.trim(), lat = parseCoord($('cLat').value, true), lon = parseCoord($('cLon').value, false);
    if (!name || isNaN(lat) || isNaN(lon)) { $('cMsg').textContent = 'Ad, enlem ve boylamı girin. Örnek: 40°58\'N ve 28°42\'E ya da 40.97 ve 28.70'; return; }
    const a2 = countryAt(lon, lat);
    const cstop = { name, a2, lon: +lon.toFixed(4), lat: +lat.toFixed(4), code: '', kind: 'p', date: $('qdate').value || '' };
    if (placeStop(cstop)) { ['cName', 'cLat', 'cLon'].forEach(i => $(i).value = ''); $('cMsg').textContent = `${name} yerleştirildi${a2 ? ' · ' + KRender.countryName(a2) : ''}.`; return; }
    if (trip.stops.length) trip.modes.push(nextMode);
    trip.stops.push(cstop);
    ['cName', 'cLat', 'cLon'].forEach(i => $(i).value = ''); $('qdate').value = ''; $('cMsg').textContent = `${name} eklendi${a2 ? ' · ' + KRender.countryName(a2) : ''}.`;
    changed(); t = Math.max(0, scene ? scene.dur - 6 : 0); playing = true;
  });
  function moveStop(d) {
    const i = editIdx, j = i + d; if (i < 0 || j < 0 || j >= trip.stops.length) return;
    [trip.stops[i], trip.stops[j]] = [trip.stops[j], trip.stops[i]];
    editIdx = j; changed();
    $('fileMsg').textContent = `"${trip.stops[j].name}" ${j + 1}. sıraya taşındı.`;
    const row = document.querySelectorAll('#stops .stop')[j]; if (row) row.scrollIntoView({ block: 'nearest' });
  }
  $('moveUp').addEventListener('click', () => moveStop(-1));
  $('moveDown').addEventListener('click', () => moveStop(1));
  $('editCancel').addEventListener('click', () => { editIdx = -1; insIdx = -1; $('q').value = ''; $('qdate').value = ''; renderEditor(); });
  $('q').addEventListener('input', search);
  $('q').addEventListener('blur', () => setTimeout(() => { $('results').hidden = true; $('q').setAttribute('aria-expanded', 'false'); }, 150));
  $('q').addEventListener('focus', () => { if ($('q').value.trim().length >= 2) search(); });
  $('q').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!results.length) return; e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length; document.querySelectorAll('#results [role=option]').forEach((li, i) => li.setAttribute('aria-selected', String(i === active))); $('q').setAttribute('aria-activedescendant', 'r' + active); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(results[active]); }
    else if (e.key === 'Escape') { $('results').hidden = true; }
  });
  $('results').addEventListener('mousedown', e => { const li = e.target.closest('[data-i]'); if (li) { e.preventDefault(); pick(results[+li.dataset.i]); } });

  // ---------- player ----------
  document.querySelectorAll('[data-style]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.style === 'uydu' && !window.KASIF_LOCAL) { $('styleNote').textContent = 'Uydu stili telefon uygulamasında çalışır: denizgezenozgur-ux.github.io/dg-kasif'; return; }
    trip.style = b.dataset.style; save(); t = 0; playing = true; $('result').hidden = true; syncStyle();
  }));
  $('play').addEventListener('click', () => { playing = !playing; if (playing && t >= dur()) t = 0; dirty = true; updateTime(); });
  $('scrub').addEventListener('input', e => { t = +e.target.value; playing = false; dirty = true; updateTime(); });
  document.querySelectorAll('[data-film]').forEach(b => b.addEventListener('click', () => { film = b.dataset.film; document.querySelectorAll('[data-film]').forEach(x => x.setAttribute('aria-selected', String(x === b))); t = 0; playing = true; dirty = true; $('result').hidden = true; syncStyle(); updateTime(); }));

  // ---------- export ----------
  let exporting = false, cancel = false, lastBlob = null, lastName = '';
  async function pickCodec(W, H, fps) {
    if (!('VideoEncoder' in window)) return null;
    const list = fps > 30 ? ['avc1.64002A', 'avc1.4D002A', 'avc1.42002A'] : ['avc1.640028', 'avc1.4D0028', 'avc1.42E028', 'avc1.64002A'];
    for (const codec of list) {
      for (const hw of ['prefer-hardware', 'no-preference', 'prefer-software']) {
        const cfg = { codec, width: W, height: H, bitrate: fps > 30 ? 14e6 : 9e6, framerate: fps, hardwareAcceleration: hw, avc: { format: 'avc' } };
        try { const s = await VideoEncoder.isConfigSupported(cfg); if (s.supported) return cfg; } catch (e) { }
      }
    }
    return null;
  }
  async function exportVideo() {
    if (!scene || exporting) return;
    exporting = true; cancel = false; playing = false;
    const W = 1080, H = 1920, fps = trip.fps || 30; let D = dur(), N = 0;
    const off = document.createElement('canvas'); off.width = W; off.height = H; const oc = off.getContext('2d');
    $('result').hidden = true; $('progress').hidden = false; setProg(0, pendingLegs.size ? 'Gemi rotası hesaplanıyor…' : 'Hazırlanıyor…');
    await legsReady(); rebuild();
    await flagsReady();
    // satellite export renders its own full-size map off screen and waits for every frame's tiles
    let xs = null, xbox = null;
    if (satWanted()) {
      setProg(0, 'Uydu haritası hazırlanıyor…');
      try {
        await loadSatLibs();
        xbox = document.createElement('div'); xbox.style.cssText = `position:fixed;left:-${W + 100}px;top:0;width:${W}px;height:${H}px;pointer-events:none`; document.body.appendChild(xbox);
        xs = new KSat.SatFilm(xbox, { pixelRatio: 1, exportMode: true }); await xs.ready; xs.setScene(scene, assets);
      } catch (e) { if (xbox) xbox.remove(); xs = null; $('progMsg').textContent = 'Uydu haritası yüklenemedi; internet bağlantınızı kontrol edin.'; await new Promise(r => setTimeout(r, 2500)); $('progress').hidden = true; exporting = false; return; }
    }
    D = xs ? xs.dur : dur(); N = Math.ceil(D * fps) + Math.round(fps * 0.4);
    const draw = async tt => { if (!xs) { frame(oc, W, H, tt); return; } xs.apply(tt); await xs.settle(); oc.clearRect(0, 0, W, H); oc.drawImage(xs.map.getCanvas(), 0, 0, W, H); xs.overlay(oc, W, H, tt); };
    scene.pxBoost = 1;
    try {
      const cfg = await pickCodec(W, H, fps);
      let blob, ext;
      if (cfg) {
        const muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H, frameRate: fps }, fastStart: 'in-memory' });
        let err = null;
        const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { err = e; } });
        enc.configure(cfg);
        for (let i = 0; i < N; i++) {
          if (cancel || err) break;
          await draw(Math.min(i / fps, D));
          const vf = new VideoFrame(off, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
          enc.encode(vf, { keyFrame: i % (fps * 2) === 0 }); vf.close();
          while (enc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4));
          if (i % 3 === 0) { setProg(i / N, `Video oluşturuluyor… %${Math.round(i / N * 100)}`); await new Promise(r => setTimeout(r, 0)); }
        }
        if (err) throw err;
        if (cancel) { try { enc.close(); } catch (e) { } throw new Error('cancel'); }
        setProg(0.99, 'Son dokunuşlar…');
        await enc.flush(); enc.close(); muxer.finalize();
        blob = new Blob([muxer.target.buffer], { type: 'video/mp4' }); ext = 'mp4';
      } else if (xs) {
        throw new Error('Uydu videosu için tarayıcınız video kodlamayı desteklemiyor; Chrome ile deneyin.');
      } else {
        // fallback: real-time recording (WebM)
        const stream = off.captureStream(fps); const mime = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
        const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 9e6 }); const parts = []; rec.ondataavailable = e => parts.push(e.data);
        const done = new Promise(r => rec.onstop = r); rec.start(250);
        const t0 = performance.now();
        await new Promise(res => { const step = () => { const tt = (performance.now() - t0) / 1000; if (cancel || tt > D + 0.4) return res(); frame(oc, W, H, Math.min(tt, D)); setProg(tt / D, `Video kaydediliyor… %${Math.round(Math.min(1, tt / D) * 100)}`); requestAnimationFrame(step); }; step(); });
        rec.stop(); await done; if (cancel) throw new Error('cancel');
        ext = mime.includes('mp4') ? 'mp4' : 'webm'; blob = new Blob(parts, { type: mime.split(';')[0] });
      }
      lastBlob = blob;
      const slug = norm(trip.title || 'rota').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'rota';
      lastName = (film === 'route' ? `kasif-${slug}` : `kasif-pasaport-${slug}`) + '.' + ext;
      const v = $('outvid'); if (v.dataset.url) URL.revokeObjectURL(v.dataset.url); const url = URL.createObjectURL(blob); v.src = url; v.dataset.url = url;
      $('outname').textContent = `${lastName} · ${(blob.size / 1e6).toFixed(1)} MB · 1080×1920 · ${fps} fps`;
      $('result').hidden = false; $('saveMsg').textContent = '';
      let canShare = false; try { canShare = !window.claude && !!navigator.canShare && navigator.canShare({ files: [new File([blob], lastName, { type: blob.type })] }); } catch (e) { }
      $('shareVid').hidden = !canShare;
    } catch (e) {
      if (e.message !== 'cancel') { $('progMsg').textContent = 'Video oluşturulamadı. Tarayıcınız video kodlamayı desteklemiyor olabilir; Chrome, Edge veya Safari ile deneyin.'; console.error(e); await new Promise(r => setTimeout(r, 2500)); }
    }
    if (xs) { xs.destroy(); xbox.remove(); }
    $('progress').hidden = true; exporting = false;
  }
  function setProg(p, msg) { $('bar').style.width = (p * 100).toFixed(1) + '%'; $('progMsg').textContent = msg; }
  $('export').addEventListener('click', exportVideo);
  $('cancel').addEventListener('click', () => { cancel = true; });
  let dlP = null; const getDl = () => (dlP = dlP || (window.claude?.use ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null)));
  $('saveVid').addEventListener('click', async () => {
    if (!lastBlob) return;
    const dl = await getDl();
    if (!dl) {
      if (window.claude) { $('saveMsg').textContent = 'Bu görünümde dosya kaydedilemiyor. Videoyu oynatıcıda uzun basarak ya da sağ tıklayarak kaydedebilirsiniz.'; return; }
      const link = document.createElement('a'); link.href = URL.createObjectURL(lastBlob); link.download = lastName; document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000); $('saveMsg').textContent = 'Video İndirilenler klasörüne kaydedildi.'; return;
    }
    try { await dl.save({ filename: lastName, data: lastBlob }); $('saveMsg').textContent = 'Video kaydedildi.'; }
    catch (e) { $('saveMsg').textContent = e && e.code === 'declined' ? 'Kaydetme iptal edildi.' : e && e.code === 'host_unavailable' ? 'Bu uygulama dosya kaydedemiyor; sayfayı tarayıcıda açıp tekrar deneyin.' : 'Video kaydedilemedi, tekrar deneyin.'; }
  });

  $('shareVid').addEventListener('click', async () => {
    if (!lastBlob) return;
    try { await navigator.share({ files: [new File([lastBlob], lastName, { type: lastBlob.type })], title: trip.title || 'Kâşif Pasaportu' }); }
    catch (e) { if (e && e.name !== 'AbortError') $('saveMsg').textContent = 'Paylaşılamadı; videoyu kaydedip uygulamadan paylaşabilirsiniz.'; }
  });

  // test hook: render one frame to a data URL
  window.KasifSnap = (kind, tt, W = 540, H = 960) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); if (kind === 'route') KRender.drawRoute(g, W, H, tt, scene); else KRender.drawPassport(g, W, H, tt, scene, pscene); return c.toDataURL('image/jpeg', 0.9); };
  window.KasifDur = () => [scene && scene.dur, pscene && pscene.dur];

  // ---------- start ----------
  function start(data) {
    const s = (data && data.trip) || load(); if (s) trip = { ...trip, ...s };
    try { seedLegs(JSON.parse(localStorage.getItem('kasif.legs') || '[]')); } catch (e) { }
    try { const ph = localStorage.getItem('kasif.photo'); if (ph) { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); photoImg = c; setPhotoThumb(c); if (scene) { scene.photo = c; } }; im.src = ph; } } catch (e) { }
    document.documentElement.dataset.ktheme = trip.theme;
    boot();
  }
  window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
}
