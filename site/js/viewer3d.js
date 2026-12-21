/* 3D viewer. A classic script (so the site also opens from a double-clicked file);
   three.js itself is loaded with import() through the page's import map. */
(async () => {
  const A = 'three/addons/';
  const [THREE, {OrbitControls}, {Sky}, {EffectComposer}, {RenderPass}, {GTAOPass}, {OutputPass}, {mergeGeometries}] = await Promise.all([
    import('three'), import(A + 'controls/OrbitControls.js'), import(A + 'objects/Sky.js'),
    import(A + 'postprocessing/EffectComposer.js'), import(A + 'postprocessing/RenderPass.js'), import(A + 'postprocessing/GTAOPass.js'),
    import(A + 'postprocessing/OutputPass.js'), import(A + 'utils/BufferGeometryUtils.js'),
  ]);

  const wrap = document.getElementById('viewer');
  const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.autoUpdate = false;      // the scene is static: shadows are recomputed only after a rebuild
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.55;
  wrap.prepend(renderer.domElement);
  document.getElementById('vload').remove();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 20000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 4; controls.maxDistance = 160;
  controls.autoRotateSpeed = 0.6;

  /* ---------- sky, sun, environment ---------- */
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(52), THREE.MathUtils.degToRad(38));
  const sky = new Sky(); sky.scale.setScalar(10000);
  Object.assign(sky.material.uniforms.turbidity, {value: 2.5});
  sky.material.uniforms.rayleigh.value = 2.2;
  sky.material.uniforms.mieCoefficient.value = 0.004;
  sky.material.uniforms.mieDirectionalG.value = 0.86;
  sky.material.uniforms.sunPosition.value.copy(sunDir);
  scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(sky.clone());
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.55;

  const sun = new THREE.DirectionalLight(0xfff0dc, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(0xcfe2ff, 0x7a6a52, 0.35));

  /* ---------- procedural textures ---------- */
  const ANISO = renderer.capabilities.getMaxAnisotropy();
  function canvas(size, fn){ const c = document.createElement('canvas'); c.width = c.height = size; fn(c.getContext('2d'), size); return c; }
  function tex(c, color = true){ const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t; }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function speckle(g, s, n, colors, rMin, rMax, alpha){
    for (let i = 0; i < n; i++){
      g.fillStyle = colors[Math.random() * colors.length | 0]; g.globalAlpha = alpha * Math.random();
      const r = rnd(rMin, rMax), x = Math.random() * s, y = Math.random() * s;
      for (const [ox, oy] of [[0,0],[-s,0],[0,-s],[-s,-s]]) g.fillRect(x + ox, y + oy, r, r);   // wrap for seamless tiling
    }
    g.globalAlpha = 1;
  }
  function mat(opts, tile, mapFn, bumpFn, bumpScale = 1){
    const m = new THREE.MeshStandardMaterial(opts);
    if (mapFn) m.map = tex(canvas(512, mapFn));
    if (bumpFn){ m.bumpMap = tex(canvas(512, bumpFn), false); m.bumpScale = bumpScale; }
    m.userData.tile = tile;
    return m;
  }
  const grayNoise = (n, r0, r1, a) => (g, s) => { g.fillStyle = '#808080'; g.fillRect(0,0,s,s); speckle(g, s, n, ['#000','#fff'], r0, r1, a); };

  const M = {
    // exterior render: neutral texture, tinted by the chosen facade colour
    ext: mat({roughness: .93}, 2,
      (g, s) => { g.fillStyle = '#ece9e3'; g.fillRect(0,0,s,s); speckle(g, s, 9000, ['#dcd8d0','#f7f5f1','#e2ded6'], 1, 4, .5); speckle(g, s, 60, ['#d2cdc4','#f5f3ef'], 30, 90, .08); },
      grayNoise(14000, 1, 3, .6), 1.2),
    // interior gypsum (گەچ)
    int: mat({roughness: .95, color: 0xf4f1ec}, 2,
      (g, s) => { g.fillStyle = '#f0eee9'; g.fillRect(0,0,s,s); speckle(g, s, 5000, ['#e6e3dd','#faf9f6'], 1, 3, .4); },
      grayNoise(6000, 1, 2, .4), .5),
    // stone cladding (بەردی حەلان)
    cladding: mat({roughness: .8}, 1.2,
      (g, s) => {
        g.fillStyle = '#a99a80'; g.fillRect(0,0,s,s);
        const rows = 4, h = s / rows, w = s / 2;
        for (let r = 0; r < rows; r++) for (let c = -1; c < 3; c++){
          const x = c * w + (r % 2 ? w / 2 : 0), tone = rnd(0, 18);
          g.fillStyle = `rgb(${226 - tone},${212 - tone},${184 - tone})`; g.fillRect(x + 3, r * h + 3, w - 6, h - 6);
        }
        speckle(g, s, 9000, ['#c9b896','#efe4cc','#b8a688'], 1, 3, .45);
      },
      (g, s) => { g.fillStyle = '#aaa'; g.fillRect(0,0,s,s); g.fillStyle = '#333'; const h = s / 4, w = s / 2;
        for (let r = 0; r <= 4; r++) g.fillRect(0, r * h - 3, s, 6);
        for (let r = 0; r < 4; r++) for (let c = -1; c < 3; c++) g.fillRect(c * w + (r % 2 ? w / 2 : 0) - 3, r * h, 6, h);
        speckle(g, s, 9000, ['#000','#fff'], 1, 4, .5); }, 2),
    trim: mat({roughness: .85}, 2,
      (g, s) => { g.fillStyle = '#ece6da'; g.fillRect(0,0,s,s); speckle(g, s, 5000, ['#ddd5c6','#f6f2ea'], 1, 3, .5); },
      grayNoise(8000, 1, 2, .5), .6),
    stone: mat({roughness: .9}, 1.2,
      (g, s) => {
        g.fillStyle = '#5e5850'; g.fillRect(0,0,s,s);
        const rows = 4, h = s / rows;
        for (let r = 0; r < rows; r++){ let x = r % 2 ? -rnd(40, 120) : 0;
          while (x < s){ const w = rnd(110, 220); const tone = rnd(118, 160) | 0;
            g.fillStyle = `rgb(${tone+8},${tone},${tone-12})`; g.fillRect(x + 4, r*h + 4, w - 8, h - 8);
            if (x + w > s){ g.fillRect(x - s + 4, r*h + 4, w - 8, h - 8); } x += w; } }
        speckle(g, s, 6000, ['#3d3a35','#bdb3a3'], 1, 3, .35);
      }, grayNoise(9000, 1, 4, .7), 2),
    concrete: mat({roughness: .95}, 2.5,
      (g, s) => { g.fillStyle = '#9b9a95'; g.fillRect(0,0,s,s); speckle(g, s, 120, ['#8a8984','#a9a8a2','#7f7d78'], 20, 80, .25); speckle(g, s, 12000, ['#6f6e6a','#b5b4ae'], 1, 3, .5); },
      grayNoise(12000, 1, 3, .7), 1.5),
    block: mat({roughness: .97}, 0.8,
      (g, s) => {
        g.fillStyle = '#7a776f'; g.fillRect(0,0,s,s);
        const bw = s/2, bh = s/4, j = 7;
        for (let r = 0; r < 4; r++) for (let c = -1; c < 3; c++){
          const x = c*bw + (r % 2 ? bw/2 : 0), tone = rnd(112, 132) | 0;
          g.fillStyle = `rgb(${tone},${tone-2},${tone-6})`; g.fillRect(x + j/2, r*bh + j/2, bw - j, bh - j);
        }
        speckle(g, s, 16000, ['#5e5c58','#c4c1ba'], 1, 3, .55);
      },
      (g, s) => { g.fillStyle = '#9a9a9a'; g.fillRect(0,0,s,s); g.fillStyle = '#202020'; const bw = s/2, bh = s/4;
        for (let r = 0; r <= 4; r++) g.fillRect(0, r*bh - 4, s, 8);
        for (let r = 0; r < 4; r++) for (let c = -1; c < 3; c++){ g.fillRect(c*bw + (r % 2 ? bw/2 : 0) - 4, r*bh, 8, bh); }
        speckle(g, s, 9000, ['#000','#fff'], 1, 3, .4); }, 1.5),
    roof: mat({roughness: .9}, 2,
      (g, s) => { g.fillStyle = '#a7a39b'; g.fillRect(0,0,s,s); speckle(g, s, 10000, ['#8f8b84','#bcb8b0'], 1, 4, .5); },
      grayNoise(9000, 1, 3, .5), 1),
    tiles: mat({roughness: .35}, 1.2,
      (g, s) => { g.fillStyle = '#bcb3a6'; g.fillRect(0,0,s,s); const n = 2, w = s/n;
        for (let i = 0; i < n; i++) for (let k = 0; k < n; k++){ const tone = rnd(222, 232) | 0; g.fillStyle = `rgb(${tone},${tone-4},${tone-10})`; g.fillRect(i*w + 2, k*w + 2, w - 4, w - 4); }
        speckle(g, s, 3000, ['#cfc6b8','#f1ece4'], 2, 6, .3); }, null),
    grass: mat({roughness: 1}, 3,
      (g, s) => { g.fillStyle = '#66743f'; g.fillRect(0,0,s,s); speckle(g, s, 160, ['#74804a','#5a6a38','#857f52','#6f7a44'], 30, 120, .4);
        for (let i = 0; i < 26000; i++){ g.strokeStyle = ['#55653a','#808f52','#6c7a42','#8f9258','#4a5a30'][i % 5]; g.globalAlpha = rnd(.3, .8);
          const x = Math.random()*s, y = Math.random()*s; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-2, 2), y - rnd(3, 8)); g.stroke(); } g.globalAlpha = 1; },
      grayNoise(14000, 1, 3, .8), 2),
    dirt: mat({roughness: 1}, 3,
      (g, s) => { g.fillStyle = '#8a7356'; g.fillRect(0,0,s,s); speckle(g, s, 160, ['#7a6448','#9a8264','#6e5a40'], 30, 120, .35); speckle(g, s, 20000, ['#5e4c36','#b09878','#6b6258'], 1, 4, .6); },
      grayNoise(16000, 1, 5, .9), 3),
    paving: mat({roughness: .85}, 1.2,
      (g, s) => { g.fillStyle = '#8d8a84'; g.fillRect(0,0,s,s); const n = 3, w = s/n;
        for (let i = 0; i < n; i++) for (let k = 0; k < n; k++){ const tone = rnd(176, 196) | 0; g.fillStyle = `rgb(${tone},${tone-3},${tone-8})`; g.fillRect(i*w + 3, k*w + 3, w - 6, w - 6); }
        speckle(g, s, 8000, ['#77746e','#d2cec6'], 1, 3, .4); },
      (g, s) => { g.fillStyle = '#999'; g.fillRect(0,0,s,s); g.fillStyle = '#222'; const w = s/3; for (let i = 0; i <= 3; i++){ g.fillRect(i*w - 3, 0, 6, s); g.fillRect(0, i*w - 3, s, 6); } }, 2),
    wood: mat({roughness: .6}, 1,
      (g, s) => { g.fillStyle = '#5b3a22'; g.fillRect(0,0,s,s); for (let i = 0; i < 400; i++){ g.strokeStyle = ['#4a2e1a','#6e4a2e','#3d2516'][i % 3]; g.globalAlpha = rnd(.2, .6); g.lineWidth = rnd(.5, 2); const x = Math.random()*s; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + rnd(-8, 8), s/3, x + rnd(-8, 8), 2*s/3, x, s); g.stroke(); } g.globalAlpha = 1; }, null),
    frame: new THREE.MeshStandardMaterial({color: 0x2e3236, metalness: .7, roughness: .35}),
    glass: new THREE.MeshStandardMaterial({color: 0x4a6a80, metalness: .9, roughness: .03, envMapIntensity: 1.8}),
    rebar: new THREE.MeshStandardMaterial({color: 0x6a4630, metalness: .7, roughness: .55}),
    tank: new THREE.MeshStandardMaterial({color: 0xeef1f3, roughness: .45}),
    steel: new THREE.MeshStandardMaterial({color: 0x555a60, metalness: .8, roughness: .4}),
  };
  M.rail = new THREE.MeshStandardMaterial({color: 0xa9cbe0, metalness: .2, roughness: .05, transparent: true, opacity: .35});
  M.frame.userData.tile = M.glass.userData.tile = M.rebar.userData.tile = M.tank.userData.tile = M.steel.userData.tile = M.rail.userData.tile = 1;

  /* ---------- facade / frame colours ---------- */
  // colours; their names are translation keys fc_* / fr_*
  const FACADES = {cream: ['#e6d3b0'], white: ['#f1eee7'], sand: ['#d6bb8a'], gray: ['#b9b6af'], terracotta: ['#c99272'], stone: [null]};
  const FRAMES = {dark: ['#2e3236'], white: ['#e6e6e3'], wood: ['#6b4528']};
  const style = Object.assign({facade: 'cream', frame: 'dark'}, (() => { try { return JSON.parse(localStorage.getItem('civilCalc3d')) || {}; } catch (e) { return {}; } })());
  function applyStyle(){
    if (FACADES[style.facade]?.[0]) M.ext.color.set(FACADES[style.facade][0]);
    M.frame.color.set(FRAMES[style.frame][0]);
    try { localStorage.setItem('civilCalc3d', JSON.stringify(style)); } catch (e) {}
    if (window.FACADE !== style.facade){ window.FACADE = style.facade; window.dispatchEvent(new Event('stylechange')); }   // stone cladding changes the cost
  }
  applyStyle();

  /* ---------- clipping plane used by the "build-up" animation ---------- */
  renderer.localClippingEnabled = true;
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
  Object.entries(M).forEach(([k, m]) => { if (k !== 'grass' && k !== 'dirt'){ m.clippingPlanes = [clipPlane]; m.clipShadows = true; } });

  /* ---------- ground ---------- */
  const groundGeo = new THREE.PlaneGeometry(3000, 3000); groundGeo.rotateX(-Math.PI / 2);
  { const uv = groundGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3000 / 3, uv.getY(i) * 3000 / 3); }
  const ground = new THREE.Mesh(groundGeo, M.grass); ground.receiveShadow = true; scene.add(ground);
  scene.fog = new THREE.Fog(0xc9d6df, 60, 380);
  sky.material.fog = false;

  /* ---------- builder helpers ---------- */
  let root = new THREE.Group(); scene.add(root);
  const _p = new THREE.Vector3();
  function box(m, x, y, z, sx, sy, sz){
    if (sx < .001 || sy < .001 || sz < .001) return null;
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    const pos = geo.attributes.position, uv = geo.attributes.uv, t = m.userData.tile || 1;
    for (let i = 0; i < uv.count; i++){           // world-aligned UVs so textures line up across pieces
      _p.fromBufferAttribute(pos, i).add({x, y, z});
      const face = i >> 2;
      if (face < 2) uv.setXY(i, _p.z / t, _p.y / t);
      else if (face < 4) uv.setXY(i, _p.x / t, _p.z / t);
      else uv.setXY(i, _p.x / t, _p.y / t);
    }
    // collect per material; build() merges each bucket into ONE mesh (hundreds of draw calls → about 15)
    geo.translate(x, y, z);
    if (!buckets.has(m)) buckets.set(m, []);
    buckets.get(m).push(geo);
  }

  let L, cx, cz;
  const X = u => u * 0.5 - cx, Z = u => u * 0.5 - cz;
  // place a box along a wall run: s = distance along the run, off = offset along the run's normal
  function runBox(r, s1, s2, y1, y2, th, m, off = 0){
    const sm = (s1 + s2) / 2;
    if (r.o === 'h') return box(m, X(r.a) + sm, (y1 + y2) / 2, Z(r.fixed) + off, s2 - s1, y2 - y1, th);
    return box(m, X(r.fixed) + off, (y1 + y2) / 2, Z(r.a) + sm, th, y2 - y1, s2 - s1);
  }
  // merge occupied cells into rectangles (fewer meshes)
  function cellRects(cells){
    const rows = new Map();
    cells.forEach(([x, y]) => { if (!rows.has(y)) rows.set(y, []); rows.get(y).push(x); });
    const strips = [];
    [...rows.keys()].sort((a, b) => a - b).forEach(y => {
      const xs = rows.get(y).sort((a, b) => a - b); let s = xs[0];
      for (let i = 1; i <= xs.length; i++) if (i === xs.length || xs[i] !== xs[i-1] + 1){ strips.push({x0: s, x1: xs[i-1] + 1, y0: y, y1: y + 1}); s = xs[i]; }
    });
    const out = [];
    strips.forEach(st => { const prev = out.find(o => o.x0 === st.x0 && o.x1 === st.x1 && o.y1 === st.y0); prev ? prev.y1 = st.y1 : out.push({...st}); });
    return out;
  }
  function slab(rects, y1, y2, m, grow = 0){
    rects.forEach(r => box(m, (X(r.x0) + X(r.x1)) / 2, (y1 + y2) / 2, (Z(r.y0) + Z(r.y1)) / 2, X(r.x1) - X(r.x0) + grow, y2 - y1, Z(r.y1) - Z(r.y0) + grow));
  }
  // same opening rules as the quantity take-off (defined in the main script)
  const openingsFor = (r, floor, isFront) => window.openingsFor(r, floor, isFront, L.colPts);
  function wallRun(r, yb, h, th, m, ops){
    const e = r.o === 'h' ? th / 2 : 0; let cur = -e;
    for (const o of ops){
      runBox(r, cur, o.s0, yb, yb + h, th, m);
      if (o.y0 > 0) runBox(r, o.s0, o.s1, yb, yb + o.y0, th, m);
      if (o.y1 < h) runBox(r, o.s0, o.s1, yb + o.y1, yb + h, th, m);
      cur = o.s1;
    }
    runBox(r, cur, r.len + e, yb, yb + h, th, m);
  }
  function windowAt(r, o, yb, th){
    const fo = r.out * (th / 2 - .06), fw = .06, fd = .07, y0 = yb + o.y0, y1 = yb + o.y1;
    runBox(r, o.s0, o.s1, y1 - fw, y1, fd, M.frame, fo);
    runBox(r, o.s0, o.s1, y0, y0 + fw, fd, M.frame, fo);
    runBox(r, o.s0, o.s0 + fw, y0, y1, fd, M.frame, fo);
    runBox(r, o.s1 - fw, o.s1, y0, y1, fd, M.frame, fo);
    const mid = (o.s0 + o.s1) / 2; runBox(r, mid - .025, mid + .025, y0, y1, fd, M.frame, fo);
    runBox(r, o.s0 + fw, o.s1 - fw, y0 + fw, y1 - fw, .012, M.glass, fo);
    if (o.y0 > 0) runBox(r, o.s0 - .07, o.s1 + .07, y0 - .05, y0, .12, M.trim, r.out * (th / 2));   // sill
    runBox(r, o.s0 - .12, o.s1 + .12, y1, y1 + .14, .04, M.trim, r.out * (th / 2 + .02));    // lintel trim
  }
  function doorAt(r, o, yb, th, P){
    const fo = r.out * (th / 2 - .08), y1 = yb + o.y1;
    runBox(r, o.s0, o.s1, y1 - .07, y1, .1, M.frame, fo);
    runBox(r, o.s0, o.s0 + .07, yb, y1, .1, M.frame, fo);
    runBox(r, o.s1 - .07, o.s1, yb, y1, .1, M.frame, fo);
    runBox(r, o.s0 + .07, o.s1 - .07, yb, y1 - .07, .05, M.wood, fo);
    runBox(r, o.s0 - .5, o.s1 + .5, yb + 2.65, yb + 2.8, 1.3, M.trim, r.out * (th / 2 + .65));   // canopy
    for (let k = 0; k < 3; k++){                                                                 // steps
      const d = .35 * (3 - k), h = P * (k + 1) / 3;
      runBox(r, o.s0 - .4, o.s1 + .4, 0, h, d, M.stone, r.out * (th / 2 + d / 2));
    }
  }
  function balcony(r, o, yb, done){
    const d = 1.3, s0 = o.s0 - .9, s1 = o.s1 + .9, base = r.out * .1;
    runBox(r, s0, s1, yb - .16, yb + .02, d, done ? M.trim : M.concrete, base + r.out * d / 2);
    if (!done) return;
    const fr = base + r.out * (d - .04);
    runBox(r, s0 + .03, s1 - .03, yb + .02, yb + 1.0, .02, M.rail, fr);          // glass balustrade
    runBox(r, s0, s1, yb + 1.0, yb + 1.05, .06, M.frame, fr);                     // handrail
    for (const s of [s0 + .02, s1 - .04]){
      runBox(r, s, s + .02, yb + .02, yb + 1.0, d - .08, M.rail, base + r.out * d / 2);
      runBox(r, s - .02, s + .04, yb + 1.0, yb + 1.05, d - .08, M.frame, base + r.out * d / 2);
    }
  }
  // pick a room for a U-shaped staircase (2.5 m × 3 m, needs room ≥ that)
  // the stair must fit in a ground-floor room and stay inside every floor it serves
  function stairSpot(){
    const Fs = L.floors, N = Fs.length;
    const fits = s => { for (let f = 0; f < N; f++) for (let x = s.x0; x < s.x1; x++) for (let y = s.y0; y < s.y1; y++) if (!Fs[f].cellSet.has(x + ',' + y)) return false; return true; };
    const cands = (Fs[0].rooms || []).filter(r => Math.min(r.w, r.h) >= 5 && Math.max(r.w, r.h) >= 6).sort((a, b) => a.w * a.h - b.w * b.h);
    for (const r of cands){
      const alongZ = r.h >= 6 && r.w >= 5, sx = alongZ ? 5 : 6, sz = alongZ ? 6 : 5;
      const s = {x0: r.x + r.w - sx, x1: r.x + r.w, y0: r.y, y1: r.y + sz, alongZ};
      if (fits(s)) return s;
    }
    return null;
  }
  function stairs(st, yb, H, m){
    const x0 = X(st.x0) + .1, x1 = X(st.x1) - .1, z0 = Z(st.y0) + .1, z1 = Z(st.y1) - .1;
    const along = st.alongZ ? z1 - z0 : x1 - x0, across = st.alongZ ? x1 - x0 : z1 - z0;
    const half = H / 2, n = Math.ceil(half / .175), rise = half / n, land = 1.1, tread = (along - land) / n, wf = across / 2 - .03;
    const put = (s0, s1, c0, c1, y0, y1) => st.alongZ
      ? box(m, x0 + (c0 + c1) / 2, (y0 + y1) / 2, z0 + (s0 + s1) / 2, c1 - c0, y1 - y0, s1 - s0)
      : box(m, x0 + (s0 + s1) / 2, (y0 + y1) / 2, z0 + (c0 + c1) / 2, s1 - s0, y1 - y0, c1 - c0);
    for (let i = 0; i < n; i++){
      put(i * tread, (i + 1) * tread, 0, wf, yb, yb + (i + 1) * rise);                                   // first flight
      const top = yb + half + (i + 1) * rise;
      put(along - land - (i + 1) * tread, along - land - i * tread, across - wf, across, top - .3, top);  // second flight
    }
    put(along - land, along, 0, across, yb + half - .18, yb + half);                                     // landing
  }
  function label(text, sub, x, y, z, hgt){
    const c = document.createElement('canvas'), g = c.getContext('2d');
    const f1 = '700 44px Vazirmatn, Tahoma, sans-serif', f2 = '600 30px Vazirmatn, Tahoma, sans-serif';
    g.font = f1; const w1 = g.measureText(text).width; g.font = f2; const w2 = g.measureText(sub).width;
    c.width = Math.ceil(Math.max(w1, w2) + 48); c.height = 110;
    g.fillStyle = 'rgba(13,18,24,.8)'; g.beginPath(); g.roundRect(0, 0, c.width, c.height, 22); g.fill();
    g.textAlign = 'center'; g.direction = I18N[LANG]._dir;
    g.fillStyle = '#fff'; g.font = f1; g.fillText(text, c.width / 2, 50);
    g.fillStyle = '#ffb36b'; g.font = f2; g.fillText(sub, c.width / 2, 92);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({map: t, depthTest: false, transparent: true, toneMapped: false, sizeAttenuation: false}));
    s.scale.set(hgt * c.width / c.height, hgt, 1); s.position.set(x, y, z); s.renderOrder = 10; root.add(s);
  }
  function starterBars(points, y, a, len){
    const geo = new THREE.CylinderGeometry(.009, .009, len, 6);
    const inst = new THREE.InstancedMesh(geo, M.rebar, points.length * 4);
    const mtx = new THREE.Matrix4(); let i = 0; const o = a / 2 - .05;
    points.forEach(([px, pz]) => [[o, o], [-o, o], [o, -o], [-o, -o]].forEach(([dx, dz]) => { mtx.makeTranslation(X(px) + dx, y + len / 2, Z(pz) + dz); inst.setMatrixAt(i++, mtx); }));
    inst.castShadow = true; root.add(inst);
  }

  /* ---------- build the house ---------- */
  let stage = 'done', viewFloors = 0, cut = false, lastKey = '', buckets = new Map();
  function build(){
    buildParts();
    buckets.forEach((geos, m) => {
      const mesh = new THREE.Mesh(mergeGeometries(geos), m);
      geos.forEach(g => g.dispose());
      mesh.castShadow = mesh.receiveShadow = true; root.add(mesh);
    });
    buckets = new Map();
    renderer.shadowMap.needsUpdate = true;
    requestRender();
  }
  function buildParts(){
    const APP = window.APP; if (!APP) return;
    root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isSprite){ o.material.map.dispose(); o.material.dispose(); } });
    scene.remove(root); root = new THREE.Group(); scene.add(root); buckets = new Map();
    L = APP.layout; const p = APP.params;
    if (p.empty) return;
    const bb = L.union.bbox, Fs = L.floors, F0 = Fs[0];
    cx = (bb.minX + bb.maxX) * .25; cz = (bb.minY + bb.maxY) * .25;
    const N = p.N, H = p.H, t = p.t, PL = .45;            // PL = plinth height above ground
    const VF = Math.min(viewFloors || N, N);
    const stair = N > 1 ? stairSpot() : null;          // slabs above a stair get an opening
    const inStair = ([x, y]) => stair && x >= stair.x0 && x < stair.x1 && y >= stair.y0 && y < stair.y1;
    const rectsOf = (cells, hole) => cellRects(hole ? cells.filter(c => !inStair(c)) : cells);
    const facade = style.facade === 'stone' ? M.cladding : M.ext;
    const done = stage === 'done', hasWalls = stage === 'walls' || done, hasFrame = stage !== 'found';
    const sizeX = (bb.maxX - bb.minX) * .5, sizeZ = (bb.maxY - bb.minY) * .5;

    ground.material = done ? M.grass : M.dirt;

    // --- foundation stage
    if (stage === 'found'){
      if (p.foundType === 'raft') box(M.concrete, (X(bb.minX) + X(bb.maxX)) / 2, .03 - p.raftT / 2, (Z(bb.minY) + Z(bb.maxY)) / 2, sizeX + 1, p.raftT, sizeZ + 1);
      else if (p.foundType === 'isolated'){
        // pad footings sized from their load, tied together by ground beams
        p.footings.forEach(({p: [px, pz], B, h}) => box(M.concrete, X(px), .03 - h / 2, Z(pz), B, h, B));
        L.tieBeams.forEach(r => runBox(r, -.15, r.len + .15, -.3, .03, .3, M.concrete));
      }
      else F0.runs.forEach(r => runBox(r, -p.stripW / 2, r.len + p.stripW / 2, .03 - p.stripD, .03, p.stripW, M.concrete));
      L.colPts.forEach(([px, pz]) => box(M.concrete, X(px), (.03 + PL) / 2, Z(pz), p.a, PL, p.a));
      starterBars(L.colPts, PL, p.a, 1.1);
    }

    // --- ground floor slab on plinth
    if (hasFrame){
      slab(cellRects(F0.cells), 0, PL, M.concrete);
      if (done){
        F0.runs.filter(r => r.ext).forEach(r => runBox(r, r.o === 'h' ? -.14 : 0, r.len + (r.o === 'h' ? .14 : 0), 0, PL, .28, M.stone));
        // paved yard + boundary wall (حەوش) with a gate opening at the front
        if (p.yard){
          const mx = (X(bb.minX) + X(bb.maxX)) / 2, mz = (Z(bb.minY) + Z(bb.maxY)) / 2;
          const yw = sizeX + 7, yd = sizeZ + 9, wh = 1.8;
          box(M.paving, mx, .02, mz + 1, yw, .04, yd);
          const x0 = mx - yw / 2, x1 = mx + yw / 2, z0 = mz + 1 - yd / 2, z1 = mz + 1 + yd / 2, gate = 3.2;
          const yardWall = (ax, az, bx, bz) => {
            const len = Math.hypot(bx - ax, bz - az), horiz = az === bz;
            box(facade, (ax + bx) / 2, wh / 2, (az + bz) / 2, horiz ? len + .2 : .2, wh, horiz ? .2 : len);
            box(M.trim, (ax + bx) / 2, wh + .04, (az + bz) / 2, horiz ? len + .28 : .28, .08, horiz ? .28 : len);
          };
          yardWall(x0, z0, x1, z0); yardWall(x0, z0, x0, z1); yardWall(x1, z0, x1, z1);
          yardWall(x0, z1, mx - gate / 2, z1); yardWall(mx + gate / 2, z1, x1, z1);
          [mx - gate / 2 - .25, mx + gate / 2 + .25].forEach(px => box(M.stone, px, (wh + .4) / 2, z1, .5, wh + .4, .5));
          box(M.steel, mx, 1.05, z1, gate, 1.9, .05);
        }
      }
    }

    // --- floors (each with its own plan)
    if (hasFrame) for (let f = 0; f < VF; f++){
      const F = Fs[f], yb = PL + f * H, topShown = f === VF - 1, roofHidden = topShown && cut, yr = yb + H;
      if (done) slab(rectsOf(F.cells, f >= 1), yb + .001, yb + .012, M.tiles);
      if (stair && f < N - 1) stairs(stair, yb, H, done ? M.trim : M.concrete);
      if (f >= 1 && F.front) openingsFor(F.front, f, true).filter(o => o.type === 'bdoor').forEach(o => balcony(F.front, o, yb, done));
      if (!done){
        F.cols.forEach(([px, pz]) => box(M.concrete, X(px), yb + (H - t) / 2, Z(pz), p.a, H - t, p.a));
        F.beams.forEach(r => runBox(r, -p.b / 2, r.len + p.b / 2, yb + H - p.d, yb + H - t, p.b, M.concrete));
      }
      if (!roofHidden){
        slab(rectsOf(F.slabCells, f < N - 1), yb + H - t, yr, done ? M.trim : M.concrete);
        F.slabEdge.forEach(r => {
          const th = done ? .26 : p.b, e = r.o === 'h' ? th / 2 : 0;
          runBox(r, -e, r.len + e, yr - t - (done ? .03 : 0), yr + (done ? .03 : 0), th, done ? M.trim : M.concrete);
        });
        // roof / terrace: the part of this slab not covered by the floor above
        const showAbove = f + 1 < VF;
        if (done) slab(cellRects(showAbove ? F.roofCells : F.slabCells), yr, yr + .03, M.roof);
        if (hasWalls) (showAbove ? F.parapet : F.slabEdge).forEach(r => {
          const e = r.o === 'h' ? .1 : 0;
          runBox(r, -e, r.len + e, yr, yr + .95, .2, done ? facade : M.block);
          if (done) runBox(r, -e - .04, r.len + e + .04, yr + .95, yr + 1.02, .3, M.trim);
        });
        if (topShown && stage === 'frame') starterBars(F.cols, yr, p.a, .9);
      }
      if (hasWalls){
        F.runs.forEach(r => {
          const th = r.ext ? .2 : .15, ops = openingsFor(r, f, r === F.front);
          wallRun(r, yb, H - t - (done ? .03 : 0), th, done ? (r.ext ? facade : M.int) : M.block, ops);
          if (done) ops.forEach(o => (o.type === 'win' || o.type === 'bdoor') ? windowAt(r, o, yb, th) : o.type === 'door' && doorAt(r, o, yb, th, PL));
        });
      }
      // water tanks on a steel stand — typical on local rooftops
      if (f === N - 1 && VF === N && !cut && done){
        const [tcx, tcy] = F.cells.reduce((m, c) => (c[0] + c[1] < m[0] + m[1] ? c : m), F.cells[0]);
        const tx = X(tcx) + 1.6, tz = Z(tcy) + 1.6;
        box(M.steel, tx + .7, yr + .25, tz, 2.6, .08, 1.3);
        [0, 1.4].forEach(dx => { const c = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, 1.25, 32), M.tank); c.position.set(tx + dx, yr + .9, tz); c.castShadow = c.receiveShadow = true; root.add(c); });
      }
    }

    // room names when looking inside
    if (cut && hasWalls){
      const yb = PL + (VF - 1) * H, hgt = .062;   // constant on-screen size
      Fs[VF - 1].rooms.forEach((r, i) => label(r.name || I18N[LANG].room_n.replace('{n}', i + 1), `${(r.w * r.h * .25).toLocaleString('en-US', {maximumFractionDigits: 1})} ${I18N[LANG].un_m2}`, X(r.x + r.w / 2), yb + 1.3, Z(r.y + r.h / 2), hgt));
    }

    // shadows sized to the house
    const R = Math.max(sizeX, sizeZ) / 2 + N * H + 6;
    Object.assign(sun.shadow.camera, {left: -R, right: R, top: R, bottom: -R, near: 1, far: R * 6});
    sun.shadow.camera.updateProjectionMatrix();
    sun.position.copy(sunDir).multiplyScalar(R * 3); sun.target.position.set(0, 0, 0);

    const key = `${sizeX}|${sizeZ}|${N}`;
    if (key !== lastKey){ lastKey = key; frameCamera(); }
  }
  function frameCamera(high = cut){
    if (!L || !L.union) return;
    const p = window.APP.params, bb = L.union.bbox, sizeX = (bb.maxX - bb.minX) * .5, sizeZ = (bb.maxY - bb.minY) * .5;
    const h = .45 + p.N * p.H, R = Math.hypot(sizeX, sizeZ, h) * .5;
    const dist = R / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.15 / Math.min(1, camera.aspect);
    controls.target.set(0, h * .4, 0);
    if (high) camera.position.set(dist * .45, h * .4 + dist * .7, dist * .55);
    else camera.position.set(dist * .6, h * .4 + dist * .2, dist * .78);
    controls.update();
  }

  /* ---------- post-processing (ambient occlusion for depth) ---------- */
  let composer = null, gtao = null;
  try {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    gtao = new GTAOPass(scene, camera, 1, 1);
    gtao.updateGtaoMaterial({radius: .6, distanceExponent: 1.5, thickness: 1, scale: 1.2});
    gtao.blendIntensity = .85;
    composer.addPass(gtao);
    composer.addPass(new OutputPass());
  } catch (e) { composer = null; }

  function resize(){
    const w = wrap.clientWidth, h = wrap.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    if (composer){ composer.setSize(w, h); }
    requestRender();
  }

  /* ---------- render only when something changes ----------
     While the camera moves we draw a fast frame without ambient occlusion;
     once it stops for a moment we draw one high-quality frame with it. */
  let dirty = true, moving = false, idle;
  function requestRender(){ dirty = true; }
  controls.addEventListener('change', () => {
    dirty = true; moving = true; clearTimeout(idle);
    idle = setTimeout(() => { moving = false; dirty = true; }, 220);
  });
  new ResizeObserver(resize).observe(wrap); resize();
  const visible = {on: true};
  new IntersectionObserver(([e]) => { visible.on = e.isIntersecting; if (e.isIntersecting) dirty = true; }).observe(wrap);

  renderer.setAnimationLoop(() => {
    controls.update();
    if (!dirty || !visible.on) return;
    dirty = false;
    if (!composer || moving || animating || controls.autoRotate) renderer.render(scene, camera);
    else composer.render();
  });

  /* ---------- UI ---------- */
  let timer;
  function fillFloors(){
    const N = window.APP?.params.N || 1, s = document.getElementById('vFloors'), cur = viewFloors;
    s.innerHTML = Array.from({length: N}, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
    viewFloors = cur && cur <= N ? cur : N; s.value = viewFloors;
  }
  window.addEventListener('layoutchange', () => { clearTimeout(timer); timer = setTimeout(() => { fillFloors(); build(); }, 120); });
  function setStage(s){
    stage = s; document.querySelectorAll('#vStage button').forEach(x => x.classList.toggle('on', x.dataset.s === s)); build();
  }
  document.getElementById('vStage').addEventListener('click', e => {
    const b = e.target.closest('button'); if (b && !playing) setStage(b.dataset.s);
  });

  /* ---------- animated construction: each stage rises from the ground ---------- */
  let playing = false, animating = false;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function animate(fn, dur){
    return new Promise(res => {
      const t0 = performance.now(); animating = true;
      (function step(){
        const t = Math.min(1, (performance.now() - t0) / dur);
        fn(t); renderer.shadowMap.needsUpdate = true; requestRender();
        if (t < 1) requestAnimationFrame(step); else { animating = false; res(); }
      })();
    });
  }
  const vPlay = document.getElementById('vPlay');
  vPlay.onclick = async () => {
    if (playing) return;
    playing = true; vPlay.classList.add('on');
    const wasRot = controls.autoRotate; controls.autoRotate = true;
    if (cut){ cut = false; vCut.classList.remove('on'); frameCamera(); }
    const p = window.APP.params, top = .45 + p.N * p.H + 2.5, ease = t => 1 - Math.pow(1 - t, 3);
    for (const s of ['found', 'frame', 'walls', 'done']){
      clipPlane.constant = -2; setStage(s);
      const from = s === 'found' ? -1 : 0;
      await animate(t => { clipPlane.constant = from + (top - from) * ease(t); }, s === 'found' ? 1400 : 2600);
      await wait(500);
    }
    clipPlane.constant = 1e6; renderer.shadowMap.needsUpdate = true;
    controls.autoRotate = wasRot; playing = false; vPlay.classList.remove('on'); requestRender();
  };

  /* ---------- colour palette ---------- */
  const pal = document.getElementById('vPal');
  document.getElementById('vPalBtn').onclick = () => { pal.hidden = !pal.hidden; };
  function swatches(el, list, key, stoneBg){
    const pre = key === 'facade' ? 'fc_' : 'fr_';
    el.innerHTML = Object.entries(list).map(([k, [c]]) =>
      `<button type="button" data-k="${k}" title="${I18N[LANG][pre + k]}" class="${style[key] === k ? 'on' : ''}" style="background:${c || stoneBg}"></button>`).join('');
    el.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      style[key] = b.dataset.k; applyStyle(); swatches(el, list, key, stoneBg); build();
    };
  }
  const paintSwatches = () => {
    swatches(document.getElementById('swFacade'), FACADES, 'facade', 'repeating-linear-gradient(0deg,#e2d4b8 0 6px,#b9a888 6px 7px)');
    swatches(document.getElementById('swFrame'), FRAMES, 'frame');
  };
  paintSwatches();
  window.addEventListener('langchange', () => { paintSwatches(); build(); });   // labels and colour names

  /* picture for the printed report */
  window.snap3D = () => {
    clipPlane.constant = 1e6; renderer.shadowMap.needsUpdate = true;
    composer ? composer.render() : renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/jpeg', .92);
  };
  const vRot = document.getElementById('vRot'), vCut = document.getElementById('vCut');
  vRot.onclick = () => { controls.autoRotate = !controls.autoRotate; vRot.classList.toggle('on', controls.autoRotate); requestRender(); };
  vCut.onclick = () => { cut = !cut; vCut.classList.toggle('on', cut); build(); frameCamera(); };
  document.getElementById('vFloors').onchange = e => { viewFloors = +e.target.value; build(); };
  document.getElementById('vReset').onclick = () => frameCamera();
  document.getElementById('vFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : wrap.requestFullscreen();
  document.getElementById('vShot').onclick = () => {
    composer ? composer.render() : renderer.render(scene, camera);
    const a = document.createElement('a'); a.download = 'khanoo-3d.png'; a.href = renderer.domElement.toDataURL('image/png'); a.click();
  };

  fillFloors(); build();
})();
