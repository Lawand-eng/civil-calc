/* Finds the rooms in a picture of a floor plan. Pure: works on {data, width, height} pixels
   (canvas ImageData), so tests/index.html can run it on a drawn plan.

   1. dark pixels = lines (Otsu threshold)
   2. two readings of the walls: (a) thick solid strokes, thin lines dropped;
      (b) walls drawn as two thin parallel lines (common in CAD), filled in between.
      The reading that separates more rooms wins.
   3. close door openings (up to ~1.1 m) so every room is a closed shape
   4. the free space touching the picture border is outside; every other free area is a room
   5. rooms are laid on the 0.5 m grid and cut into rectangles (the plan editor's room shape)

   pxPerM: picture pixels per metre (picture width in px ÷ real width in m). */
function detectRooms(img, pxPerM, opts = {}){
  const W = img.width, H = img.height, N = W * H, d = img.data;
  const minRoomM2 = opts.minRoomM2 ?? 1.5, doorM = opts.doorM ?? 1.1;

  // 1. grey + Otsu threshold
  const grey = new Uint8Array(N), hist = new Array(256).fill(0);
  for (let i = 0; i < N; i++){
    const a = d[i * 4 + 3] / 255;   // transparent = white paper
    const g = Math.round((.299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]) * a + 255 * (1 - a));
    grey[i] = g; hist[g]++;
  }
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, thr = 128;
  for (let i = 0; i < 256; i++){
    wB += hist[i]; if (!wB) continue; const wF = N - wB; if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) ** 2;
    if (between > best){ best = between; thr = i; }
  }
  const lines = new Uint8Array(N); let dark = 0;
  for (let i = 0; i < N; i++) dark += lines[i] = grey[i] <= thr ? 1 : 0;
  if (dark > N / 2) for (let i = 0; i < N; i++) lines[i] ^= 1;      // light lines on a dark background

  // square-window erode / dilate with an integral image (fast for any radius)
  const morph = (m, r, dilate) => {
    if (r < 1) return m;
    const S = new Int32Array((W + 1) * (H + 1)), out = new Uint8Array(N);
    for (let y = 0; y < H; y++){ let row = 0;
      for (let x = 0; x < W; x++){ row += m[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; } }
    for (let y = 0; y < H; y++){
      const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      for (let x = 0; x < W; x++){
        const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
        const s = S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0];
        out[y * W + x] = dilate ? (s > 0 ? 1 : 0) : (s === (y1 - y0) * (x1 - x0) ? 1 : 0);
      }
    }
    return out;
  };
  // 2. remove strokes thinner than ~6 cm (but never less than 1 px)
  const rThin = Math.max(1, Math.round(.03 * pxPerM));
  const open = m => morph(morph(m, rThin, false), rThin, true);
  // drop separate blobs smaller than 1.2 m (letters and symbols that got filled in)
  const dropSmall = m => {
    const seen = new Uint8Array(N), lim = 1.2 * pxPerM;
    for (let i = 0; i < N; i++) if (m[i] && !seen[i]){
      const q = [i]; seen[i] = 1; let x0 = W, x1 = 0, y0 = H, y1 = 0;
      for (let k = 0; k < q.length; k++){
        const j = q[k], x = j % W, y = (j - x) / W;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        if (x > 0 && m[j - 1] && !seen[j - 1]){ seen[j - 1] = 1; q.push(j - 1); }
        if (x < W - 1 && m[j + 1] && !seen[j + 1]){ seen[j + 1] = 1; q.push(j + 1); }
        if (y > 0 && m[j - W] && !seen[j - W]){ seen[j - W] = 1; q.push(j - W); }
        if (y < H - 1 && m[j + W] && !seen[j + W]){ seen[j + W] = 1; q.push(j + W); }
      }
      if (Math.max(x1 - x0, y1 - y0) < lim) for (const j of q) m[j] = 0;
    }
    return m;
  };
  const rPair = Math.max(1, Math.round(.18 * pxPerM));              // fills walls up to ~35 cm thick
  const solid = roomsFrom(open(lines));
  const paired = roomsFrom(dropSmall(open(morph(morph(lines, rPair, true), rPair, false))));
  const best2 = !solid.roomCount || (paired.roomCount > solid.roomCount && paired.area >= solid.area * .7) ? paired : solid;
  return {...best2, threshold: thr};

  function roomsFrom(wall){
  // 3. close door gaps
  const rDoor = Math.max(1, Math.round(doorM / 2 * pxPerM));
  wall = morph(morph(wall, rDoor, true), rDoor, false);

  // 4. outside = free space reachable from the border; rooms = the other free areas
  const label = new Int32Array(N);   // 0 = free & unvisited, -1 = wall, -2 = outside, k>0 = room k
  for (let i = 0; i < N; i++) if (wall[i]) label[i] = -1;
  const stack = [];
  const fill = (start, val) => {
    let count = 0; stack.length = 0; stack.push(start); label[start] = val;
    while (stack.length){
      const i = stack.pop(); count++;
      const x = i % W, y = (i - x) / W;
      if (x > 0 && !label[i - 1]){ label[i - 1] = val; stack.push(i - 1); }
      if (x < W - 1 && !label[i + 1]){ label[i + 1] = val; stack.push(i + 1); }
      if (y > 0 && !label[i - W]){ label[i - W] = val; stack.push(i - W); }
      if (y < H - 1 && !label[i + W]){ label[i + W] = val; stack.push(i + W); }
    }
    return count;
  };
  for (let x = 0; x < W; x++){ if (!label[x]) fill(x, -2); if (!label[(H - 1) * W + x]) fill((H - 1) * W + x, -2); }
  for (let y = 0; y < H; y++){ if (!label[y * W]) fill(y * W, -2); if (!label[y * W + W - 1]) fill(y * W + W - 1, -2); }
  const minPx = minRoomM2 * pxPerM * pxPerM, keep = new Set();
  let next = 1;
  for (let i = 0; i < N; i++) if (!label[i]){ const k = next++; if (fill(i, k) >= minPx) keep.add(k); }

  // 5. lay on the 0.5 m grid: each cell takes the room covering most of it (walls don't count)
  const cell = .5 * pxPerM, cw = Math.floor(W / cell), ch = Math.floor(H / cell);
  const cellsOf = new Map();
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++){
    const votes = new Map(); let total = 0;
    for (let y = Math.floor(cy * cell); y < Math.floor((cy + 1) * cell); y++)
      for (let x = Math.floor(cx * cell); x < Math.floor((cx + 1) * cell); x++){
        total++; const k = label[y * W + x]; if (keep.has(k)) votes.set(k, (votes.get(k) || 0) + 1);
      }
    let bestK = 0, bestV = 0; votes.forEach((n, k) => { if (n > bestV){ bestV = n; bestK = k; } });
    if (bestK && bestV >= total * .3){ if (!cellsOf.has(bestK)) cellsOf.set(bestK, []); cellsOf.get(bestK).push([cx, cy]); }
  }
  // cut each room's cells into rectangles (rows first, then stack equal rows)
  const rooms = []; let n = 0;
  [...cellsOf.values()].sort((a, b) => (a[0][1] - b[0][1]) || (a[0][0] - b[0][0])).forEach(cells => {
    n++;
    const rows = new Map(); cells.forEach(([x, y]) => { if (!rows.has(y)) rows.set(y, []); rows.get(y).push(x); });
    const strips = [];
    [...rows.keys()].sort((a, b) => a - b).forEach(y => {
      const xs = rows.get(y).sort((a, b) => a - b); let s = xs[0];
      for (let i = 1; i <= xs.length; i++) if (i === xs.length || xs[i] !== xs[i - 1] + 1){ strips.push({x0: s, x1: xs[i - 1] + 1, y0: y, y1: y + 1}); s = xs[i]; }
    });
    const rects = [];
    strips.forEach(st => { const p = rects.find(o => o.x0 === st.x0 && o.x1 === st.x1 && o.y1 === st.y0); p ? p.y1 = st.y1 : rects.push({...st}); });
    rects.filter(r => (r.x1 - r.x0) >= 2 && (r.y1 - r.y0) >= 2)       // ignore slivers under 1 m
         .forEach(r => rooms.push({x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0, n}));
  });
  // walls that miss each other by one grid step (0.5 m) are one straight wall: move both to the longer one.
  // The mapping keeps the order of the edges, so rooms cannot start to overlap.
  const align = (pos, size, across) => {
    const w = new Map();
    rooms.forEach(r => [r[pos], r[pos] + r[size]].forEach(e => w.set(e, (w.get(e) || 0) + r[across])));
    const es = [...w.keys()].sort((a, b) => a - b), to = new Map();
    for (let i = 0; i < es.length; i++){
      if (es[i + 1] === es[i] + 1){ const k = w.get(es[i + 1]) > w.get(es[i]) ? es[i + 1] : es[i]; to.set(es[i], k); to.set(es[i + 1], k); i++; }
      else to.set(es[i], es[i]);
    }
    rooms.forEach(r => { const a = to.get(r[pos]), b = to.get(r[pos] + r[size]); r[pos] = a; r[size] = b - a; });
  };
  align('x', 'w', 'h'); align('y', 'h', 'w');
  return {rooms, roomCount: n, area: rooms.reduce((s, r) => s + r.w * r.h * .25, 0)};
  }
}
