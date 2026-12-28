const $ = id => document.getElementById(id);
const v = id => parseFloat($(id).value) || 0;
const f = (x, d = 0) => Number(x).toLocaleString('en-US', {maximumFractionDigits: d, minimumFractionDigits: d});
const clone = o => JSON.parse(JSON.stringify(o));

let mode = 'quick';
let plans = [[]];     // plans[f] = rooms of floor f (units of 0.5 m: {x,y,w,h,name}); null = same as the floor below
let ops = [{}];       // ops[f] = doors & windows moved by hand on floor f: {runKey: [openings]} (geometry.js); null = like plans[f]
let curF = 0;         // floor being edited
let rooms = plans[0];
let sel = -1;
const PX = 20, GW = 30, GH = 20, M = 10; // px per metre, grid metres, margin px (U = 0.5 m comes from geometry.js)

/* ---------------- ready-made houses ---------------- */
const template = k => TEMPLATES[k].map(r => ({...r, name: t(r.name)}));
function loadTemplate(k){
  plans = [template(k)]; ops = [{}]; mode = 'plan';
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
// a floor that follows the one below also gets its hand-made doors and windows; a main door becomes a balcony door upstairs
const upstairs = o => Object.fromEntries(Object.entries(o).map(([k, list]) => [k, list.map(q => q.type === 'door' ? {...q, type: 'bdoor'} : {...q})]));
function resolvedOps(){
  const out = [];
  for (let i = 0; i < floorsN(); i++) out.push(i === 0 || plans[i] ? ops[i] || {} : upstairs(out[i - 1]));
  return out;
}
const linked = () => curF > 0 && !plans[curF];
function useFloor(i){
  curF = Math.max(0, Math.min(i, floorsN() - 1));
  if (!plans[0]) plans[0] = [];
  rooms = linked() ? resolvedPlans()[curF] : plans[curF];
  sel = -1; opSel = null; renderFloorTabs(); drawPlan(); renderRoomList();
}
// any edit on a floor that follows the one below gives it its own copy first
function editable(){
  if (linked()){ const o = resolvedOps()[curF]; plans[curF] = clone(resolvedPlans()[curF]); ops[curF] = o; rooms = plans[curF]; renderFloorTabs(); }
}
function renderFloorTabs(){
  const N = floorsN(), box = $('fTabs');
  box.innerHTML = Array.from({length: N}, (_, i) =>
    `<button type="button" data-f="${i}" class="${i === curF ? 'on' : ''}">${t('floor_n', {n: i + 1})}${i > 0 && !plans[i] ? ` <small>${t('floor_same')}</small>` : ''}</button>`).join('');
  $('sameWrap').hidden = curF === 0;
  $('sameBelow').checked = linked();
}
$('fTabs').onclick = e => { const b = e.target.closest('button'); if (b) useFloor(+b.dataset.f); };
$('sameBelow').onchange = e => {
  if (e.target.checked){
    if (!confirm(t('cf_same'))){ e.target.checked = false; return; }
    plans[curF] = null; ops[curF] = null;
  } else editable();
  useFloor(curF); calc();
};

/* ---------------- mode ---------------- */
function setMode(m){
  mode = m;
  $('tabQuick').classList.toggle('on', m === 'quick');
  $('tabPlan').classList.toggle('on', m === 'plan');
  $('quickBox').hidden = m !== 'quick';
  $('planBox').hidden = m !== 'plan';
  if (m === 'plan' && !(plans[0] || []).length){ plans = [template(150)]; ops = [{}]; useFloor(0); }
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
    const g = el('g', {style: opMode ? 'pointer-events:none' : 'cursor:pointer', opacity: faded ? .55 : 1});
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
  // the stair (same spot the 3D view and the quantities use), drawn as treads
  const live = mode === 'plan' && window.APP && !window.APP.params.empty && window.APP.layout.floors[curF] ? window.APP.layout : null, st = live && live.stair;
  if (live && !move) drawOpenings(live.floors[curF]);
  if (st){
    const g = el('g', {'pointer-events': 'none'});
    const x0 = u2p(st.x0), y0 = u2p(st.y0), x1 = u2p(st.x1), y1 = u2p(st.y1);
    g.append(el('rect', {x: x0 + 3, y: y0 + 3, width: x1 - x0 - 6, height: y1 - y0 - 6, fill: 'rgba(242,140,40,.18)', stroke: '#f28c28', 'stroke-width': 1.5}));
    const n = 10;
    for (let k = 1; k < n; k++){
      if (st.alongZ){ const y = y0 + (y1 - y0) * k / n; g.append(el('line', {x1: x0 + 5, x2: x1 - 5, y1: y, y2: y, stroke: '#f2a35c', 'stroke-width': 1})); }
      else { const x = x0 + (x1 - x0) * k / n; g.append(el('line', {x1: x, x2: x, y1: y0 + 5, y2: y1 - 5, stroke: '#f2a35c', 'stroke-width': 1})); }
    }
    const lb = el('text', {x: (x0 + x1) / 2, y: (y0 + y1) / 2 + 4, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#ffc58f', stroke: '#0f1822', 'stroke-width': 3, 'paint-order': 'stroke'});
    lb.textContent = '🪜 ' + t('stair'); g.append(lb);
    svg.append(g);
  }
  if (preview){
    const p = norm(preview);
    svg.append(el('rect', {x:u2p(p.x), y:u2p(p.y), width:p.w*U*PX, height:p.h*U*PX, fill:'rgba(242,140,40,.25)', stroke:'#f28c28', 'stroke-width':2, 'stroke-dasharray':'5 4'}));
    const t = el('text', {x:u2p(p.x+p.w/2), y:u2p(p.y+p.h/2)+4, 'text-anchor':'middle', 'font-size':13, 'font-weight':700, fill:'#ffc58f'});
    t.textContent = `${p.w*U} × ${p.h*U} ${I18N[LANG].un_m}`; svg.append(t);
  }
}
/* ---------------- doors & windows on the plan ----------------
   Automatic ones come from geometry.js. Touching one stores that whole wall in ops[floor] and the rest stays automatic. */
let opMode = false, opAdd = null, opSel = null, opDrag = null;       // opSel = {k: runKey, i: index}
const opRun = () => opSel && window.APP?.layout.floors[curF]?.runs.find(r => runKey(r) === opSel.k);
function drawOpenings(F){
  const PM = PX, pt = (r, s, off) => r.o === 'h' ? [u2p(r.a) + s * PM, u2p(r.fixed) + off] : [u2p(r.fixed) + off, u2p(r.a) + s * PM];
  const g = el('g', {'pointer-events': 'none'});
  F.runs.forEach(r => openingsFor(r).forEach((o, i) => {
    const on = opSel && opSel.k === runKey(r) && opSel.i === i, c = on ? '#ffb36b' : o.type === 'win' ? '#6fd0ff' : o.type === 'pass' ? '#5b6b80' : '#7ee2a8', [xa, ya] = pt(r, o.s0, 0), [xb, yb] = pt(r, o.s1, 0);
    g.append(el('line', {x1: xa, y1: ya, x2: xb, y2: yb, stroke: '#0f1822', 'stroke-width': 7}), el('line', {x1: xa, y1: ya, x2: xb, y2: yb, stroke: c, 'stroke-width': on ? 6 : o.type === 'win' ? 3.5 : 2}));
    if (o.type === 'gap' || o.type === 'door'){ const d = r.ext ? -r.out : o.side || 1, w = (o.s1 - o.s0) * PM, [xc, yc] = pt(r, o.s0, d * w), sw = (r.o === 'h') === (d > 0) ? 0 : 1; g.append(el('path', {d: `M${xa} ${ya}L${xc} ${yc}A${w} ${w} 0 0 ${sw} ${xb} ${yb}`, fill: 'none', stroke: c, 'stroke-width': 1.3})); }
  }));
  svg.append(g);
}
// nearest wall to a point on the plan: {r, s} with s in metres along it
function wallAt(e){
  const p0 = svg.createSVGPoint(); p0.x = e.clientX; p0.y = e.clientY; const p = p0.matrixTransform(svg.getScreenCTM().inverse()), x = (p.x - M) / PX, y = (p.y - M) / PX;
  let best = null; (window.APP?.layout.floors[curF]?.runs || []).forEach(r => { const [al, ac] = r.o === 'h' ? [x, y] : [y, x], s = al - r.a * U, d = Math.abs(ac - r.fixed * U); if (d < .55 && s > -.1 && s < r.len + .1 && (!best || d < best.d)) best = {r, s, d}; });
  return best;
}
const fitsWall = (list, i, r) => { const o = list[i]; return o.s0 >= .1 - 1e-6 && o.s1 <= r.len - .1 + 1e-6 && list.every((q, k) => k === i || q.s1 <= o.s0 - .04 || q.s0 >= o.s1 + .04); };
function storeOps(r, list){
  editable(); ops[curF] = ops[curF] || {}; ops[curF][runKey(r)] = list.map(o => ({...o, s0: Math.round(o.s0 * 100) / 100, s1: Math.round(o.s1 * 100) / 100})); calc(); showOp();
}
function showOp(){
  const r = opRun(), o = r && openingsFor(r)[opSel.i]; $('opSel').hidden = !opMode || !o;
  if (!o) return; $('opName').textContent = t({door: 'op_door_n', win: 'op_win_n'}[o.type] || 'op_' + o.type); $('opW').value = Math.round((o.s1 - o.s0) * 100) / 100; $('opFlip').hidden = o.type !== 'gap';
}
function setOpAdd(k){ opAdd = opAdd === k ? null : k; $('opDoor').classList.toggle('on', opAdd === 'door'); $('opWin').classList.toggle('on', opAdd === 'win'); }
function opDown(e){
  const w = wallAt(e); if (!w){ opSel = null; showOp(); drawPlan(); return; }
  const {r, s} = w, list = openingsFor(r).map(o => ({...o})), k = runKey(r), hit = list.findIndex(o => s > o.s0 - .12 && s < o.s1 + .12);
  if (opAdd && hit < 0){
    if (opAdd === 'win' && !r.ext){ toast(t('op_nowin')); return; }
    const up = curF > 0, o = opAdd === 'win' ? {type: 'win', y0: .9, y1: 2.2, w: 1.2} : r.ext ? up ? {type: 'bdoor', y0: 0, y1: 2.3, w: 1.4} : {type: 'door', y0: 0, y1: 2.3, w: 1.1} : {type: 'gap', y0: 0, y1: 2.1, w: .9, side: 1};
    const c = Math.max(o.w / 2 + .1, Math.min(r.len - o.w / 2 - .1, s)), q = {s0: c - o.w / 2, s1: c + o.w / 2, y0: o.y0, y1: o.y1, type: o.type, ...(o.side ? {side: 1} : {})}; list.push(q); list.sort((a, b) => a.s0 - b.s0);
    if (!fitsWall(list, list.indexOf(q), r)){ toast(t('op_noroom')); return; }
    opSel = {k, i: list.indexOf(q)}; setOpAdd(null); storeOps(r, list); return;
  }
  if (hit < 0){ opSel = null; showOp(); drawPlan(); return; }
  opSel = {k, i: hit}; opDrag = {r, s, o: {...list[hit]}, moved: false}; svg.setPointerCapture(e.pointerId); showOp(); drawPlan();
}
function opMove(e){
  const p0 = svg.createSVGPoint(); p0.x = e.clientX; p0.y = e.clientY; const p = p0.matrixTransform(svg.getScreenCTM().inverse()), {r, o} = opDrag;
  const s = ((r.o === 'h' ? p.x : p.y) - M) / PX - r.a * U, w = o.s1 - o.s0, c = Math.round(((o.s0 + o.s1) / 2 + s - opDrag.s) * 20) / 20, list = r.open.map(q => ({...q}));
  Object.assign(list[opSel.i], {s0: c - w / 2, s1: c + w / 2}); if (!fitsWall(list, opSel.i, r)) return;
  r.open[opSel.i] = list[opSel.i]; opDrag.moved = true; drawPlan();
}
$('opMode').onclick = () => { opMode = !opMode; opSel = null; setOpAdd(null); $('opMode').classList.toggle('on', opMode); $('opTools').hidden = $('opHint').hidden = !opMode; showOp(); drawPlan(); };
$('opDoor').onclick = () => setOpAdd('door'); $('opWin').onclick = () => setOpAdd('win');
$('opAuto').onclick = () => { if (!confirm(t('op_auto_cf', {n: curF + 1}))) return; editable(); ops[curF] = {}; opSel = null; calc(); showOp(); };
$('opDel').onclick = () => { const r = opRun(); if (!r) return; const list = openingsFor(r).filter((_, i) => i !== opSel.i); opSel = null; storeOps(r, list); };
$('opFlip').onclick = () => { const r = opRun(); if (!r) return; storeOps(r, openingsFor(r).map((o, i) => i === opSel.i ? {...o, side: -(o.side || 1)} : o)); };
$('opW').onchange = () => { const r = opRun(); if (!r) return; const w = Math.max(.5, Math.min(4, v('opW'))), list = openingsFor(r).map(o => ({...o})), o = list[opSel.i], c = Math.max(w / 2 + .1, Math.min(r.len - w / 2 - .1, (o.s0 + o.s1) / 2)); o.s0 = c - w / 2; o.s1 = c + w / 2; if (!fitsWall(list, opSel.i, r)){ toast(t('op_noroom')); showOp(); return; } storeOps(r, list); };

function norm(d){ return {x:Math.min(d.x0,d.x1), y:Math.min(d.y0,d.y1), w:Math.abs(d.x1-d.x0), h:Math.abs(d.y1-d.y0)}; }
function toUnit(e){
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  const clamp = (n, mx) => Math.max(0, Math.min(mx, n));
  return {x: clamp(Math.round((p.x - M)/(U*PX)), GW*2), y: clamp(Math.round((p.y - M)/(U*PX)), GH*2)};
}
let drag = null, move = null;
svg.addEventListener('pointerdown', e => { if (opMode){ opDown(e); return; } const u = toUnit(e); drag = {x0:u.x, y0:u.y, x1:u.x, y1:u.y}; sel = -1; svg.setPointerCapture(e.pointerId); drawPlan(drag); });
svg.addEventListener('pointermove', e => {
  if (opDrag){ opMove(e); return; }
  if (move){
    const r = rooms[move.i], u = toUnit(e);
    const nx = Math.max(0, Math.min(GW*2 - r.w, move.x0 + u.x - move.ux)), ny = Math.max(0, Math.min(GH*2 - r.h, move.y0 + u.y - move.uy));
    if (nx !== r.x || ny !== r.y){ r.x = nx; r.y = ny; move.moved = true; drawPlan(); }
    return;
  }
  if (!drag) return; const u = toUnit(e); drag.x1 = u.x; drag.y1 = u.y; drawPlan(drag);
});
svg.addEventListener('pointerup', () => {
  if (opDrag){ const d = opDrag; opDrag = null; if (d.moved) storeOps(d.r, openingsFor(d.r)); return; }
  if (move){ const m = move; move = null; renderFloorTabs(); if (m.moved) calc(); return; }
  if (!drag) return;
  const p = norm(drag); drag = null;
  if (p.w >= 2 && p.h >= 2){ editable(); rooms.push({...p, name: t('room_n', {n: rooms.length + 1})}); sel = rooms.length - 1; }
  drawPlan(); renderRoomList(); calc();
});

function addRoomNum(){
  editable();
  const w = Math.max(2, Math.round(v('addW')/U)), h = Math.max(2, Math.round(v('addH')/U));
  let maxX = 0; rooms.forEach(r => maxX = Math.max(maxX, r.x + r.w));
  let x = maxX, y = 0;
  if (x + w > GW*2){ x = 0; rooms.forEach(r => y = Math.max(y, r.y + r.h)); }
  rooms.push({x, y, w, h, name: t('room_n', {n: rooms.length + 1})});
  sel = rooms.length - 1; drawPlan(); renderRoomList(); calc();
}
function clearFloor(){
  if (!confirm(t('cf_clear', {n: curF + 1}))) return;
  plans[curF] = []; ops[curF] = {}; rooms = plans[curF]; sel = -1; renderFloorTabs(); drawPlan(); renderRoomList(); calc();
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
    sp.append(sz('w'), '×', sz('h'), ` = ${f(r.w*r.h*U*U,1)} ${t('un_m2')}`);
    const del = document.createElement('button'); del.textContent = '✕'; del.title = t('del');
    del.onclick = () => { editable(); rooms.splice(i, 1); sel = -1; drawPlan(); renderRoomList(); calc(); };
    li.append(inp, sp, del); ul.append(li);
  });
}

/* ---------------- calculation + results (numbers come from estimate.js) ---------------- */
const r3 = x => Math.round(x / 1000) * 1000;
/* money: every price is entered and computed in dinars; only the display switches to dollars */
const isUSD = () => $('cur').value === 'USD';
const rate = () => Math.max(1, v('rate'));
const money = x => isUSD() ? '$' + f(Math.round(x / rate())) : f(r3(x));
const unitPrice = x => isUSD() ? '$' + f(x / rate(), x / rate() < 10 ? 2 : 0) : f(x);
const fR = (lo, hi) => {
  if (isUSD()){
    const L = lo / rate(), Hh = hi / rate(), step = Hh >= 10000 ? 100 : 1;
    // dir=ltr keeps "low – high" in reading order inside right-to-left text
    return `<span dir="ltr">$${f(Math.round(L / step) * step)} – $${f(Math.round(Hh / step) * step)}</span>`;
  }
  return hi >= 1e6 ? `${f(lo / 1e6, hi < 1e8 ? 1 : 0)} – ${f(hi / 1e6, hi < 1e8 ? 1 : 0)} ${t('million')}` : `${f(r3(lo))} – ${f(r3(hi))}`;
};
const short = x => !isUSD() && x >= 1e6 ? `${f(x / 1e6)} ${t('million')}` : money(x);
let resTab = 'mat';

function readOptions(){
  const hordi = $('slabType').value === 'hordi';
  const P = {};
  document.querySelectorAll('[id^="p_"]').forEach(e => P[e.id.slice(2)] = parseFloat(e.value) || 0);
  return {
    N: floorsN(), H: Math.max(2.6, v('H')), hordi, T: hordi ? v('hordiT') : v('slabT'),
    b: v('beamB'), d: v('beamD'), a: v('colA'), ftype: $('foundType').value, soil: +$('soil').value || 15, dig: v('digD'),
    raftT: v('raftT'), stripW: v('stripW'), stripD: v('stripD'), blockM2: v('blockM2'), gypKg: v('gypKg'), gypBag: v('gypBag'),
    ready: $('readyMix').checked, yard: $('yard').checked, stone: (window.FACADE || 'cream') === 'stone',
    insul: $('insul').value, sewer: $('sewer').value, labOn: $('labOn').checked, quality: $('quality').value, look: $('look').value, garage: $('garage').checked, roof: $('roofStair').checked,
    lot: $('lotOn').checked ? {w: v('lotW'), d: v('lotD'), front: v('lotF'), left: v('lotL')} : null, P,
  };
}

function calc(){
  const o = readOptions(), N = o.N;
  const fplans = mode === 'plan' ? resolvedPlans() : Array(N).fill(quickRooms(v('L'), v('W')));
  const empty = !fplans[0].length;
  const B = buildingOf(empty ? [[{x:0, y:0, w:2, h:2, name:''}]] : fplans, v('maxSpan') || 5, {ops: mode === 'plan' && !empty ? resolvedOps() : null, lot: o.lot, roof: o.roof && !empty, garage: o.garage});
  if (empty) o.yard = false;
  const e = estimate(B, o);
  if (empty){ e.total = e.lo = e.hi = 0; }
  $('lotBox').hidden = !o.lot;
  if (o.lot) $('lotInfo').textContent = B.lot.fits ? t('lot_info', {a: f(o.lot.w * o.lot.d), r: f(B.lot.gap.r, 1), b: f(B.lot.gap.b, 1)}) : t('lot_bad', {w: f((B.union.bbox.maxX - B.union.bbox.minX) * U, 1), d: f((B.union.bbox.maxY - B.union.bbox.minY) * U, 1)});
  const byQuality = ['eco', 'mid', 'good'].map(q => ({q, total: empty ? 0 : q === o.quality ? e.total : estimate(B, {...o, quality: q}).total}));
  const payMax = Math.max(1, ...e.phases.map(p => p.c)); let paid = 0;
  const ba = Math.max(1, e.builtArea), m2 = t('un_m2');
  const maxC = Math.max(1, ...e.groups.flatMap(g => g.list.map(m => m.c)));
  const qf = (q, u) => f(q, u === 't' ? 1 : u === 'pcs' || u === 'set' ? 0 : q < 10 ? 1 : 0);
  const differs = new Set(e.areas).size > 1;
  const tab = (k) => `<button type="button" class="rtab ${resTab === k ? 'on' : ''}" data-t="${k}">${t('tab_' + k)}</button>`;
  const panel = (k, html) => `<div class="rpanel ${resTab === k ? 'on' : ''}" data-p="${k}">${html}</div>`;
  const rowName = r => r.k === 'found' ? t('e_found_' + (o.ftype === 'isolated' ? 'iso' : o.ftype), {n: r.n}) : t('e_' + r.k, {n: r.n});
  const tl = e.timeline;

  $('results').innerHTML = `
    <div class="card geo">
      <span>${differs ? `${t('g_floors')}: <b>${e.areas.map(A => f(A, 0)).join(' / ')} ${m2}</b>` : `${t('g_area1')}: <b>${f(e.areas[0], 1)} ${m2}</b>`}</span>
      <span>${t('g_total')}: <b>${f(e.builtArea, 1)} ${m2}</b></span>
      <span>${t('g_ext')}: <b>${f(e.Pext, 0)} ${t('un_m')}</b></span>
      <span>${t('g_int')}: <b>${f(e.Pint, 0)} ${t('un_m')}</b></span>
      <span>${t('g_cols')}: <b>${f(e.Nc)}</b></span>
      <span>${t('g_win')}: <b>${e.winN}</b> · ${t('g_doors')}: <b>${e.doors}</b></span>
    </div>
    <div class="stats">
      <div class="stat money" style="--c:#f28c28"><div class="l">${t('s_cost', {c: t(isUSD() ? 'cur_usd' : 'cur_iqd')})} <button type="button" class="swap noprint" data-swap title="${t('cur_swap')}">⇄ ${isUSD() ? 'IQD' : '$'}</button></div><div class="v">${fR(e.lo, e.hi)}</div>
        <div class="l">${t('s_perm2')}: ${fR(e.lo / ba, e.hi / ba)}</div>${e.hasLabor ? '' : `<div class="l warnl">${t('s_nolabor')}</div>`}</div>
      <div class="stat" style="--c:#a9b7c6"><div class="l">${t('s_conc')}</div><div class="v">${f(e.conc)} m³</div><div class="l">${t('s_trucks', {n: Math.ceil(e.conc / 9)})}</div></div>
      <div class="stat" style="--c:#e07a5f"><div class="l">${t('s_steel')}</div><div class="v">${f(e.steel / 1000, 1)} t</div><div class="l">${f(e.steel / ba)} ${t('s_kgm2')}</div></div>
      <div class="stat" style="--c:#81b29a"><div class="l">${t('s_blocks')}</div><div class="v">${f(Math.round(e.blocks / 50) * 50)}</div></div>
      <div class="stat" style="--c:#f2cc8f"><div class="l">${t('s_gyp')}</div><div class="v">${f(Math.ceil(e.gypBags / 10) * 10)}</div></div>
    </div>

    <div class="card qcard"><h2>${t('q_title')}</h2>
      <div class="qrow">${byQuality.map(b => `<button type="button" data-q="${b.q}" class="${b.q === o.quality ? 'on' : ''}" aria-pressed="${b.q === o.quality}"><span>${t('q_' + b.q)}</span><b>${short(b.total)}</b></button>`).join('')}</div>
      <p class="hint">${t('q_hint')}</p>
    </div>

    ${empty ? '' : e.warnings.map(w => `<div class="note warnbox">${t('w_' + w)}</div>`).join('')}
    <div class="rtabs noprint">${tab('mat')}${tab('pay')}${tab('struct')}${tab('draw')}${tab('time')}</div>

    ${panel('mat', `<div class="card">
      <h2>${t('mat_title')}</h2>
      <table><thead><tr><th>${t('th_item')}</th><th>${t('th_qty')}</th><th>${t('th_unit')}</th><th>${t('th_price')}</th><th>${t('th_cost')}</th><th class="noprint"></th></tr></thead>
      ${e.groups.map(g => `<tbody><tr class="grp"><td colspan="4">${t('grp_' + g.k)}</td><td class="n">${money(g.sum)}</td><td class="noprint"></td></tr>
        ${g.list.map(m => `<tr><td>${t('m_' + m.k)}</td><td class="n">${qf(m.q, m.u)}</td><td>${t('un_' + m.u)}</td><td class="n">${unitPrice(m.p)}</td><td class="n">${money(m.c)}</td><td class="noprint"><div class="bar"><i style="width:${m.c / maxC * 100}%"></i></div></td></tr>`).join('')}</tbody>`).join('')}
      <tfoot><tr><td colspan="4">${t('total')}</td><td class="n">${money(e.total)}</td><td></td></tr>
      <tr><td colspan="4">${t('range')}${e.hasLabor ? '' : t('range_nolab')}</td><td class="n">${fR(e.lo, e.hi)}</td><td></td></tr></tfoot></table>
      <p class="hint">${t('wet_note', {b: e.wet.baths, k: e.wet.kits, a: e.wet.ac})}${e.wet.assumed ? ' ' + t('wet_assumed') : ''}</p>
      <p class="hint">${t('waste_note')}</p>
      <div class="row noprint" style="margin-top:12px"><button class="btn" type="button" onclick="printReport()">${t('pdf_btn')}</button></div>
    </div>`)}

    ${panel('pay', `<div class="card">
      <h2>${t('pay_title')}</h2>
      <table><thead><tr><th>${t('th_phase')}</th><th>${t('th_cost')}</th><th>%</th><th>${t('th_cum')}</th><th class="noprint"></th></tr></thead>
      <tbody>${empty ? '' : e.phases.map((p, i) => { paid += p.c; return `<tr><td>${i + 1}. ${t('ph_' + p.k)}</td><td class="n">${money(p.c)}</td><td class="n">${f(p.c / e.total * 100)}%</td><td class="n">${money(paid)}</td><td class="noprint"><div class="bar"><i style="width:${p.c / payMax * 100}%"></i></div></td></tr>`; }).join('')}</tbody>
      <tfoot><tr><td>${t('total')}</td><td class="n">${money(e.total)}</td><td></td><td></td><td class="noprint"></td></tr></tfoot></table>
      <p class="hint">${t('pay_note')}</p>
    </div>`)}

    ${panel('struct', `<div class="two">
      <div class="card">
        <h2>${t('st_title')}</h2>
        <table><thead><tr><th>${t('th_elem')}</th><th>${t('th_conc')}</th><th>${t('th_steel')}</th></tr></thead>
        <tbody>${e.rows.map(r => `<tr><td>${rowName(r)}</td><td class="n">${f(r.vol, 1)}</td><td class="n">${f(Math.round(r.s / 10) * 10)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td>${t('sum')}</td><td class="n">${f(e.conc, 1)}</td><td class="n">${f(Math.round(e.steel / 10) * 10)}</td></tr></tfoot></table>
      </div>
      <div class="card">
        <h2>${t('bars_title')}</h2>
        <table><thead><tr><th>${t('th_size')}</th><th>${t('th_kg')}</th><th>${t('th_bars')}</th></tr></thead>
        <tbody>${[16, 12, 10, 8].map(dia => `<tr><td>Ø${dia} ${t('mm')}</td><td class="n">${f(Math.round(e.bars[dia] / 10) * 10)}</td><td class="n">${f(Math.ceil(e.bars[dia] / (KGM[dia] * 12)))}</td></tr>`).join('')}</tbody></table>
        <p class="hint">${t('col_note', {list: [...new Set(e.colSide)].sort((x, y) => x - y).map(c => `<b>${Math.round(c * 100)}×${Math.round(c * 100)}</b> (${e.colSide.filter(q => q === c).length})`).join(' · ')})}</p>
        ${o.ftype === 'isolated' && e.footings.length ? `<p class="hint">${t('foot_note', {soil: o.soil, list: [...new Set(e.footings.map(q => q.B))].sort((x, y) => x - y)
          .map(Bf => `<b>${Bf}×${Bf}</b> ${t('un_m')} (${e.footings.filter(q => q.B === Bf).length})`).join(' · ')})}</p>` : ''}
      </div>
    </div>`)}

    ${panel('draw', `<div class="card">
      <h2>${t('draw_title')}</h2><p class="hint noprint">${t('draw_hint')}</p>
      <div class="row noprint" style="margin-bottom:12px"><button class="btn" type="button" onclick="printPlans()">${t('draw_btn')}</button></div>
      ${empty ? '' : B.floors.map((F, i) => `<div class="sheet">${planSVG(B, i, {title: $('projName').value.trim() || t('rep_title'), floor: t('floor_n', {n: i + 1}), colSide: e.colSide, note: t('draw_note'), m2: 'm²', label: (r, k) => r.name || t('room_n', {n: k + 1})})}</div>`).join('')}
    </div>`)}

    ${panel('time', `<div class="card gantt">
      <h2>${t('tl_title')}</h2>
      ${tl.rows.map(r => `<div class="gr"><span>${t('tl_' + r.k)}</span><div class="track"><i style="inset-inline-start:${r.s / tl.total * 100}%;width:${r.d / tl.total * 100}%"></i></div><b>${f(r.d, 1)} ${t('weeks')}</b></div>`).join('')}
      <p class="hint" style="margin-top:10px">${t('tl_total', {w: f(tl.total, 0), m: f(tl.total / 4.33, 1)})}</p>
    </div>`)}

    <div class="note">${t('note')}</div>
  `;

  window.APP = {layout: B, params: {N, H: o.H, t: o.T, b: o.b, d: e.d, a: o.a, foundType: o.ftype, raftT: o.raftT, stripW: o.stripW, stripD: o.stripD, footings: e.footings, colSide: e.colSide, yard: o.yard, look: o.look, empty}};
  window.dispatchEvent(new Event('layoutchange'));
  $('stairWarn').hidden = mode !== 'plan' || (N < 2 && !o.roof) || empty || !!B.stair;
  if (mode === 'plan' && !drag && !move && !opDrag) drawPlan();      // refresh the stair drawn on the plan
  save(); record();
}
window.addEventListener('stylechange', () => calc());
$('results').addEventListener('click', ev => {
  if (ev.target.closest('[data-swap]')){ $('cur').value = isUSD() ? 'IQD' : 'USD'; calc(); return; }
  const q = ev.target.closest('[data-q]'); if (q){ $('quality').value = q.dataset.q; calc(); return; }
  const b = ev.target.closest('.rtab'); if (!b) return;
  resTab = b.dataset.t;
  document.querySelectorAll('.rtab').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.rpanel').forEach(p => p.classList.toggle('on', p.dataset.p === resTab));
});

/* ---------------- printable report ---------------- */
async function printReport(){
  $('phTitle').textContent = $('projName').value.trim() || t('rep_title');
  $('phMeta').textContent = [$('owner').value.trim() && t('rep_owner') + ': ' + $('owner').value.trim(), t('rep_date') + ': ' + new Date().toLocaleDateString('en-GB')].filter(Boolean).join('  ·  ');
  const img = $('phImg');
  if (window.snap3D){ img.src = window.snap3D(); img.hidden = false; try { await img.decode(); } catch (e) {} } else img.hidden = true;
  print();
}

function printPlans(){
  document.body.classList.add('onlyPlan');
  addEventListener('afterprint', () => document.body.classList.remove('onlyPlan'), {once: true});
  print();
}

/* ---------------- projects (several, saved in this browser) ---------------- */
const SKIP = new Set(['planImg', 'projSel', 'pImp', 'sameBelow', 'addW', 'addH', 'opW']);
const KEYS = [...document.querySelectorAll('.inputs input, .inputs select')].map(e => e.id).filter(id => id && !SKIP.has(id));
const readVals = () => Object.fromEntries(KEYS.map(k => [k, $(k).type === 'checkbox' ? $(k).checked : $(k).value]));
const DEFAULTS = {mode: 'quick', plans: [[]], bgImg: null, vals: readVals(), ops: [{}]};
const snapshot = () => ({mode, plans, ops, bgImg, vals: readVals()});
const STORE = 'civilCalcProjects';
let db = {current: null, list: {}};
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function writeDB(){
  try { localStorage.setItem(STORE, JSON.stringify(db)); $('saveWarn').hidden = true; }
  catch (e) { $('saveWarn').hidden = false; }     // storage full (usually a big plan picture)
}
function save(){
  if (!db.current) return;
  db.list[db.current] = {name: $('projName').value.trim() || t('untitled'), updated: Date.now(), data: snapshot()};
  writeDB(); renderProjects();
}
function applySnapshot(d){
  d = Object.assign(clone(DEFAULTS), d || {});
  for (const k in DEFAULTS.vals) if ($(k)) $(k).type === 'checkbox' ? ($(k).checked = DEFAULTS.vals[k]) : ($(k).value = DEFAULTS.vals[k]);
  for (const k in d.vals || {}) if ($(k) && !SKIP.has(k)) $(k).type === 'checkbox' ? ($(k).checked = d.vals[k]) : ($(k).value = d.vals[k]);
  // projects saved before labour was split by trade: a price typed for all labour stays the only labour cost
  if (d.vals && !('labOn' in d.vals) && +d.vals.p_labor > 0) $('labOn').checked = false;
  plans = d.plans && d.plans.length ? d.plans : [d.rooms || []];
  if (!plans[0]) plans[0] = [];
  ops = Array.isArray(d.ops) ? d.ops : [{}];
  bgImg = d.bgImg || null; setImgUI();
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
$('pDup').onclick = () => { const d = snapshot(); newProject(d); $('projName').value = ($('projName').value || t('proj_default')) + t('copy_sfx'); save(); };
$('pDel').onclick = () => {
  const name = db.list[db.current]?.name || '';
  if (!confirm(t('cf_delproj', {n: name}))) return;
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
  } catch (err) { alert(t('bad_file')); }
};

/* ---------------- undo / redo ---------------- */
let hist = [], hpos = -1, recTimer;
function resetHistory(){ hist = []; hpos = -1; updateUndo(); }
function record(){
  clearTimeout(recTimer);
  recTimer = setTimeout(() => {
    const s = JSON.stringify({mode, plans, ops, vals: readVals()});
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
    URL.revokeObjectURL(img.src); setImgUI(); e.target.value = '';
    drawPlan(); save();
  };
  img.src = URL.createObjectURL(file);
});
$('imgDel').onclick = () => { bgImg = null; setImgUI(); drawPlan(); save(); };

/* ---------------- first visit guide ---------------- */
function showIntro(on = true){ $('intro').hidden = !on; }
$('intro').addEventListener('click', e => {
  const t = e.target.closest('[data-tpl]');
  if (t){ showIntro(false); loadTemplate(t.dataset.tpl); return; }
  if (e.target.id === 'intro' || e.target.closest('#introSkip')) showIntro(false);
});
$('helpBtn').onclick = () => showIntro(true);

/* if the 3D library can't load (no internet), say so instead of spinning forever */
setTimeout(() => { const l = $('vload'); if (l) l.textContent = t('v_fail'); }, 15000);

/* ---------------- share link ----------------
   The project (without the plan picture) is compressed into the part of the address after '#'.
   Browsers never send that part to a server, so the data only travels inside the link itself. */
const toB64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const fromB64 = str => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function packProject(){
  const json = JSON.stringify({app: 'civil-calc', version: 2, data: Object.assign(snapshot(), {bgImg: null})});
  if (!window.CompressionStream) return 'j' + toB64(new TextEncoder().encode(json));
  const s = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return 'z' + toB64(new Uint8Array(await new Response(s).arrayBuffer()));
}
async function unpackProject(str){
  const bytes = fromB64(str.slice(1));
  const json = str[0] === 'z'
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
    : new TextDecoder().decode(bytes);
  const j = JSON.parse(json);
  if (j.app !== 'civil-calc' || !j.data || !j.data.vals) throw new Error('not a project');
  return j.data;
}
function toast(msg){
  const el = $('toast'); el.textContent = msg; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 4500);
}
$('pShare').onclick = async () => {
  const url = location.href.split('#')[0] + '#p=' + await packProject();
  if (navigator.share && matchMedia('(pointer: coarse)').matches){
    try { await navigator.share({title: $('projName').value || t('app_title'), url}); return; } catch (e) { /* closed: fall back to copying */ }
  }
  try { await navigator.clipboard.writeText(url); toast(t('share_copied') + (bgImg ? ' ' + t('share_noimg') : '')); }
  catch (e) { prompt(t('share_prompt'), url); }
};

/* ---------------- floors stepper ---------------- */
const stepFloors = d => {
  $('floors').value = Math.max(1, Math.min(8, floorsN() + d));
  $('floors').dispatchEvent(new Event('input', {bubbles: true}));
};
$('flMinus').onclick = () => stepFloors(-1);
$('flPlus').onclick = () => stepFloors(1);

/* ---------------- find the rooms in the plan picture (autoplan.js) ---------------- */
function setImgUI(){ $('imgDel').hidden = $('autoBtn').hidden = $('autoHint').hidden = !bgImg; $('autoHint').textContent = t('ad_hint'); }
$('autoBtn').onclick = async () => {
  if (!bgImg){ toast(t('ad_noimg')); return; }
  if (rooms.length && !confirm(t('ad_confirm', {n: curF + 1}))) return;
  toast(t('ad_busy'));
  await new Promise(r => setTimeout(r, 30));            // let the message paint before the heavy work
  const img = new Image(); img.src = bgImg.src; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const res = detectRooms(g.getImageData(0, 0, c.width, c.height), img.width / Math.max(1, v('imgW')));
  // keep what fits on the drawing grid
  const found = res.rooms.filter(r => r.x + r.w <= GW * 2 && r.y + r.h <= GH * 2);
  if (!found.length){ toast(t('ad_none')); return; }
  editable(); ops[curF] = {};
  plans[curF] = found.map(r => ({x: r.x, y: r.y, w: r.w, h: r.h, name: t('room_n', {n: r.n})}));
  rooms = plans[curF]; sel = -1;
  renderFloorTabs(); drawPlan(); renderRoomList(); calc();
  const area = found.reduce((s, r) => s + r.w * r.h * U * U, 0);
  const msg = t('ad_done', {n: res.roomCount, a: f(area, 0)});
  $('autoHint').textContent = msg; toast(msg);        // stays under the button: a wrong width shows up as a wrong area
};

/* ---------------- feedback ---------------- */
const fbSummary = () => {
  const geo = document.querySelector('#results .geo')?.innerText.replace(/\s+/g, ' ').trim() || '';
  const cost = document.querySelector('.stat.money .v')?.innerText || '';
  return `${$('projName').value || '-'} | ${geo} | ${cost} | ${LANG}`;
};
// Netlify Forms only exist on Netlify; elsewhere (GitHub Pages, a file) feedback becomes a prefilled GitHub issue
const onNetlify = () => /netlify\.app$/.test(location.hostname);
function openFeedback(){
  $('fbStatus').textContent = onNetlify() ? '' : t('fb_gh_note'); $('fbWa').hidden = !CONFIG.whatsapp;
  $('fb').hidden = false; $('fbMsg').focus();
}
$('fbBtn').onclick = openFeedback;
$('betaBtn').onclick = openFeedback;
$('fbClose').onclick = () => $('fb').hidden = true;
$('fb').addEventListener('click', e => { if (e.target.id === 'fb') $('fb').hidden = true; });
$('fbForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!$('fbMsg').value.trim()){ $('fbStatus').textContent = t('fb_empty'); return; }
  $('fbProject').value = fbSummary();
  if (!onNetlify() && CONFIG.githubRepo){
    const name = e.target.elements.name.value.trim(), msg = $('fbMsg').value.trim();
    const body = `${msg}\n\n---\n${name ? name + ' · ' : ''}${fbSummary()}`;
    const title = msg.split('\n')[0].slice(0, 70);
    window.open(`https://github.com/${CONFIG.githubRepo}/issues/new?labels=feedback&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`, '_blank', 'noopener');
    return;
  }
  $('fbSend').disabled = true; $('fbStatus').textContent = t('fb_sending');
  try {
    const res = await fetch('/', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
                                  body: new URLSearchParams(new FormData(e.target)).toString()});
    if (!res.ok) throw new Error(res.status);
    $('fbStatus').textContent = t('fb_thanks'); e.target.reset();
    setTimeout(() => $('fb').hidden = true, 1800);
  } catch (err) { $('fbStatus').textContent = t('fb_fail'); }
  finally { $('fbSend').disabled = false; }
});
$('fbWa').onclick = () => {
  const text = `${$('fbMsg').value.trim()}\n\n— ${fbSummary()}`;
  window.open(`https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
};

/* ---------------- language ---------------- */
$('langSel').value = LANG;
$('langSel').onchange = e => setLang(e.target.value);
window.addEventListener('langchange', () => {
  $('langSel').value = LANG;
  $('planBig').textContent = t(document.body.classList.contains('planFull') ? 'plan_done' : 'plan_big');
  renderFloorTabs(); drawPlan(); renderRoomList(); renderProjects(); calc();
});
$('planBig').onclick = () => {
  const on = document.body.classList.toggle('planFull');
  $('planBig').textContent = t(on ? 'plan_done' : 'plan_big');
};

/* ---------------- start ---------------- */
applyI18n();
(function start(){
  try { db = JSON.parse(localStorage.getItem(STORE)) || db; } catch (e) {}
  if (!db.list || !Object.keys(db.list).length){
    db = {current: null, list: {}};
    let old = null; try { old = JSON.parse(localStorage.getItem('civilCalc')); } catch (e) {}   // data from the first version
    if (old){ newProject(old); $('projName').value = $('projName').value || t('first_proj'); save(); }
    else { newProject(); showIntro(true); }
  } else openProject(db.list[db.current] ? db.current : Object.keys(db.list)[0]);
  // a shared link opens as a new project of its own
  const m = location.hash.match(/^#p=([\w-]+)/);
  if (m) unpackProject(m[1]).then(data => {
    showIntro(false); newProject(data); save();
    toast(t('shared_open', {n: $('projName').value || t('untitled')}));
  }).catch(() => alert(t('bad_file'))).finally(() => history.replaceState(null, '', location.pathname + location.search));
})();
