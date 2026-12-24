/* Quantity take-off and cost. Pure: estimate(building, options) -> numbers, no page access,
   so tests/index.html can check it. All the engineering rules of thumb live here. */

const KGM = {8: .395, 10: .617, 12: .888, 16: 1.578};       // kg per metre of bar
const DIST = {      // how each element's steel splits by bar size
  found: {16: .6, 12: .4}, tie: {16: .7, 8: .3}, neck: {16: .75, 8: .25}, ground: {8: 1}, col: {16: .75, 8: .25},
  beam: {16: .6, 12: .2, 8: .2}, slab: {12: .85, 10: .15}, hordi: {12: .65, 8: .35}, stair: {12: .7, 10: .3}, balc: {12: .7, 10: .3}, yard: {12: .6, 8: .4}
};
const WASTE = {conc: 1.03, steel: 1.07, block: 1.05, hordi: 1.04, gyp: 1.12, cement: 1.05, sand: 1.1, tile: 1.1, paint: 1.1};
const RULES = {
  loadHordi: 1.15, loadSolid: 1.3,   // t/m² per suspended slab incl. finishes, walls and live load
  hordiBlocksM2: 8.5,                // hollow blocks per m² of slab (85 % of the slab; the rest is solid band at beams)
  stairM3: 2.5, balconyW: 3.2, balconyD: 1.3,
  rangeLo: .88, rangeHi: 1.15,       // an assumption, not measured on real houses
  colStress: 1000,                   // t carried per m² of column section (about 10 MPa, service load)
  tallFrom: 4,                       // from this many floors: warn that a structural design is needed
};

/* o: {N, H, hordi, T, b, d, a, ftype, soil, dig, raftT, stripW, stripD, blockM2, gypKg, gypBag, ready, yard, stone, P:{prices}} */
function estimate(B, o){
  const Fs = B.floors, F0 = Fs[0], N = o.N, H = o.H, T = o.T, b = o.b, a = o.a;
  const d = Math.max(o.d, T), Nc = B.colPts.length, P = o.P;
  const W = (B.union.bbox.maxX - B.union.bbox.minX) * U, D = (B.union.bbox.maxY - B.union.bbox.minY) * U;
  const sum = fn => Fs.reduce((s, F, i) => s + fn(F, i), 0);
  const builtArea = sum(F => F.A), clearH = H - d;

  /* ---- doors & windows (same rules as the 3D view) ---- */
  let winA = 0, winN = 0, mainDoor = 0, intDoor = 0, balc = 0, opExt = 0, opInt = 0;
  Fs.forEach((F, fl) => F.runs.forEach(r => openingsFor(r, fl, r === F.front, B.colPts).forEach(op => {
    const ar = (op.s1 - op.s0) * (op.y1 - op.y0);
    if (op.type === 'win' || op.type === 'bdoor'){ winA += ar; winN++; opExt += ar; if (op.type === 'bdoor') balc++; }
    else if (op.type === 'door'){ mainDoor++; opExt += ar; }
    else { intDoor++; opInt += ar; }
  })));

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
  if (N > 1) E.push(['stair', 0, (N - 1) * RULES.stairM3, 110]);
  if (balc) E.push(['balc', 0, balc * RULES.balconyW * RULES.balconyD * .18, 110]);
  E.push(['screed', 0, roofA * .08, 0]);
  const yardLen = o.yard ? 2 * (W + 7 + D + 9) - 3.2 : 0;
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
  const blockArea = extWall + intWall + parapetLen * .95 + yardWall;
  const blocks = blockArea * o.blockM2 * WASTE.block;
  const hordiBlocks = o.hordi ? slabA * .85 * RULES.hordiBlocksM2 * WASTE.hordi : 0;
  const gypArea = sum(F => F.Pext + 2 * F.Pint) * (H - T) - opExt - 2 * opInt + builtArea;
  const gypBags = gypArea * o.gypKg * WASTE.gyp / Math.max(1, o.gypBag);
  const facadeArea = Math.max(0, sum(F => F.Pext) * H + parapetLen * 1.4 - opExt);
  const mortar = (blockArea * .022 + facadeArea * .02 + yardWall * 2 * .02) * WASTE.cement;
  const cementBags = mortar * 8 + (o.ready ? 0 : conc * 7);
  const sand = (mortar * 1.1 + (o.ready ? 0 : conc * .45)) * WASTE.sand;
  const gravel = (o.ready ? 0 : conc * .85) + F0.A * .15;
  const yardPave = o.yard ? Math.max(0, (W + 7) * (D + 9) - F0.A) : 0;
  const backfill = Math.max(0, excav - belowGround - neckV * .6);
  const wpArea = roofA + parapetLen * .3 + wpFound;

  const groups = [
    ['struct', [
      ['dig', excav, 'm3', P.dig], ['backfill', backfill, 'm3', P.dig],
      o.ready && ['ready', conc, 'm3', P.concrete], ['steel', steel / 1000, 't', P.steel],
      o.hordi && ['hordi', hordiBlocks, 'pcs', P.hordi],
      [o.ready ? 'subbase' : 'gravel', gravel, 'm3', P.gravel], ['wp', wpArea, 'm2', P.wp],
    ]],
    ['walls', [
      ['block', blocks, 'pcs', P.block], ['cement', cementBags, 'bag', P.cement], ['sand', sand, 'm3', P.sand],
      ['gyp', gypBags, 'bag', P.gyp], o.stone && ['clad', facadeArea, 'm2', P.clad], ['tile', builtArea * WASTE.tile, 'm2', P.tile],
      o.yard && ['yardtile', yardPave, 'm2', P.tile], ['paint', gypArea * .25 * WASTE.paint, 'L', P.paint],
    ]],
    ['serv', [
      ['win', winA, 'm2', P.win], ['door', intDoor, 'pcs', P.door], ['mdoor', mainDoor, 'pcs', P.mdoor],
      balc && ['rail', balc * (RULES.balconyW + 2 * RULES.balconyD), 'm', P.rail],
      ['elec', builtArea, 'm2', P.elec], ['plumb', builtArea, 'm2', P.plumb], ['tank', 2, 'pcs', P.tank],
      P.labor > 0 && ['labor', builtArea, 'm2', P.labor],
    ]],
  ].map(([k, items]) => {
    const list = items.filter(Boolean).map(([mk, q, u, p]) => ({k: mk, q, u, p, c: q * p}));
    return {k, list, sum: list.reduce((s, m) => s + m.c, 0)};
  });
  const total = groups.reduce((s, g) => s + g.sum, 0);

  const warnings = [];
  if (N >= RULES.tallFrom) warnings.push('tall');
  if (Fs.some(F => F.cells.some(c => !F0.cellSet.has(c.join(','))))) warnings.push('overhang');
  if (footings.some((q, i) => footings.some((r, j) => j > i
      && Math.abs(q.p[0] - r.p[0]) * U < (q.B + r.B) / 2 && Math.abs(q.p[1] - r.p[1]) * U < (q.B + r.B) / 2))) warnings.push('footings');

  return {
    colSide, warnings,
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
