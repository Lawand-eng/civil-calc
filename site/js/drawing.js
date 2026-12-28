/* Printable floor plans: walls, openings, stair, columns on an A-B-C / 1-2-3 grid, dimensions.
   Pure: planSVG(building, floor, info) -> SVG text. Everything inside is in centimetres of the real house.
   info: {title, floor, colSide, note, m2, up, label(room, index)} */
function planSVG(B, f, info){
  const F = B.floors[f], bb = B.union.bbox, C = 100 * U, esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const x0 = bb.minX * C, x1 = bb.maxX * C, y0 = bb.minY * C, y1 = bb.maxY * C, out = [], n1 = v => Math.round(v * 10) / 10;
  const rect = (x, y, w, h, a) => out.push(`<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" ${a}/>`);
  const line = (a, b, c, d, s) => out.push(`<line x1="${n1(a)}" y1="${n1(b)}" x2="${n1(c)}" y2="${n1(d)}" ${s}/>`);
  const text = (x, y, s, size, a = '') => out.push(`<text x="${n1(x)}" y="${n1(y)}" font-size="${size}" text-anchor="middle" ${a}>${esc(s)}</text>`);
  const thin = 'stroke="#111" stroke-width="1.6"', num = v => String(Math.round(v * 100) / 100);
  // along/across a wall run -> page coordinates
  const at = (r, s, off) => r.o === 'h' ? [r.a * C + s * 100, r.fixed * C + off] : [r.fixed * C + off, r.a * C + s * 100];
  const strip = (r, s0, s1, o0, o1, a) => { const p = at(r, s0, o0), q = at(r, s1, o1); rect(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]), a); };

  /* column axes: 1, 2, 3 across the top and A, B, C down the side */
  const gx = [...new Set(B.colPts.map(p => p[0]))].sort((a, b) => a - b), gy = [...new Set(B.colPts.map(p => p[1]))].sort((a, b) => a - b);
  const ax = 'stroke="#c0392b" stroke-width="1" stroke-dasharray="22 6 4 6" opacity=".75"';
  gx.forEach((g, i) => { line(g * C, y0 - 205, g * C, y1 + 40, ax); out.push(`<circle cx="${g * C}" cy="${y0 - 230}" r="25" fill="#fff" stroke="#c0392b" stroke-width="2"/>`); text(g * C, y0 - 220, i + 1, 28, 'fill="#c0392b" font-weight="700"'); });
  gy.forEach((g, i) => { line(x0 - 205, g * C, x1 + 40, g * C, ax); out.push(`<circle cx="${x0 - 230}" cy="${g * C}" r="25" fill="#fff" stroke="#c0392b" stroke-width="2"/>`); text(x0 - 230, g * C + 10, String.fromCharCode(65 + i % 26), 28, 'fill="#c0392b" font-weight="700"'); });

  /* dimensions: axis to axis, then overall */
  const dim = (a, b, pos, across) => {
    if (b - a < 1) return; const tick = (p, q) => line(p - 6, q + 6, p + 6, q - 6, 'stroke="#111" stroke-width="2.4"');
    if (across){ line(a, pos, b, pos, thin); line(a, pos - 10, a, pos + 10, thin); line(b, pos - 10, b, pos + 10, thin); tick(a, pos); tick(b, pos); text((a + b) / 2, pos - 8, num((b - a) / 100), 24); }
    else { line(pos, a, pos, b, thin); line(pos - 10, a, pos + 10, a, thin); line(pos - 10, b, pos + 10, b, thin); tick(pos, a); tick(pos, b); text(pos - 8, (a + b) / 2, num((b - a) / 100), 24, `transform="rotate(-90 ${n1(pos - 8)} ${n1((a + b) / 2)})"`); }
  };
  for (let i = 1; i < gx.length; i++) dim(gx[i - 1] * C, gx[i] * C, y0 - 110, true); dim(x0, x1, y0 - 165, true);
  for (let i = 1; i < gy.length; i++) dim(gy[i - 1] * C, gy[i] * C, x0 - 110, false); dim(y0, y1, x0 - 165, false);

  /* stair: treads, landing and the way up (same geometry as the 3D view) */
  const st = B.stair;
  if (st){
    const L = (st.alongZ ? st.y1 - st.y0 : st.x1 - st.x0) * C, W = (st.alongZ ? st.x1 - st.x0 : st.y1 - st.y0) * C, n = 9, land = Math.min(110, W / 2), tr = Math.min(29, (L - 20 - land) / n), skip = L - 10 - n * tr - land;
    const p = (s, c) => { if (st.entry) s = L - s; return st.alongZ ? [st.x0 * C + c, st.y0 * C + s] : [st.x0 * C + s, st.y0 * C + c]; }, ln = (a, b, s = thin) => line(...a, ...b, s);
    for (let i = 0; i <= n; i++) ln(p(skip + i * tr, 8), p(skip + i * tr, W - 8)); ln(p(skip, W / 2), p(skip + n * tr, W / 2), 'stroke="#111" stroke-width="5"');
    const a = p(skip - 5, W / 4), b = p(skip + n * tr + land / 2, W / 4), d = p(skip + n * tr + land / 2, W * .75), e = p(skip + tr, W * .75);
    out.push(`<path d="M${a} L${b} L${d} L${e}" fill="none" stroke="#1f5f99" stroke-width="3" marker-end="url(#arr)"/><circle cx="${n1(a[0])}" cy="${n1(a[1])}" r="6" fill="#1f5f99"/>`);
  }

  /* walls with their openings */
  const wall = 'fill="#4a4a4a"';
  F.runs.forEach(r => {
    const h = r.ext ? 10 : 7.5; let c = -h / 100;
    openingsFor(r).forEach(o => { if (o.s0 > c) strip(r, c, o.s0, -h, h, wall); c = o.s1; }); strip(r, c, r.len + h / 100, -h, h, wall);
  });
  F.runs.forEach(r => openingsFor(r).forEach(o => {
    const h = r.ext ? 10 : 7.5, w = (o.s1 - o.s0) * 100;
    if (o.type === 'pass') return;
    if (o.type === 'win'){ strip(r, o.s0, o.s1, -h, h, 'fill="#fff" stroke="#111" stroke-width="1.6"'); line(...at(r, o.s0, -2.5), ...at(r, o.s1, -2.5), thin); line(...at(r, o.s0, 2.5), ...at(r, o.s1, 2.5), thin); }
    else {                                                    // leaf and swing; outside doors open inwards
      const d = r.ext ? -r.out : o.side || 1, a = at(r, o.s0, d * h), b = at(r, o.s0, d * (h + w)), e = at(r, o.s1, d * h), sweep = (r.o === 'h') === (d > 0) ? 0 : 1;
      if (o.type === 'bdoor'){ strip(r, o.s0, o.s1, -h, h, 'fill="#fff" stroke="#111" stroke-width="1.6"'); line(...at(r, o.s0, 0), ...at(r, o.s1, 0), thin); strip(r, o.s0 - .9, o.s1 + .9, r.out * h, r.out * 140, 'fill="none" stroke="#111" stroke-width="2"'); return; }
      line(...a, ...b, 'stroke="#111" stroke-width="4"'); out.push(`<path d="M${b.map(n1)} A${n1(w)} ${n1(w)} 0 0 ${sweep} ${e.map(n1)}" fill="none" stroke="#111" stroke-width="1.2"/>`);
    }
    const m = at(r, (o.s0 + o.s1) / 2, (r.ext ? r.out : -(o.side || 1)) * 26);
    text(m[0], m[1] + 5, num(o.s1 - o.s0), 14, 'fill="#1f5f99"');
  }));

  /* columns */
  const on = new Set(F.cols.map(p => p.join(',')));
  B.colPts.forEach((p, i) => { if (on.has(p.join(','))){ const s = info.colSide[i] * 100; rect(p[0] * C - s / 2, p[1] * C - s / 2, s, s, 'fill="#000"'); } });

  /* rooms */
  F.rooms.forEach((r, i) => {
    let cx = (r.x + r.w / 2) * C, cy = (r.y + r.h / 2) * C;
    if (st && cx > st.x0 * C && cx < st.x1 * C && cy > st.y0 * C && cy < st.y1 * C){      // move the name off the stair
      const free = [[(r.x * C + st.x0 * C) / 2, cy, st.x0 - r.x], [((r.x + r.w) * C + st.x1 * C) / 2, cy, r.x + r.w - st.x1], [cx, (r.y * C + st.y0 * C) / 2, st.y0 - r.y], [cx, ((r.y + r.h) * C + st.y1 * C) / 2, r.y + r.h - st.y1]].sort((a, b) => b[2] - a[2])[0];
      if (free[2] >= 1){ cx = free[0]; cy = free[1]; }
    }
    const k = Math.max(.55, Math.min(1, Math.min(r.w * 1.2, r.h * 1.6) / 9)), halo = 'paint-order="stroke" stroke="#fff" stroke-width="6"';
    text(cx, cy - 8 * k, info.label(r, i), n1(27 * k), `font-weight="700" ${halo}`); text(cx, cy + 20 * k, `${num(r.w * U)} × ${num(r.h * U)}`, n1(20 * k), halo); text(cx, cy + 44 * k, `${num(r.w * r.h * U * U)} ${info.m2}`, n1(18 * k), `fill="#555" ${halo}`);
  });

  /* title, scale bar, note */
  const by = y1 + (f > 0 ? 175 : 75), mx = (x0 + x1) / 2;
  text(mx, by + 42, `${info.title} — ${info.floor}`, 34, 'font-weight="700"');
  for (let i = 0; i < 5; i++) rect(x0 + i * 100, by + 72, 100, 10, `fill="${i % 2 ? '#fff' : '#111'}" stroke="#111" stroke-width="1.5"`);
  [0, 5].forEach(i => text(x0 + i * 100, by + 104, i + ' m', 18)); text(mx, by + 132, info.note, 18, 'fill="#8a2f22"');
  const vx = x0 - 275, vy = y0 - 275, vw = x1 - x0 + 340, vh = by + 155 - vy;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n1(vx)} ${n1(vy)} ${n1(vw)} ${n1(vh)}" direction="ltr" font-family="Vazirmatn, Tahoma, sans-serif" fill="#111"><defs><marker id="arr" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#1f5f99"/></marker></defs><rect x="${n1(vx)}" y="${n1(vy)}" width="${n1(vw)}" height="${n1(vh)}" fill="#fff"/>${out.join('')}</svg>`;
}
