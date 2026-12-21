const $ = id => document.getElementById(id);
const v = id => parseFloat($(id).value) || 0;
const f = (x, d = 0) => Number(x).toLocaleString('en-US', {maximumFractionDigits: d, minimumFractionDigits: d});
const clone = o => JSON.parse(JSON.stringify(o));

let mode = 'quick';
let plans = [[]];     // plans[f] = rooms of floor f (units of 0.5 m: {x,y,w,h,name}); null = same as the floor below
let curF = 0;         // floor being edited
let rooms = plans[0];
let sel = -1;
const U = 0.5, PX = 20, GW = 30, GH = 20, M = 10; // px per metre, grid metres, margin px

/* ---------------- ready-made houses ---------------- */
const TEMPLATES = {
  100: [ {x:0,y:0,w:10,h:10,name:'هۆڵ'}, {x:10,y:0,w:10,h:6,name:'چێشتخانە'}, {x:10,y:6,w:5,h:4,name:'حەمام'}, {x:15,y:6,w:5,h:4,name:'تەوالێت'},
         {x:0,y:10,w:8,h:10,name:'ژووری نووستن'}, {x:8,y:10,w:4,h:10,name:'ڕاڕەو'}, {x:12,y:10,w:8,h:10,name:'ژووری منداڵ'} ],
  150: [ {x:0,y:0,w:10,h:10,name:'هۆڵ'}, {x:10,y:0,w:8,h:8,name:'ژووری نووستن'}, {x:18,y:0,w:12,h:8,name:'ژووری میوان'}, {x:10,y:8,w:8,h:12,name:'چێشتخانە'},
         {x:0,y:10,w:10,h:10,name:'ژووری منداڵ'}, {x:18,y:8,w:6,h:6,name:'حەمام'}, {x:24,y:8,w:6,h:6,name:'تەوالێت'}, {x:18,y:14,w:12,h:6,name:'ڕاڕەو'} ],
  200: [ {x:0,y:0,w:12,h:10,name:'ژووری میوان'}, {x:12,y:0,w:12,h:10,name:'هۆڵ'}, {x:24,y:0,w:8,h:10,name:'چێشتخانە'}, {x:32,y:0,w:4,h:6,name:'حەمام'},
         {x:36,y:0,w:4,h:6,name:'تەوالێت'}, {x:32,y:6,w:8,h:4,name:'کۆگا'}, {x:0,y:10,w:10,h:10,name:'ژووری نووستن'}, {x:10,y:10,w:4,h:10,name:'ڕاڕەو'},
         {x:14,y:10,w:10,h:10,name:'ژووری منداڵ'}, {x:24,y:10,w:8,h:10,name:'ژووری منداڵ ٢'}, {x:32,y:10,w:8,h:10,name:'حەمامی گەورە'} ],
  250: [ {x:0,y:0,w:14,h:12,name:'ژووری میوان'}, {x:14,y:0,w:14,h:12,name:'هۆڵ'}, {x:28,y:0,w:12,h:12,name:'چێشتخانە'},
         {x:0,y:12,w:10,h:13,name:'ژووری نووستن'}, {x:10,y:12,w:4,h:13,name:'ڕاڕەو'}, {x:14,y:12,w:10,h:13,name:'ژووری منداڵ'},
         {x:24,y:12,w:6,h:6,name:'حەمام'}, {x:30,y:12,w:4,h:6,name:'تەوالێت'}, {x:34,y:12,w:6,h:6,name:'کۆگا'}, {x:24,y:18,w:16,h:7,name:'ژووری کار'} ],
};
function loadTemplate(k){
  plans = [clone(TEMPLATES[k])]; mode = 'plan';
  useFloor(0); setMode('plan');
}
const loadSample = () => loadTemplate(150);

/* ---------------- floors ---------------- */
const floorsN = () => Math.max(1, Math.min(8, Math.round(v('floors')) || 1));
function resolvedPlans(){
  const out = [];
  for (let i = 0; i < floorsN(); i++) out.push(i === 0 ? (plans[0] || []) : (plans[i] || out[i - 1]));
  return out;
}
const linked = () => curF > 0 && !plans[curF];
function useFloor(i){
  curF = Math.max(0, Math.min(i, floorsN() - 1));
  if (!plans[0]) plans[0] = [];
  rooms = linked() ? resolvedPlans()[curF] : plans[curF];
  sel = -1; renderFloorTabs(); drawPlan(); renderRoomList();
}
// any edit on a floor that follows the one below gives it its own copy first
function editable(){
  if (linked()){ plans[curF] = clone(resolvedPlans()[curF]); rooms = plans[curF]; renderFloorTabs(); }
}
function renderFloorTabs(){
  const N = floorsN(), box = $('fTabs');
  box.innerHTML = Array.from({length: N}, (_, i) =>
    `<button type="button" data-f="${i}" class="${i === curF ? 'on' : ''}">نهۆمی ${i + 1}${i > 0 && !plans[i] ? ' <small>= خوارەوە</small>' : ''}</button>`).join('');
  $('sameWrap').hidden = curF === 0;
  $('sameBelow').checked = linked();
}
$('fTabs').onclick = e => { const b = e.target.closest('button'); if (b) useFloor(+b.dataset.f); };
$('sameBelow').onchange = e => {
  if (e.target.checked){
    if (!confirm('نەخشەی ئەم نهۆمە لادەبرێت و وەک نهۆمی خوارەوە دەبێت. بەردەوام بیت؟')){ e.target.checked = false; return; }
    plans[curF] = null;
  } else plans[curF] = clone(resolvedPlans()[curF]);
  useFloor(curF); calc();
};

/* ---------------- mode ---------------- */
function setMode(m){
  mode = m;
  $('tabQuick').classList.toggle('on', m === 'quick');
  $('tabPlan').classList.toggle('on', m === 'plan');
  $('quickBox').hidden = m !== 'quick';
  $('planBox').hidden = m !== 'plan';
  if (m === 'plan' && !(plans[0] || []).length){ plans = [clone(TEMPLATES[150])]; useFloor(0); }
  calc();
}

/* ---------------- 2D plan editor ---------------- */
const svg = $('plan');
const NS = 'http://www.w3.org/2000/svg';
const el = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
const u2p = u => M + u * U * PX;

let bgImg = null;   // uploaded plan picture: {src, ar}
function drawPlan(preview){
  svg.innerHTML = '';
  if (bgImg){
    const w = Math.max(1, v('imgW')) * PX;
    svg.append(el('image', {href: bgImg.src, x: M, y: M, width: w, height: w / bgImg.ar, opacity: v('imgOp') || .6, preserveAspectRatio: 'none'}));
  }
  for (let i = 0; i <= GW; i++) svg.append(el('line', {x1:u2p(i*2), y1:M, x2:u2p(i*2), y2:u2p(GH*2), stroke: i%5? '#182432':'#26384b'}));
  for (let j = 0; j <= GH; j++) svg.append(el('line', {x1:M, y1:u2p(j*2), x2:u2p(GW*2), y2:u2p(j*2), stroke: j%5? '#182432':'#26384b'}));
  // the floor below, as a dashed outline to trace over
  if (curF > 0) resolvedPlans()[curF - 1].forEach(r => svg.append(el('rect', {x:u2p(r.x), y:u2p(r.y), width:r.w*U*PX, height:r.h*U*PX, fill:'none', stroke:'#5b6b80', 'stroke-width':1.5, 'stroke-dasharray':'6 5'})));
  const faded = linked();
  rooms.forEach((r, i) => {
    const g = el('g', {style:'cursor:pointer', opacity: faded ? .55 : 1});
    g.append(el('rect', {x:u2p(r.x), y:u2p(r.y), width:r.w*U*PX, height:r.h*U*PX, fill: i===sel? 'rgba(242,140,40,.35)':'rgba(63,167,214,.18)', stroke:'#cfe3f2', 'stroke-width':3}));
    const cx = u2p(r.x + r.w/2), cy = u2p(r.y + r.h/2);
    const t1 = el('text', {x:cx, y:cy-2, 'text-anchor':'middle', 'font-size':12, 'font-weight':600, fill:'#e8edf3'}); t1.textContent = r.name;
    const t2 = el('text', {x:cx, y:cy+13, 'text-anchor':'middle', 'font-size':10, fill:'#8b9aad'}); t2.textContent = `${r.w*U} × ${r.h*U}`;
    g.append(t1, t2);
    g.addEventListener('pointerdown', e => {      // select + start moving the room
      e.stopPropagation(); editable(); sel = i;
      const rr = rooms[i], u = toUnit(e); move = {i, ux: u.x, uy: u.y, x0: rr.x, y0: rr.y, moved: false};
      svg.setPointerCapture(e.pointerId); drawPlan(); renderRoomList();
    });
    svg.append(g);
  });
  if (preview){
    const p = norm(preview);
    svg.append(el('rect', {x:u2p(p.x), y:u2p(p.y), width:p.w*U*PX, height:p.h*U*PX, fill:'rgba(242,140,40,.25)', stroke:'#f28c28', 'stroke-width':2, 'stroke-dasharray':'5 4'}));
    const t = el('text', {x:u2p(p.x+p.w/2), y:u2p(p.y+p.h/2)+4, 'text-anchor':'middle', 'font-size':13, 'font-weight':700, fill:'#ffc58f'});
    t.textContent = `${p.w*U} × ${p.h*U} م`; svg.append(t);
  }
}
function norm(d){ return {x:Math.min(d.x0,d.x1), y:Math.min(d.y0,d.y1), w:Math.abs(d.x1-d.x0), h:Math.abs(d.y1-d.y0)}; }
function toUnit(e){
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  const clamp = (n, mx) => Math.max(0, Math.min(mx, n));
  return {x: clamp(Math.round((p.x - M)/(U*PX)), GW*2), y: clamp(Math.round((p.y - M)/(U*PX)), GH*2)};
}
let drag = null, move = null;
svg.addEventListener('pointerdown', e => { const u = toUnit(e); drag = {x0:u.x, y0:u.y, x1:u.x, y1:u.y}; sel = -1; svg.setPointerCapture(e.pointerId); drawPlan(drag); });
svg.addEventListener('pointermove', e => {
  if (move){
    const r = rooms[move.i], u = toUnit(e);
    const nx = Math.max(0, Math.min(GW*2 - r.w, move.x0 + u.x - move.ux)), ny = Math.max(0, Math.min(GH*2 - r.h, move.y0 + u.y - move.uy));
    if (nx !== r.x || ny !== r.y){ r.x = nx; r.y = ny; move.moved = true; drawPlan(); }
    return;
  }
  if (!drag) return; const u = toUnit(e); drag.x1 = u.x; drag.y1 = u.y; drawPlan(drag);
});
svg.addEventListener('pointerup', () => {
  if (move){ const m = move; move = null; renderFloorTabs(); if (m.moved) calc(); return; }
  if (!drag) return;
  const p = norm(drag); drag = null;
  if (p.w >= 2 && p.h >= 2){ editable(); rooms.push({...p, name: 'ژووری ' + (rooms.length + 1)}); sel = rooms.length - 1; }
  drawPlan(); renderRoomList(); calc();
});

function addRoomNum(){
  editable();
  const w = Math.max(2, Math.round(v('addW')/U)), h = Math.max(2, Math.round(v('addH')/U));
  let maxX = 0; rooms.forEach(r => maxX = Math.max(maxX, r.x + r.w));
  let x = maxX, y = 0;
  if (x + w > GW*2){ x = 0; rooms.forEach(r => y = Math.max(y, r.y + r.h)); }
  rooms.push({x, y, w, h, name: 'ژووری ' + (rooms.length + 1)});
  sel = rooms.length - 1; drawPlan(); renderRoomList(); calc();
}
function clearFloor(){
  if (!confirm(`هەموو ژوورەکانی نهۆمی ${curF + 1} بسڕدرێنەوە؟`)) return;
  plans[curF] = []; rooms = plans[curF]; sel = -1; renderFloorTabs(); drawPlan(); renderRoomList(); calc();
}
function renderRoomList(){
  const ul = $('roomList'); ul.innerHTML = '';
  rooms.forEach((r, i) => {
    const li = document.createElement('li'); if (i === sel) li.className = 'sel';
    const inp = document.createElement('input'); inp.value = r.name;
    inp.oninput = () => { editable(); rooms[i].name = inp.value; drawPlan(); calc(); };
    inp.onfocus = () => { sel = i; drawPlan(); };
    const sz = (key) => {        // editable width × length in metres
      const n = document.createElement('input'); n.type = 'number'; n.step = '0.5'; n.min = '1'; n.className = 'sz'; n.value = r[key] * U;
      n.onchange = () => { editable(); rooms[i][key] = Math.max(2, Math.round((parseFloat(n.value) || 1) / U)); drawPlan(); renderRoomList(); calc(); };
      return n;
    };
    const sp = document.createElement('span'); sp.className = 'dims';
    sp.append(sz('w'), '×', sz('h'), ` = ${f(r.w*r.h*U*U,1)} م²`);
    const del = document.createElement('button'); del.textContent = '✕'; del.title = 'سڕینەوە';
    del.onclick = () => { editable(); rooms.splice(i, 1); sel = -1; drawPlan(); renderRoomList(); calc(); };
    li.append(inp, sp, del); ul.append(li);
  });
}

/* ---------------- geometry (shared by numbers and 3D) ---------------- */
function quickRooms(){
  const Lu = Math.max(6, Math.round(v('L')/U)), Wu = Math.max(6, Math.round(v('W')/U));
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
      const n = Math.max(1, Math.floor(len / 3.2)), ww = Math.min(1.5, len / n * .5);
      for (let k = 0; k < n; k++){ const c = a + (k + .5) * len / n; list.push({s0: c - ww/2, s1: c + ww/2, y0: .9, y1: 2.2, type: 'win'}); }
    }
    if (isFront && list.length){
      const k = Math.floor(list.length / 2), c = (list[k].s0 + list[k].s1) / 2;
      list[k] = floor === 0 ? {s0: c - .55, s1: c + .55, y0: 0, y1: 2.3, type: 'door'}
                            : {s0: c - .7,  s1: c + .7,  y0: 0, y1: 2.3, type: 'bdoor'};
    }
  } else if (r.len >= 1.8){ const c = r.len / 2; list.push({s0: c - .45, s1: c + .45, y0: 0, y1: 2.1, type: 'gap'}); }
  return list;
}

/* ---------------- calculation ---------------- */
const KGM = {8:.395, 10:.617, 12:.888, 16:1.578};
const DIST = {      // how each element's steel splits by bar size
  found:{16:.6, 12:.4}, tie:{16:.7, 8:.3}, neck:{16:.75, 8:.25}, ground:{8:1}, col:{16:.75, 8:.25},
  beam:{16:.6, 12:.2, 8:.2}, slab:{12:.85, 10:.15}, hordi:{12:.65, 8:.35}, stair:{12:.7, 10:.3}, balc:{12:.7, 10:.3}, yard:{12:.6, 8:.4}
};
const WASTE = {conc: 1.03, steel: 1.07, block: 1.05, hordi: 1.04, gyp: 1.12, cement: 1.05, sand: 1.1, tile: 1.1, paint: 1.1};
const r3 = x => Math.round(x / 1000) * 1000;
const fR = (lo, hi) => hi >= 1e6 ? `${f(lo / 1e6, hi < 1e8 ? 1 : 0)} – ${f(hi / 1e6, hi < 1e8 ? 1 : 0)} ملیۆن` : `${f(r3(lo))} – ${f(r3(hi))}`;
let resTab = 'mat';

function calc(){
  const N = floorsN(), H = Math.max(2.6, v('H'));
  const fplans = mode === 'plan' ? resolvedPlans() : Array(N).fill(quickRooms());
  const empty = !fplans[0].length;
  const B = buildingOf(empty ? [[{x:0, y:0, w:2, h:2, name:''}]] : fplans, v('maxSpan') || 5);
  const Fs = B.floors, F0 = Fs[0];
  const hordi = $('slabType').value === 'hordi';
  const T = hordi ? v('hordiT') : v('slabT');
  const b = v('beamB'), d = Math.max(v('beamD'), T), a = v('colA'), Nc = B.colPts.length;
  const ftype = $('foundType').value, soil = +$('soil').value || 15, dig = v('digD');
  const W = (B.union.bbox.maxX - B.union.bbox.minX) * U, D = (B.union.bbox.maxY - B.union.bbox.minY) * U;
  const sum = fn => Fs.reduce((s, F, i) => s + fn(F, i), 0);
  const builtArea = sum(F => F.A), clearH = H - d;

  /* ---- doors & windows (same rules as the 3D view) ---- */
  let winA = 0, winN = 0, mainDoor = 0, intDoor = 0, balc = 0, opExt = 0, opInt = 0;
  Fs.forEach((F, fl) => F.runs.forEach(r => openingsFor(r, fl, r === F.front, B.colPts).forEach(o => {
    const ar = (o.s1 - o.s0) * (o.y1 - o.y0);
    if (o.type === 'win' || o.type === 'bdoor'){ winA += ar; winN++; opExt += ar; if (o.type === 'bdoor') balc++; }
    else if (o.type === 'door'){ mainDoor++; opExt += ar; }
    else { intDoor++; opInt += ar; }
  })));

  /* ---- foundations ---- */
  const E = [];        // [key, name, m³, kg steel per m³]
  const loadPerM2 = hordi ? 1.15 : 1.3;                 // t/m² per slab incl. finishes, walls and live load
  const wallLen0 = F0.Pext + F0.Pint;
  let footings = [], excav = 0, wpFound = 0, belowGround = 0, neckH;
  if (ftype === 'isolated'){
    footings = B.colPts.map((p, i) => {
      const P = Math.max(4, B.trib[i]) * loadPerM2 * 1.1;
      const Bf = Math.max(1, Math.ceil(Math.sqrt(P / soil) * 10) / 10), h = Bf <= 1.6 ? .45 : Bf <= 2.4 ? .55 : .65;
      return {p, B: Bf, h};
    });
    const vF = footings.reduce((s, q) => s + q.B * q.B * q.h, 0), vB = footings.reduce((s, q) => s + (q.B + .2) ** 2 * .1, 0);
    const tieV = B.tieLen * .3 * .5;
    E.push(['found', `بناغەی منفرد (${footings.length} قاعدە)`, vF, 85]);
    E.push(['blind', 'کۆنکرێتی ژێر بناغە (نەرم)', vB, 0]);
    E.push(['tie', 'جسری ڕابەست (ژێر زەوی)', tieV, 120]);
    excav = footings.reduce((s, q) => s + (q.B + .6) ** 2 * dig, 0) + B.tieLen * .9 * .8;
    wpFound = B.tieLen * 1.2;
    neckH = Math.max(.5, dig - .5) + .45;
    belowGround = vF + vB + tieV;
  } else if (ftype === 'raft'){
    const Af = B.union.A + B.union.Pext * .5 + 1;
    E.push(['found', 'بناغە (لبشە)', Af * v('raftT'), 90]);
    E.push(['blind', 'کۆنکرێتی ژێر بناغە (نەرم)', Af * .1, 0]);
    excav = (Af + B.union.Pext * .5) * (v('raftT') + .4);
    wpFound = Af + B.union.Pext * v('raftT');
    neckH = .75; belowGround = Af * (v('raftT') + .1);
  } else {
    E.push(['found', 'بناغە (شریتی)', wallLen0 * v('stripW') * v('stripD'), 75]);
    E.push(['blind', 'کۆنکرێتی ژێر بناغە (نەرم)', wallLen0 * (v('stripW') + .2) * .1, 0]);
    excav = wallLen0 * (v('stripW') + .6) * dig;
    wpFound = wallLen0 * 1.2;
    neckH = Math.max(.5, dig - v('stripD')) + .45; belowGround = wallLen0 * (v('stripW') * v('stripD') + (v('stripW') + .2) * .1);
  }
  const neckV = Nc * a * a * neckH;
  E.push(['neck', 'ستوونی ژێر زەوی (عەنقە)', neckV, 180]);
  E.push(['ground', 'فەرشەی سەر زەوی', F0.A * .1, 40]);

  /* ---- frame (floor by floor) ---- */
  const slabA = sum(F => F.slabCells.length * U * U), roofA = sum(F => F.roofCells.length * U * U);
  const parapetLen = sum(F => F.parapet.reduce((s, r) => s + r.len, 0));
  E.push(['col', `ستوونەکان (${Nc} ستوون)`, sum(F => F.cols.length) * a * a * (H - T), 180]);
  E.push(['beam', 'جسرەکان', sum(F => F.beamLen) * b * (d - T), 140]);
  if (hordi) E.push(['hordi', 'سەقفی هۆردی', slabA * Math.max(.06, T - .154), 110]);
  else E.push(['slab', 'سەقفەکان', slabA * T, 100]);
  if (N > 1) E.push(['stair', 'پەیژە', (N - 1) * 2.5, 110]);
  if (balc) E.push(['balc', 'باڵکۆنە', balc * 3.2 * 1.3 * .18, 110]);
  E.push(['screed', 'چینی لێژی سەربان', roofA * .08, 0]);
  const yard = $('yard').checked && !empty, yardLen = yard ? 2 * (W + 7 + D + 9) - 3.2 : 0;
  if (yard) E.push(['yard', 'بناغەی دیواری حەوش', yardLen * .6 * .4, 50]);

  let conc = 0, steel = 0; const bars = {8:0, 10:0, 12:0, 16:0};
  const rows = E.map(([k, name, vol, ratio]) => {
    const vw = vol * WASTE.conc, s = vol * ratio * WASTE.steel; conc += vw; steel += s;
    if (DIST[k]) for (const dia in DIST[k]) bars[dia] += s * DIST[k][dia];
    return {name, vol: vw, s};
  });

  /* ---- walls & finishes (real opening areas) ---- */
  const extWall = Math.max(0, sum(F => F.Pext) * clearH - opExt), intWall = Math.max(0, sum(F => F.Pint) * clearH - opInt);
  const yardWall = yardLen * 1.8;
  const blockArea = extWall + intWall + parapetLen * .95 + yardWall;
  const blocks = blockArea * v('blockM2') * WASTE.block;
  const hordiBlocks = hordi ? slabA * .85 * 8.5 * WASTE.hordi : 0;
  const gypArea = sum(F => F.Pext + 2 * F.Pint) * (H - T) - opExt - 2 * opInt + builtArea;
  const gypBags = gypArea * v('gypKg') * WASTE.gyp / Math.max(1, v('gypBag'));
  const facadeArea = Math.max(0, sum(F => F.Pext) * H + parapetLen * 1.4 - opExt);
  const stone = (window.FACADE || 'cream') === 'stone';
  const mortar = (blockArea * .022 + facadeArea * .02 + yardWall * 2 * .02) * WASTE.cement;
  const ready = $('readyMix').checked;
  const cementBags = mortar * 8 + (ready ? 0 : conc * 7);
  const sand = (mortar * 1.1 + (ready ? 0 : conc * .45)) * WASTE.sand;
  const gravel = (ready ? 0 : conc * .85) + F0.A * .15;
  const tiles = builtArea * WASTE.tile;
  const yardPave = yard ? Math.max(0, (W + 7) * (D + 9) - F0.A) : 0;
  const paint = gypArea * .25 * WASTE.paint;
  const backfill = Math.max(0, excav - belowGround - neckV * .6);
  const wpArea = roofA + parapetLen * .3 + wpFound;

  const P = id => v('p_' + id);
  const groups = [
    ['🏗️ هەیکەل و بناغە', [
      ['هەڵکەندن', excav, 'م³', P('dig')],
      ['پڕکردنەوە و کوتان', backfill, 'م³', P('dig')],
      ready && ['کۆنکرێتی ئامادە', conc, 'م³', P('concrete')],
      ['شیش (ئاسن)', steel / 1000, 'تەن', P('steel')],
      hordi && ['بلۆکی هۆردی', hordiBlocks, 'دانە', P('hordi')],
      ['چەو' + (ready ? ' (سەبەیس)' : ''), gravel, 'م³', P('gravel')],
      ['عازلی سەربان و بناغە', wpArea, 'م²', P('wp')],
    ]],
    ['🧱 دیوار و تەواوکاری', [
      ['بلۆک 40×20', blocks, 'دانە', P('block')],
      ['چیمەنتۆ (50 کگم)', cementBags, 'کیسە', P('cement')],
      ['لم', sand, 'م³', P('sand')],
      ['گەچ', gypBags, 'کیسە', P('gyp')],
      stone && ['بەردی حەلان (ڕووکار)', facadeArea, 'م²', P('clad')],
      ['کاشی', tiles, 'م²', P('tile')],
      yard && ['کاشی حەوش', yardPave, 'م²', P('tile')],
      ['بۆیە (2 چین)', paint, 'لیتر', P('paint')],
    ]],
    ['🚪 دەرگا، پەنجەرە و خزمەتگوزاری', [
      ['پەنجەرە و دەرگای شوشە', winA, 'م²', P('win')],
      ['دەرگای ناوەوە', intDoor, 'دانە', P('door')],
      ['دەرگای سەرەکی', mainDoor, 'دانە', P('mdoor')],
      balc && ['مەحەجەری باڵکۆنە', balc * (3.2 + 2.6), 'م', P('rail')],
      ['کارەبا', builtArea, 'م²', P('elec')],
      ['ئاو و ئاوەڕۆ', builtArea, 'م²', P('plumb')],
      ['تانکی ئاو', 2, 'دانە', P('tank')],
      P('labor') > 0 && ['کرێی وەستا', builtArea, 'م²', P('labor')],
    ]],
  ].map(([title, items]) => {
    const list = items.filter(Boolean).map(([n, q, u, p]) => ({n, q, u, p, c: q * p}));
    return {title, list, sum: list.reduce((s, m) => s + m.c, 0)};
  });
  const total = empty ? 0 : groups.reduce((s, gr) => s + gr.sum, 0);
  const lo = total * .88, hi = total * 1.15;
  const maxC = Math.max(1, ...groups.flatMap(gr => gr.list.map(m => m.c)));
  const tl = timeline(builtArea / N, N);
  const qf = (q, u) => f(q, u === 'تەن' ? 1 : u === 'دانە' ? 0 : q < 10 ? 1 : 0);
  const noLabor = P('labor') <= 0;
  const differs = new Set(Fs.map(F => F.A)).size > 1;
  const tab = (k, t) => `<button type="button" class="rtab ${resTab === k ? 'on' : ''}" data-t="${k}">${t}</button>`;

  $('results').innerHTML = `
    <div class="card geo">
      <span>${differs ? 'نهۆمەکان: <b>' + Fs.map(F => f(F.A, 0)).join(' / ') + ' م²</b>' : 'ڕووبەری نهۆمێک: <b>' + f(F0.A, 1) + ' م²</b>'}</span>
      <span>کۆی ڕووبەری بینا: <b>${f(builtArea,1)} م²</b></span>
      <span>دیواری دەرەوە: <b>${f(sum(F => F.Pext),0)} م</b></span>
      <span>دیواری ناوەوە: <b>${f(sum(F => F.Pint),0)} م</b></span>
      <span>ستوون: <b>${f(Nc)}</b></span>
      <span>پەنجەرە: <b>${winN}</b> · دەرگا: <b>${intDoor + mainDoor}</b></span>
    </div>
    <div class="stats">
      <div class="stat money" style="--c:#f28c28"><div class="l">💰 تێچووی نزیکەیی (دینار)</div><div class="v">${fR(lo, hi)}</div><div class="l">بۆ هەر م²: ${fR(lo / Math.max(1, builtArea), hi / Math.max(1, builtArea))}</div>${noLabor ? '<div class="l" style="color:#ffb36b">⚠ کرێی وەستا تێدا نییە — لە «نرخەکان» دایبنێ</div>' : ''}</div>
      <div class="stat" style="--c:#a9b7c6"><div class="l">🪨 کۆنکرێت</div><div class="v">${f(conc)} m³</div><div class="l">≈ ${Math.ceil(conc / 9)} تانکەر</div></div>
      <div class="stat" style="--c:#e07a5f"><div class="l">🔩 شیش</div><div class="v">${f(steel/1000,1)} t</div><div class="l">${f(steel / Math.max(1, builtArea))} کگم/م²</div></div>
      <div class="stat" style="--c:#81b29a"><div class="l">🧱 بلۆک</div><div class="v">${f(Math.round(blocks / 50) * 50)}</div></div>
      <div class="stat" style="--c:#f2cc8f"><div class="l">🪣 گەچ (کیسە)</div><div class="v">${f(Math.ceil(gypBags / 10) * 10)}</div></div>
    </div>

    <div class="rtabs noprint">${tab('mat', '📋 کەرەستە و تێچوو')}${tab('struct', '🔩 کۆنکرێت و شیش')}${tab('time', '📅 کات')}</div>

    <div class="rpanel ${resTab === 'mat' ? 'on' : ''}" data-p="mat">
      <div class="card">
        <h2>📋 لیستی کەرەستە و تێچوو</h2>
        <table><thead><tr><th>کەرەستە</th><th>بڕ</th><th>یەکە</th><th>نرخی یەکە</th><th>تێچوو</th><th class="noprint"></th></tr></thead>
        ${groups.map(gr => `<tbody><tr class="grp"><td colspan="4">${gr.title}</td><td class="n">${f(r3(gr.sum))}</td><td class="noprint"></td></tr>
          ${gr.list.map(m => `<tr><td>${m.n}</td><td class="n">${qf(m.q, m.u)}</td><td>${m.u}</td><td class="n">${f(m.p)}</td><td class="n">${f(r3(m.c))}</td><td class="noprint"><div class="bar"><i style="width:${m.c/maxC*100}%"></i></div></td></tr>`).join('')}</tbody>`).join('')}
        <tfoot><tr><td colspan="4">کۆی گشتی (نزیکەیی)</td><td class="n">${f(r3(total))}</td><td></td></tr>
        <tr><td colspan="4">مەودای ڕاستەقینە (−12٪ تا +15٪)</td><td class="n">${fR(lo, hi)}</td><td></td></tr></tfoot></table>
        <p class="hint">بەفیڕۆچوون بۆ هەر کەرەستەیەک جیایە: کۆنکرێت 3٪، شیش 7٪، بلۆک 5٪، گەچ 12٪، کاشی و بۆیە 10٪.</p>
        <div class="row noprint" style="margin-top:12px"><button class="btn" onclick="printReport()">🖨️ ڕاپۆرتی PDF (لەگەڵ وێنەی 3D)</button></div>
      </div>
    </div>

    <div class="rpanel ${resTab === 'struct' ? 'on' : ''}" data-p="struct">
      <div class="two">
        <div class="card">
          <h2>🧱 کۆنکرێت و شیش بەپێی بەش</h2>
          <table><thead><tr><th>بەش</th><th>کۆنکرێت (م³)</th><th>شیش (کگم)</th></tr></thead>
          <tbody>${rows.map(r => `<tr><td>${r.name}</td><td class="n">${f(r.vol,1)}</td><td class="n">${f(Math.round(r.s / 10) * 10)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td>کۆ</td><td class="n">${f(conc,1)}</td><td class="n">${f(Math.round(steel / 10) * 10)}</td></tr></tfoot></table>
        </div>
        <div class="card">
          <h2>🔩 لیستی کڕینی شیش (بار 12 مەتری)</h2>
          <table><thead><tr><th>قەبارە</th><th>کێش (کگم)</th><th>ژمارەی بار</th></tr></thead>
          <tbody>${[16,12,10,8].map(dia => `<tr><td>Ø${dia} ملم</td><td class="n">${f(Math.round(bars[dia] / 10) * 10)}</td><td class="n">${f(Math.ceil(bars[dia] / (KGM[dia]*12)))}</td></tr>`).join('')}</tbody></table>
          ${ftype === 'isolated' && footings.length ? `<p class="hint">قەبارەی قاعدەکان: ${[...new Set(footings.map(q => q.B))].sort((x, y) => x - y).map(Bf => `<b>${Bf}×${Bf}</b> م (${footings.filter(q => q.B === Bf).length})`).join(' · ')} — بەپێی بارگەی خەمڵێنراو و خاکی ${soil} تەن/م².</p>` : ''}
        </div>
      </div>
    </div>

    <div class="rpanel ${resTab === 'time' ? 'on' : ''}" data-p="time">
      <div class="card gantt">
        <h2>📅 خشتەی کاتی بیناسازی (نزیکەیی)</h2>
        ${tl.rows.map(r => `<div class="gr"><span>${r.n}</span><div class="track"><i style="right:${r.s / tl.total * 100}%;width:${r.d / tl.total * 100}%"></i></div><b>${f(r.d, 1)} هەفتە</b></div>`).join('')}
        <p class="hint" style="margin-top:10px">کۆی ماوە: <b style="color:var(--accent)">${f(tl.total, 0)} هەفتە ≈ ${f(tl.total / 4.33, 1)} مانگ</b> — هەندێک قۆناغ پێکەوە دەڕۆن. کەشوهەوا، پارە و ژمارەی کرێکاران ماوەکە دەگۆڕن.</p>
      </div>
    </div>

    <div class="note">⚠️ ئەم ژمارانە <b>خەمڵاندنی نزیکەیین</b>: تۆڕی ستوون، قەبارەی قاعدە و ڕێژەی شیش بە شێوەیەکی گشتی دانراون، نەک بە دیزاینی هەیکەل. نرخەکان نموونەن. بۆ جێبەجێکردنی ڕاستەقینە، پێویستە ئەندازیارێکی بونیادنان دیزاینی هەیکەلەکە بکات و نەخشەی شیش دابنێت.</div>
  `;

  window.APP = {layout: B, params: {N, H, t: T, b, d, a, foundType: ftype, raftT: v('raftT'), stripW: v('stripW'), stripD: v('stripD'), footings, yard, empty}};
  window.dispatchEvent(new Event('layoutchange'));
  save(); record();
}
window.addEventListener('stylechange', () => calc());
$('results').addEventListener('click', e => {
  const b = e.target.closest('.rtab'); if (!b) return;
  resTab = b.dataset.t;
  document.querySelectorAll('.rtab').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.rpanel').forEach(p => p.classList.toggle('on', p.dataset.p === resTab));
});

/* ---------------- timeline: rough durations in weeks, with overlapping phases ---------------- */
function timeline(A, N){
  const rows = [];
  const add = (n, d, s) => { rows.push({n, d, s}); return s + d; };
  const fEnd = add('هەڵکەندن و بناغە', 2 + A / 150, 0);
  const frameD = N * (2.5 + A / 200);                add('هەیکەل (ستوون، جسر، سەقف)', frameD, fEnd);
  const wallS = fEnd + frameD * .6, wallD = N * (1.2 + A / 250);      add('دیوارکردن بە بلۆک', wallD, wallS);
  const mepS = wallS + wallD * .5, mepD = 2 + N;     add('کارەبا و بۆری ئاو', mepD, mepS);
  const plS = mepS + 1, plD = N * (1.5 + A / 250);   add('گەچکاری و لەشکاری دەرەوە', plD, plS);
  const finS = plS + plD * .6, finD = N * (2 + A / 200); add('کاشی، بۆیە و تەواوکاری', finD, finS);
  return {rows, total: Math.max(...rows.map(r => r.s + r.d))};
}

/* ---------------- printable report ---------------- */
async function printReport(){
  $('phTitle').textContent = $('projName').value.trim() || 'ڕاپۆرتی خەمڵاندنی کەرەستەی بیناسازی';
  $('phMeta').textContent = [$('owner').value.trim() && 'خاوەن: ' + $('owner').value.trim(), 'بەروار: ' + new Date().toLocaleDateString('en-GB')].filter(Boolean).join('  ·  ');
  const img = $('phImg');
  if (window.snap3D){ img.src = window.snap3D(); img.hidden = false; try { await img.decode(); } catch (e) {} } else img.hidden = true;
  print();
}

/* ---------------- projects (several, saved in this browser) ---------------- */
const SKIP = new Set(['planImg', 'projSel', 'pImp', 'sameBelow', 'addW', 'addH']);
const KEYS = [...document.querySelectorAll('.inputs input, .inputs select')].map(e => e.id).filter(id => id && !SKIP.has(id));
const readVals = () => Object.fromEntries(KEYS.map(k => [k, $(k).type === 'checkbox' ? $(k).checked : $(k).value]));
const DEFAULTS = {mode: 'quick', plans: [[]], bgImg: null, vals: readVals()};
const snapshot = () => ({mode, plans, bgImg, vals: readVals()});
const STORE = 'civilCalcProjects';
let db = {current: null, list: {}};
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function writeDB(){
  try { localStorage.setItem(STORE, JSON.stringify(db)); $('saveWarn').hidden = true; }
  catch (e) { $('saveWarn').hidden = false; }     // storage full (usually a big plan picture)
}
function save(){
  if (!db.current) return;
  db.list[db.current] = {name: $('projName').value.trim() || 'پڕۆژەی بێ ناو', updated: Date.now(), data: snapshot()};
  writeDB(); renderProjects();
}
function applySnapshot(d){
  d = Object.assign(clone(DEFAULTS), d || {});
  for (const k in DEFAULTS.vals) if ($(k)) $(k).type === 'checkbox' ? ($(k).checked = DEFAULTS.vals[k]) : ($(k).value = DEFAULTS.vals[k]);
  for (const k in d.vals || {}) if ($(k) && !SKIP.has(k)) $(k).type === 'checkbox' ? ($(k).checked = d.vals[k]) : ($(k).value = d.vals[k]);
  plans = d.plans && d.plans.length ? d.plans : [d.rooms || []];
  if (!plans[0]) plans[0] = [];
  bgImg = d.bgImg || null; $('imgDel').hidden = !bgImg;
  useFloor(0); setMode(d.mode || 'quick');
}
function renderProjects(){
  const s = $('projSel');
  s.innerHTML = Object.entries(db.list).sort((a, b) => b[1].updated - a[1].updated)
    .map(([id, p]) => `<option value="${id}">${p.name.replace(/[<&>"]/g, '')}</option>`).join('');
  s.value = db.current;
}
function openProject(id){ db.current = id; resetHistory(); applySnapshot(db.list[id].data); }
function newProject(data = DEFAULTS){ const id = newId(); db.current = id; db.list[id] = {name: '', updated: Date.now(), data: clone(data)}; resetHistory(); applySnapshot(clone(data)); }
$('projSel').onchange = e => openProject(e.target.value);
$('pNew').onclick = () => newProject();
$('pDup').onclick = () => { const d = snapshot(); newProject(d); $('projName').value = ($('projName').value || 'پڕۆژە') + ' (کۆپی)'; save(); };
$('pDel').onclick = () => {
  const name = db.list[db.current]?.name || '';
  if (!confirm(`پڕۆژەی «${name}» بە یەکجاری بسڕدرێتەوە؟ ناگەڕێتەوە.`)) return;
  delete db.list[db.current];
  const ids = Object.keys(db.list);
  ids.length ? openProject(ids[0]) : newProject();
};
$('pExp').onclick = () => {
  const name = ($('projName').value.trim() || 'project').replace(/[\\/:*?"<>|]/g, '_');
  const blob = new Blob([JSON.stringify({app: 'civil-calc', version: 2, name, data: snapshot()}, null, 1)], {type: 'application/json'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('pImp').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'civil-calc' || !j.data || !j.data.vals) throw 0;
    newProject(j.data);
  } catch (err) { alert('ئەم پەڕگەیە پڕۆژەیەکی ئەم ماڵپەڕە نییە.'); }
};

/* ---------------- undo / redo ---------------- */
let hist = [], hpos = -1, recTimer;
function resetHistory(){ hist = []; hpos = -1; updateUndo(); }
function record(){
  clearTimeout(recTimer);
  recTimer = setTimeout(() => {
    const s = JSON.stringify({mode, plans, vals: readVals()});
    if (s === hist[hpos]) return;
    hist = hist.slice(0, hpos + 1); hist.push(s);
    if (hist.length > 80) hist.shift();
    hpos = hist.length - 1; updateUndo();
  }, 350);
}
function stepHistory(dir){
  clearTimeout(recTimer);
  const i = hpos + dir; if (i < 0 || i >= hist.length) return;
  hpos = i; const keepF = curF;
  applySnapshot(Object.assign(JSON.parse(hist[i]), {bgImg}));
  useFloor(keepF); updateUndo();
}
function updateUndo(){ $('uUndo').disabled = hpos <= 0; $('uRedo').disabled = hpos >= hist.length - 1; }
$('uUndo').onclick = () => stepHistory(-1);
$('uRedo').onclick = () => stepHistory(1);
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey){ e.preventDefault(); stepHistory(-1); }
  else if (k === 'y' || (k === 'z' && e.shiftKey)){ e.preventDefault(); stepHistory(1); }
});

/* ---------------- inputs ---------------- */
document.querySelector('.inputs').addEventListener('input', e => {
  const id = e.target.id;
  if (id === 'imgW' || id === 'imgOp'){ drawPlan(); save(); return; }
  if (id === 'floors'){ useFloor(curF); }
  if (!e.target.closest('#roomList') && !SKIP.has(id)) calc();
});

/* plan picture: shrink to ≤1600 px so it fits in browser storage */
$('planImg').addEventListener('change', e => {
  const file = e.target.files[0]; if (!file) return;
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    bgImg = {src: c.toDataURL('image/jpeg', .8), ar: c.width / c.height};
    URL.revokeObjectURL(img.src); $('imgDel').hidden = false; e.target.value = '';
    drawPlan(); save();
  };
  img.src = URL.createObjectURL(file);
});
$('imgDel').onclick = () => { bgImg = null; $('imgDel').hidden = true; drawPlan(); save(); };

/* ---------------- first visit guide ---------------- */
function showIntro(on = true){ $('intro').hidden = !on; }
$('intro').addEventListener('click', e => {
  const t = e.target.closest('[data-tpl]');
  if (t){ showIntro(false); loadTemplate(t.dataset.tpl); return; }
  if (e.target.id === 'intro' || e.target.closest('#introSkip')) showIntro(false);
});
$('helpBtn').onclick = () => showIntro(true);

/* if the 3D library can't load (no internet), say so instead of spinning forever */
setTimeout(() => { const l = $('vload'); if (l) l.textContent = '⚠️ نمایشی 3D بار نەبوو. پەیوەندیی ئینتەرنێت بپشکنە و پەڕەکە نوێ بکەرەوە.'; }, 15000);

/* ---------------- start ---------------- */
(function start(){
  try { db = JSON.parse(localStorage.getItem(STORE)) || db; } catch (e) {}
  if (!db.list || !Object.keys(db.list).length){
    db = {current: null, list: {}};
    let old = null; try { old = JSON.parse(localStorage.getItem('civilCalc')); } catch (e) {}   // data from the first version
    if (old){ newProject(old); $('projName').value = $('projName').value || 'پڕۆژەی یەکەم'; save(); }
    else { newProject(); showIntro(true); }
  } else openProject(db.list[db.current] ? db.current : Object.keys(db.list)[0]);
})();
