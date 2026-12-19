(() => {
  'use strict';

  // ===================== Config =====================
  const COLS = 12, ROWS = 16, TILE = 64;
  const W = COLS * TILE, H = ROWS * TILE;
  const MAX_WAVES = 15, MAX_LEVEL = 3;
  const START_GOLD = 120, START_LIVES = 20;
  const BEST_KEY = 'pathguard_best_wave';

  // Path corners in grid cells (first and last are outside the grid).
  const PATH_NODES = [
    [-1, 1], [8, 1], [8, 4], [2, 4], [2, 8], [9, 8], [9, 12], [3, 12], [3, 14], [12, 14],
  ];

  const ENEMY_TYPES = {
    runner: { hp: 30, speed: 2.3, reward: 5, leak: 1, r: 0.30, color: '#6fdc6f' },
    swarm:  { hp: 14, speed: 3.1, reward: 2, leak: 1, r: 0.22, color: '#f2cf4a' },
    tank:   { hp: 120, speed: 1.25, reward: 12, leak: 2, r: 0.40, color: '#5b9bf0' },
    boss:   { hp: 750, speed: 0.85, reward: 60, leak: 10, r: 0.58, color: '#e05577' },
  };

  const TOWER_TYPES = {
    gun:    { name: 'Gun', cost: 25, color: '#3fd0b8', base: { range: 2.3, damage: 9, cooldown: 0.45 }, projSpeed: 15 },
    frost:  { name: 'Frost', cost: 35, color: '#7fb6ff', base: { range: 2.0, damage: 4, cooldown: 1.0 }, projSpeed: 12 },
    cannon: { name: 'Cannon', cost: 50, color: '#ff9a3c', base: { range: 2.1, damage: 26, cooldown: 1.25 }, projSpeed: 10 },
  };

  // 15 waves. Each wave is a list of groups: { type, count, gap, delay } (seconds).
  const WAVES = [
    [{ type: 'runner', count: 6, gap: 0.9, delay: 0 }],
    [{ type: 'runner', count: 8, gap: 0.8, delay: 0 }],
    [{ type: 'swarm', count: 12, gap: 0.35, delay: 0 }, { type: 'runner', count: 5, gap: 0.9, delay: 5 }],
    [{ type: 'runner', count: 10, gap: 0.6, delay: 0 }, { type: 'swarm', count: 8, gap: 0.35, delay: 6 }],
    [{ type: 'tank', count: 2, gap: 3, delay: 0 }, { type: 'runner', count: 8, gap: 0.7, delay: 2 }],
    [{ type: 'swarm', count: 18, gap: 0.3, delay: 0 }, { type: 'tank', count: 2, gap: 3, delay: 4 }],
    [{ type: 'runner', count: 14, gap: 0.5, delay: 0 }, { type: 'tank', count: 3, gap: 2.5, delay: 5 }],
    [{ type: 'boss', count: 1, gap: 1, delay: 0 }, { type: 'runner', count: 10, gap: 0.6, delay: 3 }],
    [{ type: 'swarm', count: 20, gap: 0.28, delay: 0 }, { type: 'tank', count: 4, gap: 2.2, delay: 4 }],
    [{ type: 'runner', count: 16, gap: 0.45, delay: 0 }, { type: 'tank', count: 4, gap: 2, delay: 5 }, { type: 'swarm', count: 12, gap: 0.3, delay: 12 }],
    [{ type: 'tank', count: 6, gap: 1.8, delay: 0 }, { type: 'boss', count: 1, gap: 1, delay: 6 }],
    [{ type: 'swarm', count: 26, gap: 0.25, delay: 0 }, { type: 'runner', count: 12, gap: 0.5, delay: 5 }],
    [{ type: 'runner', count: 20, gap: 0.4, delay: 0 }, { type: 'tank', count: 6, gap: 1.6, delay: 4 }, { type: 'boss', count: 1, gap: 1, delay: 12 }],
    [{ type: 'tank', count: 8, gap: 1.5, delay: 0 }, { type: 'swarm', count: 24, gap: 0.24, delay: 4 }, { type: 'runner', count: 14, gap: 0.45, delay: 10 }],
    [{ type: 'boss', count: 2, gap: 6, delay: 0 }, { type: 'tank', count: 6, gap: 1.8, delay: 3 }, { type: 'runner', count: 14, gap: 0.4, delay: 8 }, { type: 'swarm', count: 20, gap: 0.25, delay: 14 }],
  ];

  // ===================== Path geometry =====================
  const cellKey = (c, r) => c + ',' + r;
  const pathCells = new Set();
  for (let i = 0; i < PATH_NODES.length - 1; i++) {
    const [c1, r1] = PATH_NODES[i], [c2, r2] = PATH_NODES[i + 1];
    const dc = Math.sign(c2 - c1), dr = Math.sign(r2 - r1);
    let c = c1, r = r1;
    for (;;) {
      if (c >= 0 && c < COLS && r >= 0 && r < ROWS) pathCells.add(cellKey(c, r));
      if (c === c2 && r === r2) break;
      c += dc; r += dr;
    }
  }

  const pts = PATH_NODES.map(([c, r]) => ({ x: (c + 0.5) * TILE, y: (r + 0.5) * TILE }));
  const segments = [];
  let totalLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    segments.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, len, cum: totalLen });
    totalLen += len;
  }

  function pointAt(d) {
    if (d <= 0) return { x: pts[0].x, y: pts[0].y };
    for (const s of segments) {
      if (d <= s.cum + s.len) {
        const t = (d - s.cum) / s.len;
        return { x: s.ax + (s.bx - s.ax) * t, y: s.ay + (s.by - s.ay) * t };
      }
    }
    const last = pts[pts.length - 1];
    return { x: last.x, y: last.y };
  }

  // ===================== DOM =====================
  const $ = id => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const stage = $('stage');
  const hud = {
    lives: $('lives'), livesBox: $('livesBox'), gold: $('gold'), wave: $('waveLabel'),
    speedBtn: $('speedBtn'), pauseBtn: $('pauseBtn'),
  };
  const buildRow = $('buildRow'), towerRow = $('towerRow'), actionRow = $('actionRow');
  const towerInfo = $('towerInfo'), upgradeBtn = $('upgradeBtn'), sellBtn = $('sellBtn'), closeTowerBtn = $('closeTowerBtn');
  const startBtn = $('startBtn');
  const overlay = $('overlay'), overlayTitle = $('overlayTitle'), overlayText = $('overlayText'), againBtn = $('againBtn');

  // ===================== Sound =====================
  let ac = null, lastShootSfx = -1, lastKillSfx = -1;

  function initAudio() {
    if (!ac) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) ac = new AC();
      } catch (e) { ac = null; }
    }
    if (ac && ac.state === 'suspended') ac.resume();
  }

  function tone(f1, f2, dur, type, vol) {
    if (!ac || ac.state !== 'running') return;
    const t0 = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t0);
    if (f2 && f2 !== f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(ac.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  }

  const sfxBuild = () => tone(520, 780, 0.09, 'triangle', 0.06);
  const sfxUpgrade = () => { tone(600, 900, 0.1, 'triangle', 0.06); setTimeout(() => tone(900, 1200, 0.1, 'triangle', 0.05), 90); };
  const sfxSell = () => tone(520, 320, 0.1, 'triangle', 0.05);
  const sfxDeny = () => tone(160, 120, 0.12, 'square', 0.04);
  const sfxKill = () => {
    if (state.time - lastKillSfx < 0.05) return;
    lastKillSfx = state.time;
    tone(320, 520, 0.06, 'triangle', 0.03);
  };
  const sfxLeak = () => tone(220, 110, 0.22, 'sawtooth', 0.05);
  const sfxWave = () => { tone(440, 440, 0.1, 'triangle', 0.05); setTimeout(() => tone(660, 660, 0.14, 'triangle', 0.05), 100); };
  const sfxWaveClear = () => { tone(660, 880, 0.12, 'triangle', 0.05); setTimeout(() => tone(880, 1100, 0.14, 'triangle', 0.05), 110); };
  const sfxWin = () => { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, f, 0.18, 'triangle', 0.06), i * 130)); };
  const sfxLose = () => { tone(300, 90, 0.6, 'sawtooth', 0.06); setTimeout(() => tone(200, 70, 0.6, 'sawtooth', 0.05), 200); };

  // ===================== State =====================
  const state = {
    gold: START_GOLD, lives: START_LIVES, wave: 0, phase: 'idle', // idle | wave | won | lost
    enemies: [], towers: [], projectiles: [], particles: [], texts: [],
    queue: [], spawnIndex: 0, waveTime: 0,
    selectedBuild: null, selectedTower: null,
    speed: 1, paused: false, time: 0, flash: 0, shake: 0,
    best: 0,
  };
  const towerMap = new Map();
  let buildBtns = [];

  try { state.best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch (e) { state.best = 0; }

  function updateBest() {
    if (state.wave > state.best) {
      state.best = state.wave;
      try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
    }
  }

  // ===================== Helpers =====================
  function towerStats(type, level) {
    const d = TOWER_TYPES[type];
    const k = level - 1;
    return {
      range: (d.base.range + 0.35 * k) * TILE,
      damage: Math.round(d.base.damage * Math.pow(1.55, k)),
      cooldown: d.base.cooldown * Math.pow(0.9, k),
    };
  }
  function upgradeCost(type, level) {
    return Math.round(TOWER_TYPES[type].cost * 0.8 * level);
  }
  function isBuildable(c, r) {
    return c >= 0 && c < COLS && r >= 0 && r < ROWS && !pathCells.has(cellKey(c, r)) && !towerMap.has(cellKey(c, r));
  }
  function buildQueue(wave) {
    const q = [];
    for (const g of WAVES[wave - 1]) {
      for (let i = 0; i < g.count; i++) q.push({ type: g.type, t: g.delay + i * g.gap });
    }
    q.sort((a, b) => a.t - b.t);
    return q;
  }

  function addText(x, y, text, color, life, size) {
    state.texts.push({ x, y, text, color, life, maxLife: life, size });
  }
  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (0.4 + Math.random() * 0.8) * speed * 55;
      const life = 0.25 + Math.random() * 0.3;
      state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, maxLife: life, size: 2 + Math.random() * 3, color });
    }
  }

  // ===================== Game actions =====================
  function reset() {
    state.gold = START_GOLD;
    state.lives = START_LIVES;
    state.wave = 0;
    state.phase = 'idle';
    state.enemies = [];
    state.towers = [];
    state.projectiles = [];
    state.particles = [];
    state.texts = [];
    state.queue = [];
    state.spawnIndex = 0;
    state.waveTime = 0;
    state.selectedBuild = null;
    state.selectedTower = null;
    state.speed = 1;
    state.paused = false;
    state.time = 0;
    state.flash = 0;
    state.shake = 0;
    towerMap.clear();
    overlay.classList.add('hidden');
    syncUI();
  }

  function toggleBuild(type) {
    state.selectedTower = null;
    state.selectedBuild = state.selectedBuild === type ? null : type;
    syncUI();
  }
  function deselect() {
    state.selectedBuild = null;
    state.selectedTower = null;
    syncUI();
  }

  function setPaused(p) {
    if (state.phase !== 'wave') { state.paused = false; }
    else { state.paused = p; }
    syncUI();
  }
  function togglePause() { setPaused(!state.paused); }
  function toggleSpeed() { state.speed = state.speed === 1 ? 2 : 1; syncUI(); }

  function startWave() {
    if (state.phase !== 'idle') return;
    state.wave++;
    state.queue = buildQueue(state.wave);
    state.spawnIndex = 0;
    state.waveTime = 0;
    state.phase = 'wave';
    updateBest();
    sfxWave();
    syncUI();
  }

  function onCell(c, r) {
    const key = cellKey(c, r);
    const existing = towerMap.get(key);
    if (existing) {
      state.selectedTower = existing;
      state.selectedBuild = null;
      syncUI();
      return;
    }
    if (state.selectedBuild) {
      if (!isBuildable(c, r)) return;
      const type = state.selectedBuild;
      const cost = TOWER_TYPES[type].cost;
      if (state.gold < cost) {
        sfxDeny();
        addText((c + 0.5) * TILE, r * TILE + 8, 'Not enough gold', '#ff8f8f', 0.9, 18);
        return;
      }
      state.gold -= cost;
      const t = {
        type, col: c, row: r, x: (c + 0.5) * TILE, y: (r + 0.5) * TILE,
        level: 1, cd: 0, angle: -Math.PI / 2, spent: cost,
      };
      state.towers.push(t);
      towerMap.set(key, t);
      sfxBuild();
      burst(t.x, t.y, TOWER_TYPES[type].color, 10, 1.3);
      syncUI();
      return;
    }
    deselect();
  }

  function upgradeSelected() {
    const t = state.selectedTower;
    if (!t || t.level >= MAX_LEVEL) return;
    const cost = upgradeCost(t.type, t.level);
    if (state.gold < cost) { sfxDeny(); return; }
    state.gold -= cost;
    t.spent += cost;
    t.level++;
    sfxUpgrade();
    burst(t.x, t.y, '#ffe27a', 12, 1.4);
    addText(t.x, t.y - TILE * 0.5, `Level ${t.level}`, '#ffe27a', 1.0, 20);
    syncUI();
  }

  function sellSelected() {
    const t = state.selectedTower;
    if (!t) return;
    const refund = Math.floor(t.spent * 0.6);
    state.gold += refund;
    state.towers = state.towers.filter(x => x !== t);
    towerMap.delete(cellKey(t.col, t.row));
    state.selectedTower = null;
    sfxSell();
    addText(t.x, t.y - TILE * 0.4, `+${refund}`, '#ffd166', 1.0, 22);
    burst(t.x, t.y, '#9fb4cc', 8, 1.2);
    syncUI();
  }

  function win() {
    state.phase = 'won';
    updateBest();
    sfxWin();
    overlayTitle.textContent = 'Victory!';
    overlayText.textContent = `You defended all ${MAX_WAVES} waves. Best: wave ${state.best}.`;
    overlay.classList.remove('hidden');
    syncUI();
  }

  function lose() {
    state.phase = 'lost';
    updateBest();
    sfxLose();
    overlayTitle.textContent = 'Game Over';
    overlayText.textContent = `You reached wave ${state.wave}. Best: wave ${state.best}.`;
    overlay.classList.remove('hidden');
    syncUI();
  }

  // ===================== Simulation =====================
  function spawnEnemy(type) {
    const d = ENEMY_TYPES[type];
    const hp = Math.round(d.hp * (1 + 0.22 * (state.wave - 1)));
    const p0 = pointAt(0);
    state.enemies.push({
      type, maxHp: hp, hp, speed: d.speed, reward: d.reward, leak: d.leak, r: d.r, color: d.color,
      dist: 0, x: p0.x, y: p0.y, slowUntil: 0, slowFactor: 1, hitFlash: 0,
      dead: false, leaked: false,
    });
  }

  function findTarget(x, y, range) {
    let best = null;
    for (const e of state.enemies) {
      if (e.dead || e.leaked) continue;
      const dx = e.x - x, dy = e.y - y;
      const rr = range + e.r * TILE * 0.6;
      if (dx * dx + dy * dy <= rr * rr && (!best || e.dist > best.dist)) best = e;
    }
    return best;
  }

  function fire(t, s, target) {
    const d = TOWER_TYPES[t.type];
    const off = TILE * 0.42;
    state.projectiles.push({
      x: t.x + Math.cos(t.angle) * off,
      y: t.y + Math.sin(t.angle) * off,
      target, lastX: target.x, lastY: target.y,
      type: t.type, color: d.color,
      speed: d.projSpeed * TILE, damage: s.damage,
    });
    if (state.time - lastShootSfx > 0.055) {
      lastShootSfx = state.time;
      if (t.type === 'gun') tone(900, 620, 0.05, 'square', 0.018);
      else if (t.type === 'frost') tone(1300, 900, 0.09, 'sine', 0.03);
      else tone(200, 70, 0.14, 'sawtooth', 0.035);
    }
  }

  function applySlow(e, factor, dur) {
    if (e.type === 'boss') { factor = 1 - (1 - factor) * 0.5; dur *= 0.7; }
    if (state.time >= e.slowUntil || factor <= e.slowFactor) e.slowFactor = factor;
    e.slowUntil = Math.max(e.slowUntil, state.time + dur);
  }

  function damageEnemy(e, dmg) {
    if (e.dead || e.leaked) return;
    e.hp -= dmg;
    e.hitFlash = 0.07;
    if (e.hp <= 0) {
      e.dead = true;
      state.gold += e.reward;
      addText(e.x, e.y - e.r * TILE - 6, `+${e.reward}`, '#ffd166', 0.8, 20);
      burst(e.x, e.y, e.color, 7, 2.4);
      sfxKill();
    }
  }

  function hit(p) {
    if (p.type === 'cannon') {
      const R = TILE * 0.95;
      for (const e of state.enemies) {
        if (e.dead || e.leaked) continue;
        const dd = Math.hypot(e.x - p.x, e.y - p.y);
        if (dd <= R + e.r * TILE * 0.5) damageEnemy(e, e === p.target ? p.damage : Math.round(p.damage * 0.6));
      }
      burst(p.x, p.y, '#ffb45e', 12, 2.4);
    } else if (p.type === 'frost') {
      const R = TILE * 0.85;
      for (const e of state.enemies) {
        if (e.dead || e.leaked) continue;
        const dd = Math.hypot(e.x - p.x, e.y - p.y);
        if (dd <= R + e.r * TILE * 0.5) {
          applySlow(e, 0.5, 1.5);
          damageEnemy(e, e === p.target ? p.damage : Math.round(p.damage * 0.5));
        }
      }
      burst(p.x, p.y, '#bfe0ff', 8, 1.4);
    } else {
      if (p.target) damageEnemy(p.target, p.damage);
      burst(p.x, p.y, p.color, 5, 1.6);
    }
  }

  function updateProjectile(p, dt) {
    if (p.target && !p.target.dead && !p.target.leaked) { p.lastX = p.target.x; p.lastY = p.target.y; }
    const dx = p.lastX - p.x, dy = p.lastY - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const step = p.speed * dt;
    if (d <= step + 6) { p.x = p.lastX; p.y = p.lastY; hit(p); return false; }
    p.x += dx / d * step;
    p.y += dy / d * step;
    return !(p.x < -80 || p.x > W + 80 || p.y < -80 || p.y > H + 80);
  }

  function updateFx(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.96; p.vy *= 0.96;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.texts.length - 1; i >= 0; i--) {
      const t = state.texts[i];
      t.y -= 32 * dt;
      t.life -= dt;
      if (t.life <= 0) state.texts.splice(i, 1);
    }
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 2.5);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2.5);
  }

  function update(dt) {
    state.time += dt;

    if (state.phase === 'wave') {
      state.waveTime += dt;
      while (state.spawnIndex < state.queue.length && state.queue[state.spawnIndex].t <= state.waveTime) {
        spawnEnemy(state.queue[state.spawnIndex].type);
        state.spawnIndex++;
      }
    }

    // Enemies move along the path.
    let lost = false;
    for (const e of state.enemies) {
      if (e.dead) continue;
      const slowed = state.time < e.slowUntil;
      e.dist += e.speed * (slowed ? e.slowFactor : 1) * TILE * dt;
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.dist >= totalLen) {
        e.leaked = true;
        state.lives = Math.max(0, state.lives - e.leak);
        state.flash = 1;
        state.shake = Math.min(0.6, state.shake + 0.35);
        addText(W - 34, Math.min(H - 22, Math.max(36, e.y)), `-${e.leak}`, '#ff6b6b', 1.0, 26);
        sfxLeak();
        if (state.lives <= 0) { lost = true; break; }
        continue;
      }
      const p = pointAt(e.dist);
      e.x = p.x; e.y = p.y;
    }
    if (lost) {
      state.enemies = [];
      state.projectiles = [];
      lose();
      return;
    }

    // Towers fire.
    for (const t of state.towers) {
      t.cd -= dt;
      if (t.cd > 0) continue;
      const s = towerStats(t.type, t.level);
      const target = findTarget(t.x, t.y, s.range);
      if (!target) continue;
      t.angle = Math.atan2(target.y - t.y, target.x - t.x);
      t.cd = s.cooldown;
      fire(t, s, target);
    }

    // Projectiles fly.
    const flying = [];
    for (const p of state.projectiles) if (updateProjectile(p, dt)) flying.push(p);
    state.projectiles = flying;

    state.enemies = state.enemies.filter(e => !e.dead && !e.leaked);

    // Wave cleared?
    if (state.phase === 'wave' && state.spawnIndex >= state.queue.length && state.enemies.length === 0) {
      const bonus = 15 + state.wave * 3;
      state.gold += bonus;
      addText(W / 2, H * 0.45, `Wave cleared  +${bonus}`, '#ffd166', 1.5, 36);
      state.paused = false;
      if (state.wave >= MAX_WAVES) {
        win();
      } else {
        state.phase = 'idle';
        sfxWaveClear();
        syncUI();
      }
    }
  }

  // ===================== Drawing =====================
  const view = { scale: 1, offX: 0, offY: 0, dpr: 1 };

  function resize() {
    const rect = stage.getBoundingClientRect();
    const cssW = Math.max(1, rect.width), cssH = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const scale = Math.min(cssW / W, cssH / H);
    view.scale = scale;
    view.offX = (cssW - W * scale) / 2;
    view.offY = (cssH - H * scale) / 2;
    view.dpr = dpr;
  }

  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function strokePath(c) {
    c.beginPath();
    c.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
    c.stroke();
  }

  function drawBackground() {
    ctx.fillStyle = '#22382a';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#263f2e';
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if ((c + r) & 1) ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
    }
    // Road
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#3d2f22';
    ctx.lineWidth = TILE * 0.94;
    strokePath(ctx);
    ctx.strokeStyle = '#8b6f4e';
    ctx.lineWidth = TILE * 0.80;
    strokePath(ctx);
    ctx.strokeStyle = '#a58660';
    ctx.lineWidth = TILE * 0.08;
    ctx.setLineDash([TILE * 0.25, TILE * 0.32]);
    strokePath(ctx);
    ctx.setLineDash([]);
  }

  function drawBuildSpots() {
    if (!state.selectedBuild) return;
    const afford = state.gold >= TOWER_TYPES[state.selectedBuild].cost;
    ctx.fillStyle = afford ? 'rgba(120, 230, 190, 0.14)' : 'rgba(255, 120, 120, 0.08)';
    ctx.strokeStyle = afford ? 'rgba(120, 230, 190, 0.5)' : 'rgba(255, 120, 120, 0.25)';
    ctx.lineWidth = 2;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!isBuildable(c, r)) continue;
      const x = c * TILE + 7, y = r * TILE + 7, s = TILE - 14, m = TILE / 2;
      rr(ctx, x, y, s, s, 9);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c * TILE + m - 7, r * TILE + m); ctx.lineTo(c * TILE + m + 7, r * TILE + m);
      ctx.moveTo(c * TILE + m, r * TILE + m - 7); ctx.lineTo(c * TILE + m, r * TILE + m + 7);
      ctx.stroke();
    }
  }

  function drawTower(t) {
    const d = TOWER_TYPES[t.type];
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath(); ctx.arc(0, 3, TILE * 0.38, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1b2530';
    ctx.beginPath(); ctx.arc(0, 0, TILE * 0.36, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = d.color;
    ctx.beginPath(); ctx.arc(0, 0, TILE * 0.27, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1b2530';
    ctx.beginPath(); ctx.arc(0, 0, TILE * 0.16, 0, Math.PI * 2); ctx.fill();

    ctx.rotate(t.angle);
    ctx.fillStyle = d.color;
    if (t.type === 'cannon') {
      rr(ctx, TILE * 0.04, -TILE * 0.11, TILE * 0.34, TILE * 0.22, 5); ctx.fill();
      ctx.beginPath(); ctx.arc(TILE * 0.40, 0, TILE * 0.115, 0, Math.PI * 2); ctx.fill();
    } else if (t.type === 'frost') {
      ctx.fillStyle = '#cfe6ff';
      rr(ctx, TILE * 0.04, -TILE * 0.075, TILE * 0.30, TILE * 0.15, 5); ctx.fill();
      ctx.fillStyle = '#eaf5ff';
      ctx.beginPath(); ctx.arc(TILE * 0.38, 0, TILE * 0.10, 0, Math.PI * 2); ctx.fill();
    } else {
      rr(ctx, TILE * 0.04, -TILE * 0.065, TILE * 0.40, TILE * 0.13, 5); ctx.fill();
      ctx.beginPath(); ctx.arc(TILE * 0.44, 0, TILE * 0.065, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    if (state.selectedTower === t) {
      ctx.strokeStyle = '#ffe27a';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(t.x, t.y, TILE * 0.43, 0, Math.PI * 2); ctx.stroke();
    }
    for (let i = 1; i < t.level; i++) {
      const px = t.x + (i - 1) * 12 - (t.level - 2) * 6;
      const py = t.y + TILE * 0.31;
      ctx.fillStyle = '#ffe27a';
      ctx.strokeStyle = '#1b2530';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  function drawEnemy(e) {
    const r = e.r * TILE;
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(0, r * 0.75, r * 0.9, r * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : e.color;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    if (e.type === 'tank' || e.type === 'boss') {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.stroke();
    }
    if (state.time < e.slowUntil) {
      ctx.strokeStyle = 'rgba(150, 210, 255, 0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, r + 4, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();

    if (e.hp < e.maxHp || e.type === 'boss' || e.type === 'tank') {
      const bw = Math.max(26, r * 2), bh = 6;
      const bx = e.x - bw / 2, by = Math.max(4, e.y - r - 14);
      const f = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = f > 0.5 ? '#5be06a' : f > 0.25 ? '#f2cf4a' : '#f0644a';
      ctx.fillRect(bx, by, bw * f, bh);
    }
  }

  function draw() {
    // Clear the full canvas (letterbox too).
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0e141c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const k = view.dpr * view.scale;
    ctx.setTransform(k, 0, 0, k, view.dpr * view.offX, view.dpr * view.offY);

    if (state.shake > 0) {
      ctx.translate((Math.random() - 0.5) * state.shake * 10, (Math.random() - 0.5) * state.shake * 10);
    }

    drawBackground();
    drawBuildSpots();

    // Range of the selected tower.
    const sel = state.selectedTower;
    if (sel) {
      const s = towerStats(sel.type, sel.level);
      ctx.beginPath();
      ctx.arc(sel.x, sel.y, s.range, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([10, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (const t of state.towers) drawTower(t);
    for (const e of state.enemies) if (!e.dead && !e.leaked) drawEnemy(e);

    for (const p of state.projectiles) {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.type === 'cannon' ? 7 : p.type === 'frost' ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of state.texts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, t.life * 2));
      ctx.font = `800 ${t.size}px system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(t.text, t.x + 2, t.y + 2);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;

    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255, 70, 70, ${0.22 * state.flash})`;
      ctx.fillRect(0, 0, W, H);
    }

    if (state.paused && state.phase === 'wave') {
      ctx.fillStyle = 'rgba(6, 10, 14, 0.55)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#e8eef5';
      ctx.font = '800 52px system-ui, sans-serif';
      ctx.fillText('Paused', W / 2, H / 2);
      ctx.font = '600 22px system-ui, sans-serif';
      ctx.fillStyle = '#b9c7d8';
      ctx.fillText('Tap ▶ to continue', W / 2, H / 2 + 50);
    }
  }

  // ===================== UI =====================
  const cache = {};
  function setText(el, value) {
    if (cache[el.id] !== value) { cache[el.id] = value; el.textContent = value; }
  }

  function updateBuildButtons() {
    for (const b of buildBtns) {
      const type = b.dataset.type;
      b.classList.toggle('selected', state.selectedBuild === type);
      b.classList.toggle('poor', state.gold < TOWER_TYPES[type].cost);
    }
  }

  function syncUI() {
    const t = state.selectedTower;
    buildRow.classList.toggle('hidden', !!t);
    actionRow.classList.toggle('hidden', !!t);
    towerRow.classList.toggle('hidden', !t);
    updateBuildButtons();
    updateTowerBar();
    setText(hud.speedBtn, state.speed + 'x');
    setText(hud.pauseBtn, state.paused ? '▶' : '⏸');
    hud.pauseBtn.disabled = state.phase !== 'wave';
  }

  function updateTowerBar() {
    const t = state.selectedTower;
    if (!t) return;
    const d = TOWER_TYPES[t.type], s = towerStats(t.type, t.level);
    const info = `<b>${d.name} · Lv ${t.level}/${MAX_LEVEL}</b><span>DMG ${s.damage} · Range ${(s.range / TILE).toFixed(1)}</span>`;
    if (cache.towerInfo !== info) { cache.towerInfo = info; towerInfo.innerHTML = info; }
    if (t.level >= MAX_LEVEL) {
      if (!upgradeBtn.disabled) { upgradeBtn.disabled = true; upgradeBtn.textContent = 'Max level'; }
    } else {
      const c = upgradeCost(t.type, t.level);
      upgradeBtn.disabled = state.gold < c;
      setText(upgradeBtn, `Upgrade ${c}`);
    }
    setText(sellBtn, `Sell +${Math.floor(t.spent * 0.6)}`);
  }

  function updateHud() {
    setText(hud.lives, String(state.lives));
    setText(hud.gold, String(state.gold));
    hud.livesBox.classList.toggle('low', state.lives <= 5);
    const shown = state.phase === 'idle' ? Math.min(state.wave + 1, MAX_WAVES) : state.wave;
    setText(hud.wave, `Wave ${shown}/${MAX_WAVES}`);
    const labels = {
      idle: `Start Wave ${state.wave + 1}`,
      wave: `Wave ${state.wave} in progress`,
      won: 'All waves cleared',
      lost: 'Game over',
    };
    setText(startBtn, labels[state.phase]);
    startBtn.disabled = state.phase !== 'idle';
    if (state.phase === 'wave') setText(hud.pauseBtn, state.paused ? '▶' : '⏸');
    updateBuildButtons();
    updateTowerBar();
  }

  function makeBuildButtons() {
    Object.keys(TOWER_TYPES).forEach(type => {
      const d = TOWER_TYPES[type];
      const b = document.createElement('button');
      b.className = 'tower-btn';
      b.dataset.type = type;
      b.innerHTML = `<span class="tname"><span class="dot" style="background:${d.color}"></span>${d.name}</span><span class="tcost">🪙 ${d.cost}</span>`;
      b.addEventListener('click', () => { initAudio(); toggleBuild(type); });
      buildRow.appendChild(b);
    });
    buildBtns = Array.from(buildRow.querySelectorAll('.tower-btn'));
  }

  // ===================== Input =====================
  canvas.addEventListener('pointerdown', ev => {
    ev.preventDefault();
    initAudio();
    if (state.phase === 'won' || state.phase === 'lost') return;
    const rect = canvas.getBoundingClientRect();
    const lx = (ev.clientX - rect.left - view.offX) / view.scale;
    const ly = (ev.clientY - rect.top - view.offY) / view.scale;
    if (lx < 0 || ly < 0 || lx >= W || ly >= H) return;
    onCell(Math.floor(lx / TILE), Math.floor(ly / TILE));
  });
  canvas.addEventListener('contextmenu', ev => ev.preventDefault());

  startBtn.addEventListener('click', () => { initAudio(); startWave(); });
  hud.speedBtn.addEventListener('click', () => { initAudio(); toggleSpeed(); });
  hud.pauseBtn.addEventListener('click', () => { initAudio(); togglePause(); });
  upgradeBtn.addEventListener('click', () => { initAudio(); upgradeSelected(); });
  sellBtn.addEventListener('click', () => { initAudio(); sellSelected(); });
  closeTowerBtn.addEventListener('click', () => { initAudio(); deselect(); });
  againBtn.addEventListener('click', () => { initAudio(); reset(); });

  window.addEventListener('keydown', ev => {
    if (ev.repeat) return;
    const k = ev.key;
    if (k === '1' || k === '2' || k === '3') {
      const type = Object.keys(TOWER_TYPES)[Number(k) - 1];
      if (type) toggleBuild(type);
    } else if (k === 'Escape') deselect();
    else if (k === ' ') { ev.preventDefault(); startWave(); }
    else if (k === 'p' || k === 'P') togglePause();
    else if (k === 'f' || k === 'F') toggleSpeed();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.phase === 'wave' && !state.paused) setPaused(true);
  });
  document.addEventListener('pointerdown', initAudio, { passive: true });

  // ===================== Main loop =====================
  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;

    if (!state.paused && (state.phase === 'idle' || state.phase === 'wave')) {
      const sim = dt * state.speed;
      const steps = Math.max(1, Math.ceil(sim / 0.034));
      for (let i = 0; i < steps; i++) update(sim / steps);
      updateFx(sim);
    } else {
      updateFx(Math.min(dt, 0.05));
    }

    draw();
    updateHud();
    requestAnimationFrame(frame);
  }

  // ===================== Init =====================
  makeBuildButtons();
  resize();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);
  syncUI();
  requestAnimationFrame(frame);
})();
