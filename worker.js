// Kâşif Pasaportu — background worker: place search and ship routing, off the page's main thread.
importScripts('sea.js', 'core.js');

// ---------- Turkish names for common places ----------
const ALIAS = {
  'Istanbul': 'İstanbul', 'Izmir': 'İzmir', 'Izmit': 'İzmit', 'Iskenderun': 'İskenderun', 'Ambarli': 'Ambarlı', 'Haydarpasa': 'Haydarpaşa', 'Aliaga': 'Aliağa', 'Bandirma': 'Bandırma', 'Tekirdag': 'Tekirdağ', 'Yarimca': 'Yarımca', 'Marmara Ereglisi': 'Marmara Ereğlisi', 'Mardas': 'Mardaş', 'Avcilar': 'Avcılar', 'Bayrampasa': 'Bayrampaşa', 'Canakkale': 'Çanakkale', 'Mugla': 'Muğla', 'Eskisehir': 'Eskişehir', 'Diyarbakir': 'Diyarbakır', 'Sanliurfa': 'Şanlıurfa', 'Kahramanmaras': 'Kahramanmaraş', 'Usak': 'Uşak', 'Corlu': 'Çorlu', 'Corum': 'Çorum', 'Kirikkale': 'Kırıkkale', 'Agri': 'Ağrı', 'Mus': 'Muş', 'Elazig': 'Elazığ', 'Nigde': 'Niğde', 'Nevsehir': 'Nevşehir', 'Kirsehir': 'Kırşehir', 'Kutahya': 'Kütahya', 'Duzce': 'Düzce', 'Karabuk': 'Karabük', 'Kusadasi': 'Kuşadası', 'Cesme': 'Çeşme',
  'Çesme': 'Çeşme', 'Ayvalik': 'Ayvalık', 'Gocek': 'Göcek', 'Gokceada': 'Gökçeada', 'Eregli': 'Ereğli', 'Bogazagzi': 'Boğazağzı', 'Akçapinar': 'Akçapınar', 'Pasaköy': 'Paşaköy', 'Besiktas': 'Beşiktaş', 'Yumurtalik': 'Yumurtalık', 'Ayancik': 'Ayancık', 'Çamalti': 'Çamaltı', 'Darica': 'Darıca', 'Tasucu': 'Taşucu', 'Kas': 'Kaş', 'Bartin': 'Bartın', 'Inebolu': 'İnebolu', 'Sariyer': 'Sarıyer', 'Kadiköy': 'Kadıköy', 'Diliskelesi': 'Dilovası',
  'Piraeus': 'Pire', 'Athens': 'Atina', 'Thessaloniki': 'Selanik', 'Heraklion': 'Kandiye', 'Iraklion': 'Kandiye', 'Rhodes': 'Rodos', 'Chania': 'Hanya', 'Alexandria': 'İskenderiye', 'Cairo': 'Kahire', 'Batumi': 'Batum', 'Tbilisi': 'Tiflis', 'Constanta': 'Köstence', 'Constanța': 'Köstence', 'Burgas': 'Burgaz', 'Odesa': 'Odessa', 'Sevastopol': 'Sivastopol', 'Kerch': 'Kerç', 'Venice': 'Venedik', 'Venezia': 'Venedik', 'Genoa': 'Cenova', 'Genova': 'Cenova', 'Naples': 'Napoli', 'Rome': 'Roma', 'Marseille': 'Marsilya', 'Barcelona': 'Barselona', 'Lisbon': 'Lizbon', 'London': 'Londra', 'Vienna': 'Viyana', 'Moscow': 'Moskova', 'Haifa': 'Hayfa', 'Beirut': 'Beyrut', 'Tripoli': 'Trablus', 'Tunis': 'Tunus', 'Algiers': 'Cezayir', 'Jeddah': 'Cidde', 'Larnaca': 'Larnaka', 'Limassol': 'Limasol', 'Famagusta': 'Gazimağusa', 'Kyrenia': 'Girne', 'Nicosia': 'Lefkoşa', 'Antwerp': 'Anvers', 'Antwerpen': 'Anvers', 'Belgrade': 'Belgrad', 'Bucharest': 'Bükreş', 'Sofia': 'Sofya', 'Warsaw': 'Varşova', 'Prague': 'Prag', 'Brussels': 'Brüksel', 'Copenhagen': 'Kopenhag', 'Stockholm': 'Stokholm', 'Munich': 'Münih', 'Cologne': 'Köln', 'Geneva': 'Cenevre', 'Milan': 'Milano', 'Florence': 'Floransa', 'Mecca': 'Mekke', 'Medina': 'Medine', 'Jerusalem': 'Kudüs', 'Damascus': 'Şam', 'Baghdad': 'Bağdat', 'Tehran': 'Tahran', 'Baku': 'Bakü', 'Yerevan': 'Erivan', 'Kyiv': 'Kiev', 'Valletta': 'Valetta', 'Durres': 'Draç', 'Tangier': 'Tanca', 'Casablanca': 'Kazablanka', 'Shanghai': 'Şanghay', 'Singapore': 'Singapur', 'New York City': 'New York',
};
const tr = n => ALIAS[n] || n;
const EXTRA_PORTS = [
  ['Çeşme', 'TR', 26.303, 38.326, 'TRCES'], ['Sinop', 'TR', 35.152, 42.021, 'TRSIC'], ['Kuşadası', 'TR', 27.257, 37.862, 'TRKUS'], ['Bodrum', 'TR', 27.425, 37.033, 'TRBXN'], ['Marmaris', 'TR', 28.274, 36.849, 'TRMRM'], ['Çanakkale', 'TR', 26.402, 40.152, 'TRCKZ'], ['Rize', 'TR', 40.523, 41.029, 'TRRIZ'], ['Hopa', 'TR', 41.425, 41.405, 'TRHOP'], ['Zonguldak', 'TR', 31.790, 41.460, 'TRZON'], ['Taşucu', 'TR', 33.885, 36.318, 'TRTAS'], ['Alanya', 'TR', 31.992, 36.539, 'TRALA'], ['Fethiye', 'TR', 29.104, 36.622, 'TRFET'], ['Dikili', 'TR', 26.889, 39.071, 'TRDIK'], ['Güllük', 'TR', 27.600, 37.240, 'TRGUL'], ['Karadeniz Ereğli', 'TR', 31.418, 41.284, 'TRERE'], ['Giresun', 'TR', 38.392, 40.919, 'TRGIR'], ['Ordu', 'TR', 37.880, 40.985, 'TRORD'], ['Bozcaada', 'TR', 26.070, 39.835, 'TRBOZ'], ['Gökçeada', 'TR', 25.832, 40.199, 'TRGKD'], ['Antalya', 'TR', 30.611, 36.837, 'TRAYT'], ['Mersin', 'TR', 34.640, 36.792, 'TRMER'], ['Trabzon', 'TR', 39.742, 41.006, 'TRTZX'], ['Samsun', 'TR', 36.343, 41.297, 'TRSSX'], ['Karaköy (Galataport)', 'TR', 28.981, 41.025, 'TRIST'],
];
const norm = s => (s || '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
let DN = null;
function countryName(a2) {
  if (a2 === 'CY-N') return 'Kuzey Kıbrıs'; if (a2 === 'SO-S') return 'Somaliland';
  try { DN = DN || new Intl.DisplayNames(['tr'], { type: 'region' }); return DN.of(a2) || a2; } catch (e) { return a2; }
}

// ---------- minimal TopoJSON decoder (polygons only) ----------
function topoFeatures(topo, name) {
  const tf = topo.transform, arcs = topo.arcs.map(arc => {
    let x = 0, y = 0;
    return arc.map(p => tf ? (x += p[0], y += p[1], [x * tf.scale[0] + tf.translate[0], y * tf.scale[1] + tf.translate[1]]) : p);
  });
  const ring = ids => { const out = []; for (const i of ids) { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; for (let k = out.length ? 1 : 0; k < a.length; k++) out.push(a[k]); } return out; };
  const out = [];
  for (const g of topo.objects[name].geometries) {
    if (g.type === 'Polygon') out.push({ geometry: { type: 'Polygon', coordinates: g.arcs.map(ring) } });
    else if (g.type === 'MultiPolygon') out.push({ geometry: { type: 'MultiPolygon', coordinates: g.arcs.map(p => p.map(ring)) } });
  }
  return out;
}

// ---------- data ----------
let places = null, geo = { land: null, sea: null };
const ready = (async () => {
  const [world, net, P] = await Promise.all(['data/world.json', 'data/sea.json', 'data/places.json'].map(u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); })));
  geo.land = KCore.landFromFeatures(topoFeatures(world, 'countries'));
  geo.sea = KSea.build(net);
  places = P.map(r => ({ type: r[0], name: r[1], a2: r[2], lon: r[3], lat: r[4], code: r[5], sub: r[6], w: r[7] }));
  for (const e of EXTRA_PORTS) places.push({ type: 'p', name: e[0], a2: e[1], lon: e[2], lat: e[3], code: e[4], sub: '', w: 2 });
  const cn = new Map();
  for (const p of places) {
    const shown = p.type === 'a' ? tr(p.sub || p.name) : tr(p.name); p.show = shown;
    if (!cn.has(p.a2)) cn.set(p.a2, norm(countryName(p.a2)));
    p.key = ' ' + norm(shown) + ' ' + norm(p.name) + ' ' + norm(p.sub) + ' ' + cn.get(p.a2) + ' ';
    p.ck = (p.code || '').toLowerCase();
  }
  postMessage({ type: 'ready' });
})().catch(e => { postMessage({ type: 'error', message: String(e && e.message || e) }); throw e; });

function search(qRaw, mode, hasStops) {
  const q = norm(qRaw.trim()); if (q.length < 2) return [];
  const out = [];
  for (const p of places) {
    let s = 0;
    if (p.ck && p.ck === q) s = 1000;
    else if (p.key.startsWith(' ' + q)) s = 520;
    else if (p.key.includes(' ' + q)) s = 320;
    else if (q.length >= 3 && p.key.includes(q)) s = 120;
    else continue;
    s += p.w * 12;
    if (hasStops && mode === 'ship') s += p.type === 'p' ? 160 : p.type === 'c' ? 40 : 0;
    if (hasStops && mode === 'plane') s += p.type === 'a' ? 160 : p.type === 'c' ? 40 : 0;
    if (!hasStops) s += p.type === 'p' ? 60 : 0;
    out.push([s, p]);
  }
  out.sort((a, b) => b[0] - a[0]);
  const seen = new Set(), res = [];
  for (const [, p] of out) {
    const k = p.type + p.show + p.a2 + (p.code || ''); if (seen.has(k)) continue; seen.add(k);
    res.push({ type: p.type, name: p.name, show: p.show, a2: p.a2, lon: p.lon, lat: p.lat, code: p.code || '', country: countryName(p.a2) });
    if (res.length >= 8) break;
  }
  return res;
}

onmessage = async e => {
  const m = e.data;
  try {
    await ready;
    if (m.type === 'search') postMessage({ type: 'search', seq: m.seq, results: search(m.q, m.mode, m.hasStops) });
    else if (m.type === 'leg') {
      const L = KCore.buildLeg(geo, m.a, m.b, m.mode);
      postMessage({ type: 'leg', key: m.key, mode: m.mode, path: L.path, nm: L.nm });
    }
  } catch (err) {
    if (m.type === 'leg') postMessage({ type: 'leg', key: m.key, failed: true });
  }
};
