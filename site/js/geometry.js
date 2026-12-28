/* Geometry: rooms -> walls, slabs, structural grid. Pure functions, no page access,
   so the same code runs in the site and in tests/index.html. Units: 1 = 0.5 m. */
const U = 0.5;

/* ready-made houses (units of 0.5 m) */
// room names are translation keys; they become text (in the current language) when a template is loaded
const TEMPLATES = {
  100: [ {x:0,y:0,w:10,h:10,name:'r_hall'}, {x:10,y:0,w:10,h:6,name:'r_kitchen'}, {x:10,y:6,w:5,h:4,name:'r_bath'}, {x:15,y:6,w:5,h:4,name:'r_wc'},
         {x:0,y:10,w:8,h:10,name:'r_bed'}, {x:8,y:10,w:4,h:10,name:'r_corr'}, {x:12,y:10,w:8,h:10,name:'r_kids'} ],
  150: [ {x:0,y:0,w:10,h:10,name:'r_hall'}, {x:10,y:0,w:8,h:8,name:'r_bed'}, {x:18,y:0,w:12,h:8,name:'r_guest'}, {x:10,y:8,w:8,h:12,name:'r_kitchen'},
         {x:0,y:10,w:10,h:10,name:'r_kids'}, {x:18,y:8,w:6,h:6,name:'r_bath'}, {x:24,y:8,w:6,h:6,name:'r_wc'}, {x:18,y:14,w:12,h:6,name:'r_corr'} ],
  200: [ {x:0,y:0,w:12,h:10,name:'r_guest'}, {x:12,y:0,w:12,h:10,name:'r_hall'}, {x:24,y:0,w:8,h:10,name:'r_kitchen'}, {x:32,y:0,w:4,h:6,name:'r_bath'},
         {x:36,y:0,w:4,h:6,name:'r_wc'}, {x:32,y:6,w:8,h:4,name:'r_store'}, {x:0,y:10,w:10,h:10,name:'r_bed'}, {x:10,y:10,w:4,h:10,name:'r_corr'},
         {x:14,y:10,w:10,h:10,name:'r_kids'}, {x:24,y:10,w:8,h:10,name:'r_kids2'}, {x:32,y:10,w:8,h:10,name:'r_bath2'} ],
  250: [ {x:0,y:0,w:14,h:12,name:'r_guest'}, {x:14,y:0,w:14,h:12,name:'r_hall'}, {x:28,y:0,w:12,h:12,name:'r_kitchen'},
         {x:0,y:12,w:10,h:13,name:'r_bed'}, {x:10,y:12,w:4,h:13,name:'r_corr'}, {x:14,y:12,w:10,h:13,name:'r_kids'},
         {x:24,y:12,w:6,h:6,name:'r_bath'}, {x:30,y:12,w:4,h:6,name:'r_wc'}, {x:34,y:12,w:6,h:6,name:'r_store'}, {x:24,y:18,w:16,h:7,name:'r_office'} ],
};

/* ---------------- geometry (shared by numbers and 3D) ---------------- */
// quick mode: a length × width box split into rooms of about 4.5 m
function quickRooms(Lm, Wm){
  const Lu = Math.max(6, Math.round(Lm / U)), Wu = Math.max(6, Math.round(Wm / U));
  const nx = Math.max(1, Math.round(Lu*U/4.5)), ny = Math.max(1, Math.round(Wu*U/4.5));
  const xs = [], ys = [];
  for (let i = 0; i <= nx; i++) xs.push(Math.round(Lu*i/nx));
  for (let j = 0; j <= ny; j++) ys.push(Math.round(Wu*j/ny));
  const out = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) out.push({x:xs[i], y:ys[j], w:xs[i+1]-xs[i], h:ys[j+1]-ys[j], name:''});
  return out;
}
const key = (x, y) => x + ',' + y;
const toArr = set => [...set].map(c => c.split(',').map(Number));
function mergeRuns(list, mk){
  const out = []; if (!list.length) return out;
  list.sort((p, q) => p - q); let s = list[0];
  for (let i = 1; i <= list.length; i++) if (i === list.length || list[i] !== list[i-1] + 1){ out.push(mk(s, list[i-1] + 1)); s = list[i]; }
  return out;
}
// outline of a set of cells; keep(x, y) filters by the inside cell
function boundaryRuns(set, keep = () => true){
  const has = (x, y) => set.has(key(x, y)), groups = new Map();
  const push = (k, pos) => { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(pos); };
  set.forEach(c => {
    const [x, y] = c.split(',').map(Number); if (!keep(x, y)) return;
    if (!has(x, y - 1)) push(`h|${y}|-1`, x);
    if (!has(x, y + 1)) push(`h|${y + 1}|1`, x);
    if (!has(x - 1, y)) push(`v|${x}|-1`, y);
    if (!has(x + 1, y)) push(`v|${x + 1}|1`, y);
  });
  const runs = [];
  groups.forEach((list, k) => { const [o, fixed, out] = k.split('|');
    mergeRuns(list, (a, b) => ({o, fixed: +fixed, a, b, out: +out, ext: true, len: (b - a) * U})).forEach(r => runs.push(r)); });
  return runs;
}
// walls of one floor: cells, wall runs (external / internal), totals
function wallsOf(rs){
  const cells = new Set(), segs = new Map();
  const has = (x, y) => cells.has(key(x, y));
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  rs.forEach(r => {
    minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h);
    for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) cells.add(key(x, y));
  });
  rs.forEach(r => {
    for (let x = r.x; x < r.x + r.w; x++){ segs.set(`h${x},${r.y}`, ['h', x, r.y]); segs.set(`h${x},${r.y + r.h}`, ['h', x, r.y + r.h]); }
    for (let y = r.y; y < r.y + r.h; y++){ segs.set(`v${r.x},${y}`, ['v', r.x, y]); segs.set(`v${r.x + r.w},${y}`, ['v', r.x + r.w, y]); }
  });
  const groups = new Map();
  segs.forEach(([t, x, y]) => {
    const a = t === 'h' ? has(x, y - 1) : has(x - 1, y), b = has(x, y);
    const ext = !(a && b), out = ext ? (b ? -1 : 1) : 0;
    const k = `${t}|${t === 'h' ? y : x}|${ext}|${out}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t === 'h' ? x : y);
  });
  const runs = []; let ext = 0, int = 0;
  groups.forEach((list, k) => {
    const [o, fixed, e, out] = k.split('|');
    mergeRuns(list, (a, b) => ({o, fixed: +fixed, a, b, ext: e === 'true', out: +out, len: (b - a) * U})).forEach(run => {
      runs.push(run); run.ext ? ext += run.len : int += run.len;
    });
  });
  return {A: cells.size * U * U, Pext: ext, Pint: int, cellSet: cells, cells: toArr(cells), runs, rooms: rs, bbox: {minX, minY, maxX, maxY}};
}

/* whole building: every floor's walls + one structural grid shared by all floors.
   Every external wall line carries a beam. Where two lines are further apart than the
   allowed span, the furthest internal wall line (≥2.5 m of wall) that keeps the span is
   added — fewer columns, like an engineer would do; with no wall there, a plain grid line. */
function buildingOf(fplans, maxSpanM = 5){
  const floors = fplans.map(wallsOf), N = floors.length;
  const all = wallsOf(fplans.flat());
  const union = all.cellSet, {minX, minY, maxX, maxY} = all.bbox;
  const spanU = Math.max(6, Math.round(maxSpanM / U));
  const gridLines = (axis, lo, hi) => {
    const w = new Map(), base = new Set([lo, hi]);
    all.runs.filter(r => r.o === axis).forEach(r => { w.set(r.fixed, (w.get(r.fixed) || 0) + r.len); if (r.ext) base.add(r.fixed); });
    const lines = [...base].sort((a, b) => a - b), out = [lines[0]];
    for (let i = 1; i < lines.length; i++){
      let cur = out[out.length - 1];
      while (lines[i] - cur > spanU){
        const win = [...w.keys()].filter(c => c >= cur + 4 && c <= cur + spanU && c < lines[i]);
        const good = win.filter(c => w.get(c) >= 2.5);
        const nxt = good.length ? Math.max(...good) : win.length ? Math.max(...win)
                  : Math.min(cur + spanU, cur + Math.ceil((lines[i] - cur) / Math.ceil((lines[i] - cur) / spanU)));
        out.push(nxt); cur = nxt;
      }
      out.push(lines[i]);
    }
    return [...new Set(out)];
  };
  const GX = gridLines('v', minX, maxX), GY = gridLines('h', minY, maxY);
  const nearSet = (set, x, y) => set.has(key(x - 1, y - 1)) || set.has(key(x, y - 1)) || set.has(key(x - 1, y)) || set.has(key(x, y));
  const colPts = [];
  GX.forEach(x => GY.forEach(y => { if (nearSet(union, x, y)) colPts.push([x, y]); }));
  const beamsFor = set => {
    const out = []; let len = 0;
    GX.forEach(x => { const l = []; for (let y = minY; y < maxY; y++) if (set.has(key(x - 1, y)) || set.has(key(x, y))) l.push(y);
      mergeRuns(l, (a, b) => ({o: 'v', fixed: x, a, b, len: (b - a) * U})).forEach(b => { out.push(b); len += b.len; }); });
    GY.forEach(y => { const l = []; for (let x = minX; x < maxX; x++) if (set.has(key(x, y - 1)) || set.has(key(x, y))) l.push(x);
      mergeRuns(l, (a, b) => ({o: 'h', fixed: y, a, b, len: (b - a) * U})).forEach(b => { out.push(b); len += b.len; }); });
    return {beams: out, len};
  };

  // per floor: the slab above it covers this floor and the one above (if that one is larger)
  floors.forEach((F, i) => {
    const above = floors[i + 1];
    const slab = new Set(F.cellSet); if (above) above.cellSet.forEach(c => slab.add(c));
    const stack = new Set(); for (let j = i; j < N; j++) floors[j].cellSet.forEach(c => stack.add(c));
    const bm = beamsFor(slab);
    F.slabSet = slab; F.slabCells = toArr(slab);
    F.roofCells = toArr(new Set([...slab].filter(c => !above || !above.cellSet.has(c))));
    F.slabEdge = boundaryRuns(slab);
    F.parapet = boundaryRuns(slab, (x, y) => !above || !above.cellSet.has(key(x, y)));
    F.cols = colPts.filter(([x, y]) => nearSet(stack, x, y));
    F.beams = bm.beams; F.beamLen = bm.len;
    F.front = F.runs.filter(r => r.ext && r.o === 'h' && r.out === 1).sort((a, b) => b.len - a.len)[0];
  });

  // tributary load of each column: every cell goes to its nearest column, weighted by the slabs it carries
  const trib = colPts.map(() => 0);
  union.forEach(c => {
    const [x, y] = c.split(',').map(Number); let best = 0, bd = 1e9;
    colPts.forEach(([px, py], i) => { const d = (px - x - .5) ** 2 + (py - y - .5) ** 2; if (d < bd){ bd = d; best = i; } });
    trib[best] += U * U * floors.filter(F => F.slabSet.has(c)).length;
  });
  const tie = beamsFor(floors[0].cellSet);
  const unionEdge = boundaryRuns(union);
  return {floors, N, colPts, trib, tieBeams: tie.beams, tieLen: tie.len,
          union: {cells: toArr(union), bbox: all.bbox, A: union.size * U * U, Pext: unionEdge.reduce((s, r) => s + r.len, 0)}};
}

/* windows & doors along a wall run — shared by the quantities and the 3D view */
function openingsFor(r, floor, isFront, colPts){
  const list = [];
  if (r.ext){
    const stops = new Set([0, r.len]);       // windows go between columns, never on top of them
    colPts.forEach(([px, py]) => {
      if (r.o === 'h' && py === r.fixed && px > r.a && px < r.b) stops.add((px - r.a) * U);
      if (r.o === 'v' && px === r.fixed && py > r.a && py < r.b) stops.add((py - r.a) * U);
    });
    const s = [...stops].sort((a, b) => a - b);
    for (let i = 0; i < s.length - 1; i++){
      const a = s[i], len = s[i+1] - a; if (len < 1.6) continue;
      const n = Math.max(1, Math.floor(len / 3.2)), ww = isFront ? Math.min(2.2, len / n * .62) : Math.min(1.5, len / n * .5), y0 = isFront ? .5 : .9, y1 = isFront ? 2.3 : 2.2;
      for (let k = 0; k < n; k++){ const c = a + (k + .5) * len / n; list.push({s0: c - ww/2, s1: c + ww/2, y0, y1, type: 'win'}); }
    }
    if (isFront && list.length){
      const k = Math.floor(list.length / 2), c = (list[k].s0 + list[k].s1) / 2;
      list[k] = floor === 0 ? {s0: c - .55, s1: c + .55, y0: 0, y1: 2.3, type: 'door'}
                            : {s0: c - .7,  s1: c + .7,  y0: 0, y1: 2.3, type: 'bdoor'};
    }
  } else if (r.len >= 1.8){ const c = r.len / 2; list.push({s0: c - .45, s1: c + .45, y0: 0, y1: 2.1, type: 'gap'}); }
  return list;
}

/* The entrance bay: a 3.2 m wide stone-clad strip around the main door, carried up every floor whose
   front wall stands on the same line. Drawn by the 3D view and counted by estimate.js. */
function entranceBay(Fs, colPts){
  const r0 = Fs[0].front; if (!r0) return [];
  const door = openingsFor(r0, 0, true, colPts).find(o => o.type === 'door'); if (!door) return [];
  const c = r0.a * U + (door.s0 + door.s1) / 2, out = [];
  for (let f = 0; f < Fs.length; f++){
    const r = Fs[f].front; if (!r || r.fixed !== r0.fixed) break;
    const s0 = Math.max(0, c - 1.6 - r.a * U), s1 = Math.min(r.len, c + 1.6 - r.a * U); if (s1 - s0 < 1.5) break;
    // a window that the edge would cut through moves the edge to the window's side
    const ops = openingsFor(r, f, true, colPts); let a = s0, b = s1;
    ops.forEach(o => { if (o.s0 < a && o.s1 > a) a = o.s1 + .05; if (o.s0 < b && o.s1 > b) b = o.s0 - .05; });
    if (b - a < 1.2) break;
    out.push({f, r, s0: a, s1: b, holes: ops.filter(o => o.s0 >= a && o.s1 <= b)});
  }
  return out;
}

/* Stairs: a room named "پەیژە / stairs / درج" is used as the stair; otherwise the best
   ground-floor room (stairRank, then the smallest) that fits a 2.5 × 3 m U-stair. The stair must stay inside every floor. */
/* What a room is, from its name (any of the three languages); '' when the name says nothing. */
const ROOM_KINDS = [
  ['bath', /حەمام|حمام|تەوالێت|تەوالیت|ئاودەست|سەرئاو|توالیت|تواليت|مرحاض|دورة|\bbath|toilet|shower|\bwc\b/i],
  ['kitchen', /چێشتخانە|مەتبەخ|موتبەق|مطبخ|kitchen/i],
  ['other', /ڕاڕەو|کۆگا|پەیژە|قادرمە|گەراج|ممر|مخزن|درج|سلم|كراج|corridor|storage|stair|garage/i],     // no air conditioner here
];
const roomKind = name => { const s = (name || '').replace(/[\u064B-\u0652]/g, ''); const k = ROOM_KINDS.find(([, re]) => re.test(s)); return k ? k[0] : ''; };
/* rooms with their real area and perimeter: touching rectangles with the same name are one room */
function realRooms(rs){
  const groups = [];
  const touch = (a, b) => { const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return (ox >= 0 && oy > 0) || (oy >= 0 && ox > 0); };
  rs.forEach(r => {
    const hit = r.name ? groups.filter(g => g[0].name === r.name && g.some(q => touch(q, r))) : [];
    const g = [r].concat(...hit); hit.forEach(h => groups.splice(groups.indexOf(h), 1)); groups.push(g);
  });
  return groups.map(g => {
    const set = new Set(); g.forEach(r => { for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) set.add(key(x, y)); });
    return {name: g[0].name, kind: roomKind(g[0].name), A: set.size * U * U, P: boundaryRuns(set).reduce((s, q) => s + q.len, 0)};
  });
}

const STAIR_NAME = /پەیژە|قادرمە|پلیکان|stair|درج|سلم/i;
// where people put a stair: corridor or store first, then the hall, any other room, and a kitchen or bathroom only if nothing else fits
const stairRank = r => { const k = roomKind(r.name); return k === 'other' ? 0 : k === 'bath' ? 4 : k === 'kitchen' ? 3 : /هۆڵ|دانیشتن|صالة|living|\bhall\b/i.test(r.name || '') ? 1 : 2; };
function stairSpotOf(Fs){
  const N = Fs.length; if (N < 2) return null;
  const fits = s => { for (let f = 0; f < N; f++) for (let x = s.x0; x < s.x1; x++) for (let y = s.y0; y < s.y1; y++) if (!Fs[f].cellSet.has(x + ',' + y)) return false; return true; };
  for (const r of Fs[0].rooms.filter(r => STAIR_NAME.test(r.name || ''))){
    if (Math.min(r.w, r.h) < 4 || Math.max(r.w, r.h) < 5) continue;          // at least 2 × 2.5 m
    const s = {x0: r.x, x1: r.x + r.w, y0: r.y, y1: r.y + r.h, alongZ: r.h >= r.w, named: true};
    if (fits(s)) return s;
  }
  const cands = Fs[0].rooms.filter(r => Math.min(r.w, r.h) >= 5 && Math.max(r.w, r.h) >= 6).sort((a, b) => stairRank(a) - stairRank(b) || a.w * a.h - b.w * b.h);
  for (const r of cands){
    const alongZ = r.h >= 6 && r.w >= 5, sx = alongZ ? 5 : 6, sz = alongZ ? 6 : 5;
    const s = {x0: r.x + r.w - sx, x1: r.x + r.w, y0: r.y, y1: r.y + sz, alongZ};
    if (fits(s)) return s;
  }
  return null;
}