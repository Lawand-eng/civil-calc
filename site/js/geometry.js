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
/* opt (all optional): ops   = per floor {runKey: [openings]} set by hand on the plan
                       lot   = {w, d, front, left} the land in metres; none = a yard of 3.5 m around and 5.5 m in front
                       roof  = the stair goes on to the roof (stair house); garage = a covered parking place */
function buildingOf(fplans, maxSpanM = 5, opt = {}){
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
  const lot = lotOf(all.bbox, opt.lot);
  let door = null, stair = null;
  // try the possible places for the stair until one leaves every door free
  const layOut = st => { door = null; return floors.reduce((s, F, i) => { autoOpenings(F, i, {colPts, lot, stair: st, door}); if (i === 0) door = F.doorX; return s + F.blocked; }, st && st.tight ? .5 : 0); };
  let least = Infinity;
  for (const st of stairSpots(floors, opt.roof)){ const bad = layOut(st); if (bad < least){ least = bad; stair = st; } if (!bad) break; }
  layOut(stair);
  floors.forEach((F, i) => {
    const own = opt.ops && opt.ops[i]; if (own) F.runs.forEach(r => { const k = own[runKey(r)]; if (k) r.open = k.map(o => ({...o})); }); });
  const park = opt.garage ? parkOf(floors[0], lot, door) : null;
  return {floors, N, colPts, trib, lot, stair, roofStair: !!(opt.roof && stair), park, tieBeams: tie.beams, tieLen: tie.len,
          union: {cells: toArr(union), bbox: all.bbox, A: union.size * U * U, Pext: unionEdge.reduce((s, r) => s + r.len, 0)}};
}

/* ---------- land and parking (metres, in plan coordinates) ---------- */
const GATE_W = 3.2;
function lotOf(bb, lot){
  const x0 = bb.minX * U, x1 = bb.maxX * U, z0 = bb.minY * U, z1 = bb.maxY * U;
  const auto = {x0: x0 - 3.5, x1: x1 + 3.5, z0: z0 - 3.5, z1: z1 + 5.5, given: false, fits: true};
  if (lot){ const a = {x0: x0 - lot.left, z1: z1 + lot.front, given: true}; a.x1 = a.x0 + lot.w; a.z0 = a.z1 - lot.d; a.fits = a.x1 >= x1 - 1e-6 && a.z0 <= z0 + 1e-6 && lot.left >= 0 && lot.front >= 0; Object.assign(auto, a.fits ? a : {fits: false}); }
  // free space on each side; under 0.3 m the house stands against the neighbour
  auto.gap = {l: x0 - auto.x0, r: auto.x1 - x1, b: z0 - auto.z0, f: auto.z1 - z1};
  return auto;
}
// length of the yard wall: around the land, less the gate and the sides where the house itself is the boundary
function yardWallLen(lot, bb){
  const W = (bb.maxX - bb.minX) * U, D = (bb.maxY - bb.minY) * U, g = lot.gap;
  return Math.max(0, 2 * (lot.x1 - lot.x0 + lot.z1 - lot.z0) - GATE_W - (g.l < .3 ? D : 0) - (g.r < .3 ? D : 0) - (g.b < .3 ? W : 0) - (g.f < .3 ? W : 0));
}
// a 3.3 × 5.2 m covered place behind the gate, on the side away from the main door
function parkOf(F, lot, doorX){
  const mid = (lot.x0 + lot.x1) / 2, sides = doorX !== null && doorX < mid ? ['r', 'l'] : ['l', 'r'];
  for (const s of sides){
    const p = s === 'l' ? {x0: lot.x0 + .15, x1: lot.x0 + 3.45} : {x0: lot.x1 - 3.45, x1: lot.x1 - .15}; p.z1 = lot.z1 - .15; p.z0 = p.z1 - 5.2;
    if (p.z0 < lot.z0 || p.x0 < lot.x0 || p.x1 > lot.x1) continue;
    if (!F.cells.some(([x, y]) => x * U < p.x1 && (x + 1) * U > p.x0 && y * U < p.z1 && (y + 1) * U > p.z0)) return p;
  }
  return null;
}

/* ---------- windows & doors ----------
   Every wall run gets r.open = [{s0, s1, y0, y1, type, side}], s in metres along the run. Types: win, door (outside, ground floor),
   bdoor (balcony), gap (inner door; side = the side it opens to), pass (open passage between two pieces of one room).
   Used by the quantities, the 3D view, the plan editor and the drawings. */
const runKey = r => [r.o, r.fixed, r.a, r.b, r.ext ? r.out : 0].join('|');
const PASS_COST = {corr: 0, stair: 0, living: 1, '': 3, guest: 8, kitchen: 10, office: 14, kids: 16, bed: 16, store: 20, bath: 100, wc: 100, garage: 100};
const FRONT_COST = {corr: 0, living: 1, stair: 2, '': 3, guest: 5, kitchen: 6, office: 8, store: 9, kids: 9, bed: 9, garage: 9, bath: 30, wc: 30};
function autoOpenings(F, f, {colPts, lot, stair, door}){
  const rs = F.rooms, use = rs.map(r => roomUse(r.name)), st = stair && {x0: stair.x0 * U, x1: stair.x1 * U, y0: stair.y0 * U, y1: stair.y1 * U};
  if (st && stair.named) st[(stair.alongZ ? 'y' : 'x') + stair.entry] += stair.entry ? -.9 : .9;        // the landing you step on from stays free for the door
  const hitsStair = (x0, y0, x1, y1) => !!st && x0 < st.x1 - .01 && x1 > st.x0 + .01 && y0 < st.y1 - .01 && y1 > st.y0 + .01;
  const bathDone = new Set(); F.doorX = null; F.blocked = 0;
  /* outside walls: one group of windows between two columns or inner walls */
  F.runs.filter(r => r.ext).forEach(r => {
    r.open = [];
    const edge = r.o === 'h' ? (r.out > 0 ? lot.z1 - r.fixed * U : r.fixed * U - lot.z0) : (r.out > 0 ? lot.x1 - r.fixed * U : r.fixed * U - lot.x0);
    r.blind = edge < 1;                                      // no openings towards a neighbour closer than 1 m
    const inside = r.out > 0 ? r.fixed - 1 : r.fixed, at = u => rs.findIndex(q => r.o === 'h' ? u >= q.x && u < q.x + q.w && inside >= q.y && inside < q.y + q.h : u >= q.y && u < q.y + q.h && inside >= q.x && inside < q.x + q.w);
    const stops = new Set([r.a, r.b]);
    colPts.forEach(([px, py]) => { const [on, p] = r.o === 'h' ? [py, px] : [px, py]; if (on === r.fixed && p > r.a && p < r.b) stops.add(p); });
    for (let u = r.a + 1; u < r.b; u++) if (at(u) !== at(u - 1)) stops.add(u);
    const s = [...stops].sort((a, b) => a - b), front = r === F.front; r.bays = [];
    for (let i = 0; i < s.length - 1; i++){
      const a = (s[i] - r.a) * U, len = (s[i + 1] - s[i]) * U, ri = at(s[i]), k = ri < 0 ? '' : use[ri], wet = k === 'bath' || k === 'wc';
      if (r.blind || len < (wet ? 1 : 1.5) || (wet && bathDone.has(ri))) continue;
      if (wet){ bathDone.add(ri); const c = a + len / 2; r.open.push({s0: c - .3, s1: c + .3, y0: 1.5, y1: 2.1, type: 'win'}); continue; }      // small and high
      const n = Math.max(1, Math.floor(len / 3.2)), ww = front ? Math.min(2.2, len / n * .62) : Math.min(1.5, len / n * .5), list = [];
      for (let q = 0; q < n; q++){ const c = a + (q + .5) * len / n; list.push({s0: c - ww / 2, s1: c + ww / 2, y0: front ? .5 : .9, y1: front ? 2.3 : 2.2, type: 'win'}); }
      if (front) r.bays.push({k, list}); r.open.push(...list);
    }
  });
  /* main door: from the street into a corridor or hall; upper floors: a balcony door above it */
  const fr = F.front; let root = 0;
  if (fr && fr.bays.length){
    const mid = fr.len / 2, all = fr.bays.flatMap(b => b.list.map(o => { const c = (o.s0 + o.s1) / 2, x = fr.a * U + c, y = fr.fixed * U;
      const blocked = hitsStair(x - .55, y - .95, x + .55, y) ? 50 : 0;
      return {o, c, x, cost: blocked + (f === 0 || door === null ? FRONT_COST[b.k] + Math.abs(c - mid) / 100 : (b.k === 'store' ? 3 : 0) + Math.abs(x - door))}; }));
    const best = all.sort((p, q) => p.cost - q.cost)[0], o = best.o; if (best.cost >= 50) F.blocked++;
    Object.assign(o, f === 0 ? {s0: best.c - .55, s1: best.c + .55, y0: 0, y1: 2.3, type: 'door'} : {s0: best.c - .7, s1: best.c + .7, y0: 0, y1: 2.3, type: 'bdoor'});
    F.doorX = best.x; const ux = Math.floor(best.x / U); root = Math.max(0, rs.findIndex(q => ux >= q.x && ux < q.x + q.w && fr.fixed - 1 >= q.y && fr.fixed - 1 < q.y + q.h));
  }
  if (f > 0 && stair){ const i = rs.findIndex(q => stair.x0 >= q.x && stair.x0 < q.x + q.w && stair.y0 >= q.y && stair.y0 < q.y + q.h); if (i >= 0) root = i; }
  /* inner doors: starting from the entrance (or the stair), each room gets one door, from the best room to walk through */
  F.runs.filter(r => !r.ext).forEach(r => { r.open = []; });
  const edges = [];
  rs.forEach((a, i) => rs.forEach((b, j) => {
    if (i === j) return;
    if (a.x + a.w === b.x){ const lo = Math.max(a.y, b.y), hi = Math.min(a.y + a.h, b.y + b.h); if (hi - lo >= 2) edges.push({i, j, o: 'v', fixed: b.x, lo, hi, dir: 1}, {i: j, j: i, o: 'v', fixed: b.x, lo, hi, dir: -1}); }
    if (a.y + a.h === b.y){ const lo = Math.max(a.x, b.x), hi = Math.min(a.x + a.w, b.x + b.w); if (hi - lo >= 2) edges.push({i, j, o: 'h', fixed: b.y, lo, hi, dir: 1}, {i: j, j: i, o: 'h', fixed: b.y, lo, hi, dir: -1}); }
  }));
  const seen = new Set(), put = e => {
    const r = F.runs.find(q => !q.ext && q.o === e.o && q.fixed === e.fixed && q.a <= e.lo && q.b >= e.hi); if (!r) return;
    const s = (e.lo - r.a) * U, len = (e.hi - e.lo) * U;
    if (e.same){ r.open.push({s0: s + .15, s1: s + len - .15, y0: 0, y1: 2.5, type: 'pass'}); return; }
    const w = Math.min(use[e.j] === 'bath' || use[e.j] === 'wc' || use[e.i] === 'bath' || use[e.i] === 'wc' ? .8 : .9, len - .2), cols = colPts.filter(([x, y]) => (e.o === 'h' ? y : x) === e.fixed).map(([x, y]) => ((e.o === 'h' ? x : y) - r.a) * U);
    const good = c => { const p = r.a * U + c, y = e.fixed * U; return cols.every(q => Math.abs(q - c) >= w / 2 + .2) && !(e.o === 'h' ? hitsStair(p - w / 2, y - .9, p + w / 2, y + .9) : hitsStair(y - .9, p - w / 2, y + .9, p + w / 2)); };
    const lo = s + w / 2 + .25, hi = s + len - w / 2 - .25; let c = s + len / 2, found = false;
    for (let q = 0; lo + q <= hi + 1e-6; q += .1){ if (good(lo + q)){ c = lo + q; found = true; break; } if (good(hi - q)){ c = hi - q; found = true; break; } }
    if (!found && !good(c)) F.blocked++;
    r.open.push({s0: c - w / 2, s1: c + w / 2, y0: 0, y1: 2.1, type: 'gap', side: e.dir});
  };
  edges.forEach(e => { e.same = !!rs[e.i].name && rs[e.i].name === rs[e.j].name; e.cost = e.same ? -1 : PASS_COST[use[e.i]] - (use[e.j] === 'corr' ? .5 : 0) - (e.hi - e.lo) / 1000; });
  for (let start = root; start >= 0; start = rs.findIndex((r, i) => !seen.has(i) && edges.some(e => e.i === i))){
    seen.add(start);
    for (;;){
      const e = edges.filter(q => seen.has(q.i) && !seen.has(q.j)).sort((p, q) => p.cost - q.cost)[0]; if (!e) break;
      seen.add(e.j); put(e);
    }
  }
  F.runs.forEach(r => r.open.sort((p, q) => p.s0 - q.s0));
}
const openingsFor = r => r.open || [];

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
/* What a room is used for (finer than roomKind): decides where doors go and what furniture the 3D view shows. */
const USES = [['kitchen', r => roomKind(r) === 'kitchen'], ['wc', /تەوالێت|تەوالیت|سەرئاو|توالیت|تواليت|مرحاض|\bwc\b|toilet/i], ['bath', r => roomKind(r) === 'bath'],
  ['stair', /پەیژە|قادرمە|پلیکان|stair|درج|سلم/i], ['corr', /ڕاڕەو|ممر|corridor|hallway/i], ['store', /کۆگا|مخزن|storage|store/i], ['garage', /گەراج|كراج|garage/i],
  ['kids', /منداڵ|أطفال|اطفال|kid|child/i], ['bed', /نووستن|نوم|bed/i], ['guest', /میوان|ضيوف|guest/i], ['office', /ژووری کار|مكتب|office|study/i], ['living', /هۆڵ|دانیشتن|صالة|living|\bhall\b/i]];
const roomUse = name => { const s = (name || '').replace(/[\u064B-\u0652]/g, ''), u = USES.find(([, q]) => typeof q === 'function' ? q(s) : q.test(s)); return u ? u[0] : ''; };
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
/* possible places, best first: {x0, x1, y0, y1, alongZ, entry}; entry 0 = you step on at the low end (x0 / y0), 1 = at the high end */
const stairSpotOf = (Fs, roof) => stairSpots(Fs, roof)[0] || null;
function stairSpots(Fs, roof){
  const N = Fs.length, out = []; if (N < 2 && !roof) return out;
  const fits = s => { for (let f = 0; f < N; f++) for (let x = s.x0; x < s.x1; x++) for (let y = s.y0; y < s.y1; y++) if (!Fs[f].cellSet.has(x + ',' + y)) return false; return true; };
  // of the two ends of a stair room, step on where the better neighbour room is
  const nb = (x, y) => { const q = Fs[0].rooms.find(q => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h); return q ? stairRank(q) : 9; };
  for (const r of Fs[0].rooms.filter(r => STAIR_NAME.test(r.name || ''))){
    if (Math.min(r.w, r.h) < 4 || Math.max(r.w, r.h) < 5) continue;          // at least 2 × 2.5 m
    const s = {x0: r.x, x1: r.x + r.w, y0: r.y, y1: r.y + r.h, alongZ: r.h >= r.w, named: true}, cx = r.x + (r.w >> 1), cy = r.y + (r.h >> 1);
    s.entry = s.alongZ ? +(nb(cx, r.y + r.h) < nb(cx, r.y - 1)) : +(nb(r.x + r.w, cy) < nb(r.x - 1, cy));
    if (fits(s)) return [s];
  }
  // otherwise 3.5 m long and 2 or 2.5 m wide, in a corner of the room, stepping on from the room's free end
  const cands = Fs[0].rooms.filter(r => Math.min(r.w, r.h) >= 5 && Math.max(r.w, r.h) >= 6).sort((a, b) => stairRank(a) - stairRank(b) || a.w * a.h - b.w * b.h);
  for (const r of cands){
    const alongZ = r.h >= r.w, wid = Math.min(r.w, r.h) < 7 ? 4 : 5, big = Math.min(r.w, r.h) >= 7;
    for (const az of big ? [alongZ, !alongZ] : [alongZ]){
      const room = az ? r.h : r.w, len = Math.min(7, room), tight = room - len < 2;       // tight: no free floor in front of the first step
      for (const far of [0, 1]) for (const side of [1, 0]){                             // against either end, on either side
        const s = az ? {x0: side ? r.x + r.w - wid : r.x, y0: far ? r.y + r.h - len : r.y} : {x0: far ? r.x : r.x + r.w - len, y0: side ? r.y : r.y + r.h - wid};
        Object.assign(s, {x1: s.x0 + (az ? wid : len), y1: s.y0 + (az ? len : wid), alongZ: az, entry: az ? 1 - far : far, tight});
        if (fits(s)) out.push(s);
      }
    }
  }
  return out;
}
