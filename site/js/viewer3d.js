/* 3D viewer. A classic script (so the site also opens from a double-clicked file);
   three.js itself is loaded with import() through the page's import map. */
(async () => {
  const A = 'three/addons/';
  const [THREE, {OrbitControls}, {Sky}, {EffectComposer}, {RenderPass}, {GTAOPass}, {OutputPass}, {mergeGeometries}, {RoundedBoxGeometry}] = await Promise.all([
    import('three'), import(A + 'controls/OrbitControls.js'), import(A + 'objects/Sky.js'),
    import(A + 'postprocessing/EffectComposer.js'), import(A + 'postprocessing/RenderPass.js'), import(A + 'postprocessing/GTAOPass.js'),
    import(A + 'postprocessing/OutputPass.js'), import(A + 'utils/BufferGeometryUtils.js'), import(A + 'geometries/RoundedBoxGeometry.js'),
  ]);

  const wrap = document.getElementById('viewer');
  const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.autoUpdate = false;      // the scene is static: shadows are recomputed only after a rebuild
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.66;
  wrap.prepend(renderer.domElement);
  document.getElementById('vload').remove();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 5000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 4; controls.maxDistance = 160;
  controls.autoRotateSpeed = 0.6;

  /* ---------- sky, sun, environment ---------- */
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(50), THREE.MathUtils.degToRad(-42));
  const sky = new Sky(); sky.scale.setScalar(10000);
  Object.assign(sky.material.uniforms.turbidity, {value: 2.5});
  sky.material.uniforms.rayleigh.value = 2.2;
  sky.material.uniforms.mieCoefficient.value = 0.004;
  sky.material.uniforms.mieDirectionalG.value = 0.86;
  sky.material.uniforms.sunPosition.value.copy(sunDir);
  scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(sky.clone());
  { // ground and a dark tree line in the reflections, so glass does not mirror an empty sky
    const g = new THREE.Mesh(new THREE.CircleGeometry(900, 32), new THREE.MeshBasicMaterial({color: 0x57554a})); g.rotation.x = -Math.PI / 2; g.position.y = -6; envScene.add(g);
    for (let i = 0; i < 40; i++){ const h = 4 + (i * 7 % 11), a = i / 40 * Math.PI * 2, m = new THREE.Mesh(new THREE.BoxGeometry(16, h, 6), new THREE.MeshBasicMaterial({color: [0x2c3326, 0x6d675c, 0x3b4231][i % 3]})); m.position.set(Math.cos(a) * 75, h / 2 - 6, Math.sin(a) * 75); m.lookAt(0, m.position.y, 0); envScene.add(m); }
  }
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.42;

  const sun = new THREE.DirectionalLight(0xffe6c4, 5.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(0xe6ecf2, 0x9a8a70, 0.8));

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
  function mat(opts, tile, mapFn, bumpFn, bumpScale = 1, size = 512){
    const m = new THREE.MeshStandardMaterial(opts);
    if (mapFn) m.map = tex(canvas(size, mapFn));
    if (bumpFn){ m.bumpMap = tex(canvas(size, bumpFn), false); m.bumpScale = bumpScale; }
    m.userData.tile = tile;
    return m;
  }
  const grayNoise = (n, r0, r1, a) => (g, s) => { g.fillStyle = '#808080'; g.fillRect(0,0,s,s); speckle(g, s, n, ['#000','#fff'], r0, r1, a); };

  // sawn natural stone in courses, each slab a slightly different tone
  const stoneCourses = (base, spread, joint) => (g, s) => {
    g.fillStyle = joint; g.fillRect(0, 0, s, s);
    const rows = 8, h = s / rows, w = s / 4;
    for (let r = 0; r < rows; r++) for (let c = 0; c < 4; c++){
      const x = c * w + (r % 2 ? w / 2 : 0), k = rnd(-spread, spread), warm = rnd(-3, 3);
      g.fillStyle = `rgb(${base[0] + k + warm | 0},${base[1] + k | 0},${base[2] + k - warm | 0})`;
      for (const ox of [0, -s]) g.fillRect(x + ox + 1.5, r * h + 1.5, w - 3, h - 3);
      g.save(); g.beginPath(); g.rect(x + 2, r * h + 2, w - 4, h - 4); g.clip();
      for (let i = 0; i < 5; i++){ g.globalAlpha = rnd(.04, .14); g.strokeStyle = i % 2 ? '#fff' : '#5a4a35'; g.lineWidth = rnd(1, 5); const y = r * h + rnd(0, h); g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + w / 3, y + rnd(-12, 12), x + w * .66, y + rnd(-12, 12), x + w, y + rnd(-8, 8)); g.stroke(); }
      g.restore();
    }
    speckle(g, s, 14000, ['#fff', '#6b5a42'], 1, 2.5, .16);
  };
  const stoneBump = (g, s) => { g.fillStyle = '#a8a8a8'; g.fillRect(0, 0, s, s); speckle(g, s, 14000, ['#000', '#fff'], 1, 3, .25); g.fillStyle = '#303030';
    for (let r = 0; r < 8; r++){ g.fillRect(0, r * s / 8 - 1.5, s, 3); for (let c = 0; c < 5; c++) g.fillRect(c * s / 4 + (r % 2 ? s / 8 : 0) - 1.5, r * s / 8, 3, s / 8); } };

  const grayWeave = (g, s) => { g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, s, s); for (let i = 0; i < s; i += 8) for (let k = 0; k < s; k += 8){ const v = ((i + k) / 8 % 2 ? 205 : 238) + rnd(-12, 12) | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i, k, 7, 7); } };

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
    cladding: mat({roughness: .82}, 2.4, stoneCourses([222, 208, 182], 11, '#a3957c'), stoneBump, 1.4, 1024),
    // darker stone of the entrance bay
    bay: mat({roughness: .8}, 2.4, stoneCourses([156, 139, 116], 15, '#5f5444'), stoneBump, 1.6, 1024),
    // painted render behind the projecting frame, gate piers and wall caps
    accent: mat({roughness: .9, color: 0x6f6a63}, 2, (g, s) => { g.fillStyle = '#e8e8e8'; g.fillRect(0,0,s,s); speckle(g, s, 9000, ['#d6d6d6','#f7f7f7'], 1, 4, .5); }, grayNoise(14000, 1, 3, .6), 1),
    coping: mat({roughness: .7, color: 0x8f8a82}, 2, null, grayNoise(6000, 1, 2, .4), .5),
    groove: new THREE.MeshStandardMaterial({color: 0x6b655b, roughness: 1}),
    asphalt: mat({roughness: .96}, 4, (g, s) => { g.fillStyle = '#55565a'; g.fillRect(0,0,s,s); speckle(g, s, 90, ['#4a4b4e','#606165'], 40, 130, .3); speckle(g, s, 26000, ['#3a3b3d','#85868a','#6c6d70'], 1, 3, .6); }, grayNoise(16000, 1, 3, .8), 1.5),
    line: new THREE.MeshStandardMaterial({color: 0xcfcdc4, roughness: .9}),
    /* ---- inside the rooms ---- */
    floorWood: mat({roughness: .5}, 2.4, (g, s) => { g.fillStyle = '#7d5f42'; g.fillRect(0,0,s,s); const n = 14, h = s / n;
        for (let r = 0; r < n; r++){ let x = -rnd(0, 300); while (x < s){ const w = rnd(260, 420), k = rnd(-14, 14); g.fillStyle = `rgb(${172 + k | 0},${136 + k | 0},${98 + k | 0})`; g.fillRect(x + 1, r * h + 1, w - 2, h - 2);
          for (let i = 0; i < 7; i++){ g.globalAlpha = rnd(.05, .2); g.strokeStyle = '#6a4a2c'; g.lineWidth = rnd(.6, 2); const y = r * h + rnd(3, h - 3); g.beginPath(); g.moveTo(x + 4, y); g.bezierCurveTo(x + w / 3, y + rnd(-4, 4), x + w * .66, y + rnd(-4, 4), x + w - 4, y); g.stroke(); } g.globalAlpha = 1; x += w; } } }, null, 1, 1024),
    floorTile: mat({roughness: .22}, 2.4, (g, s) => { g.fillStyle = '#b5ada0'; g.fillRect(0,0,s,s); const n = 3, w = s / n;
        for (let i = 0; i < n; i++) for (let k = 0; k < n; k++){ const v = rnd(-4, 4); g.fillStyle = `rgb(${226 + v | 0},${220 + v | 0},${209 + v | 0})`; g.fillRect(i * w + 1.5, k * w + 1.5, w - 3, w - 3); g.save(); g.beginPath(); g.rect(i * w + 2, k * w + 2, w - 4, w - 4); g.clip();
          for (let j = 0; j < 5; j++){ g.globalAlpha = rnd(.05, .16); g.strokeStyle = '#9c8c78'; g.lineWidth = rnd(1, 7); g.beginPath(); g.moveTo(i * w, k * w + rnd(0, w)); g.bezierCurveTo(i * w + w / 3, k * w + rnd(0, w), i * w + w * .7, k * w + rnd(0, w), (i + 1) * w, k * w + rnd(0, w)); g.stroke(); } g.restore(); } }, null, 1, 1024),
    bathTile: mat({roughness: .3}, 1.2, (g, s) => { g.fillStyle = '#8d9294'; g.fillRect(0,0,s,s); const n = 4, w = s / n; for (let i = 0; i < n; i++) for (let k = 0; k < n; k++){ const v = rnd(-7, 7); g.fillStyle = `rgb(${150 + v | 0},${155 + v | 0},${157 + v | 0})`; g.fillRect(i * w + 2, k * w + 2, w - 4, w - 4); } speckle(g, s, 5000, ['#7b8082','#c4c8c9'], 1, 3, .3); }, null),
    wallTile: mat({roughness: .18}, 1.2, (g, s) => { g.fillStyle = '#bfc1bf'; g.fillRect(0,0,s,s); for (let r = 0; r < 4; r++) for (let k = 0; k < 2; k++){ const v = rnd(-3, 3); g.fillStyle = `rgb(${234 + v | 0},${234 + v | 0},${230 + v | 0})`; g.fillRect(k * s / 2 + 1.5, r * s / 4 + 1.5, s / 2 - 3, s / 4 - 3); } }, null),
    fabric: mat({roughness: 1, color: 0xb9ad9b}, .5, grayWeave, grayWeave, 1.2),
    fabricDark: mat({roughness: 1, color: 0x59636b}, .5, grayWeave, grayWeave, 1.2),
    fabricAccent: mat({roughness: 1, color: 0xa8693f}, .5, grayWeave, grayWeave, 1.2),
    linen: mat({roughness: 1, color: 0xf3f0ea}, .6, grayWeave, null),
    rug: mat({roughness: 1}, 1, (g, s) => { g.fillStyle = '#8a4a3c'; g.fillRect(0,0,s,s); g.strokeStyle = '#e0cfae'; g.lineWidth = 14; g.strokeRect(34, 34, s - 68, s - 68); g.strokeStyle = '#2f3d4d'; g.lineWidth = 22; g.strokeRect(64, 64, s - 128, s - 128);
        for (let i = 0; i < 5; i++) for (let k = 0; k < 5; k++){ const x = 112 + i * 72, y = 112 + k * 72; g.fillStyle = (i + k) % 2 ? '#d9c59c' : '#33475a'; g.beginPath(); g.moveTo(x, y - 26); g.lineTo(x + 26, y); g.lineTo(x, y + 26); g.lineTo(x - 26, y); g.fill(); g.fillStyle = '#a8604c'; g.fillRect(x - 6, y - 6, 12, 12); }
        speckle(g, s, 26000, ['#000','#fff'], 1, 3, .16); }, null),
    oak: mat({roughness: .55, color: 0xffffff}, 1.2, (g, s) => { g.fillStyle = '#b48b60'; g.fillRect(0,0,s,s); for (let i = 0; i < 260; i++){ g.strokeStyle = ['#9c744b','#c79f73','#8d6741'][i % 3]; g.globalAlpha = rnd(.12, .4); g.lineWidth = rnd(.6, 2.4); const y = Math.random() * s; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s / 3, y + rnd(-7, 7), 2 * s / 3, y + rnd(-7, 7), s, y); g.stroke(); } g.globalAlpha = 1; }, null),
    lacquer: new THREE.MeshStandardMaterial({color: 0xf0eeea, roughness: .35}),
    marble: mat({roughness: .15}, 1.5, (g, s) => { g.fillStyle = '#3a3b3e'; g.fillRect(0,0,s,s); speckle(g, s, 9000, ['#1d1e20','#77797d','#55575b'], 1, 4, .7); }, null),
    ceramic: new THREE.MeshStandardMaterial({color: 0xfafafa, roughness: .12}),
    chrome: new THREE.MeshStandardMaterial({color: 0xd5d8da, roughness: .15, metalness: 1}),
    dark: new THREE.MeshStandardMaterial({color: 0x191b1d, roughness: .25}),
    mirror: new THREE.MeshStandardMaterial({color: 0xdfe6ea, roughness: .03, metalness: 1}),
    leaf: null, bark: new THREE.MeshStandardMaterial({color: 0x5d4c3c, roughness: 1}),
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
      (g, s) => { g.fillStyle = '#77754f'; g.fillRect(0,0,s,s); speckle(g, s, 160, ['#827c55','#696b43','#8f8259','#77754a'], 30, 120, .4);
        for (let i = 0; i < 26000; i++){ g.strokeStyle = ['#62683f','#8c8a58','#777a4a','#9a9162','#575c37'][i % 5]; g.globalAlpha = rnd(.3, .8);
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
    frame: new THREE.MeshStandardMaterial({color: 0x2e3236, metalness: .5, roughness: .45}),
    // window glass: a dim room with curtains behind a reflecting pane (4 different windows in one picture)
    glass: new THREE.MeshPhysicalMaterial({roughness: .03, metalness: 0, ior: 2.3, envMapIntensity: 3.2, map: tex(canvas(1024, (g, s) => {
      const w = s / 4;
      for (let k = 0; k < 4; k++){
        const x = k * w, gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, '#0d1114'); gr.addColorStop(.55, '#1d2224'); gr.addColorStop(1, '#2c2a26');
        g.fillStyle = gr; g.fillRect(x, 0, w, s);
        const drape = (x0, cw, tone, al) => { for (let i = 0; i < cw; i += 2){ const v = tone * (.87 + .1 * Math.sin(i / 9 + k) + .03 * Math.sin(i / 3.1)); g.globalAlpha = al; g.fillStyle = `rgb(${v | 0},${v * .96 | 0},${v * .88 | 0})`; g.fillRect(x0 + i, 0, 2, s); } g.globalAlpha = 1; };
        const c = [.24, .34, .16, .28][k] * w; drape(x, c, 150, 1); drape(x + w - c, c, 150, 1);
        if (k !== 2) drape(x + c, w - 2 * c, 140, .4);
      }
    }))}),
    rebar: new THREE.MeshStandardMaterial({color: 0x6a4630, metalness: .7, roughness: .55}),
    tank: new THREE.MeshStandardMaterial({color: 0xeef1f3, roughness: .45}),
    steel: new THREE.MeshStandardMaterial({color: 0x555a60, metalness: .8, roughness: .4}),
  };
  M.rail = new THREE.MeshStandardMaterial({color: 0xa8bcc4, metalness: .1, roughness: .04, transparent: true, opacity: .22});
  M.glass.userData.fit = true;
  for (const k of ['lacquer', 'ceramic', 'chrome', 'dark', 'mirror']) M[k].userData.tile = 1;
  M.groove.userData.tile = M.line.userData.tile = M.bark.userData.tile = M.frame.userData.tile = M.glass.userData.tile = M.rebar.userData.tile = M.tank.userData.tile = M.steel.userData.tile = M.rail.userData.tile = 1;

  /* ---------- facade / frame colours ---------- */
  // colours; their names are translation keys fc_* / fr_*
  const FACADES = {cream: ['#ece3d2'], white: ['#f4f2ed'], sand: ['#d9c6a3'], gray: ['#b9b6af'], terracotta: ['#c99272'], stone: [null]};
  const FRAMES = {dark: ['#2e3236'], white: ['#e6e6e3'], wood: ['#6b4528']};
  const style = Object.assign({facade: 'cream', frame: 'dark'}, (() => { try { return JSON.parse(localStorage.getItem('civilCalc3d')) || {}; } catch (e) { return {}; } })());
  function applyStyle(){
    if (FACADES[style.facade]?.[0]) M.ext.color.set(FACADES[style.facade][0]);
    M.frame.color.set(FRAMES[style.frame][0]);
    try { localStorage.setItem('civilCalc3d', JSON.stringify(style)); } catch (e) {}
    if (window.FACADE !== style.facade){ window.FACADE = style.facade; window.dispatchEvent(new Event('stylechange')); }   // stone cladding changes the cost
  }
  applyStyle();

  /* ---------- plants: leaf cards with outward normals, so a crown is lit like one round mass ---------- */
  M.leaf = new THREE.MeshStandardMaterial({map: tex(canvas(256, (g, s) => {
    g.clearRect(0, 0, s, s);
    for (let i = 0; i < 150; i++){ const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * s * .4, x = s / 2 + Math.cos(a) * r, y = s / 2 + Math.sin(a) * r;
      g.fillStyle = ['#4d5e33','#5d6f3c','#3d4d2a','#6d7d47','#46562f'][i % 5]; g.beginPath(); g.ellipse(x, y, rnd(4, 8), rnd(10, 18), Math.random() * 6.28, 0, 6.28); g.fill(); }
  })), alphaTest: .5, side: THREE.DoubleSide, roughness: .9, envMapIntensity: .6});
  M.leaf.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };
  M.leaf.userData.tile = 1;
  let seed = 7; const sr = (a, b) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a); };
  // blobs: [x, y, z, rx, ry, rz] ellipsoids filled with cards of the given size
  function crown(blobs, n, size){
    const geos = [], dir = new THREE.Vector3();
    blobs.forEach(([bx, by, bz, rx, ry, rz]) => { for (let i = 0; i < n; i++){
      dir.set(sr(-1, 1), sr(-1, 1), sr(-1, 1)).normalize(); const k = sr(.55, 1), w = size * sr(.7, 1.25);
      const g = new THREE.PlaneGeometry(w, w); g.rotateX(sr(0, 6.28)); g.rotateY(sr(0, 6.28)); g.translate(bx + dir.x * rx * k, by + dir.y * ry * k, bz + dir.z * rz * k);
      const nn = g.attributes.normal; for (let q = 0; q < 4; q++) nn.setXYZ(q, dir.x, dir.y * .8 + .35, dir.z);
      geos.push(g); } });
    return mergeGeometries(geos);
  }
  const PLANTS = {
    tree: {leaf: crown([[0, 3.5, 0, 1.25, 1, 1.25], [.7, 3, .3, .9, .75, .9], [-.7, 3.1, -.3, .95, .8, .9], [.1, 4.2, -.2, .8, .7, .8]], 130, .5), trunk: [.09, .14, 2.9]},
    cypress: {leaf: crown([[0, 1.6, 0, .5, 1.4, .5], [0, 3, 0, .42, 1.4, .42], [0, 4.4, 0, .25, 1.1, .25]], 170, .32), trunk: [.06, .08, 1]},
    shrub: {leaf: crown([[0, .32, 0, .42, .34, .42]], 70, .26), trunk: null},
  };
  function plant(kind, x, z, k = 1, turn = 0, y = 0){
    const P = PLANTS[kind], g = P.leaf.clone(); g.rotateY(turn); g.scale(k, k, k); g.translate(x, y, z); push(M.leaf, g);
    if (P.trunk){ const [a, b, h] = P.trunk, c = new THREE.CylinderGeometry(a * k, b * k, h * k, 8); c.translate(x, y + h * k / 2, z); push(M.bark, c); }
  }

  /* ---------- clipping plane used by the "build-up" animation ---------- */
  renderer.localClippingEnabled = true;
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
  Object.entries(M).forEach(([k, m]) => { if (k !== 'grass' && k !== 'dirt' && k !== 'asphalt' && k !== 'line'){ m.clippingPlanes = [clipPlane]; m.clipShadows = true; } });

  /* ---------- ground ---------- */
  const groundGeo = new THREE.PlaneGeometry(3000, 3000); groundGeo.rotateX(-Math.PI / 2);
  { const uv = groundGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3000 / 3, uv.getY(i) * 3000 / 3); }
  // large soft patches over the small texture, so the repeat does not show
  for (const m of [M.grass, M.dirt]) m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>',
    '#include <map_fragment>\n float big = texture2D(map, vMapUv * .021, 2.).g + texture2D(map, vMapUv.yx * .057, 2.).g; diffuseColor.rgb *= mix(.8, 1.2, smoothstep(.25, .5, big));'); };
  const ground = new THREE.Mesh(groundGeo, M.grass); ground.receiveShadow = true; scene.add(ground);
  scene.fog = new THREE.Fog(0xb9c4cb, 70, 620);
  { // hazy mountains on the horizon
    const n = 360, pos = [], col = [], idx = [], far = new THREE.Color(0x9fb0bd), near = new THREE.Color(0xb9c4cb);
    for (const [R, top, w] of [[1500, 105, 0], [1150, 48, 2.1]]){
      const o = pos.length / 3;
      for (let i = 0; i <= n; i++){ const a = i / n * Math.PI * 2, h = top * (.45 + .28 * Math.sin(a * 5 + w) + .17 * Math.sin(a * 13 + 1.7 + w) + .1 * Math.sin(a * 31 + w * 3) + .05 * Math.sin(a * 77));
        pos.push(Math.cos(a) * R, -5, Math.sin(a) * R, Math.cos(a) * R, Math.max(6, h), Math.sin(a) * R); col.push(near.r, near.g, near.b); const c = near.clone().lerp(far, w ? .95 : .55); col.push(c.r, c.g, c.b);
        if (i < n){ const k = o + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const hills = new THREE.Mesh(g, new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide, fog: false})); hills.userData.noAO = true; scene.add(hills);
  }
  sky.material.fog = false;

  /* ---------- builder helpers ---------- */
  let root = new THREE.Group(); scene.add(root);
  const _p = new THREE.Vector3();
  const push = (m, geo) => { if (!buckets.has(m)) buckets.set(m, []); buckets.get(m).push(geo); };
  function box(m, x, y, z, sx, sy, sz){
    if (sx < .001 || sy < .001 || sz < .001) return null;
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    const pos = geo.attributes.position, uv = geo.attributes.uv, t = m.userData.tile || 1;
    if (m.userData.fit){ const k = Math.abs(Math.round(x * 7 + y * 3 + z * 5)) % 4; for (let i = 0; i < uv.count; i++) uv.setX(i, (k + uv.getX(i)) / 4); }
    else for (let i = 0; i < uv.count; i++){           // world-aligned UVs so textures line up across pieces
      _p.fromBufferAttribute(pos, i).add({x, y, z});
      const face = i >> 2;
      if (face < 2) uv.setXY(i, _p.z / t, _p.y / t);
      else if (face < 4) uv.setXY(i, _p.x / t, _p.z / t);
      else uv.setXY(i, _p.x / t, _p.y / t);
    }
    // collect per material; build() merges each bucket into ONE mesh (hundreds of draw calls → about 15)
    geo.translate(x, y, z); push(m, geo);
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
  // a thin layer on the outside of a wall between s0 and s1, with holes for the openings
  function layer(r, s0, s1, yb, y1, holes, m, th, wall = .2){
    const off = r.out * (wall / 2 + th / 2); let c = s0;
    holes.filter(o => o.s1 > s0 && o.s0 < s1).forEach(o => {
      runBox(r, c, o.s0, yb, y1, th, m, off);
      if (o.y0 > 0) runBox(r, o.s0, o.s1, yb, yb + o.y0, th, m, off);
      runBox(r, o.s0, o.s1, yb + o.y1, y1, th, m, off); c = o.s1;
    });
    runBox(r, c, s1, yb, y1, th, m, off);
  }
  function windowAt(r, o, yb, th, front){
    const fo = -r.out * .02, fw = .05, fd = .07, y0 = yb + o.y0, y1 = yb + o.y1, wd = o.s1 - o.s0;      // set back into the wall
    runBox(r, o.s0, o.s1, y1 - fw, y1, fd, M.frame, fo);
    runBox(r, o.s0, o.s1, y0, y0 + fw, fd, M.frame, fo);
    runBox(r, o.s0, o.s0 + fw, y0, y1, fd, M.frame, fo);
    runBox(r, o.s1 - fw, o.s1, y0, y1, fd, M.frame, fo);
    const n = wd > 1.75 ? 3 : 2;
    for (let i = 1; i < n; i++){ const s = o.s0 + wd * i / n; runBox(r, s - .022, s + .022, y0, y1, fd, M.frame, fo); }
    runBox(r, o.s0 + fw, o.s1 - fw, y0 + fw, y1 - fw, .012, M.glass, fo);
    if (front){                                                                    // slim metal surround
      const d = .2, so = r.out * (th / 2 - .02), k = .035;
      runBox(r, o.s0 - k, o.s1 + k, y1, y1 + k, d, M.frame, so); if (o.y0 > 0) runBox(r, o.s0 - k, o.s1 + k, y0 - k, y0, d, M.frame, so);
      runBox(r, o.s0 - k, o.s0, y0, y1, d, M.frame, so); runBox(r, o.s1, o.s1 + k, y0, y1, d, M.frame, so);
    } else if (o.y0 > 0) runBox(r, o.s0 - .05, o.s1 + .05, y0 - .04, y0, .14, M.coping, r.out * (th / 2 - .02));   // sill
  }
  function doorAt(r, o, yb, th, P, covered){
    const fo = r.out * (th / 2 - .1), y1 = yb + o.y1, mid = (o.s0 + o.s1) / 2;
    runBox(r, o.s0, o.s1, y1 - .06, y1, .12, M.frame, fo);
    runBox(r, o.s0, o.s0 + .06, yb, y1, .12, M.frame, fo);
    runBox(r, o.s1 - .06, o.s1, yb, y1, .12, M.frame, fo);
    runBox(r, o.s0 + .06, o.s1 - .06, yb, y1 - .06, .05, M.wood, fo);
    for (let k = 1; k < 6; k++) runBox(r, o.s0 + .06, o.s1 - .06, yb + k * .37, yb + k * .37 + .012, .056, M.frame, fo);     // inlaid metal lines
    runBox(r, o.s1 - .2, o.s1 - .17, yb + .55, yb + 1.75, .03, M.steel, fo + r.out * .08);                                 // long pull handle
    for (const y of [.65, 1.65]) runBox(r, o.s1 - .195, o.s1 - .175, yb + y, yb + y + .02, .08, M.steel, fo + r.out * .05);
    if (!covered) runBox(r, mid - 1.3, mid + 1.3, yb + 2.55, yb + 2.7, 1.2, M.trim, r.out * (th / 2 + .6));                  // canopy, unless a balcony covers the door
    for (let k = 0; k < 3; k++){                                                                                         // wide landing and steps
      const d = 1.1 + .32 * (2 - k), h = P * (k + 1) / 3;
      runBox(r, o.s0 - .65 - .32 * (2 - k), o.s1 + .65 + .32 * (2 - k), P * k / 3, h - .03, d - .02, M.accent, r.out * (th / 2 + d / 2 - .01));
      runBox(r, o.s0 - .65 - .32 * (2 - k), o.s1 + .65 + .32 * (2 - k), h - .03, h, d, M.coping, r.out * (th / 2 + d / 2));
    }
  }
  function balcony(r, o, yb, done){
    const d = 1.3, s0 = o.s0 - .9, s1 = o.s1 + .9, base = r.out * .1;
    runBox(r, s0, s1, yb - .24, yb + .02, d, done ? M.trim : M.concrete, base + r.out * d / 2);
    if (!done) return;
    const fr = base + r.out * (d - .05);
    runBox(r, s0 + .04, s1 - .04, yb + .02, yb + 1.0, .015, M.rail, fr);          // glass balustrade
    runBox(r, s0 + .03, s1 - .03, yb + 1.0, yb + 1.03, .035, M.frame, fr);
    runBox(r, s0 + .03, s1 - .03, yb + .02, yb + .09, .04, M.frame, fr);           // bottom channel
    for (const s of [s0 + .04, s1 - .055]){
      runBox(r, s, s + .015, yb + .02, yb + 1.0, d - .1, M.rail, base + r.out * d / 2);
      runBox(r, s - .01, s + .025, yb + 1.0, yb + 1.03, d - .06, M.frame, base + r.out * d / 2);
      runBox(r, s - .012, s + .028, yb + .02, yb + .09, d - .06, M.frame, base + r.out * d / 2);
    }
  }
  /* projecting white frame around the wider half of the front, from floor slab to roof */
  function facadeFrame(r, s0, s1, y0, y1, holes){
    const d = .55, k = .22, off = r.out * (.1 + d / 2);
    layer(r, s0 + k, s1 - k, y0 + k, y1 - k, holes, M.accent, .02);
    runBox(r, s0, s1, y1 - k, y1, d, M.trim, off); runBox(r, s0, s1, y0, y0 + k, d, M.trim, off);
    runBox(r, s0, s0 + k, y0 + k, y1 - k, d, M.trim, off); runBox(r, s1 - k, s1, y0 + k, y1 - k, d, M.trim, off);
  }
  /* ---------- inside: furniture for every room ----------
     Each piece is drawn in its own frame: x along the wall it stands against, z into the room, y up from the floor.
     spot() finds a free place on one of the four walls, away from doors, windows (tall pieces) and other furniture. */
  function part(tf, m, x, y, z, sx, sy, sz, r = 0, tilt = 0){       // x, z = centre; y = bottom
    const g = r ? new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(r, sx / 2.01, sy / 2.01, sz / 2.01)) : new THREE.BoxGeometry(sx, sy, sz);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    const t = m.userData.tile || 1, uv = g.attributes.uv, nn = g.attributes.normal;
    if (m !== M.rug) for (let i = 0; i < uv.count; i++){ const ax = Math.abs(nn.getX(i)) > .7, ay = Math.abs(nn.getY(i)) > .7; uv.setXY(i, uv.getX(i) * (ax ? sz : sx) / t, uv.getY(i) * (ay ? sz : sy) / t); }
    if (tilt) g.rotateX(tilt);
    g.translate(x, y + sy / 2, z); g.rotateY(tf.rot); g.translate(tf.x, tf.y, tf.z); push(m, g);
  }
  function round(tf, m, x, y, z, r1, r2, h, sx = 1){
    const g = new THREE.CylinderGeometry(r1, r2, h, 24); g.scale(1, 1, sx); g.translate(x, y + h / 2, z); g.rotateY(tf.rot); g.translate(tf.x, tf.y, tf.z); push(m, g);
  }
  const legs = (tf, m, w, d, h, z0, t = .04) => { for (const x of [-w / 2 + t, w / 2 - t]) for (const z of [z0 + t, z0 + d - t]) part(tf, m, x, 0, z, t, h, t); };
  const PIECES = {
    sofa(tf, w, m = M.fabric, pillow = M.fabricAccent){
      const n = Math.max(1, Math.round((w - .4) / .75)), cw = (w - .4) / n;
      part(tf, m, 0, .12, .5, w, .24, .86, .05); part(tf, m, 0, .12, .17, w, .7, .22, .08);
      for (const s of [-1, 1]) part(tf, m, s * (w / 2 - .1), .12, .5, .2, .5, .88, .07);
      for (let i = 0; i < n; i++){ const x = -w / 2 + .2 + (i + .5) * cw; part(tf, m, x, .35, .57, cw - .02, .16, .68, .06); part(tf, m, x, .47, .33, cw - .04, .42, .17, .07, -.16); }
      if (n > 1) for (const s of [-1, 1]) part(tf, pillow, s * (w / 2 - .42), .52, .46, .42, .38, .13, .06, -.3);
      legs(tf, M.dark, w - .1, .75, .12, .12);
    },
    table(tf, w, d, h, m = M.oak){ part(tf, m, 0, h - .04, d / 2, w, .04, d, .015); legs(tf, M.dark, w - .1, d - .1, h - .04, .05); },
    tv(tf){ part(tf, M.oak, 0, .12, .22, 1.9, .36, .4, .01); for (const x of [-.47, .47]) part(tf, M.lacquer, x, .15, .425, .9, .3, .012); part(tf, M.dark, 0, .95, .05, 1.45, .82, .05, .01); part(tf, M.dark, -.7, .48, .25, .16, .1, .2, .01); },
    plant(tf, k = 1){ round(tf, M.lacquer, 0, 0, .25, .17, .12, .34); const g = PLANTS.shrub.leaf.clone(); g.scale(.7 * k, 1.5 * k, .7 * k); const v = new THREE.Vector3(0, 0, .25).applyAxisAngle(new THREE.Vector3(0, 1, 0), tf.rot); g.translate(tf.x + v.x, tf.y + .3, tf.z + v.z); push(M.leaf, g); },
    bed(tf, w, cover){
      part(tf, M.oak, 0, 0, .05, w + .14, 1.05, .08, .02); part(tf, M.oak, 0, .1, 1.07, w + .06, .2, 2, .02); part(tf, M.linen, 0, .28, 1.07, w, .24, 1.94, .07);
      part(tf, cover, 0, .33, 1.36, w + .08, .24, 1.42, .06); part(tf, M.linen, 0, .5, .76, w + .06, .08, .34, .03);
      const n = w > 1.3 ? 2 : 1; for (let i = 0; i < n; i++) part(tf, M.linen, (i - (n - 1) / 2) * w / 2, .5, .34, w / n - .14, .15, .42, .07, -.2);
    },
    night(tf, x){ part(tf, M.oak, x, .08, .22, .46, .42, .4, .01); part(tf, M.lacquer, x, .28, .425, .4, .16, .012); round(tf, M.dark, x, .5, .2, .02, .07, .18); round(tf, M.linen, x, .66, .2, .09, .14, .2); },
    wardrobe(tf, w){ part(tf, M.oak, 0, 0, .3, w, 2.25, .6, .01); const n = Math.round(w / .5), dw = w / n; for (let i = 0; i < n; i++){ part(tf, i % 3 === 1 ? M.mirror : M.lacquer, -w / 2 + (i + .5) * dw, .08, .607, dw - .015, 2.12, .02); part(tf, M.chrome, -w / 2 + (i + (i % 2 ? .1 : .9)) * dw, .95, .63, .015, .3, .02); } },
    dresser(tf){ part(tf, M.oak, 0, 0, .22, 1.1, .75, .44, .01); for (let i = 0; i < 3; i++) part(tf, M.lacquer, 0, .06 + i * .23, .445, 1.04, .2, .015); part(tf, M.mirror, 0, .9, .03, .8, .9, .03); },
    desk(tf, w){ PIECES.table(tf, w, .6, .75); part(tf, M.dark, 0, 1, .2, .6, .36, .03, .01); part(tf, M.dark, 0, .75, .2, .2, .25, .06); part(tf, M.dark, 0, .752, .42, .42, .02, .14); PIECES.chair(tf, .1, .95, Math.PI); },
    chair(tf, x, z, turn = 0, m = M.fabricDark){
      const v = new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), tf.rot), c = {x: tf.x + v.x, y: tf.y, z: tf.z + v.z, rot: tf.rot + turn};
      part(c, m, 0, .42, 0, .44, .07, .44, .03); part(c, m, 0, .5, -.2, .42, .42, .05, .025, -.1); for (const a of [-.18, .18]) for (const b of [-.18, .18]) part(c, M.oak, a, 0, b, .03, .43, .03);
    },
    shelf(tf, w, full = true){ for (const x of [-w / 2 + .015, w / 2 - .015]) part(tf, M.oak, x, 0, .17, .03, 1.95, .34); for (let i = 0; i < 6; i++){ part(tf, M.oak, 0, i * .384, .17, w, .03, .34);
      if (full && i < 5) for (let x = -w / 2 + .08; x < w / 2 - .12; x += .055) if (sr(0, 1) > .25) part(tf, [M.fabricDark, M.fabricAccent, M.linen, M.dark][sr(0, 3.99) | 0], x, i * .384 + .03, .17, .04, sr(.2, .3), .22); } },
    counter(tf, w, upper){
      part(tf, M.dark, 0, 0, .28, w, .1, .52); part(tf, M.lacquer, 0, .1, .3, w, .76, .58); part(tf, M.marble, 0, .86, .31, w + .02, .04, .63);
      const n = Math.max(2, Math.round(w / .6)), dw = w / n; for (let i = 1; i < n; i++) part(tf, M.dark, -w / 2 + i * dw, .1, .592, .008, .76, .003); part(tf, M.dark, 0, .8, .593, w, .012, .004);
      part(tf, M.chrome, -w / 4, .895, .32, .6, .012, .42, .005); part(tf, M.dark, -w / 4, .9, .34, .5, .01, .32); round(tf, M.chrome, -w / 4, .9, .1, .014, .018, .28); part(tf, M.chrome, -w / 4, 1.17, .18, .02, .02, .18);
      part(tf, M.dark, w / 4, .9, .32, .6, .012, .5, .004); for (const a of [-.15, .15]) for (const b of [.2, .43]) round(tf, M.chrome, w / 4 + a, .91, b, .07, .075, .012);
      if (upper){ part(tf, M.oak, 0, 1.5, .17, w, .7, .34); for (let i = 1; i < n; i++) part(tf, M.dark, -w / 2 + i * dw, 1.5, .342, .008, .7, .003); }
    },
    fridge(tf){ part(tf, M.tank, 0, .03, .35, .8, 1.85, .68, .02); part(tf, M.dark, 0, .04, .692, .008, 1.82, .003); for (const x of [-.05, .05]) part(tf, M.dark, x, .8, .71, .02, .6, .03); },
    toilet(tf){ part(tf, M.ceramic, 0, .4, .1, .4, .4, .18, .04); round(tf, M.ceramic, 0, 0, .4, .14, .12, .3, 1.3); round(tf, M.ceramic, 0, .28, .42, .2, .14, .14, 1.3); round(tf, M.lacquer, 0, .42, .42, .205, .205, .03, 1.3); },
    basin(tf, w){ part(tf, M.oak, 0, .3, .24, w, .5, .46, .01); part(tf, M.ceramic, 0, .8, .25, w + .02, .1, .5, .03); part(tf, M.fabricDark, 0, .895, .27, w * .55, .008, .26); round(tf, M.chrome, 0, .9, .08, .014, .016, .18); part(tf, M.chrome, 0, 1.06, .14, .02, .02, .14); part(tf, M.mirror, 0, 1.2, .02, w, .8, .02); },
    shower(tf){ part(tf, M.ceramic, 0, 0, .45, .95, .07, .9, .02); part(tf, M.rail, 0, .07, .89, .95, 1.9, .012); part(tf, M.rail, .47, .07, .45, .012, 1.9, .88); part(tf, M.chrome, 0, .9, .03, .025, 1.15, .025); round(tf, M.chrome, 0, 2.02, .22, .12, .12, .015); part(tf, M.chrome, 0, 2.03, .12, .02, .02, .22); },
    washer(tf){ part(tf, M.lacquer, 0, 0, .3, .6, .85, .58, .02); const g = new THREE.CylinderGeometry(.17, .17, .03, 24); g.rotateX(Math.PI / 2); g.translate(0, .45, .6); g.rotateY(tf.rot); g.translate(tf.x, tf.y, tf.z); push(M.dark, g); },
  };
  // what a room is used for; rooms without a telling name get a use from their size
  const USES = [['kitchen', r => roomKind(r.name) === 'kitchen'], ['wc', /تەوالێت|تەوالیت|سەرئاو|توالیت|تواليت|مرحاض|\bwc\b|toilet/i], ['bath', r => roomKind(r.name) === 'bath'],
    ['stair', /پەیژە|قادرمە|پلیکان|stair|درج|سلم/i], ['corr', /ڕاڕەو|ممر|corridor|hallway/i], ['store', /کۆگا|مخزن|storage|store/i], ['garage', /گەراج|كراج|garage/i],
    ['kids', /منداڵ|أطفال|اطفال|kid|child/i], ['bed', /نووستن|نوم|bed/i], ['guest', /میوان|ضيوف|guest/i], ['office', /ژووری کار|مكتب|office|study/i], ['living', /هۆڵ|دانیشتن|صالة|living|\bhall\b/i]];
  function usesOf(rs, ground){
    const out = rs.map(r => { const n = (r.name || '').replace(/[\u064B-\u0652]/g, ''); const u = USES.find(([, q]) => typeof q === 'function' ? q(r) : q.test(n)); return u ? u[0] : ''; });
    const free = rs.map((r, i) => i).filter(i => !out[i]).sort((a, b) => rs[b].w * rs[b].h - rs[a].w * rs[a].h);
    for (const i of free){ const A = rs[i].w * rs[i].h * .25;
      out[i] = A < 3 || Math.min(rs[i].w, rs[i].h) < 4 ? 'corr' : A < 6 && !out.includes('bath') ? 'bath' : !out.includes('living') ? 'living' : ground && !out.includes('kitchen') ? 'kitchen' : 'bed'; }
    return out;
  }
  function furnish(F, f, yb, stair){
    const uses = usesOf(F.rooms, f === 0), y = yb + .02; seed = 11;
    F.rooms.forEach((r, i) => {
      const use = uses[i], x0 = X(r.x), x1 = X(r.x + r.w), z0 = Z(r.y), z1 = Z(r.y + r.h), hasStair = stair && stair.x0 < r.x + r.w && stair.x1 > r.x && stair.y0 < r.y + r.h && stair.y1 > r.y;
      const wet = use === 'bath' || use === 'wc';
      if (!(hasStair && f > 0)) box(wet ? M.bathTile : ['bed', 'kids', 'office'].includes(use) ? M.floorWood : M.floorTile, (x0 + x1) / 2, yb + .015, (z0 + z1) / 2, x1 - x0, .008, z1 - z0);
      // the four walls: inner face, length, and the openings in them (positions along the wall)
      const W = [['h', r.y, r.x, r.x + r.w, 0], ['h', r.y + r.h, r.x, r.x + r.w, Math.PI], ['v', r.x, r.y, r.y + r.h, Math.PI / 2], ['v', r.x + r.w, r.y, r.y + r.h, -Math.PI / 2]].map(([o, fixed, a, b, rot]) => {
        const ops = []; let th = .15;
        F.runs.filter(q => q.o === o && q.fixed === fixed && q.a < b && q.b > a).forEach(q => { if (q.ext) th = .2; openingsFor(q, f, q === F.front).forEach(p => { const s0 = (q.a - a) * .5 + p.s0, s1 = (q.a - a) * .5 + p.s1; if (s1 > 0 && s0 < (b - a) * .5) ops.push({s0, s1, y0: p.y0, y1: p.y1, door: p.type !== 'win'}); }); });
        return {o, rot, len: (b - a) * .5, th, ops: ops.sort((p, q) => p.s0 - q.s0)};
      });
      // world position of a point s along wall k, d into the room
      const at = (k, s, d) => { const w = W[k], e = w.th / 2 + d; return k === 0 ? [x0 + s, z0 + e] : k === 1 ? [x0 + s, z1 - e] : k === 2 ? [x0 + e, z0 + s] : [x1 - e, z0 + s]; };
      const used = [];                                           // rectangles already taken: x0, z0, x1, z1
      const rect = (k, s, w, d0, d1) => { const a = at(k, s - w / 2, d0), b = at(k, s + w / 2, d1); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };
      const hits = q => used.some(u => q[0] < u[2] - .01 && q[2] > u[0] + .01 && q[1] < u[3] - .01 && q[3] > u[1] + .01);
      const outside = q => q[0] < x0 + .07 || q[1] < z0 + .07 || q[2] > x1 - .07 || q[3] > z1 - .07;
      W.forEach((w, k) => w.ops.forEach(p => { if (p.door) used.push(rect(k, (p.s0 + p.s1) / 2, p.s1 - p.s0 + .1, -.1, .95)); }));
      if (hasStair) used.push([X(stair.x0), Z(stair.y0), X(stair.x1), Z(stair.y1)]);
      if (wet) W.forEach((w, k) => {                              // tiled walls
        const strip = (a, b, ya, yb2) => { if (b - a < .02 || yb2 - ya < .02) return; const [px, pz] = at(k, (a + b) / 2, .006); w.o === 'h' ? box(M.wallTile, px, yb + (ya + yb2) / 2, pz, b - a, yb2 - ya, .012) : box(M.wallTile, px, yb + (ya + yb2) / 2, pz, .012, yb2 - ya, b - a); };
        let c0 = w.th / 2; w.ops.forEach(p => { strip(c0, p.s0, 0, 2.6); strip(p.s0, p.s1, 0, p.y0); strip(p.s0, p.s1, p.y1, 2.6); c0 = p.s1; }); strip(c0, w.len - .08, 0, 2.6);
      });
      /* a place for something w wide and d deep; tall pieces stay clear of windows. walls: preferred order; mid: start from the middle of the wall */
      const spot = (w, d, {tall = false, walls, mid = false, room = 0, low = .8} = {}) => {
        const order = walls || [0, 1, 2, 3].sort((a, b) => W[b].len - W[a].len);
        for (const k of order){
          const L0 = w / 2 + .12, L1 = W[k].len - w / 2 - .12; if (L1 < L0 - 1e-6) continue;
          const c = mid ? (L0 + L1) / 2 : L0, tries = []; for (let q = 0; q <= L1 - L0 + 1e-6; q += .1) tries.push(...(mid ? [c - q / 2, c + q / 2] : [L0 + q]));
          tries.push(L1);
          for (const s of tries){
            if (s < L0 - 1e-6 || s > L1 + 1e-6 || W[k].ops.some(p => !p.door && (tall || p.y0 < low) && p.s0 < s + w / 2 && p.s1 > s - w / 2)) continue;
            const q = rect(k, s, w, 0, d), free = rect(k, s, w, 0, d + room); if (outside(q) || hits(free) || outside(free)) continue;
            used.push(q); const [px, pz] = at(k, s, .012); return {x: px, y, z: pz, rot: W[k].rot, k};
          }
        }
        return null;
      };
      const first = (sizes, d, o, fn) => { for (const w of sizes){ const tf = spot(w, d, o); if (tf){ fn(tf, w); return tf; } } return null; };
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, rw = x1 - x0, rd = z1 - z0;
      // something standing free in the middle (rug, tables): centre c, only if nothing is in the way
      const middle = (w, d) => { for (const [a, b, rot] of rw >= rd ? [[w, d, 0], [d, w, Math.PI / 2]] : [[d, w, Math.PI / 2], [w, d, 0]]) for (const [dx, dz] of [[0, 0], [.4, 0], [-.4, 0], [0, .4], [0, -.4], [.8, 0], [-.8, 0], [0, .8], [0, -.8]]){
        const q = [mx + dx - a / 2, mz + dz - b / 2, mx + dx + a / 2, mz + dz + b / 2]; if (!outside(q) && !hits(q)){ used.push(q); return {x: mx + dx, y, z: mz + dz, rot}; } } return null; };
      const rug = (tf, w, d) => part(tf, M.rug, 0, 0, 0, w, .012, d);
      const plantSpot = () => { const tf = spot(.5, .5); if (tf) PIECES.plant(tf); };
      const opposite = k => [1, 0, 3, 2][k];

      if (use === 'living' || use === 'guest'){
        const m = use === 'guest' ? M.fabricDark : M.fabric, big = first([2.6, 2, 1.6], .95, {mid: true, low: .5, room: .5}, (tf, w) => PIECES.sofa(tf, w, m, use === 'guest' ? M.linen : M.fabricAccent));
        if (use === 'living'){ const tf = spot(1.9, .45, {mid: true, walls: big ? [opposite(big.k), 0, 1, 2, 3] : undefined}); if (tf) PIECES.tv(tf); }
        first([2.6, 2, 1.6], .95, {mid: true, low: .5}, (tf, w) => PIECES.sofa(tf, w, m, M.linen));
        if (use === 'guest') first([2, 1.6, .95], .95, {mid: true, low: .5}, (tf, w) => PIECES.sofa(tf, w, m, M.linen)); else first([.95], .95, {low: .5}, (tf, w) => PIECES.sofa(tf, w, M.fabricDark));
        const c = middle(1.1, .6); if (c){ rug(c, Math.min(2.6, Math.max(rw, rd) - 1.9), Math.min(1.8, Math.min(rw, rd) - 1.7)); PIECES.table({...c, x: c.x - Math.sin(c.rot) * .3, z: c.z - Math.cos(c.rot) * .3}, 1.1, .6, .38); }
        plantSpot();
      } else if (use === 'bed'){
        let tf = spot(2.8, 2.1, {mid: true, room: .3}) || spot(2.8, 2.1, {mid: true});
        if (tf){ rug({...tf, ...(v => ({x: tf.x + v.x, z: tf.z + v.z}))(new THREE.Vector3(0, 0, 1.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), tf.rot))}, 2.5, 1.5); PIECES.bed(tf, 1.7, M.fabricDark); PIECES.night(tf, -1.17); PIECES.night(tf, 1.17); }
        else { tf = spot(1.9, 2.1, {mid: true}); if (tf) PIECES.bed(tf, 1.6, M.fabricDark); else first([1.15], 2.1, {}, t2 => PIECES.bed(t2, .95, M.fabricDark)); }
        first([2.5, 2, 1.5, 1], .62, {tall: true}, (t2, w) => PIECES.wardrobe(t2, w)); first([1.1], .46, {tall: true}, t2 => PIECES.dresser(t2)); plantSpot();
      } else if (use === 'kids'){
        first([1.1], 2.1, {}, t2 => PIECES.bed(t2, .95, M.fabricAccent)); first([1.1], 2.1, {}, t2 => PIECES.bed(t2, .95, M.fabricDark));
        first([1.5, 1], .62, {tall: true}, (t2, w) => PIECES.wardrobe(t2, w)); first([1.2], 1.2, {}, t2 => PIECES.desk(t2, 1.2)); first([.8], .36, {tall: true}, (t2, w) => PIECES.shelf(t2, w));
        const c = middle(1.5, 1); if (c) rug(c, 1.5, 1);
      } else if (use === 'kitchen'){
        const fr = spot(.85, .72, {tall: true}); if (fr) PIECES.fridge(fr);
        const wide = [4.2, 3.6, 3, 2.4, 1.8]; if (!first(wide.slice(0, 4), .65, {tall: true, room: .7}, (t2, w) => PIECES.counter(t2, w, true))) first(wide, .65, {}, (t2, w) => PIECES.counter(t2, w, false));
        const c = middle(2.2, 1.9); if (c){ const t2 = {...c, x: c.x - Math.sin(c.rot) * .42, z: c.z - Math.cos(c.rot) * .42}; PIECES.table(t2, 1.6, .85, .75); for (const a of [-.45, .45]){ PIECES.chair(c, a, -.62, 0); PIECES.chair(c, a, .62, Math.PI); } }
        else { const d = middle(1.4, 1.3); if (d){ PIECES.table({...d, x: d.x - Math.sin(d.rot) * .35, z: d.z - Math.cos(d.rot) * .35}, .8, .7, .75); PIECES.chair(d, -.6, 0, Math.PI / 2); PIECES.chair(d, .6, 0, -Math.PI / 2); } }
      } else if (wet){
        if (use === 'bath'){ const t2 = spot(.98, .92, {tall: true}); if (t2) PIECES.shower(t2); }
        first([1.1, .8, .55], .5, {tall: true}, (t2, w) => PIECES.basin(t2, w)); const t3 = spot(.55, .72); if (t3) PIECES.toilet(t3);
        if (use === 'bath'){ const t4 = spot(.64, .62); if (t4) PIECES.washer(t4); }
      } else if (use === 'office'){
        first([1.6, 1.2], 1.3, {mid: true}, (t2, w) => PIECES.desk(t2, w)); first([2, 1.2, .8], .36, {tall: true}, (t2, w) => PIECES.shelf(t2, w)); first([2, 1.6], .95, {mid: true, low: .5}, (t2, w) => PIECES.sofa(t2, w, M.fabricDark)); const c = middle(1.8, 1.2); if (c) rug(c, 1.8, 1.2); plantSpot();
      } else if (use === 'store'){
        for (let k = 0; k < 2; k++) first([2, 1.4, .8], .36, {tall: true}, (t2, w) => { PIECES.shelf(t2, w, false); for (let q = 0; q < 4; q++) part(t2, [M.linen, M.oak, M.fabric][q % 3], sr(-w / 2 + .25, w / 2 - .25), (q % 4) * .384 + .03, .17, .34, .24, .28, .01); });
      } else if (use === 'corr'){
        const t2 = Math.min(rw, rd) > 1.6 ? spot(1, .34, {mid: true}) : null; if (t2){ PIECES.table(t2, 1, .32, .8); part(t2, M.mirror, 0, 1.1, .01, .7, .8, .02); }
        if (!hasStair && Math.max(rw, rd) > 2.5){ const alongX = rw >= rd; part({x: mx, y, z: mz, rot: alongX ? 0 : Math.PI / 2}, M.rug, 0, 0, 0, Math.max(rw, rd) - 1, .012, Math.min(.9, Math.min(rw, rd) - .7)); }
      }
    });
    // inner doors: lining, and a leaf standing open
    F.runs.filter(r => !r.ext).forEach(r => openingsFor(r, f, false).forEach(o => {
      const fr = .05, t = .19;
      runBox(r, o.s0 - fr, o.s0 + .01, yb, yb + o.y1 + fr, t, M.oak); runBox(r, o.s1 - .01, o.s1 + fr, yb, yb + o.y1 + fr, t, M.oak); runBox(r, o.s0 - fr, o.s1 + fr, yb + o.y1 - .01, yb + o.y1 + fr, t, M.oak);
      runBox(r, o.s0 + .015, o.s0 + .055, yb + .025, yb + o.y1 - .02, .86, M.oak, .5); for (const e of [0, .07]) runBox(r, o.s0 + e, o.s0 + e + .012, yb + 1, yb + 1.02, .12, M.chrome, .82);
    }));
  }
  // air-conditioner outdoor unit
  function acUnit(x, y, z){
    box(M.tank, x, y + .38, z, .85, .62, .32); box(M.steel, x, y + .04, z, .8, .06, .3);
    const c = new THREE.CylinderGeometry(.23, .23, .01, 24); c.rotateX(Math.PI / 2); c.translate(x - .12, y + .38, z + .165); push(M.frame, c);
  }
  // pick a room for a U-shaped staircase (2.5 m × 3 m, needs room ≥ that)
  const stairSpot = () => window.stairSpotOf(L.floors);   // shared with the 2D plan (geometry.js)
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
    g.fillStyle = 'rgba(13,18,24,.62)'; g.beginPath(); g.roundRect(0, 0, c.width, c.height, 22); g.fill();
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
      mesh.castShadow = m !== M.rail; mesh.receiveShadow = true; mesh.userData.noAO = m === M.leaf || m === M.rail; root.add(mesh);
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

    // column size by position (sized from its load in estimate.js)
    const sideAt = new Map(L.colPts.map((c, i) => [c.join(','), p.colSide[i]])), side = (x, z) => sideAt.get(x + ',' + z) || p.a;

    // --- foundation stage
    if (stage === 'found'){
      if (p.foundType === 'raft') box(M.concrete, (X(bb.minX) + X(bb.maxX)) / 2, .03 - p.raftT / 2, (Z(bb.minY) + Z(bb.maxY)) / 2, sizeX + 1, p.raftT, sizeZ + 1);
      else if (p.foundType === 'isolated'){
        // pad footings sized from their load, tied together by ground beams
        p.footings.forEach(({p: [px, pz], B, h}) => box(M.concrete, X(px), .03 - h / 2, Z(pz), B, h, B));
        L.tieBeams.forEach(r => runBox(r, -.15, r.len + .15, -.3, .03, .3, M.concrete));
      }
      else F0.runs.forEach(r => runBox(r, -p.stripW / 2, r.len + p.stripW / 2, .03 - p.stripD, .03, p.stripW, M.concrete));
      L.colPts.forEach(([px, pz]) => box(M.concrete, X(px), (.03 + PL) / 2, Z(pz), side(px, pz), PL, side(px, pz)));
      starterBars(L.colPts, PL, p.a, 1.1);
    }

    // --- ground floor slab on plinth
    if (hasFrame){
      slab(cellRects(F0.cells), 0, PL, M.concrete);
      if (done){
        F0.runs.filter(r => r.ext).forEach(r => runBox(r, r.o === 'h' ? -.14 : 0, r.len + (r.o === 'h' ? .14 : 0), 0, PL, .28, M.accent));
        // paved yard + boundary wall (حەوش) with a gate opening at the front
        if (p.yard){
          const mx = (X(bb.minX) + X(bb.maxX)) / 2, mz = (Z(bb.minY) + Z(bb.maxY)) / 2;
          const yw = sizeX + 7, yd = sizeZ + 9, wh = 1.8;
          box(M.paving, mx, .02, mz + 1, yw, .04, yd);
          const x0 = mx - yw / 2, x1 = mx + yw / 2, z0 = mz + 1 - yd / 2, z1 = mz + 1 + yd / 2, gate = 3.2;
          const yardWall = (ax, az, bx, bz) => {
            const len = Math.hypot(bx - ax, bz - az), horiz = az === bz;
            box(facade, (ax + bx) / 2, wh / 2, (az + bz) / 2, horiz ? len + .2 : .2, wh, horiz ? .2 : len);
            box(M.coping, (ax + bx) / 2, wh + .025, (az + bz) / 2, horiz ? len + .26 : .26, .05, horiz ? .26 : len);
          };
          yardWall(x0, z0, x1, z0); yardWall(x0, z0, x0, z1); yardWall(x1, z0, x1, z1);
          yardWall(x0, z1, mx - gate / 2, z1); yardWall(mx + gate / 2, z1, x1, z1);
          [mx - gate / 2 - .3, mx + gate / 2 + .3].forEach(px => { box(M.bay, px, (wh + .35) / 2, z1, .6, wh + .35, .42); box(M.coping, px, wh + .375, z1, .68, .05, .5); });
          // steel gate: frame with horizontal slats
          box(M.frame, mx, .14, z1, gate, .08, .06); box(M.frame, mx, 1.96, z1, gate, .08, .06);
          [-gate / 2 + .04, 0, gate / 2 - .04].forEach(dx => box(M.frame, mx + dx, 1.05, z1, .08, 1.9, .07));
          for (let y = .24; y < 1.9; y += .125) box(M.steel, mx, y + .05, z1, gate - .1, .1, .03);
          // planting beds along the front wall, on both sides of the drive
          for (const [a, b] of [[x0 + .1, mx - gate / 2 - .9], [mx + gate / 2 + .9, x1 - .1]]) if (b - a > 1){
            box(M.coping, (a + b) / 2, .08, z1 - .95, b - a, .16, 1.7); box(M.grass, (a + b) / 2, .1, z1 - .95, b - a - .16, .16, 1.54);
            const n = Math.floor((b - a) / .95); for (let i = 0; i < n; i++) plant('shrub', a + (i + .5) * (b - a) / n, z1 - .7, .85 + (i * 37 % 10) / 30, i * 1.7, .16);
          }
          plant('tree', x0 + 1.3, z1 - 1.1, 1, 0, .1);
          for (let i = 0; i < 3; i++) plant('cypress', x1 - .8, z0 + 1.2 + i * 1.9, .95 + i * .06, i);
          plant('tree', x0 - 2.6, z1 - .6, 1.25, 1.9); plant('tree', x1 + 3.2, z0 + 3.5, 1.3, 3.3); plant('tree', x0 - 7, z0 - 4, 1.5, 1); plant('tree', x1 + 9, z0 - 7, 1.7, 2.5); plant('tree', x0 - 14, z1 - 5, 1.35, 4); plant('tree', x1 + 16, z0 + 3, 1.4, 5);
          // pavement and street in front
          const sw = 1.8, rw = 7;
          box(M.paving, mx, .04, z1 + .1 + sw / 2, 400, .08, sw); box(M.coping, mx, .05, z1 + .1 + sw + .08, 400, .12, .16);
          box(M.asphalt, mx, .005, z1 + .26 + sw + rw / 2, 400, .03, rw);
          for (let x = -60; x <= 60; x += 6) box(M.line, mx + x, .022, z1 + .26 + sw + rw / 2, 2.6, .006, .12);
        }
      }
    }

    // --- front of the house: the stone bay around the door, and which floors the white frame goes on
    const bay = done ? window.entranceBay(Fs, L.colPts) : [], bayAt = f => bay.find(q => q.f === f);
    const topF = N - 1;
    const frameOn = f => {
      if (!done || f !== topF) return null;
      const r = Fs[f].front, q = bayAt(f); if (!r || !q) return null;
      const [s0, s1] = r.len - q.s1 > q.s0 ? [q.s1 + .05, r.len + .1] : [-.1, q.s0 - .05];
      return s1 - s0 >= 2.6 ? {s0, s1} : null;
    };
    // --- floors (each with its own plan)
    if (hasFrame) for (let f = 0; f < VF; f++){
      const F = Fs[f], yb = PL + f * H, topShown = f === VF - 1, roofHidden = topShown && cut, yr = yb + H;
      if (done) slab(rectsOf(F.cells, f >= 1), yb + .001, yb + .012, M.tiles);
      if (stair && f < N - 1) stairs(stair, yb, H, done ? M.trim : M.concrete);
      if (f >= 1 && F.front) openingsFor(F.front, f, true).filter(o => o.type === 'bdoor').forEach(o => balcony(F.front, o, yb, done));
      if (!done){
        F.cols.forEach(([px, pz]) => box(M.concrete, X(px), yb + (H - t) / 2, Z(pz), side(px, pz), H - t, side(px, pz)));
        F.beams.forEach(r => runBox(r, -p.b / 2, r.len + p.b / 2, yb + H - p.d, yb + H - t, p.b, M.concrete));
      }
      if (!roofHidden){
        slab(rectsOf(F.slabCells, f < N - 1), yb + H - t, yr - (done ? .002 : 0), done ? M.trim : M.concrete);
        F.slabEdge.forEach(r => {
          const th = done ? .2 : p.b, e = r.o === 'h' ? th / 2 : 0;
          runBox(r, -e, r.len + e, yr - t - (done ? .03 : 0), yr, th, done ? facade : M.concrete);
          if (done && f < N - 1) runBox(r, -e, r.len + e, yr - .012, yr + .012, th + .006, M.groove);      // shadow joint at each floor
        });
        // roof / terrace: the part of this slab not covered by the floor above
        const showAbove = f + 1 < VF;
        if (done) slab(cellRects(showAbove ? F.roofCells : F.slabCells), yr, yr + .03, M.roof);
        if (hasWalls) (showAbove ? F.parapet : F.slabEdge).forEach(r => {
          const e = r.o === 'h' ? .1 : 0;
          runBox(r, -e, r.len + e, yr, yr + .95, .2, done ? facade : M.block);
          if (done) runBox(r, -e - .04, r.len + e + .04, yr + .95, yr + 1, .26, M.coping);
        });
        if (topShown && stage === 'frame') starterBars(F.cols, yr, p.a, .9);
      }
      if (hasWalls){
        F.runs.forEach(r => {
          const th = r.ext ? .2 : .15, ops = openingsFor(r, f, r === F.front);
          wallRun(r, yb, H - t - (done ? .03 : 0), th, done ? (r.ext ? facade : M.int) : M.block, ops);
          if (done) ops.forEach(o => (o.type === 'win' || o.type === 'bdoor') ? windowAt(r, o, yb, th, r === F.front) : o.type === 'door' && doorAt(r, o, yb, th, PL, !!bayAt(1) && VF > 1));
        });
        const q = bayAt(f), fr = frameOn(f), last = f === VF - 1, topY = roofHidden ? yr - t : yr;
        if (q){
          layer(q.r, q.s0, q.s1, yb, topY + (last && !roofHidden ? .95 : 0), q.holes, M.bay, .05);
          if (last && !roofHidden) runBox(q.r, q.s0 - .03, q.s1 + .03, yr + .95, yr + 1, .34, M.coping);
        }
        if (fr && !roofHidden) facadeFrame(F.front, fr.s0, fr.s1, yb - (f ? .12 : 0), yr + .2, openingsFor(F.front, f, true).map(o => ({...o, y0: o.y0 - (.22 - (f ? .12 : 0)), y1: o.y1 - (.22 - (f ? .12 : 0))})));
      }
      if (done && cut && topShown) furnish(F, f, yb, stair);
      // water tanks on a steel stand — typical on local rooftops
      if (f === N - 1 && VF === N && !cut && done){
        const [tcx, tcy] = F.cells.reduce((m, c) => (c[0] + c[1] < m[0] + m[1] ? c : m), F.cells[0]);
        const tx = X(tcx) + 1.6, tz = Z(tcy) + 1.6;
        box(M.steel, tx + .6, yr + .3, tz, 2.3, .06, 1.1);
        [[-.5, -.5], [-.5, .5], [1.7, -.5], [1.7, .5]].forEach(([dx, dz]) => box(M.steel, tx + dx, yr + .15, tz + dz, .05, .3, .05));
        [0, 1.2].forEach(dx => {
          const put = (r1, r2, h, y) => { const c = new THREE.CylinderGeometry(r1, r2, h, 28); c.translate(tx + dx, yr + y, tz); push(M.tank, c); };
          put(.48, .48, .95, .81); [.5, .8, 1.1].forEach(y => put(.5, .5, .05, y)); put(.2, .48, .16, 1.365); put(.2, .2, .06, 1.47);
        });
        acUnit(tx + 3, yr + .03, tz - .2); acUnit(tx + 4.2, yr + .03, tz - .2);
      }
    }

    // room names when looking inside
    if (cut && hasWalls){
      const yb = PL + (VF - 1) * H, hgt = .026;   // constant on-screen size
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
    const dist = R / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.08 / Math.min(1, camera.aspect);
    controls.target.set(0, h * .4, 0);
    if (high){
      // inside view: close to the floor being looked at, steep enough to see over the walls
      const ty = .45 + (Math.min(viewFloors || p.N, p.N) - 1) * p.H, D = Math.hypot(sizeX, sizeZ) * .5 / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * .92 / Math.min(1, camera.aspect);
      controls.target.set(0, ty, 0); camera.position.set(D * .28, ty + D * .82, D * .5);
    }
    else camera.position.set(dist * .5, h * .4 + dist * .13, dist * .86);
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
    // leaf cards and clear glass are solid squares to the AO pass: leave them out of it
    const hide = gtao.overrideVisibility; gtao.overrideVisibility = function(){ hide.call(this); scene.traverse(o => { if (o.userData.noAO) o.visible = false; }); };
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
  let shownN = 0;
  function fillFloors(){
    const N = window.APP?.params.N || 1, s = document.getElementById('vFloors'), cur = viewFloors;
    s.innerHTML = Array.from({length: N}, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
    // showing the whole house stays showing the whole house when floors are added
    viewFloors = cur && cur < shownN && cur <= N ? cur : N; shownN = N; s.value = viewFloors;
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
    if (cut){ cut = false; vCut.classList.remove('on'); setHint(); frameCamera(); }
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
  /* inside view: a double click (or double tap) on a room brings the camera to it */
  renderer.domElement.addEventListener('dblclick', e => {
    if (!cut || !L) return;
    const b = renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster(), hit = new THREE.Vector3(), p = window.APP.params;
    const fl = Math.min(viewFloors || p.N, p.N) - 1, ty = .45 + fl * p.H;
    ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), camera);
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -ty - .5), hit)) return;
    const r = L.floors[fl].rooms.find(q => hit.x >= X(q.x) && hit.x <= X(q.x + q.w) && hit.z >= Z(q.y) && hit.z <= Z(q.y + q.h)); if (!r) return;
    const D = 3.4 + Math.max(r.w, r.h) * .5 * 1.25;
    controls.target.set(X(r.x + r.w / 2), ty + .5, Z(r.y + r.h / 2)); camera.position.set(controls.target.x + D * .25, ty + .5 + D * .85, controls.target.z + D * .62); controls.update(); requestRender();
  });
  const vHint = document.querySelector('.vhint'), setHint = () => { vHint.dataset.i18n = cut ? 'v_hint_in' : 'v_hint'; vHint.textContent = t(vHint.dataset.i18n); };
  const vRot = document.getElementById('vRot'), vCut = document.getElementById('vCut');
  vRot.onclick = () => { controls.autoRotate = !controls.autoRotate; vRot.classList.toggle('on', controls.autoRotate); requestRender(); };
  vCut.onclick = () => { cut = !cut; vCut.classList.toggle('on', cut); setHint(); build(); frameCamera(); };
  document.getElementById('vFloors').onchange = e => { viewFloors = +e.target.value; build(); };
  document.getElementById('vReset').onclick = () => frameCamera();
  document.getElementById('vFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : wrap.requestFullscreen();
  document.getElementById('vShot').onclick = () => {
    composer ? composer.render() : renderer.render(scene, camera);
    const a = document.createElement('a'); a.download = 'khanoo-3d.png'; a.href = renderer.domElement.toDataURL('image/png'); a.click();
  };

  fillFloors(); build();
})();
