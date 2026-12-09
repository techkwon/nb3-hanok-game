(() => {
  'use strict';

  const WORLD_W = 1344;
  const WORLD_H = 756;
  const PLAY_ZOOM = 1.6;
  const INTRO_DURATION = 12.2;

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const elLoading = document.getElementById('loading');
  const elIntroCaption = document.getElementById('intro-caption');
  const elCaptionText = document.getElementById('caption-text');
  const elToast = document.getElementById('toast');
  const elBtnReplay = document.getElementById('btn-replay');
  const elPersimmonBadge = document.getElementById('persimmon-badge');
  const elPersimmonCount = document.getElementById('persimmon-count');
  const elTouchControls = document.getElementById('touch-controls');
  const elControlsHint = document.getElementById('controls-hint');
  const elBtnAction = document.getElementById('btn-action');

  // --- Subtle Web Audio synthesizer (no external files, zero autoplay errors) ---
  const SFX = (() => {
    let ac = null;
    function ensure() {
      if (!ac) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) ac = new AudioCtx();
      }
      if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
      return ac;
    }
    function tone(freq, dur, type = 'sine', gainVal = 0.05, endFreq = null, delay = 0) {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime + delay;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gainVal, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
    return {
      step() { tone(135 + Math.random() * 25, 0.055, 'triangle', 0.022, 85); },
      chest() {
        tone(523.25, 0.14, 'triangle', 0.07, 659.25, 0);
        tone(659.25, 0.16, 'triangle', 0.07, 783.99, 0.08);
        tone(783.99, 0.28, 'sine', 0.08, 1046.5, 0.17);
      },
      rustle() {
        tone(220, 0.08, 'triangle', 0.04, 150, 0);
        tone(340, 0.12, 'sine', 0.045, 190, 0.07);
      },
      plop() {
        tone(280, 0.1, 'sine', 0.055, 120, 0);
        tone(420, 0.08, 'sine', 0.035, 520, 0.04);
      },
      meow() {
        tone(640, 0.16, 'sine', 0.04, 820, 0);
        tone(820, 0.22, 'sine', 0.035, 580, 0.14);
      }
    };
  })();

  // --- Static world layers definition ---
  // Ordered strictly back-to-front for static-vs-static overlaps
  const STATIC_LAYERS_DEF = [
    {
      id: 'house',
      label: 'HOUSE',
      lift: 68,
      tilt: -0.032,
      baseLine: [[95, 335], [265, 418], [595, 250]],
      introOrder: 0
    },
    {
      id: 'pots',
      label: 'POTS',
      lift: 56,
      tilt: 0.026,
      baseLine: [[602, 278], [722, 332], [838, 275]],
      introOrder: 3
    },
    {
      id: 'tree',
      label: 'TREE',
      lift: 74,
      tilt: 0.034,
      baseLine: [[840, 296], [890, 296]],
      introOrder: 1
    },
    {
      id: 'well',
      label: 'WELL',
      lift: 58,
      tilt: -0.028,
      baseLine: [[422, 446], [512, 456]],
      introOrder: 2
    },
    {
      id: 'wall_fr_right',
      label: null,
      lift: 0,
      tilt: 0,
      baseLine: [[732, 474], [1008, 335]],
      isWall: true
    },
    {
      id: 'gate',
      label: 'GATE',
      lift: 0,
      tilt: 0,
      baseLine: [[625, 526], [722, 474]],
      isWall: true,
      introOrder: 4
    },
    {
      id: 'wall_fr_left',
      label: null,
      lift: 0,
      tilt: 0,
      baseLine: [[360, 660], [622, 530]],
      isWall: true
    },
    {
      id: 'wall_fl',
      label: null,
      lift: 0,
      tilt: 0,
      baseLine: [[0, 452], [360, 660]],
      isWall: true
    },
    {
      id: 'bench',
      label: 'BENCH',
      lift: 34,
      tilt: -0.02,
      baseLine: [[474, 616], [562, 574]],
      introOrder: 5
    },
    {
      id: 'chest',
      label: 'CHEST',
      lift: 42,
      tilt: 0.025,
      baseLine: [[1196, 566], [1248, 588], [1280, 564]],
      introOrder: 6
    },
    {
      id: 'pumpkins',
      label: 'PUMPKINS',
      lift: 30,
      tilt: -0.02,
      baseLine: [[45, 610], [185, 655]],
      introOrder: 9
    }
  ];

  // Intro detection boxes (Stage 2: "AI가 장면을 이해하고")
  const INTRO_BOXES = [
    { id: 'HOUSE',    x: 64,   y: 8,   w: 552, h: 410, delay: 0.00 },
    { id: 'TREE',     x: 670,  y: 4,   w: 410, h: 316, delay: 0.18 },
    { id: 'WELL',     x: 415,  y: 357, w: 100, h: 115, delay: 0.36 },
    { id: 'POTS',     x: 598,  y: 184, w: 244, h: 154, delay: 0.54 },
    { id: 'GATE',     x: 572,  y: 294, w: 200, h: 248, delay: 0.72 },
    { id: 'BENCH',    x: 465,  y: 550, w: 104, h: 80,  delay: 0.88 },
    { id: 'PLAYER',   x: 878,  y: 408, w: 58,  h: 128, delay: 1.04, highlight: true },
    { id: 'CAT',      x: 985,  y: 440, w: 52,  h: 58,  delay: 1.20, highlight: true },
    { id: 'STONES',   x: 912,  y: 530, w: 258, h: 152, delay: 1.36 },
    { id: 'CHEST',    x: 1191, y: 503, w: 92,  h: 90,  delay: 1.52, highlight: true },
    { id: 'PUMPKINS', x: 24,   y: 562, w: 194, h: 108, delay: 1.66 }
  ];

  // --- Asset Loading ---
  const images = {};
  let layersMeta = null;
  let walkMaskData = null;
  let walkOutlineCanvas = null; // Pre-rendered collision outline overlay for intro Stage 4

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      let tries = 0;
      img.onerror = () => {
        // up to two retries: a busy static server can drop a request on first load
        if (tries++ < 2) setTimeout(() => { img.src = src + (src.includes('?') ? '&' : '?') + 'r=' + tries; }, 300 * tries);
        else reject(new Error('Failed to load ' + src));
      };
      img.src = src;
    });
  }

  async function loadAllAssets() {
    const metaResp = await fetch('assets/layers_meta.json');
    layersMeta = await metaResp.json();

    const assetFiles = {
      scene: 'assets/scene.jpg',
      plate: 'assets/plate.jpg',
      walkmask: 'assets/walkmask.png',
      boy_walk: 'assets/boy_walk.png',
      cat_walk: 'assets/cat_walk.png',
      house: 'assets/house.png',
      tree: 'assets/tree.png',
      pots: 'assets/pots.png',
      well: 'assets/well.png',
      bench: 'assets/bench.png',
      pumpkins: 'assets/pumpkins.png',
      chest: 'assets/chest.png',
      boy: 'assets/boy.png',
      cat: 'assets/cat.png',
      gate: 'assets/gate.png',
      wall_fl: 'assets/wall_fl.png',
      wall_fr_left: 'assets/wall_fr_left.png',
      wall_fr_right: 'assets/wall_fr_right.png'
    };

    const entries = await Promise.all(
      Object.entries(assetFiles).map(async ([k, url]) => [k, await loadImage(url)])
    );
    for (const [k, img] of entries) images[k] = img;

    // Extract walkability mask pixels into a fast lookup Uint8Array
    const mCan = document.createElement('canvas');
    mCan.width = WORLD_W;
    mCan.height = WORLD_H;
    const mCtx = mCan.getContext('2d', { willReadFrequently: true });
    mCtx.drawImage(images.walkmask, 0, 0, WORLD_W, WORLD_H);
    const rgba = mCtx.getImageData(0, 0, WORLD_W, WORLD_H).data;
    walkMaskData = new Uint8Array(WORLD_W * WORLD_H);
    for (let i = 0; i < walkMaskData.length; i++) {
      walkMaskData[i] = rgba[i * 4] > 128 ? 1 : 0;
    }

    // Pre-compute crisp glowing collision boundary map for Intro Stage 4 ("다시 세계로 조립하면")
    walkOutlineCanvas = document.createElement('canvas');
    walkOutlineCanvas.width = WORLD_W;
    walkOutlineCanvas.height = WORLD_H;
    const oCtx = walkOutlineCanvas.getContext('2d');
    const oImg = oCtx.createImageData(WORLD_W, WORLD_H);
    const od = oImg.data;
    for (let y = 2; y < WORLD_H - 2; y++) {
      const row = y * WORLD_W;
      for (let x = 2; x < WORLD_W - 2; x++) {
        const idx = row + x;
        const v = walkMaskData[idx];
        const p = idx * 4;
        if (v) {
          // Check 2px neighborhood for walkable boundary edge
          const edge =
            !walkMaskData[idx - 1] || !walkMaskData[idx + 1] ||
            !walkMaskData[idx - WORLD_W] || !walkMaskData[idx + WORLD_W] ||
            !walkMaskData[idx - 2] || !walkMaskData[idx + 2] ||
            !walkMaskData[idx - 2 * WORLD_W] || !walkMaskData[idx + 2 * WORLD_W];
          if (edge) {
            od[p] = 110; od[p + 1] = 255; od[p + 2] = 195; od[p + 3] = 235;
          } else if ((x + y) % 28 === 0) {
            // Subtle diagonal tech grid over walkable ground
            od[p] = 120; od[p + 1] = 240; od[p + 2] = 185; od[p + 3] = 36;
          }
        }
      }
    }
    oCtx.putImageData(oImg, 0, 0);
  }

  // --- Collision Helpers ---
  function isMaskWalkable(x, y) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 14 || ix >= WORLD_W - 14 || iy < 14 || iy >= WORLD_H - 14) return false;
    return walkMaskData[iy * WORLD_W + ix] === 1;
  }

  // Isometric foot ellipse check (rx=10, ry=5)
  function canStandAt(x, y) {
    return (
      isMaskWalkable(x, y) &&
      isMaskWalkable(x - 10, y) &&
      isMaskWalkable(x + 10, y) &&
      isMaskWalkable(x, y - 5) &&
      isMaskWalkable(x, y + 5) &&
      isMaskWalkable(x - 7, y - 3) &&
      isMaskWalkable(x + 7, y + 3) &&
      isMaskWalkable(x - 7, y + 3) &&
      isMaskWalkable(x + 7, y - 3)
    );
  }

  // --- Piecewise-linear base line evaluation for exact isometric depth sorting ---
  function evalBaseY(baseLine, x) {
    if (baseLine.length === 1) return baseLine[0][1];
    if (x <= baseLine[0][0]) {
      // Gently clamp at first point (walls extend across their own x-span)
      return baseLine[0][1];
    }
    const last = baseLine[baseLine.length - 1];
    if (x >= last[0]) {
      return last[1];
    }
    for (let i = 0; i < baseLine.length - 1; i++) {
      const [x0, y0] = baseLine[i];
      const [x1, y1] = baseLine[i + 1];
      if (x >= x0 && x <= x1) {
        const t = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
        return y0 + (y1 - y0) * t;
      }
    }
    return last[1];
  }

  // --- Game State ---
  const state = {
    mode: 'intro', // 'intro' | 'play'
    introTime: 0,
    time: 0,
    persimmonsCollected: 0,
    chestOpened: false,
    chestShake: 0,
    chestGlow: 0,
    treeShake: 0,
    treeDrops: 0,
    toastText: '',
    toastTimer: 0,
    camera: { x: WORLD_W / 2, y: WORLD_H / 2, zoom: 1.0 },
    player: {
      x: 907,
      y: 528,
      dir: 0, // 0=down, 1=left, 2=right, 3=up
      moving: false,
      hasMoved: false,
      animTime: 0,
      stepTimer: 0,
      speed: 148
    },
    cat: {
      x: 1011,
      y: 492,
      dir: 1,
      moving: false,
      animTime: 0,
      sitTimer: 1.0,
      bubbleText: '',
      bubbleTimer: 0
    },
    trail: [], // Breadcrumb path for cat to follow smoothly through gate & stones
    particles: [],
    fallenPersimmons: [],
    leaves: []
  };

  function initAmbientLeaves() {
    state.leaves = [];
    const colors = ['#d96b27', '#e59a32', '#c84b1e', '#efb84b'];
    for (let i = 0; i < 16; i++) {
      state.leaves.push({
        x: Math.random() * WORLD_W,
        y: Math.random() * WORLD_H,
        vx: -10 - Math.random() * 14,
        vy: 12 + Math.random() * 14,
        phase: Math.random() * Math.PI * 2,
        size: 3.5 + Math.random() * 3.5,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 2.2
      });
    }
  }

  function resetGame(startIntro = true) {
    state.mode = startIntro ? 'intro' : 'play';
    state.introTime = 0;
    state.persimmonsCollected = 0;
    state.chestOpened = false;
    state.chestShake = 0;
    state.chestGlow = 0;
    state.treeShake = 0;
    state.treeDrops = 0;
    state.toastTimer = 0;
    elToast.classList.add('hidden');
    elPersimmonBadge.classList.add('hidden');
    elPersimmonCount.textContent = '0';

    // Exact starting positions matching scene.jpg
    state.player.x = 907;
    state.player.y = 528;
    state.player.dir = 0;
    state.player.moving = false;
    state.player.hasMoved = false;
    state.player.animTime = 0;

    state.cat.x = 1011;
    state.cat.y = 492;
    state.cat.dir = 1;
    state.cat.moving = false;
    state.cat.animTime = 0;
    state.cat.sitTimer = 1.0;
    state.cat.bubbleTimer = 0;

    state.trail = [{ x: state.player.x, y: state.player.y }];
    state.particles = [];
    state.fallenPersimmons = [];

    if (startIntro) {
      state.camera.x = WORLD_W / 2;
      state.camera.y = WORLD_H / 2;
      state.camera.zoom = 1.0;
    } else {
      state.camera.zoom = PLAY_ZOOM;
      const clamped = clampCamera(state.player.x, state.player.y, PLAY_ZOOM);
      state.camera.x = clamped.x;
      state.camera.y = clamped.y;
      elIntroCaption.classList.add('hidden');
    }
  }

  function showToast(text, duration = 2.6) {
    state.toastText = text;
    state.toastTimer = duration;
    elToast.textContent = text;
    elToast.classList.remove('hidden');
  }

  function addPersimmons(n) {
    state.persimmonsCollected += n;
    elPersimmonCount.textContent = String(state.persimmonsCollected);
    elPersimmonBadge.classList.remove('hidden');
    elPersimmonBadge.classList.remove('pop');
    void elPersimmonBadge.offsetWidth;
    elPersimmonBadge.classList.add('pop');
    setTimeout(() => elPersimmonBadge.classList.remove('pop'), 220);
  }

  // --- Input Handling ---
  const keys = { up: false, down: false, left: false, right: false };

  function skipIntroIfPlaying() {
    if (state.mode === 'intro') {
      state.mode = 'play';
      elIntroCaption.classList.add('hidden');
    }
  }

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    if (state.mode === 'intro') {
      if (['Space', 'Enter', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(code)) {
        skipIntroIfPlaying();
        return;
      }
    }
    if (code === 'ArrowUp' || code === 'KeyW') keys.up = true;
    if (code === 'ArrowDown' || code === 'KeyS') keys.down = true;
    if (code === 'ArrowLeft' || code === 'KeyA') keys.left = true;
    if (code === 'ArrowRight' || code === 'KeyD') keys.right = true;
    if ((code === 'Space' || code === 'KeyE' || code === 'Enter') && !e.repeat) {
      tryInteract();
    }
  });

  window.addEventListener('keyup', (e) => {
    const code = e.code;
    if (code === 'ArrowUp' || code === 'KeyW') keys.up = false;
    if (code === 'ArrowDown' || code === 'KeyS') keys.down = false;
    if (code === 'ArrowLeft' || code === 'KeyA') keys.left = false;
    if (code === 'ArrowRight' || code === 'KeyD') keys.right = false;
  });

  window.addEventListener('blur', () => {
    keys.up = keys.down = keys.left = keys.right = false;
  });

  // Canvas click / tap: skips intro OR interacts with nearby chest/tree/cat
  canvas.addEventListener('pointerdown', (e) => {
    if (state.mode === 'intro') {
      skipIntroIfPlaying();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const sx = (e.clientX - rect.left) * (WORLD_W / rect.width);
    const sy = (e.clientY - rect.top) * (WORLD_H / rect.height);
    const wx = state.camera.x + (sx - WORLD_W / 2) / state.camera.zoom;
    const wy = state.camera.y + (sy - WORLD_H / 2) / state.camera.zoom;

    // Clicking on chest or tree when nearby triggers interaction
    const near = getNearestInteractable();
    if (near) {
      if (near.type === 'chest' && Math.hypot(wx - 1236, wy - 548) < 95) {
        tryInteract();
        return;
      }
      if (near.type === 'tree' && Math.hypot(wx - 880, wy - 190) < 220) {
        tryInteract();
        return;
      }
    }
    // Clicking directly on the cute white cat makes her meow!
    if (Math.hypot(wx - state.cat.x, wy - (state.cat.y - 24)) < 44) {
      state.cat.bubbleText = '야옹~';
      state.cat.bubbleTimer = 1.6;
      SFX.meow();
    }
  });

  elBtnReplay.addEventListener('click', () => {
    resetGame(true);
    elBtnReplay.blur();
  });

  // Touch controls setup
  function setupTouchControls() {
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth <= 768;
    if (isTouch) {
      elTouchControls.classList.remove('hidden');
      elControlsHint.textContent = '화면 방향키로 이동 · 확인 버튼으로 상호작용';
    }
    const btns = document.querySelectorAll('.dpad-btn');
    btns.forEach((btn) => {
      const dir = btn.dataset.dir;
      const onStart = (ev) => {
        ev.preventDefault();
        skipIntroIfPlaying();
        keys[dir] = true;
        btn.classList.add('active');
      };
      const onEnd = (ev) => {
        ev.preventDefault();
        keys[dir] = false;
        btn.classList.remove('active');
      };
      btn.addEventListener('pointerdown', onStart);
      btn.addEventListener('pointerup', onEnd);
      btn.addEventListener('pointercancel', onEnd);
      btn.addEventListener('pointerleave', onEnd);
    });
    elBtnAction.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (state.mode === 'intro') {
        skipIntroIfPlaying();
      } else {
        tryInteract();
      }
    });
  }

  // --- Interactions (Treasure Chest & Persimmon Tree) ---
  function getNearestInteractable() {
    const px = state.player.x;
    const py = state.player.y;

    // Chest interaction zone (around chest at 1236, 560)
    const dChest = Math.hypot(px - 1234, py - 564);
    if (dChest < 98) {
      return {
        type: 'chest',
        promptX: 1236,
        promptY: 492,
        label: state.chestOpened ? '' : '열기'
      };
    }

    // Persimmon tree interaction zone:
    // Reachable either from inside courtyard near trunk (825, 318)
    // OR from outside dirt path under overhanging branches (975, 295)
    const dTreeIn = Math.hypot(px - 825, py - 318);
    const dTreeOut = Math.hypot(px - 975, py - 295);
    if (dTreeIn < 92 || dTreeOut < 96) {
      return {
        type: 'tree',
        promptX: 878,
        promptY: 220,
        label: '감 따기'
      };
    }

    return null;
  }

  function spawnChestBurst(cx, cy) {
    // Golden sparkles
    for (let i = 0; i < 28; i++) {
      const ang = (Math.PI * 2 * i) / 28 + (Math.random() - 0.5) * 0.25;
      const spd = 55 + Math.random() * 110;
      state.particles.push({
        kind: 'sparkle',
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        g: 150,
        life: 0.75 + Math.random() * 0.45,
        maxLife: 1.1,
        size: 3 + Math.random() * 4.5,
        color: i % 3 === 0 ? '#fff6cc' : (i % 2 === 0 ? '#ffc845' : '#ff8c24')
      });
    }
    // 3 bouncing persimmon pops arcing upward out of the chest!
    for (let k = -1; k <= 1; k++) {
      state.particles.push({
        kind: 'persimmonPop',
        x: cx + k * 8,
        y: cy - 6,
        vx: k * 48 + (Math.random() - 0.5) * 14,
        vy: -135 - Math.abs(k) * 18,
        g: 320,
        life: 1.25,
        maxLife: 1.25,
        size: 9
      });
    }
  }

  function dropPersimmonFromTree() {
    state.treeShake = 0.55;
    state.treeDrops += 1;
    SFX.rustle();

    // Pick a landing spot right near the player (either inside courtyard or outside path)
    const tx = state.player.x + (Math.random() - 0.5) * 44;
    const ty = state.player.y + (Math.random() - 0.5) * 20;
    const landX = Math.max(760, Math.min(1045, tx));
    const landY = Math.max(265, Math.min(360, ty));

    // Spawn falling autumn leaves from canopy
    for (let i = 0; i < 14; i++) {
      state.particles.push({
        kind: 'leaf',
        x: 780 + Math.random() * 220,
        y: 80 + Math.random() * 120,
        vx: (Math.random() - 0.5) * 50,
        vy: 30 + Math.random() * 45,
        g: 20,
        life: 1.4 + Math.random() * 0.8,
        maxLife: 2.2,
        size: 4 + Math.random() * 3,
        color: i % 2 === 0 ? '#e37724' : '#f1ae38'
      });
    }

    // Spawn a physical falling persimmon that bounces and rests on the ground
    state.fallenPersimmons.push({
      x: landX + (Math.random() - 0.5) * 22,
      y: landY,          // Ground foot Y for depth sorting
      z: 145 + Math.random() * 40, // Height above ground
      vz: 0,
      bounced: false,
      landed: false,
      age: 0
    });
    if (state.fallenPersimmons.length > 8) {
      state.fallenPersimmons.shift();
    }

    addPersimmons(1);
    const lines = ['감 하나가 뚝!', '잘 익은 가을 감!', '달콤한 감을 땄어요!'];
    showToast(lines[(state.treeDrops - 1) % lines.length], 2.2);
  }

  function tryInteract() {
    const near = getNearestInteractable();
    if (!near) {
      // Friendly meow if standing right beside the cat
      if (Math.hypot(state.player.x - state.cat.x, state.player.y - state.cat.y) < 72) {
        state.cat.bubbleText = '야옹~';
        state.cat.bubbleTimer = 1.6;
        SFX.meow();
      }
      return;
    }

    if (near.type === 'chest') {
      if (!state.chestOpened) {
        state.chestOpened = true;
        state.chestShake = 0.45;
        state.chestGlow = 1.0;
        spawnChestBurst(1236, 536);
        addPersimmons(3);
        SFX.chest();
        showToast('찾았다! 감 세 개', 3.2);
      } else {
        state.chestShake = 0.22;
        showToast('보물상자에서 감 세 개를 이미 찾았어요', 2.2);
      }
    } else if (near.type === 'tree') {
      dropPersimmonFromTree();
    }
  }

  // --- Camera Helper ---
  function clampCamera(x, y, zoom) {
    const halfW = WORLD_W / (2 * zoom);
    const halfH = WORLD_H / (2 * zoom);
    return {
      x: Math.max(halfW, Math.min(WORLD_W - halfW, x)),
      y: Math.max(halfH, Math.min(WORLD_H - halfH, y))
    };
  }

  // --- Update Loop ---
  function update(dt) {
    state.time += dt;

    // Ambient autumn leaves
    for (const lf of state.leaves) {
      lf.phase += dt * 1.9;
      lf.x += (lf.vx + Math.sin(lf.phase) * 14) * dt;
      lf.y += lf.vy * dt;
      lf.rot += lf.vrot * dt;
      if (lf.y > WORLD_H + 16 || lf.x < -16) {
        lf.x = Math.random() * (WORLD_W + 180);
        lf.y = -12 - Math.random() * 40;
      }
    }

    if (state.toastTimer > 0) {
      state.toastTimer -= dt;
      if (state.toastTimer <= 0) {
        elToast.classList.add('hidden');
      }
    }

    if (state.chestShake > 0) state.chestShake = Math.max(0, state.chestShake - dt);
    if (state.treeShake > 0) state.treeShake = Math.max(0, state.treeShake - dt);

    // Update Intro Timeline
    if (state.mode === 'intro') {
      state.introTime += dt;
      updateIntroCaption(state.introTime);

      // Smooth zoom-in during final stage ("이제 게임", 11.0s -> 12.2s)
      if (state.introTime >= 11.0) {
        const p = Math.min(1, (state.introTime - 11.0) / 1.2);
        const ease = easeInOutCubic(p);
        state.camera.zoom = 1.0 + (PLAY_ZOOM - 1.0) * ease;
        const target = clampCamera(state.player.x, state.player.y, state.camera.zoom);
        state.camera.x = WORLD_W / 2 + (target.x - WORLD_W / 2) * ease;
        state.camera.y = WORLD_H / 2 + (target.y - WORLD_H / 2) * ease;
      } else {
        state.camera.zoom = 1.0;
        state.camera.x = WORLD_W / 2;
        state.camera.y = WORLD_H / 2;
      }

      if (state.introTime >= INTRO_DURATION) {
        state.mode = 'play';
        elIntroCaption.classList.add('hidden');
      }
      return;
    }

    // --- Play Mode Update ---
    let ix = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    let iy = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
    const p = state.player;

    if (ix !== 0 || iy !== 0) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;

      // Choose facing row: 0=down, 1=left, 2=right, 3=up
      if (Math.abs(ix) > Math.abs(iy) * 0.9) {
        p.dir = ix < 0 ? 1 : 2;
      } else {
        p.dir = iy > 0 ? 0 : 3;
      }

      const stepX = ix * p.speed * dt;
      const stepY = iy * p.speed * 0.86 * dt; // Slight isometric vertical scaling

      const oldX = p.x;
      const oldY = p.y;

      if (canStandAt(p.x + stepX, p.y + stepY)) {
        p.x += stepX;
        p.y += stepY;
      } else if (canStandAt(p.x + stepX, p.y)) {
        p.x += stepX;
      } else if (canStandAt(p.x, p.y + stepY)) {
        p.y += stepY;
      } else {
        // Gentle diagonal slide along isometric stone walls (~26 deg slope)
        const s1x = stepX * 0.65;
        const s1y = stepX * 0.35;
        const s2x = stepX * 0.65;
        const s2y = -stepX * 0.35;
        if (Math.abs(stepX) > 0.1 && canStandAt(p.x + s1x, p.y + s1y)) {
          p.x += s1x; p.y += s1y;
        } else if (Math.abs(stepX) > 0.1 && canStandAt(p.x + s2x, p.y + s2y)) {
          p.x += s2x; p.y += s2y;
        }
      }

      const movedDist = Math.hypot(p.x - oldX, p.y - oldY);
      p.moving = movedDist > 0.08;
      if (p.moving) {
        p.hasMoved = true;
        p.animTime += dt * 7.8;
        p.stepTimer += dt;
        if (p.stepTimer >= 0.32) {
          p.stepTimer = 0;
          SFX.step();
        }
        // Record breadcrumb trail for the cat
        const last = state.trail[state.trail.length - 1];
        if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 8) {
          state.trail.push({ x: p.x, y: p.y });
          if (state.trail.length > 90) state.trail.shift();
        }
      }
    } else {
      p.moving = false;
      p.animTime = 0;
      p.stepTimer = 0.2;
    }

    // --- Cat Follower AI (smooth trail follow with distance lag) ---
    updateCat(dt);

    // --- Particles & Fallen Persimmons ---
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += pt.g * dt;
    }

    for (const fp of state.fallenPersimmons) {
      fp.age += dt;
      if (!fp.landed) {
        fp.vz -= 520 * dt;
        fp.z += fp.vz * dt;
        if (fp.z <= 0) {
          fp.z = 0;
          if (!fp.bounced) {
            fp.bounced = true;
            fp.vz = 130;
            SFX.plop();
          } else {
            fp.landed = true;
            fp.vz = 0;
          }
        }
      }
    }

    // --- Smooth Camera Follow (1.6x zoom, clamped to scene) ---
    const zoomAlpha = 1 - Math.exp(-5.5 * dt);
    state.camera.zoom += (PLAY_ZOOM - state.camera.zoom) * zoomAlpha;
    const camTarget = clampCamera(p.x, p.y - 26, state.camera.zoom);
    const posAlpha = 1 - Math.exp(-6.2 * dt);
    state.camera.x += (camTarget.x - state.camera.x) * posAlpha;
    state.camera.y += (camTarget.y - state.camera.y) * posAlpha;
  }

  function updateCat(dt) {
    const c = state.cat;
    const p = state.player;
    if (c.bubbleTimer > 0) c.bubbleTimer = Math.max(0, c.bubbleTimer - dt);

    // Don't start trotting until player has moved a bit away from start
    const distToPlayer = Math.hypot(p.x - c.x, p.y - c.y);
    if (!p.hasMoved) {
      c.moving = false;
      return;
    }

    // Find a breadcrumb target ~62px behind the player along the trail
    let targetX = p.x;
    let targetY = p.y;
    let accum = 0;
    for (let i = state.trail.length - 1; i > 0; i--) {
      const a = state.trail[i];
      const b = state.trail[i - 1];
      const seg = Math.hypot(a.x - b.x, a.y - b.y);
      accum += seg;
      if (accum >= 58) {
        targetX = b.x;
        targetY = b.y;
        break;
      }
    }

    const dx = targetX - c.x;
    const dy = targetY - c.y;
    const distToTarget = Math.hypot(dx, dy);

    const startThreshold = c.moving ? 14 : 68;
    if (distToPlayer > startThreshold && distToTarget > 10) {
      const speed = Math.min(138, 70 + distToTarget * 1.15);
      const vx = (dx / distToTarget) * speed * dt;
      const vy = (dy / distToTarget) * speed * dt;

      if (isMaskWalkable(c.x + vx, c.y + vy)) {
        c.x += vx;
        c.y += vy;
      } else if (isMaskWalkable(c.x + vx, c.y)) {
        c.x += vx;
      } else if (isMaskWalkable(c.x, c.y + vy)) {
        c.y += vy;
      } else {
        // Gentle catch-up along trail so cat never gets permanently snagged on a corner
        c.x += vx * 0.7;
        c.y += vy * 0.7;
      }

      if (Math.abs(dx) > Math.abs(dy) * 0.85) {
        c.dir = dx < 0 ? 1 : 2;
      } else {
        c.dir = dy > 0 ? 0 : 3;
      }
      c.moving = true;
      c.sitTimer = 0;
      c.animTime += dt * 8.4;
    } else {
      c.moving = false;
      c.sitTimer += dt;
    }
  }

  let lastCaptionKey = '';
  function updateIntroCaption(t) {
    let text = '';
    if (t < 2.2) text = '그냥 그림 한 장';
    else if (t < 5.2) text = 'AI가 장면을 이해하고';
    else if (t < 8.6) text = '물건을 하나씩 떼어 내서';
    else if (t < 11.0) text = '다시 세계로 조립하면';
    else text = '이제 게임';

    if (text !== lastCaptionKey) {
      lastCaptionKey = text;
      elCaptionText.textContent = text;
      elIntroCaption.classList.remove('hidden');
    }
  }

  // --- Easing Functions ---
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOutBack(t) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  // --- Drawing Helpers ---
  function drawShadow(x, y, rx, ry, alpha = 0.28) {
    ctx.save();
    ctx.fillStyle = `rgba(28, 18, 10, ${alpha})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawStaticLayer(def, liftAmount = 0, extraDx = 0, extraDy = 0, extraRot = 0) {
    const meta = layersMeta.layers[def.id];
    const img = images[def.id];
    if (!meta || !img) return;

    const cx = meta.x + meta.w / 2;
    const cy = meta.y + meta.h / 2;

    if (liftAmount > 0.001) {
      const liftY = def.lift * liftAmount;
      const scale = 1 + 0.045 * liftAmount;
      const skewX = def.tilt * liftAmount;

      // Ground drop shadow under lifted layer
      ctx.save();
      ctx.globalAlpha = 0.28 * liftAmount;
      ctx.filter = 'brightness(0)';
      ctx.drawImage(img, meta.x + liftY * 0.25, meta.y + liftY * 0.14, meta.w, meta.h);
      ctx.restore();

      // Lifted object with slight 3D tilt & elevation
      ctx.save();
      ctx.translate(cx + extraDx, cy - liftY + extraDy);
      ctx.transform(scale, 0, skewX, scale, 0, 0);
      if (extraRot) ctx.rotate(extraRot);
      ctx.drawImage(img, -meta.w / 2, -meta.h / 2, meta.w, meta.h);
      ctx.restore();
    } else if (extraDx || extraDy || extraRot) {
      ctx.save();
      ctx.translate(cx + extraDx, meta.y + meta.h + extraDy);
      if (extraRot) ctx.rotate(extraRot);
      ctx.drawImage(img, -meta.w / 2, -meta.h, meta.w, meta.h);
      ctx.restore();
    } else {
      ctx.drawImage(img, meta.x, meta.y, meta.w, meta.h);
    }

    // Subtle open-chest golden shimmer once opened
    if (def.id === 'chest' && state.chestOpened && liftAmount === 0) {
      const pulse = 0.55 + 0.45 * Math.sin(state.time * 4.2);
      ctx.save();
      const grad = ctx.createRadialGradient(1236, 534, 4, 1236, 534, 44);
      grad.addColorStop(0, `rgba(255, 224, 118, ${0.42 * pulse})`);
      grad.addColorStop(1, 'rgba(255, 180, 60, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(1236, 534, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawBoy(liftAmount = 0) {
    const p = state.player;
    const meta = layersMeta.layers.boy;

    // During intro OR before player ever moves, render exact original boy.png cutout
    if (state.mode === 'intro' || !p.hasMoved) {
      const img = images.boy;
      const liftY = 48 * liftAmount;
      if (liftAmount > 0.001) {
        drawShadow(p.x, p.y - 2, 18 * (1 + 0.25 * liftAmount), 8 * (1 + 0.2 * liftAmount), 0.26 * liftAmount);
        ctx.save();
        ctx.translate(meta.x + meta.w / 2, meta.y + meta.h / 2 - liftY);
        ctx.transform(1 + 0.06 * liftAmount, 0, -0.03 * liftAmount, 1 + 0.06 * liftAmount, 0, 0);
        ctx.drawImage(img, -meta.w / 2, -meta.h / 2, meta.w, meta.h);
        ctx.restore();
      } else {
        drawShadow(p.x, p.y - 1, 17, 7, 0.26);
        ctx.drawImage(img, p.x - meta.w / 2, p.y - meta.h + 4, meta.w, meta.h);
      }
      return;
    }

    // Walking / Directional Sprite Sheet (4x4, 128x128 per cell)
    const sheet = images.boy_walk;
    const cell = 128;
    const frameOrder = [0, 1, 2, 3];
    const col = p.moving ? frameOrder[Math.floor(p.animTime) % 4] : 0;
    const row = p.dir;

    // Match original boy height (~124px)
    const drawSize = 136;
    const bob = p.moving ? Math.abs(Math.sin(p.animTime * Math.PI * 0.5)) * 2.5 : Math.sin(state.time * 2.4) * 0.8;

    drawShadow(p.x, p.y - 1, 17, 7, 0.28);
    ctx.drawImage(
      sheet,
      col * cell, row * cell, cell, cell,
      Math.round(p.x - drawSize / 2),
      Math.round(p.y - drawSize + 8 - bob),
      drawSize, drawSize
    );
  }

  function drawCat(liftAmount = 0) {
    const c = state.cat;
    const meta = layersMeta.layers.cat;

    if (state.mode === 'intro' || (!c.moving && c.sitTimer > 0.35)) {
      const img = images.cat;
      const liftY = 42 * liftAmount;
      if (liftAmount > 0.001) {
        drawShadow(c.x, c.y - 2, 16 * (1 + 0.2 * liftAmount), 7 * (1 + 0.2 * liftAmount), 0.24 * liftAmount);
        ctx.save();
        ctx.translate(meta.x + meta.w / 2, meta.y + meta.h / 2 - liftY);
        ctx.transform(1 + 0.06 * liftAmount, 0, 0.03 * liftAmount, 1 + 0.06 * liftAmount, 0, 0);
        ctx.drawImage(img, -meta.w / 2, -meta.h / 2, meta.w, meta.h);
        ctx.restore();
      } else {
        const breath = Math.sin(state.time * 3.1) * 0.8;
        drawShadow(c.x, c.y - 2, 16, 6.5, 0.24);
        ctx.drawImage(img, Math.round(c.x - meta.w / 2), Math.round(c.y - meta.h + 4 - breath), meta.w, meta.h);
      }
    } else {
      const sheet = images.cat_walk;
      const cell = 128;
      const col = Math.floor(c.animTime) % 4;
      const row = c.dir;
      const drawSize = 70;
      const bob = Math.abs(Math.sin(c.animTime * Math.PI * 0.5)) * 2.0;

      drawShadow(c.x, c.y - 2, 16, 6.5, 0.24);
      ctx.drawImage(
        sheet,
        col * cell, row * cell, cell, cell,
        Math.round(c.x - drawSize / 2),
        Math.round(c.y - drawSize + 10 - bob),
        drawSize, drawSize
      );
    }

    // Cute meow speech bubble
    if (c.bubbleTimer > 0 && state.mode === 'play') {
      ctx.save();
      const bx = c.x;
      const by = c.y - 62;
      ctx.font = '600 13px "Pretendard", "Apple SD Gothic Neo", sans-serif';
      const tw = ctx.measureText(c.bubbleText).width;
      const pw = tw + 16;
      const ph = 24;
      ctx.fillStyle = 'rgba(255, 250, 240, 0.94)';
      ctx.strokeStyle = 'rgba(72, 48, 30, 0.75)';
      ctx.lineWidth = 1.5;
      roundRect(ctx, bx - pw / 2, by - ph / 2, pw, ph, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3b2616';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.bubbleText, bx, by + 0.5);
      ctx.restore();
    }
  }

  function drawFallenPersimmon(fp) {
    const r = 8.5;
    const py = fp.y - fp.z - r * 0.6;
    // Ground shadow shrinks as persimmon is high in the air
    const shScale = Math.max(0.35, 1 - fp.z / 240);
    drawShadow(fp.x, fp.y, 9 * shScale, 4.2 * shScale, 0.32 * shScale);

    ctx.save();
    // Plump hand-drawn orange persimmon matching scene style
    ctx.fillStyle = '#e86819';
    ctx.strokeStyle = '#472512';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(fp.x, py, r, r * 0.86, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Warm highlight
    ctx.fillStyle = '#ffae4c';
    ctx.beginPath();
    ctx.ellipse(fp.x - 2.6, py - 2.2, 3.2, 2.2, -0.4, 0, Math.PI * 2);
    ctx.fill();

    // Green calyx
    ctx.fillStyle = '#4b7328';
    ctx.beginPath();
    ctx.ellipse(fp.x, py - r * 0.72, 4.2, 2.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  // --- Exact Painter's Order using Topological Sort over Base-Lines ---
  function renderWorldLayers(liftMap = null) {
    // Build list of render items
    const items = [];

    // 1. Static layers (fixed indices 0..N-1)
    for (let i = 0; i < STATIC_LAYERS_DEF.length; i++) {
      const def = STATIC_LAYERS_DEF[i];
      const meta = layersMeta.layers[def.id];
      const lift = liftMap ? (liftMap[def.id] || 0) : 0;
      let dx = 0, dy = 0, rot = 0;
      if (def.id === 'chest' && state.chestShake > 0) {
        dx = Math.sin(state.chestShake * 55) * 4.5 * (state.chestShake / 0.45);
        dy = -Math.abs(Math.sin(state.chestShake * 28)) * 5 * (state.chestShake / 0.45);
      }
      if (def.id === 'tree' && state.treeShake > 0) {
        rot = Math.sin(state.treeShake * 42) * 0.025 * (state.treeShake / 0.55);
      }
      items.push({
        kind: 'static',
        staticIdx: i,
        def,
        bbox: meta,
        sortY: evalBaseY(def.baseLine, meta.x + meta.w / 2),
        draw: () => drawStaticLayer(def, lift, dx, dy, rot)
      });
    }

    // 2. Dynamic entities: Boy, Cat, Fallen Persimmons
    items.push({
      kind: 'dynamic',
      id: 'boy',
      x: state.player.x,
      y: state.player.y,
      bbox: { x: state.player.x - 42, y: state.player.y - 128, w: 84, h: 132 },
      sortY: state.player.y,
      draw: () => drawBoy(liftMap ? (liftMap.boy || 0) : 0)
    });

    items.push({
      kind: 'dynamic',
      id: 'cat',
      x: state.cat.x,
      y: state.cat.y,
      bbox: { x: state.cat.x - 32, y: state.cat.y - 64, w: 64, h: 68 },
      sortY: state.cat.y,
      draw: () => drawCat(liftMap ? (liftMap.cat || 0) : 0)
    });

    for (let i = 0; i < state.fallenPersimmons.length; i++) {
      const fp = state.fallenPersimmons[i];
      items.push({
        kind: 'dynamic',
        id: 'fp_' + i,
        x: fp.x,
        y: fp.y,
        bbox: { x: fp.x - 14, y: fp.y - 24, w: 28, h: 28 },
        sortY: fp.y,
        draw: () => drawFallenPersimmon(fp)
      });
    }

    // Build DAG edges
    const n = items.length;
    const adj = Array.from({ length: n }, () => []);
    const indeg = new Int32Array(n);

    function addEdge(u, v) {
      adj[u].push(v);
      indeg[v]++;
    }

    function boxesOverlap(a, b, pad = 16) {
      return (
        a.x - pad < b.x + b.w &&
        a.x + a.w + pad > b.x &&
        a.y - pad < b.y + b.h &&
        a.y + a.h + pad > b.y
      );
    }

    // Static-to-static ordering (preserve exact known visual layering for overlapping static layers)
    for (let i = 0; i < n; i++) {
      if (items[i].kind !== 'static') continue;
      for (let j = i + 1; j < n; j++) {
        if (items[j].kind !== 'static') continue;
        if (boxesOverlap(items[i].bbox, items[j].bbox, 8)) {
          addEdge(i, j);
        }
      }
    }

    // Dynamic-to-static ordering using exact base-line evaluation at entity's foot X
    for (let i = 0; i < n; i++) {
      if (items[i].kind !== 'dynamic') continue;
      const d = items[i];
      for (let j = 0; j < n; j++) {
        if (items[j].kind !== 'static') continue;
        const s = items[j];
        if (!boxesOverlap(d.bbox, s.bbox, 24)) continue;
        const sy = evalBaseY(s.def.baseLine, d.x);
        if (d.y < sy) {
          addEdge(i, j); // dynamic entity is BEHIND static object
        } else {
          addEdge(j, i); // dynamic entity is IN FRONT OF static object
        }
      }
    }

    // Dynamic-to-dynamic ordering by foot Y
    for (let i = 0; i < n; i++) {
      if (items[i].kind !== 'dynamic') continue;
      for (let j = i + 1; j < n; j++) {
        if (items[j].kind !== 'dynamic') continue;
        if (items[i].y <= items[j].y) addEdge(i, j);
        else addEdge(j, i);
      }
    }

    // Kahn's topological sort (tie-broken by staticIdx / sortY)
    const done = new Uint8Array(n);
    const order = [];
    for (let step = 0; step < n; step++) {
      let pick = -1;
      for (let i = 0; i < n; i++) {
        if (done[i] || indeg[i] !== 0) continue;
        if (pick === -1 || items[i].sortY < items[pick].sortY) {
          pick = i;
        }
      }
      if (pick === -1) {
        // Cycle fallback (should never trigger): pick lowest sortY remaining
        for (let i = 0; i < n; i++) {
          if (done[i]) continue;
          if (pick === -1 || items[i].sortY < items[pick].sortY) pick = i;
        }
      }
      done[pick] = 1;
      order.push(pick);
      for (const nxt of adj[pick]) indeg[nxt]--;
    }

    for (const idx of order) {
      items[idx].draw();
    }
  }

  // --- Subtle Stream Water Shimmer ---
  function drawStreamShimmer() {
    ctx.save();
    const spots = [
      [1235, 395, 22], [1165, 445, 26], [1088, 500, 24],
      [940, 595, 24], [855, 650, 26], [768, 708, 22]
    ];
    for (let i = 0; i < spots.length; i++) {
      const [x, y, len] = spots[i];
      const wave = Math.sin(state.time * 2.2 + i * 1.4);
      const alpha = 0.14 + 0.12 * Math.max(0, wave);
      ctx.strokeStyle = `rgba(235, 249, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + wave * 3, y);
      ctx.lineTo(x + len + wave * 3, y - len * 0.55);
      ctx.stroke();
    }
    ctx.restore();
  }

  // --- Floating Interaction Prompt in World Space ---
  function drawInteractPrompt() {
    const near = getNearestInteractable();
    if (!near || !near.label) return;

    const bob = Math.sin(state.time * 4.5) * 3.5;
    const x = near.promptX;
    const y = near.promptY + bob;
    const isTouch = !elTouchControls.classList.contains('hidden');
    const text = isTouch ? near.label : `Space · ${near.label}`;

    ctx.save();
    ctx.font = '600 12.5px "Pretendard", "Apple SD Gothic Neo", sans-serif';
    const tw = ctx.measureText(text).width;
    const pw = tw + 20;
    const ph = 26;

    ctx.fillStyle = 'rgba(24, 17, 11, 0.84)';
    ctx.strokeStyle = 'rgba(255, 212, 134, 0.82)';
    ctx.lineWidth = 1.4;
    roundRect(ctx, x - pw / 2, y - ph / 2, pw, ph, 13);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff5e0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  // --- Intro Overlays ---
  function drawIntroStage2Boxes(t) {
    // t in [2.2, 5.2)
    const localT = t - 2.2;
    const fadeOut = t > 4.8 ? Math.max(0, 1 - (t - 4.8) / 0.4) : 1;

    ctx.save();
    // Subtle scanning sweep bar across the scene
    if (localT < 1.9) {
      const scanX = (localT / 1.9) * WORLD_W;
      const g = ctx.createLinearGradient(scanX - 90, 0, scanX + 10, 0);
      g.addColorStop(0, 'rgba(130, 245, 210, 0)');
      g.addColorStop(0.85, 'rgba(130, 245, 210, 0.16)');
      g.addColorStop(1, 'rgba(195, 255, 235, 0.55)');
      ctx.fillStyle = g;
      ctx.fillRect(scanX - 90, 0, 100, WORLD_H);
    }

    ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, Monaco, monospace';

    for (const b of INTRO_BOXES) {
      const age = localT - b.delay;
      if (age <= 0) continue;
      const snap = Math.min(1, age / 0.24);
      const scale = 1.08 - 0.08 * easeOutBack(snap);
      const alpha = Math.min(1, age / 0.16) * fadeOut;

      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const w = b.w * scale;
      const h = b.h * scale;
      const rx = cx - w / 2;
      const ry = cy - h / 2;

      const color = b.highlight ? '#ffd36b' : '#7ef5ce';
      ctx.globalAlpha = alpha;

      // Thin bounding box
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(rx, ry, w, h);

      // Corner accent ticks
      const tk = Math.min(12, w * 0.22, h * 0.22);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(rx, ry + tk); ctx.lineTo(rx, ry); ctx.lineTo(rx + tk, ry);
      ctx.moveTo(rx + w - tk, ry); ctx.lineTo(rx + w, ry); ctx.lineTo(rx + w, ry + tk);
      ctx.moveTo(rx, ry + h - tk); ctx.lineTo(rx, ry + h); ctx.lineTo(rx + tk, ry + h);
      ctx.moveTo(rx + w - tk, ry + h); ctx.lineTo(rx + w, ry + h); ctx.lineTo(rx + w, ry + h - tk);
      ctx.stroke();

      // English ID tag
      const tagW = ctx.measureText(b.id).width + 12;
      const tagH = 19;
      const tagY = Math.max(4, ry - tagH - 3);
      ctx.fillStyle = 'rgba(18, 14, 10, 0.84)';
      ctx.fillRect(rx, tagY, tagW, tagH);
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.id, rx + 6, tagY + tagH / 2 + 0.5);
    }
    ctx.restore();
  }

  function computeIntroLiftMap(t) {
    // Stage 3: 5.2s..8.6s (lift up staggered)
    // Stage 4: 8.6s..9.8s (drop smoothly back down)
    const map = {};
    const liftable = [
      { id: 'house', order: 0 },
      { id: 'tree', order: 1 },
      { id: 'well', order: 2 },
      { id: 'pots', order: 3 },
      { id: 'bench', order: 4 },
      { id: 'boy', order: 5 },
      { id: 'cat', order: 6 },
      { id: 'chest', order: 7 },
      { id: 'pumpkins', order: 8 }
    ];
    for (const item of liftable) {
      if (t < 5.2) {
        map[item.id] = 0;
      } else if (t < 8.6) {
        const start = 5.2 + item.order * 0.16;
        const p = Math.max(0, Math.min(1, (t - start) / 0.72));
        map[item.id] = easeOutCubic(p);
      } else if (t < 9.95) {
        const start = 8.6 + item.order * 0.06;
        const p = Math.max(0, Math.min(1, (t - start) / 0.65));
        map[item.id] = 1 - easeInOutCubic(p);
      } else {
        map[item.id] = 0;
      }
    }
    return map;
  }

  function drawIntroCollisionFlash(t) {
    // Stage 4: 9.2s -> 11.2s, brief glowing collision mask + depth lines flash
    if (t < 9.2 || t > 11.2) return;
    let alpha = 0;
    if (t < 9.75) alpha = (t - 9.2) / 0.55;
    else if (t < 10.45) alpha = 1;
    else alpha = Math.max(0, 1 - (t - 10.45) / 0.75);

    ctx.save();
    ctx.globalAlpha = alpha * 0.82;
    ctx.drawImage(walkOutlineCanvas, 0, 0);

    // Briefly highlight depth-sort foot base-lines in warm gold
    ctx.globalAlpha = alpha * 0.7;
    ctx.strokeStyle = '#ffd670';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 5]);
    for (const def of STATIC_LAYERS_DEF) {
      if (def.isWall && def.id !== 'gate') continue;
      ctx.beginPath();
      def.baseLine.forEach(([x, y], idx) => {
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  // --- Main Render ---
  function render() {
    ctx.save();
    ctx.clearRect(0, 0, WORLD_W, WORLD_H);

    // Apply camera transform
    ctx.translate(WORLD_W / 2, WORLD_H / 2);
    ctx.scale(state.camera.zoom, state.camera.zoom);
    ctx.translate(-state.camera.x, -state.camera.y);

    if (state.mode === 'intro' && state.introTime < 5.2) {
      // Stage 1 & 2: Original scene.jpg full screen + AI detection boxes
      ctx.drawImage(images.scene, 0, 0, WORLD_W, WORLD_H);
      if (state.introTime >= 2.2) {
        drawIntroStage2Boxes(state.introTime);
      }
    } else {
      // Stage 3, 4, 5 & Gameplay: Clean plate + depth-sorted layers!
      ctx.drawImage(images.plate, 0, 0, WORLD_W, WORLD_H);
      drawStreamShimmer();

      const liftMap = state.mode === 'intro' ? computeIntroLiftMap(state.introTime) : null;
      renderWorldLayers(liftMap);

      if (state.mode === 'intro') {
        drawIntroCollisionFlash(state.introTime);
      } else {
        // Particles (chest sparkles, persimmon pops, shaken tree leaves)
        for (const pt of state.particles) {
          const a = Math.max(0, Math.min(1, pt.life / pt.maxLife));
          ctx.save();
          ctx.globalAlpha = a;
          if (pt.kind === 'sparkle') {
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size * a, 0, Math.PI * 2);
            ctx.fill();
          } else if (pt.kind === 'persimmonPop') {
            ctx.fillStyle = '#eb6b1c';
            ctx.strokeStyle = '#472512';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else if (pt.kind === 'leaf') {
            ctx.translate(pt.x, pt.y);
            ctx.rotate(pt.life * 4);
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.ellipse(0, 0, pt.size, pt.size * 0.55, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        // Ambient autumn leaves
        for (const lf of state.leaves) {
          ctx.save();
          ctx.globalAlpha = 0.68;
          ctx.translate(lf.x, lf.y);
          ctx.rotate(lf.rot);
          ctx.fillStyle = lf.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, lf.size, lf.size * 0.52, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        drawInteractPrompt();
      }
    }

    ctx.restore();
  }

  // --- Main RAF Loop ---
  let lastTs = 0;
  function loop(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // --- Boot ---
  (async () => {
    try {
      setupTouchControls();
      initAmbientLeaves();
      await loadAllAssets();
      resetGame(true);
      elLoading.classList.add('hidden');
      // Expose minimal debug handle for automated QA (read-only friendly)
      window.__HANOK_GAME__ = { state, canStandAt, resetGame, tryInteract };
      // TechKwon logo intro (brand/boot.js): tell it the assets are ready, then wait until it is gone
      if (window.__hanokBoot) {
        const { intro } = await window.__hanokBoot; // resolves once brand/boot.js has run
        if (typeof window.__hanokReady === 'function') window.__hanokReady();
        try { await intro; } catch (e) {}
      }
      resetGame(true);
      requestAnimationFrame(loop);
    } catch (err) {
      console.error(err);
      document.querySelector('.tk-intro')?.remove();
      elLoading.innerHTML = `<div class="loading-box">에셋을 불러오지 못했습니다.<br><small>${err.message}</small></div>`;
    }
  })();
})();
