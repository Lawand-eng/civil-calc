/* Finds the rooms in a picture of a floor plan. Pure: works on {data, width, height} pixels
   (canvas ImageData), so tests/index.html can run it on a drawn plan.

   1. dark pixels = lines (Otsu threshold)
   2. drop thin lines (text, dimensions, hatching) — keep only wall-thick strokes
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
  let wall = new Uint8Array(N);
  for (let i = 0; i < N; i++) wall[i] = grey[i] <= thr ? 1 : 0;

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
  wall = morph(morph(wall, rThin, false), rThin, true);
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
  return {rooms, roomCount: n, threshold: thr};
}
