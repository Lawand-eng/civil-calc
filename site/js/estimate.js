/* Quantity take-off and cost. Pure: estimate(building, options) -> numbers, no page access,
   so tests/index.html can check it. All the engineering rules of thumb live here. */

const KGM = {8: .395, 10: .617, 12: .888, 16: 1.578};       // kg per metre of bar
const DIST = {      // how each element's steel splits by bar size
  found: {16: .6, 12: .4}, tie: {16: .7, 8: .3}, neck: {16: .75, 8: .25}, ground: {8: 1}, col: {16: .75, 8: .25},
  beam: {16: .6, 12: .2, 8: .2}, slab: {12: .85, 10: .15}, hordi: {12: .65, 8: .35}, stair: {12: .7, 10: .3}, balc: {12: .7, 10: .3}, yard: {12: .6, 8: .4},
  lintel: {12: .7, 8: .3}, pent: {12: .6, 8: .4}
};
const WASTE = {conc: 1.03, steel: 1.07, block: 1.05, hordi: 1.04, gyp: 1.12, cement: 1.05, sand: 1.1, tile: 1.1, paint: 1.1};
const RULES = {
  loadHordi: 1.15, loadSolid: 1.3,   // t/m² per suspended slab incl. finishes, walls and live load
  hordiBlocksM2: 8.5,                // hollow blocks per m² of slab (85 % of the slab; the rest is solid band at beams)
  stairM3: 2.5,                      // per flight at a 3.2 m floor height; grows with the height
  pentH: 2.4,                        // stair house on the roof: wall height
  bathTileH: 2.6, kitTileH: 1.6,     // tiled wall height: bathrooms almost to the ceiling, kitchen along the cabinets
  kitShare: .45, kitMax: 9,          // kitchen cabinets: share of the room's perimeter, and the longest run (m)
  bathPerM2: 75, bathA: 5, bathP: 9, kitA: 14, kitP: 15,   // when no room is named: one 5 m² bathroom per 75 m² of floor, one 14 m² kitchen
  acMinRoom: 8, acPerM2: 30,         // one split unit per room from 8 m²; unnamed plans: one per 30 m² of floor
  balconyW: 3.2, balconyD: 1.3,
  rangeLo: .88, rangeHi: 1.15,       // an assumption, not measured on real houses
  colStress: 1000,                   // t carried per m² of column section (about 10 MPa, service load)
  tallFrom: 4,                       // from this many floors: warn that a structural design is needed
};

/* finish level: factor on the entered (medium) price of the things that differ between a simple and a luxury house */
const QUALITY = {
  tile: [.7, 1.8], yardtile: [.75, 1.6], wtile: [.7, 1.8], stairtile: [.75, 1.6], paint: [.75, 1.5], win: [.75, 1.6], door: [.65, 2], mdoor: [.6, 2.2],
  rail: [.6, 1.3], srail: [.7, 1.8], san: [.55, 2.2], kit: [.55, 2.2], ac: [.8, 1.4], gate: [.7, 1.6], elec: [.85, 1.35], plumb: [.85, 1.3],
};
const qualityFactor = (k, q) => !QUALITY[k] || q === 'mid' || !q ? 1 : QUALITY[k][q === 'eco' ? 0 : 1];
const PHASES = ['found', 'frame', 'walls', 'finish', 'out'];      // the order money is needed in

/* bathrooms, kitchens and air-conditioned rooms, from the room names; assumed where a plan has no such names */
function wetRooms(Fs){
  let baths = [], kits = [], ac = 0, assumed = false;
  const all = Fs.map(F => realRooms(F.rooms)), anyKit = all.flat().some(r => r.kind === 'kitchen');
  all.forEach((rs, i) => {
    const b = rs.filter(r => r.kind === 'bath'), k = rs.filter(r => r.kind === 'kitchen'), A = Fs[i].A;
    if (b.length) baths.push(...b);
    else { assumed = true; for (let n = Math.max(1, Math.round(A / RULES.bathPerM2)); n > 0; n--) baths.push({A: RULES.bathA, P: RULES.bathP}); }
    kits.push(...k);
    if (!anyKit && i === 0){ assumed = true; kits.push({A: RULES.kitA, P: RULES.kitP}); }
    ac += b.length || k.length ? rs.filter(r => !r.kind && r.A >= RULES.acMinRoom).length : Math.max(1, Math.round(A / RULES.acPerM2));
  });
  return {baths, kits, ac, assumed};
}

/* o: {N, H, hordi, T, b, d, a, ftype, soil, dig, raftT, stripW, stripD, blockM2, gypKg, gypBag, ready, yard, stone,
   insul: 'none'|'roof'|'all', sewer: 'septic'|'net'|'none', labOn, look: 'modern'|'classic'|'simple', yard, quality: 'eco'|'mid'|'good', P:{prices for medium quality}} */
function estimate(B, o){
  const Fs = B.floors, F0 = Fs[0], N = o.N, H = o.H, T = o.T, b = o.b, a = o.a;
  const d = Math.max(o.d, T), Nc = B.colPts.length, P = o.P;
  const sum = fn => Fs.reduce((s, F, i) => s + fn(F, i), 0);
  const builtArea = sum(F => F.A), clearH = H - d;

  /* ---- doors & windows (same rules as the 3D view) ---- */
  let lintelV = 0, winA = 0, winN = 0, mainDoor = 0, intDoor = 0, balc = 0, opExt = 0, opInt = 0;
  Fs.forEach((F, fl) => F.runs.forEach(r => openingsFor(r, fl, r === F.front, B.colPts).forEach(op => {
    const ar = (op.s1 - op.s0) * (op.y1 - op.y0);
    lintelV += (op.s1 - op.s0 + .4) * .2 * (r.ext ? .2 : .15);        // 20 cm bearing on each side
    if (op.type === 'win' || op.type === 'bdoor'){ winA += ar; winN++; opExt += ar; if (op.type === 'bdoor') balc++; }
    else if (op.type === 'door'){ mainDoor++; opExt += ar; }
    else { if (op.type === 'gap') intDoor++; opInt += ar; }
  })));

  /* ---- stairs: flights between floors, and one more to the roof with its stair house ---- */
  const flights = N - 1 + (B.roofStair ? 1 : 0), ps = B.roofStair ? B.stair : null;
  const pentA = ps ? (ps.x1 - ps.x0) * (ps.y1 - ps.y0) * U * U : 0, pentWall = ps ? 2 * (ps.x1 - ps.x0 + ps.y1 - ps.y0) * U * RULES.pentH - .9 * 2.1 : 0;
  if (ps) intDoor++;

  /* ---- foundations ---- */
  const E = [];        // [key, count-for-label, m³, kg steel per m³]
  const loadPerM2 = o.hordi ? RULES.loadHordi : RULES.loadSolid;
  const wallLen0 = F0.Pext + F0.Pint;
  // column side grows with the load it carries (5 cm steps); the entered size is the minimum
  const colSide = B.colPts.map((p, i) => Math.max(a, Math.ceil(Math.sqrt(B.trib[i] * loadPerM2 / RULES.colStress) * 20 - 1e-9) / 20));
  const sideAt = new Map(B.colPts.map((p, i) => [p.join(','), colSide[i]]));
  const colArea = pts => pts.reduce((s, p) => s + sideAt.get(p.join(',')) ** 2, 0);
  let footings = [], excav = 0, wpFound = 0, belowGround = 0, neckH;
  if (o.ftype === 'isolated'){
    footings = B.colPts.map((p, i) => {
      const load = Math.max(4, B.trib[i]) * loadPerM2 * 1.1;
      const Bf = Math.max(1, Math.ceil(Math.sqrt(load / o.soil) * 10) / 10), h = Bf <= 1.6 ? .45 : Bf <= 2.4 ? .55 : .65;
      return {p, B: Bf, h};
    });
    const vF = footings.reduce((s, q) => s + q.B * q.B * q.h, 0), vB = footings.reduce((s, q) => s + (q.B + .2) ** 2 * .1, 0);
    const tieV = B.tieLen * .3 * .5;
    E.push(['found', footings.length, vF, 85], ['blind', 0, vB, 0], ['tie', 0, tieV, 120]);
    excav = footings.reduce((s, q) => s + (q.B + .6) ** 2 * o.dig, 0) + B.tieLen * .9 * .8;
    wpFound = B.tieLen * 1.2;
    neckH = Math.max(.5, o.dig - .5) + .45;
    belowGround = vF + vB + tieV;
  } else if (o.ftype === 'raft'){
    const Af = B.union.A + B.union.Pext * .5 + 1;
    E.push(['found', 0, Af * o.raftT, 90], ['blind', 0, Af * .1, 0]);
    excav = (Af + B.union.Pext * .5) * (o.raftT + .4);
    wpFound = Af + B.union.Pext * o.raftT;
    neckH = .75; belowGround = Af * (o.raftT + .1);
  } else {
    E.push(['found', 0, wallLen0 * o.stripW * o.stripD, 75], ['blind', 0, wallLen0 * (o.stripW + .2) * .1, 0]);
    excav = wallLen0 * (o.stripW + .6) * o.dig;
    wpFound = wallLen0 * 1.2;
    neckH = Math.max(.5, o.dig - o.stripD) + .45; belowGround = wallLen0 * (o.stripW * o.stripD + (o.stripW + .2) * .1);
  }
  const neckV = colArea(B.colPts) * neckH;
  E.push(['neck', 0, neckV, 180], ['ground', 0, F0.A * .1, 40]);

  /* ---- frame (floor by floor) ---- */
  const slabA = sum(F => F.slabCells.length * U * U), roofA = sum(F => F.roofCells.length * U * U);
  const parapetLen = sum(F => F.parapet.reduce((s, r) => s + r.len, 0));
  E.push(['col', Nc, sum(F => colArea(F.cols)) * (H - T), 180]);
  E.push(['beam', 0, sum(F => F.beamLen) * b * (d - T), 140]);
  if (o.hordi) E.push(['hordi', 0, slabA * Math.max(.06, T - .154), 110]);
  else E.push(['slab', 0, slabA * T, 100]);
  if (flights) E.push(['stair', 0, flights * RULES.stairM3 * H / 3.2, 110]);
  if (ps) E.push(['pent', 0, pentA * .15 + 4 * .25 * .25 * RULES.pentH, 120]);
  if (balc) E.push(['balc', 0, balc * RULES.balconyW * RULES.balconyD * .18, 110]);
  E.push(['lintel', 0, lintelV, 90]);
  E.push(['screed', 0, roofA * .08, 0]);
  const yardLen = o.yard ? yardWallLen(B.lot, B.union.bbox) : 0;
  if (o.yard) E.push(['yard', 0, yardLen * .6 * .4, 50]);

  let conc = 0, steel = 0; const bars = {8: 0, 10: 0, 12: 0, 16: 0};
  const rows = E.map(([k, n, vol, ratio]) => {
    const vw = vol * WASTE.conc, s = vol * ratio * WASTE.steel; conc += vw; steel += s;
    if (DIST[k]) for (const dia in DIST[k]) bars[dia] += s * DIST[k][dia];
    return {k, n, vol: vw, s};
  });

  /* ---- walls & finishes (real opening areas) ---- */
  const extWall = Math.max(0, sum(F => F.Pext) * clearH - opExt), intWall = Math.max(0, sum(F => F.Pint) * clearH - opInt);
  const yardWall = yardLen * 1.8;
  const outerArea = extWall + parapetLen * .95 + pentWall, blockArea = outerArea + intWall + yardWall;
  const blocks20 = (outerArea + yardWall) * o.blockM2 * WASTE.block, blocks15 = intWall * o.blockM2 * WASTE.block, blocks = blocks20 + blocks15;
  const hordiBlocks = o.hordi ? slabA * .85 * RULES.hordiBlocksM2 * WASTE.hordi : 0;
  const facadeArea = Math.max(0, sum(F => F.Pext) * H + parapetLen * 1.4 - opExt) + pentWall;

  // stone: the whole facade, or only the bay around the entrance
  const bayArea = o.look === 'classic' || o.look === 'simple' ? 0 : entranceBay(Fs, B.colPts).reduce((s, q) => s + (q.s1 - q.s0) * H - q.holes.reduce((t, o) => t + (o.s1 - o.s0) * (o.y1 - o.y0), 0), 0);
  const cladArea = o.stone || o.look === 'classic' ? facadeArea : bayArea;

  /* ---- bathrooms & kitchen ---- */
  const wet = wetRooms(Fs), doorA = .9 * 2.1;
  const kitLen = wet.kits.reduce((s, k) => s + Math.min(RULES.kitMax, k.P * RULES.kitShare), 0);
  const wallTile = wet.baths.reduce((s, r) => s + Math.max(0, r.P * Math.min(RULES.bathTileH, clearH) - doorA), 0) + kitLen * RULES.kitTileH;
  const wpWet = wet.baths.reduce((s, r) => s + r.A + r.P * .3, 0);

  /* ---- stairs: treads + risers of a 1.2 m wide flight, and its landing ---- */
  const steps = Math.ceil(H / .17), stairTile = flights * (steps * (.3 + .17) * 1.2 + 1.2 * 2.5), stairRail = flights * steps * Math.hypot(.3, .17);

  const gypArea = Math.max(0, sum(F => F.Pext + 2 * F.Pint) * (H - T) - opExt - 2 * opInt + builtArea - wallTile) + pentWall + pentA;
  const gypBags = gypArea * o.gypKg * WASTE.gyp / Math.max(1, o.gypBag);
  const yardPave = o.yard ? Math.max(0, (B.lot.x1 - B.lot.x0) * (B.lot.z1 - B.lot.z0) - F0.A) : 0;

  /* ---- what each phase needs (used to split a material's cost between the phases) ---- */
  const FOUND = new Set(['found', 'blind', 'tie', 'neck', 'ground']);
  const byPhase = fn => rows.reduce((m, r) => { const p = r.k === 'yard' ? 'out' : FOUND.has(r.k) ? 'found' : 'frame'; m[p] = (m[p] || 0) + fn(r); return m; }, {});
  const concBy = byPhase(r => r.vol), steelBy = byPhase(r => r.s);
  const total_ = m => Object.values(m).reduce((s, x) => s + x, 0);
  // mortar (m³): block joints, render, tile bedding. 8 bags of cement per m³, 5 for the leaner floor bed
  const mortar = {walls: outerArea * .022 + intWall * .016, finish: facadeArea * .02 + wallTile * .02, out: yardWall * (.022 + 2 * .02)};
  const bed = {finish: (builtArea + stairTile) * .04, out: yardPave * .04};
  const cementBy = {}, sandBy = {};
  PHASES.forEach(p => {
    const c = o.ready ? 0 : concBy[p] || 0, m = mortar[p] || 0, d2 = bed[p] || 0;
    cementBy[p] = (m * 8 + d2 * 5) * WASTE.cement + c * 7;
    sandBy[p] = ((m + d2) * 1.1 * WASTE.cement + c * .45) * WASTE.sand;
  });
  const gravelBy = {found: F0.A * .15 + (o.ready ? 0 : (concBy.found || 0) * .85), frame: o.ready ? 0 : (concBy.frame || 0) * .85, out: o.ready ? 0 : (concBy.out || 0) * .85};
  const backfill = Math.max(0, excav - belowGround - neckV * .6);
  const wpBy = {found: wpFound, walls: roofA + parapetLen * .3, finish: wpWet};
  const insul = o.insul || 'none', labOn = !!o.labOn;

  // [key, quantity, unit, price, phase or {phase: share}]
  const groups = [
    ['struct', [
      ['dig', excav, 'm3', P.dig, 'found'], ['backfill', backfill, 'm3', P.dig, 'found'],
      o.ready && ['ready', conc, 'm3', P.concrete, concBy], ['steel', steel / 1000, 't', P.steel, steelBy],
      o.hordi && ['hordi', hordiBlocks, 'pcs', P.hordi, 'frame'],
      [o.ready ? 'subbase' : 'gravel', total_(gravelBy), 'm3', P.gravel, gravelBy], ['wp', total_(wpBy), 'm2', P.wp, wpBy],
    ]],
    ['walls', [
      ['block', blocks20, 'pcs', P.block, {walls: outerArea, out: yardWall}], blocks15 > 0 && ['block2', blocks15, 'pcs', P.block2, 'walls'],
      ['cement', total_(cementBy), 'bag', P.cement, cementBy], ['sand', total_(sandBy), 'm3', P.sand, sandBy],
      insul !== 'none' && ['insR', roofA, 'm2', P.insR, 'walls'], insul === 'all' && ['insW', facadeArea, 'm2', P.insW, 'walls'],
      ['gyp', gypBags, 'bag', P.gyp, 'finish'], cladArea > 0 && ['clad', cladArea, 'm2', P.clad, 'finish'],
      ['tile', builtArea * WASTE.tile, 'm2', P.tile, 'finish'], ['wtile', wallTile * WASTE.tile, 'm2', P.wtile, 'finish'],
      flights > 0 && ['stairtile', stairTile * WASTE.tile, 'm2', P.stair, 'finish'],
      ['paint', gypArea * .25 * WASTE.paint, 'L', P.paint, 'finish'],
    ]],
    ['serv', [
      ['win', winA, 'm2', P.win, 'finish'], ['door', intDoor, 'pcs', P.door, 'finish'], ['mdoor', mainDoor, 'pcs', P.mdoor, 'finish'],
      balc && ['rail', balc * (RULES.balconyW + 2 * RULES.balconyD), 'm', P.rail, 'finish'], flights > 0 && ['srail', stairRail, 'm', P.srail, 'finish'],
      ['elec', builtArea, 'm2', P.elec, {walls: 1, finish: 1}], ['plumb', builtArea, 'm2', P.plumb, {walls: 1, finish: 1}], ['tank', 2, 'pcs', P.tank, 'finish'],
      ['san', wet.baths.length, 'set', P.san, 'finish'], ['kit', kitLen, 'm', P.kit, 'finish'], ['ac', wet.ac, 'pcs', P.ac, 'finish'],
    ]],
    ['out', [
      ['permit', builtArea, 'm2', P.permit, 'found'],
      o.sewer === 'septic' && ['septic', 1, 'pcs', P.septic, 'out'], o.sewer === 'net' && ['sewer', 1, 'pcs', P.sewer, 'out'],
      B.park && ['carport', (B.park.x1 - B.park.x0) * (B.park.z1 - B.park.z0), 'm2', P.carport, 'out'],
      o.yard && ['gate', 1, 'pcs', P.gate, 'out'], o.yard && ['yardtile', yardPave * WASTE.tile, 'm2', P.tile, 'out'],
    ]],
    ['lab', [
      labOn && ['lab_frame', conc, 'm3', P.lab_frame, concBy],
      labOn && ['lab_block', blockArea, 'm2', P.lab_block, {walls: outerArea + intWall, out: yardWall}],
      labOn && ['lab_gyp', gypArea, 'm2', P.lab_gyp, 'finish'],
      labOn && ['lab_render', facadeArea + yardWall * 2, 'm2', P.lab_render, {finish: facadeArea, out: yardWall * 2}],
      labOn && ['lab_tile', builtArea + wallTile + stairTile + yardPave, 'm2', P.lab_tile, {finish: builtArea + wallTile + stairTile, out: yardPave}],
      labOn && ['lab_paint', gypArea, 'm2', P.lab_paint, 'finish'],
      P.labor > 0 && ['labor', builtArea, 'm2', P.labor, {found: 1, frame: 3, walls: 2, finish: 4}],
    ]],
  ].map(([k, items]) => {
    const list = items.filter(Boolean).map(([mk, q, u, p0, ph]) => { const p = p0 * qualityFactor(mk, o.quality); return {k: mk, q, u, p, c: q * p, ph}; });
    return {k, list, sum: list.reduce((s, m) => s + m.c, 0)};
  }).filter(g => g.list.length);
  const total = groups.reduce((s, g) => s + g.sum, 0);

  /* ---- money needed in each phase ---- */
  const pay = Object.fromEntries(PHASES.map(p => [p, 0]));
  groups.forEach(g => g.list.forEach(m => {
    if (typeof m.ph === 'string'){ pay[m.ph] += m.c; return; }
    const s = total_(m.ph); if (s > 0) for (const p in m.ph) pay[p] += m.c * m.ph[p] / s;
  }));
  const phases = PHASES.map(k => ({k, c: pay[k]})).filter(p => p.c > 0);

  const warnings = [];
  if (!B.lot.fits) warnings.push('lot');
  if (o.garage && !B.park) warnings.push('park');
  if (N >= RULES.tallFrom) warnings.push('tall');
  if (Fs.some(F => F.cells.some(c => !F0.cellSet.has(c.join(','))))) warnings.push('overhang');
  if (footings.some((q, i) => footings.some((r, j) => j > i
      && Math.abs(q.p[0] - r.p[0]) * U < (q.B + r.B) / 2 && Math.abs(q.p[1] - r.p[1]) * U < (q.B + r.B) / 2))) warnings.push('footings');

  return {
    colSide, warnings, phases, hasLabor: groups.some(g => g.k === 'lab' && g.sum > 0),
    wet: {baths: wet.baths.length, kits: wet.kits.length, ac: wet.ac, assumed: wet.assumed},
    N, builtArea, areas: Fs.map(F => F.A), Pext: sum(F => F.Pext), Pint: sum(F => F.Pint), Nc, winN, doors: intDoor + mainDoor,
    footings, rows, bars, groups, total, lo: total * RULES.rangeLo, hi: total * RULES.rangeHi,
    conc, steel, blocks, gypBags, d, timeline: timeline(builtArea / N, N),
  };
}

/* rough durations in weeks, with overlapping phases */
function timeline(A, N){
  const rows = [];
  const add = (k, d, s) => { rows.push({k, d, s}); return s + d; };
  const fEnd = add('dig', 2 + A / 150, 0);
  const frameD = N * (2.5 + A / 200);                          add('frame', frameD, fEnd);
  const wallS = fEnd + frameD * .6, wallD = N * (1.2 + A / 250); add('walls', wallD, wallS);
  const mepS = wallS + wallD * .5, mepD = 2 + N;                add('mep', mepD, mepS);
  const plS = mepS + 1, plD = N * (1.5 + A / 250);              add('plaster', plD, plS);
  const finS = plS + plD * .6, finD = N * (2 + A / 200);        add('finish', finD, finS);
  return {rows, total: Math.max(...rows.map(r => r.s + r.d))};
}
