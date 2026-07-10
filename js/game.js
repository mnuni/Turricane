'use strict';
// ===========================================================================
//  TURRICANE — main game
//  A run-and-gun platformer tribute to Turrican (Rainbow Arts, 1990).
//  Original code, art and music. Canvas 2D at 384x216, fixed 60 Hz logic.
// ===========================================================================

// ---------------------------------------------------------------------------
// canvas / scaling
// ---------------------------------------------------------------------------
const VW = 384, VH = 216;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

function fitCanvas() {
  let s = Math.min(innerWidth / VW, innerHeight / VH);
  if (s >= 1) s = Math.floor(s);
  canvas.style.width = (VW * s) + 'px';
  canvas.style.height = (VH * s) + 'px';
}
addEventListener('resize', fitCanvas);
fitCanvas();

// ---------------------------------------------------------------------------
// input
// ---------------------------------------------------------------------------
const KEYMAP = {
  left:  ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up:    ['ArrowUp', 'KeyW'],
  down:  ['ArrowDown', 'KeyS'],
  jump:  ['Space', 'KeyZ'],
  fire:  ['KeyX'],
  beam:  ['KeyC'],
  wheel: ['KeyV'],
  bomb:  ['KeyB'],
  start: ['Enter'],
  pause: ['KeyP'],
  mute:  ['KeyM'],
};
const PREVENT = new Set([].concat(...Object.values(KEYMAP)));
const keys = {}, prevKeys = {};

addEventListener('keydown', e => {
  if (PREVENT.has(e.code)) e.preventDefault();
  keys[e.code] = true;
  AudioSys.ensure();
  if (!AudioSys.musicOn && state !== 'gameover') AudioSys.startMusic();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (state === 'play') paused = true; });

function held(a) { return KEYMAP[a].some(c => keys[c]); }
function pressed(a) { return KEYMAP[a].some(c => keys[c] && !prevKeys[c]); }
function snapshotKeys() { for (const k in keys) prevKeys[k] = keys[k]; }

// ---------------------------------------------------------------------------
// tiny bitmap font (3-5 px wide, 5 tall)
// ---------------------------------------------------------------------------
const GLYPHS = {
  A:'010,101,111,101,101', B:'110,101,110,101,110', C:'011,100,100,100,011',
  D:'110,101,101,101,110', E:'111,100,110,100,111', F:'111,100,110,100,100',
  G:'011,100,101,101,011', H:'101,101,111,101,101', I:'111,010,010,010,111',
  J:'001,001,001,101,010', K:'101,101,110,101,101', L:'100,100,100,100,111',
  M:'10001,11011,10101,10001,10001', N:'1001,1101,1011,1001,1001',
  O:'010,101,101,101,010', P:'110,101,110,100,100', Q:'010,101,101,010,001',
  R:'110,101,110,101,101', S:'011,100,010,001,110', T:'111,010,010,010,010',
  U:'101,101,101,101,111', V:'101,101,101,101,010',
  W:'10001,10001,10101,11011,10001', X:'101,101,010,101,101',
  Y:'101,101,010,010,010', Z:'111,001,010,100,111',
  '0':'111,101,101,101,111', '1':'010,110,010,010,111', '2':'110,001,010,100,111',
  '3':'111,001,011,001,111', '4':'101,101,111,001,001', '5':'111,100,110,001,110',
  '6':'011,100,111,101,111', '7':'111,001,010,010,010', '8':'111,101,111,101,111',
  '9':'111,101,111,001,110',
  '.':'000,000,000,000,010', '!':'010,010,010,000,010', ':':'000,010,000,010,000',
  '-':'000,000,111,000,000', '+':'000,010,111,010,000', '/':'001,001,010,100,100',
  "'":'010,010,000,000,000', ' ':'000,000,000,000,000',
};
function drawText(str, x, y, sc, color) {
  ctx.fillStyle = color;
  let cx = x;
  for (const ch of str.toUpperCase()) {
    const g = GLYPHS[ch];
    if (!g) { cx += 4 * sc; continue; }
    const rows = g.split(',');
    const w = rows[0].length;
    for (let r = 0; r < 5; r++)
      for (let c = 0; c < w; c++)
        if (rows[r][c] === '1') ctx.fillRect(cx + c * sc, y + r * sc, sc, sc);
    cx += (w + 1) * sc;
  }
  return cx - x;
}
function textWidth(str, sc) {
  let w = 0;
  for (const ch of str.toUpperCase()) {
    const g = GLYPHS[ch];
    w += (g ? g.split(',')[0].length + 1 : 4) * sc;
  }
  return w - sc;
}
function centerText(str, y, sc, color) {
  drawText(str, Math.round((VW - textWidth(str, sc)) / 2), y, sc, color);
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
const L = LevelData, T = L.T, TILE = 16;
const LW = L.W, LH = L.H;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function overlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// ---------------------------------------------------------------------------
// tile collision
// ---------------------------------------------------------------------------
let gateOn = false;
function tileAt(tx, ty) {
  if (tx < 0 || tx >= LW) return T.SOLID;
  if (ty < 0) return T.EMPTY;
  if (ty >= LH) return T.SOLID;
  return L.map[ty * LW + tx];
}
function isSolidTile(tx, ty) {
  if (gateOn && tx === L.gate.tx && ty >= L.gate.y0 && ty <= L.gate.y1) return true;
  return tileAt(tx, ty) === T.SOLID;
}
function solidAtPx(x, y) { return isSolidTile(Math.floor(x / TILE), Math.floor(y / TILE)); }
function boxSolid(x, y, w, h) {
  const tx0 = Math.floor(x / TILE), tx1 = Math.floor((x + w - 1) / TILE);
  const ty0 = Math.floor(y / TILE), ty1 = Math.floor((y + h - 1) / TILE);
  for (let ty = ty0; ty <= ty1; ty++)
    for (let tx = tx0; tx <= tx1; tx++)
      if (isSolidTile(tx, ty)) return true;
  return false;
}
function scanV(px, y0, y1) {          // vertical strip of tiles at pixel column px
  const tx = Math.floor(px / TILE);
  for (let ty = Math.floor(y0 / TILE); ty <= Math.floor(y1 / TILE); ty++)
    if (isSolidTile(tx, ty)) return true;
  return false;
}
function moveActor(a) {               // needs x,y,w,h,vx,vy; sets onGround/hitWall
  a.hitWall = false;
  const prevBottom = a.y + a.h;
  // horizontal
  a.x += a.vx;
  if (a.vx > 0) {
    if (scanV(a.x + a.w, a.y, a.y + a.h - 1)) {
      a.x = Math.floor((a.x + a.w) / TILE) * TILE - a.w - 0.001;
      a.vx = 0; a.hitWall = true;
    }
  } else if (a.vx < 0) {
    if (scanV(a.x, a.y, a.y + a.h - 1)) {
      a.x = (Math.floor(a.x / TILE) + 1) * TILE + 0.001;
      a.vx = 0; a.hitWall = true;
    }
  }
  // vertical
  a.y += a.vy;
  a.onGround = false;
  const tx0 = Math.floor(a.x / TILE), tx1 = Math.floor((a.x + a.w - 1) / TILE);
  if (a.vy > 0) {
    const ty = Math.floor((a.y + a.h) / TILE);
    for (let tx = tx0; tx <= tx1; tx++) {
      const t = tileAt(tx, ty);
      const solid = isSolidTile(tx, ty) || (t === T.PLAT && prevBottom <= ty * TILE + 0.01);
      if (solid) {
        a.y = ty * TILE - a.h - 0.001;
        a.vy = 0; a.onGround = true;
        break;
      }
    }
  } else if (a.vy < 0) {
    const ty = Math.floor(a.y / TILE);
    for (let tx = tx0; tx <= tx1; tx++) {
      if (isSolidTile(tx, ty)) {
        a.y = (ty + 1) * TILE + 0.001;
        a.vy = 0;
        break;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// game state
// ---------------------------------------------------------------------------
let state = 'title';        // title | play | win | gameover
let paused = false;
let frame = 0, playFrames = 0, titleT = 0;
let camX = 0, camY = 0, shake = 0;
const MAXCAMX = LW * TILE - VW, MAXCAMY = LH * TILE - VH;
let bullets = [], ebullets = [], enemies = [], items = [], pods = [], mines = [], particles = [];
let bombFx = 0, annMsg = '', annT = 0, winHold = -1;
let highScore = 0;
try { highScore = parseInt(localStorage.getItem('turricane_hs') || '0', 10) || 0; } catch (e) {}
function saveHS() {
  if (P.score > highScore) highScore = P.score;
  try { localStorage.setItem('turricane_hs', String(highScore)); } catch (e) {}
}

const BEAMLEN = 78;
const P = {};
const boss = {};

function resetPlayer(full) {
  P.x = L.player.x; P.y = L.player.y;
  P.w = 10; P.h = 20;
  P.vx = 0; P.vy = 0; P.dir = 1;
  P.onGround = false; P.jumpBuf = 0; P.coyote = 0;
  P.energy = 5; P.maxEnergy = 5;
  P.inv = 0; P.shieldT = 0;
  P.ball = false; P.ballT = 0; P.rollA = 0; P.mineCd = 0;
  P.beam = false; P.beamA = 0; P.beamWas = false;
  P.fireCd = 0; P.flash = 0; P.anim = 0;
  P.aimUp = false; P.aimDown = false;
  P.dead = false; P.deadT = 0;
  P.muzzle = { x: 0, y: 0 };
  if (full) {
    P.lives = 3; P.score = 0; P.gems = 0;
    P.weapon = 'multi'; P.power = 1;
    P.bombs = 1; P.wheels = 3;
    P.checkX = L.player.x; P.checkY = L.player.y;
    P.flagOn = false;
  }
}

function makeEnemy(sp) {
  const sizes = { walker: [16, 12], hopper: [12, 12], flyer: [14, 10], turret: [16, 12], cturret: [16, 12] };
  const [w, h] = sizes[sp.type];
  const e = {
    type: sp.type, w, h, vx: 0, vy: 0, hp: 2, score: 150,
    alive: true, awake: false, flash: 0, dir: -1, t: (sp.tx * 13) % 60,
    onGround: false, hitWall: false,
  };
  if (sp.type === 'flyer') {
    e.x = sp.tx * TILE; e.y = sp.ty * TILE;
    e.baseY = e.y; e.state = 0; e.hp = 1; e.score = 100; e.timer = 0;
  } else if (sp.type === 'cturret') {
    e.x = sp.tx * TILE; e.y = sp.ty * TILE;
    e.hp = 4; e.score = 300; e.cd = 60 + (sp.tx % 5) * 17;
  } else {
    e.x = sp.tx * TILE; e.y = sp.ty * TILE - h;
    if (sp.type === 'turret') { e.hp = 4; e.score = 300; e.cd = 60 + (sp.tx % 5) * 17; }
    if (sp.type === 'hopper') { e.timer = 60 + (sp.tx % 4) * 20; }
  }
  return e;
}

function startGame() {
  resetPlayer(true);
  enemies = L.enemies.map(makeEnemy);
  pods = L.pods.map(p => ({ x: p.x, y: p.y, w: 14, h: 14, item: p.item, hp: 2, alive: true, flash: 0 }));
  items = L.gems.map(g => ({ x: g.x, y: g.y, w: 8, h: 8, type: 'gem', alive: true, isStatic: true, vx: 0, vy: 0 }));
  bullets = []; ebullets = []; mines = []; particles = [];
  bombFx = 0; annT = 0; winHold = -1;
  gateOn = false;
  boss.active = false; boss.dying = false; boss.dead = false;
  boss.x = L.boss.x; boss.y0 = L.boss.y; boss.y = L.boss.y;
  boss.hp = 70; boss.maxHp = 70; boss.t = 0; boss.orbA = 0;
  boss.atkT = 90; boss.orbT = 60; boss.flash = 0; boss.dieT = 0;
  playFrames = 0; paused = false;
  camX = clamp(P.x - VW / 2, 0, MAXCAMX);
  camY = clamp(P.y - VH * 0.55, 0, MAXCAMY);
  state = 'play';
  announce('SECTOR 1');
}

function respawn() {
  const keepWheels = P.wheels, keepBombs = P.bombs;
  const lives = P.lives, score = P.score, gems = P.gems, weapon = P.weapon;
  resetPlayer(false);
  P.lives = lives; P.score = score; P.gems = gems;
  P.weapon = weapon; P.power = 1;
  P.wheels = Math.max(keepWheels, 3); P.bombs = Math.max(keepBombs, 1);
  P.checkX = P.checkX === undefined ? L.player.x : P.checkX;
  P.x = P.checkX; P.y = P.checkY;
  P.inv = 120;
  ebullets = []; bullets = []; mines = [];
  // died in the boss arena: reopen it and reset the boss
  if (boss.active && !boss.dead) {
    boss.active = false; boss.dying = false;
    boss.hp = boss.maxHp; boss.y = boss.y0; boss.t = 0;
    boss.atkT = 90; boss.orbT = 60;
    gateOn = false;
  }
  camX = clamp(P.x - VW / 2, 0, MAXCAMX);
  camY = clamp(P.y - VH * 0.55, 0, MAXCAMY);
}
// restore checkX/checkY across respawns (resetPlayer doesn't touch them when !full)
// (P.checkX/checkY persist on P between calls)

function announce(msg) { annMsg = msg; annT = 100; }

// ---------------------------------------------------------------------------
// particles / explosions
// ---------------------------------------------------------------------------
function addParticle(p) { if (particles.length < 400) particles.push(p); }
function explosion(x, y, big) {
  const n = big ? 26 : 12;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = Math.random() * (big ? 2.6 : 1.8);
    addParticle({
      type: 'flame', x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6,
      life: 18 + Math.random() * (big ? 26 : 16), max: 40,
      size: 1.5 + Math.random() * (big ? 3 : 2),
    });
  }
  for (let i = 0; i < (big ? 5 : 2); i++)
    addParticle({
      type: 'smoke', x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 0.4, vy: -0.3 - Math.random() * 0.4,
      life: 30 + Math.random() * 25, max: 55, size: 2 + Math.random() * 3,
    });
  addParticle({ type: 'ring', x, y, vx: 0, vy: 0, life: big ? 16 : 10, max: big ? 16 : 10, size: 2 });
  shake = Math.max(shake, big ? 10 : 5);
  if (big) AudioSys.sfx.bigExplode(); else AudioSys.sfx.explode();
}
function sparks(x, y, color, n) {
  for (let i = 0; i < (n || 4); i++)
    addParticle({
      type: 'spark', x, y,
      vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3,
      life: 6 + Math.random() * 8, max: 14, size: 1, color: color || '#fff2a0',
    });
}
function updateParticles() {
  for (const p of particles) {
    p.x += p.vx; p.y += p.vy;
    if (p.type === 'flame') p.vy += 0.05;
    if (p.type === 'smoke') p.vy -= 0.01;
    p.life--;
  }
  particles = particles.filter(p => p.life > 0);
}

// ---------------------------------------------------------------------------
// weapons
// ---------------------------------------------------------------------------
function shoot() {
  const cx = P.x + P.w / 2;
  let dx = P.dir, dy = 0, mx, my;
  if (P.aimUp) { dx = 0; dy = -1; mx = cx + P.dir * 2; my = P.y - 4; }
  else if (P.aimDown) { dx = 0; dy = 1; mx = cx + P.dir * 2; my = P.y + P.h + 3; }
  else { mx = cx + P.dir * 10; my = P.y + 10; }
  P.muzzle.x = mx; P.muzzle.y = my; P.flash = 3;

  if (P.weapon === 'multi') {
    const offs = [0, -3, 3];
    for (let i = 0; i < P.power; i++) {
      const o = offs[i];
      bullets.push({
        x: mx + (dy ? o : 0), y: my + (dx ? o : 0),
        vx: dx * 5, vy: dy * 5, dmg: 1, r: 2, life: 70, kind: 'm', pierce: false,
      });
    }
    P.fireCd = 8; AudioSys.sfx.shoot();
  } else if (P.weapon === 'spread') {
    const n = P.power >= 2 ? 5 : 3;
    const base = Math.atan2(dy, dx || P.dir);
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * 0.21;
      bullets.push({
        x: mx, y: my, vx: Math.cos(a) * 4.4, vy: Math.sin(a) * 4.4,
        dmg: 1, r: 2, life: 55, kind: 's', pierce: false,
      });
    }
    P.fireCd = P.power >= 3 ? 10 : 13; AudioSys.sfx.spread();
  } else { // laser
    bullets.push({
      x: mx, y: my, vx: dx * 8, vy: dy * 8,
      dmg: 2 + P.power, r: 2, life: 60, kind: 'l', pierce: true,
    });
    P.fireCd = 15; AudioSys.sfx.laser();
  }
}

function hitEnemy(e, dmg) {
  e.hp -= dmg; e.flash = 5;
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  if (!e.alive) return;
  e.alive = false;
  explosion(e.x + e.w / 2, e.y + e.h / 2, false);
  P.score += e.score;
  const r = Math.random();
  if (r < 0.22) spawnItem(e.x + e.w / 2 - 4, e.y, 'gem');
  else if (r < 0.30) spawnItem(e.x + e.w / 2 - 5, e.y, 'energy');
}

function updateBullets() {
  for (const b of bullets) {
    b.x += b.vx; b.y += b.vy; b.life--;
    if (solidAtPx(b.x, b.y)) { sparks(b.x, b.y, '#ffd88a'); b.life = 0; continue; }
    // enemies
    for (const e of enemies) {
      if (!e.alive || !e.awake) continue;
      if (b.x > e.x - b.r && b.x < e.x + e.w + b.r && b.y > e.y - b.r && b.y < e.y + e.h + b.r) {
        hitEnemy(e, b.dmg);
        sparks(b.x, b.y, '#fff');
        if (!b.pierce) { b.life = 0; break; }
      }
    }
    if (b.life <= 0) continue;
    // pods
    for (const pd of pods) {
      if (!pd.alive) continue;
      if (b.x > pd.x && b.x < pd.x + pd.w && b.y > pd.y && b.y < pd.y + pd.h) {
        pd.hp -= 1; pd.flash = 5; AudioSys.sfx.pod(); sparks(b.x, b.y, '#9ff');
        if (pd.hp <= 0) openPod(pd);
        if (!b.pierce) { b.life = 0; break; }
      }
    }
    if (b.life <= 0) continue;
    // boss core
    if (boss.active && !boss.dying &&
        b.x > boss.x - 20 && b.x < boss.x + 20 && b.y > boss.y - 20 && b.y < boss.y + 20) {
      boss.hp -= b.dmg; boss.flash = 4;
      AudioSys.sfx.bossHit(); sparks(b.x, b.y, '#fff');
      if (!b.pierce) b.life = 0;
      if (boss.hp <= 0 && !boss.dying) startBossDeath();
    }
  }
  bullets = bullets.filter(b => b.life > 0 &&
    b.x > camX - 40 && b.x < camX + VW + 40 && b.y > camY - 60 && b.y < camY + VH + 60);
}

function updateEBullets() {
  for (const b of ebullets) {
    b.x += b.vx; b.y += b.vy; b.life--;
    if (solidAtPx(b.x, b.y)) { b.life = 0; continue; }
    if (!P.dead && b.x > P.x - 2 && b.x < P.x + P.w + 2 && b.y > P.y - 2 && b.y < P.y + P.h + 2) {
      b.life = 0;
      if (P.ball || P.shieldT > 0) sparks(b.x, b.y, '#9ff');
      else hurtPlayer(1, b.x);
    }
  }
  ebullets = ebullets.filter(b => b.life > 0);
}

// beam (the iconic rotating plasma whip)
function beamEnd() {
  const mx = P.x + P.w / 2, my = P.y + 9;
  return [mx, my, mx + Math.cos(P.beamA) * BEAMLEN, my + Math.sin(P.beamA) * BEAMLEN];
}
function beamDamage() {
  const [mx, my, ex, ey] = beamEnd();
  for (const e of enemies) {
    if (!e.alive || !e.awake) continue;
    for (let k = 0; k <= 10; k++) {
      const px = mx + (ex - mx) * k / 10, py = my + (ey - my) * k / 10;
      if (px > e.x && px < e.x + e.w && py > e.y && py < e.y + e.h) {
        e.hp -= 0.14; e.flash = 2;
        if ((frame & 3) === 0) sparks(px, py, '#aef');
        if (e.hp <= 0) killEnemy(e);
        break;
      }
    }
  }
  for (const pd of pods) {
    if (!pd.alive) continue;
    for (let k = 0; k <= 10; k++) {
      const px = mx + (ex - mx) * k / 10, py = my + (ey - my) * k / 10;
      if (px > pd.x && px < pd.x + pd.w && py > pd.y && py < pd.y + pd.h) {
        pd.hp -= 0.1; pd.flash = 2;
        if (pd.hp <= 0) openPod(pd);
        break;
      }
    }
  }
  if (boss.active && !boss.dying) {
    for (let k = 0; k <= 10; k++) {
      const px = mx + (ex - mx) * k / 10, py = my + (ey - my) * k / 10;
      if (px > boss.x - 20 && px < boss.x + 20 && py > boss.y - 20 && py < boss.y + 20) {
        boss.hp -= 0.07; boss.flash = 2;
        if (boss.hp <= 0) startBossDeath();
        break;
      }
    }
  }
}

function dropMine() {
  if (mines.length >= 4 || P.mineCd > 0) return;
  mines.push({ x: P.x + P.w / 2, y: P.y + P.h - 3, t: 50 });
  P.mineCd = 18;
  AudioSys.sfx.mine();
}
function updateMines() {
  for (const m of mines) {
    m.t--;
    if (m.t <= 0) {
      explosion(m.x, m.y, false);
      for (const e of enemies) {
        if (!e.alive) continue;
        const dx = e.x + e.w / 2 - m.x, dy = e.y + e.h / 2 - m.y;
        if (dx * dx + dy * dy < 36 * 36) hitEnemy(e, 4);
      }
      if (boss.active && !boss.dying) {
        const dx = boss.x - m.x, dy = boss.y - m.y;
        if (dx * dx + dy * dy < 46 * 46) {
          boss.hp -= 4; boss.flash = 4;
          if (boss.hp <= 0) startBossDeath();
        }
      }
    }
  }
  mines = mines.filter(m => m.t > 0);
}

function fireBomb() {         // "power lines" screen clear
  if (P.bombs <= 0 || bombFx > 0 || P.dead) return;
  P.bombs--; bombFx = 45; shake = Math.max(shake, 10);
  AudioSys.sfx.bomb();
  for (const e of enemies) {
    if (!e.alive || !e.awake) continue;
    if (e.x > camX - 32 && e.x < camX + VW + 32) killEnemy(e);
  }
  ebullets = [];
  if (boss.active && !boss.dying) {
    boss.hp -= 8; boss.flash = 8;
    if (boss.hp <= 0) startBossDeath();
  }
}

// ---------------------------------------------------------------------------
// items / pods
// ---------------------------------------------------------------------------
function spawnItem(x, y, type) {
  items.push({ x, y, w: 10, h: 10, type, alive: true, isStatic: false, vx: (Math.random() - 0.5) * 1.2, vy: -2.4 });
}
function openPod(pd) {
  pd.alive = false;
  explosion(pd.x + 7, pd.y + 7, false);
  spawnItem(pd.x + 2, pd.y, pd.item);
}
function collectItem(it) {
  it.alive = false;
  const sfx = AudioSys.sfx;
  switch (it.type) {
    case 'gem':   P.score += 50; P.gems++; sfx.gem(); break;
    case 'energy': P.energy = Math.min(P.maxEnergy, P.energy + 3); announce('ENERGY'); sfx.pickup(); break;
    case 'power': P.power = Math.min(3, P.power + 1); announce('POWER UP'); sfx.pickup(); break;
    case 'spread': P.weapon = 'spread'; announce('SPREAD GUN'); sfx.pickup(); break;
    case 'laser': P.weapon = 'laser'; announce('LASER'); sfx.pickup(); break;
    case 'shield': P.shieldT = 480; announce('SHIELD'); sfx.pickup(); break;
    case 'oneup': P.lives++; announce('EXTRA LIFE'); sfx.oneup(); break;
    case 'bomb':  P.bombs++; announce('POWER LINES +1'); sfx.pickup(); break;
  }
  P.score += it.type === 'gem' ? 0 : 200;
  sparks(it.x + 5, it.y + 5, '#cff', 6);
}
function updateItems() {
  for (const it of items) {
    if (!it.alive) continue;
    if (!it.isStatic) {
      it.vy = Math.min(it.vy + 0.18, 4);
      moveActor(it);
      if (it.onGround) it.vx *= 0.8;
    }
    if (!P.dead && overlap(it, P)) collectItem(it);
  }
  items = items.filter(it => it.alive);
  for (const pd of pods) if (pd.flash > 0) pd.flash--;
}

// ---------------------------------------------------------------------------
// player
// ---------------------------------------------------------------------------
function hurtPlayer(dmg, srcX) {
  if (P.dead || P.inv > 0 || P.ball || P.shieldT > 0) return;
  P.energy -= dmg;
  P.inv = 75;
  P.vy = -2.6;
  P.vx = (P.x + P.w / 2 < srcX) ? -2.2 : 2.2;
  AudioSys.sfx.hurt();
  sparks(P.x + P.w / 2, P.y + P.h / 2, '#ff8060', 8);
  if (P.energy <= 0) killPlayer();
}
function killPlayer() {
  if (P.dead) return;
  P.dead = true; P.deadT = 110;
  P.lives--;
  P.beam = false;
  explosion(P.x + P.w / 2, P.y + P.h / 2, true);
}
function morph() {
  P.ball = true; P.wheels--; P.ballT = 600;
  P.beam = false;
  P.x -= 1; P.y += 8; P.w = 12; P.h = 12;
  AudioSys.sfx.morph();
}
function tryUnmorph() {
  const sx = P.x + 1, sy = P.y - 8;
  if (!boxSolid(sx, sy, 10, 20)) {
    P.x = sx; P.y = sy; P.w = 10; P.h = 20;
    P.ball = false;
    AudioSys.sfx.unmorph();
  } else {
    P.ballT = Math.max(P.ballT, 1);   // keep trying until there's headroom
  }
}

function updatePlayer() {
  if (P.dead) {
    P.deadT--;
    if (P.deadT <= 0) {
      if (P.lives < 0) {
        saveHS();
        AudioSys.stopMusic();
        AudioSys.sfx.jingleDeath();
        state = 'gameover';
      } else respawn();
    }
    return;
  }
  if (P.inv > 0) P.inv--;
  if (P.shieldT > 0) P.shieldT--;
  if (P.fireCd > 0) P.fireCd--;
  if (P.flash > 0) P.flash--;
  if (P.mineCd > 0) P.mineCd--;

  const mv = (held('right') ? 1 : 0) - (held('left') ? 1 : 0);

  if (P.ball) {
    P.ballT--;
    if (pressed('wheel') || P.ballT <= 0) tryUnmorph();
    if (P.ball) {
      P.vx += mv * 0.4;
      P.vx = clamp(P.vx, -3.4, 3.4);
      if (!mv) P.vx *= 0.88;
      P.vy = Math.min(P.vy + 0.22, 5);
      moveActor(P);
      P.rollA += P.vx / 6;
      if (held('fire')) dropMine();
    }
  } else {
    if (pressed('wheel') && P.wheels > 0 && P.onGround) morph();
    if (!P.ball) {
      P.vx += mv * 0.35;
      P.vx = clamp(P.vx, -2.2, 2.2);
      if (!mv) { P.vx *= 0.72; if (Math.abs(P.vx) < 0.05) P.vx = 0; }
      if (mv) P.dir = mv;
      P.aimUp = held('up');
      P.aimDown = held('down') && !P.onGround;

      if (pressed('jump')) P.jumpBuf = 6; else if (P.jumpBuf > 0) P.jumpBuf--;
      if (P.onGround) P.coyote = 6; else if (P.coyote > 0) P.coyote--;
      if (P.jumpBuf > 0 && P.coyote > 0) {
        P.vy = -5.3; P.jumpBuf = 0; P.coyote = 0;
        AudioSys.sfx.jump();
      }
      if (!held('jump') && P.vy < -2) P.vy = -2;
      P.vy = Math.min(P.vy + 0.22, 5);
      moveActor(P);

      // beam
      const bHeld = held('beam');
      if (bHeld && !P.beamWas) P.beamA = P.dir > 0 ? 0 : Math.PI;
      P.beam = bHeld;
      P.beamWas = bHeld;
      if (P.beam) {
        if (held('up')) P.beamA -= 0.055;
        if (held('down')) P.beamA += 0.055;
        beamDamage();
        if (frame % 5 === 0) AudioSys.sfx.beam();
      }
      // gun
      if (held('fire') && P.fireCd <= 0 && !P.beam) shoot();
      P.anim += Math.abs(P.vx);
    }
  }

  if (pressed('bomb')) fireBomb();

  // tile hazards + flag
  const tx0 = Math.floor(P.x / TILE), tx1 = Math.floor((P.x + P.w - 1) / TILE);
  const ty0 = Math.floor(P.y / TILE), ty1 = Math.floor((P.y + P.h - 1) / TILE);
  for (let ty = ty0; ty <= ty1; ty++)
    for (let tx = tx0; tx <= tx1; tx++) {
      const t = tileAt(tx, ty);
      if (t === T.SPIKE) {
        if (P.ball) { P.vy = -3; }        // wheel bounces off spikes unharmed
        else hurtPlayer(1, P.x + P.w / 2 + (P.vx >= 0 ? -8 : 8));
      } else if (t === T.FLAG && !P.flagOn) {
        P.flagOn = true;
        P.checkX = tx * TILE + 2; P.checkY = (ty + 1) * TILE - 20;
        announce('CHECKPOINT');
        AudioSys.sfx.checkpoint();
      }
    }

  if (P.y > LH * TILE + 40) { P.energy = 0; killPlayer(); }

  // boss trigger
  if (!boss.active && !boss.dead && !boss.dying && P.x > L.triggerX) {
    boss.active = true;
    gateOn = true;
    announce('WARNING!');
  }
}

// ---------------------------------------------------------------------------
// enemies
// ---------------------------------------------------------------------------
function updateEnemies() {
  const pcx = P.x + P.w / 2, pcy = P.y + P.h / 2;
  for (const e of enemies) {
    if (!e.alive) continue;
    if (!e.awake) {
      if (Math.abs(e.x - pcx) < VW * 0.75 + 64) e.awake = true;
      else continue;
    }
    if (e.flash > 0) e.flash--;
    e.t++;
    const onScreen = e.x + e.w > camX - 24 && e.x < camX + VW + 24;

    switch (e.type) {
      case 'walker': {
        e.vx = e.dir * 0.5;
        e.vy = Math.min(e.vy + 0.22, 5);
        moveActor(e);
        if (e.hitWall) e.dir *= -1;
        else if (e.onGround) {
          const ahead = e.x + (e.dir < 0 ? -2 : e.w + 2);
          if (!solidAtPx(ahead, e.y + e.h + 4)) e.dir *= -1;
        }
        break;
      }
      case 'hopper': {
        if (e.onGround) {
          e.vx = 0;
          e.timer--;
          if (e.timer <= 0) {
            e.vy = -4.2;
            e.vx = 1.1 * Math.sign(pcx - e.x || 1);
            e.dir = Math.sign(e.vx) || 1;
            e.timer = 70 + Math.random() * 50;
          }
        }
        e.vy = Math.min(e.vy + 0.22, 5);
        moveActor(e);
        break;
      }
      case 'flyer': {
        if (e.state === 0) {
          e.y = e.baseY + Math.sin((frame + e.t) * 0.05) * 5;
          if (Math.abs(pcx - e.x) < 110 && pcy > e.y - 8 && !P.dead) {
            const dx = pcx - e.x, dy = pcy - e.y;
            const d = Math.hypot(dx, dy) || 1;
            e.vx = dx / d * 2.3; e.vy = dy / d * 2.3;
            e.state = 1; e.timer = 46;
          }
        } else if (e.state === 1) {
          e.x += e.vx; e.y += e.vy;
          e.timer--;
          if (e.timer <= 0 || solidAtPx(e.x + e.w / 2, e.y + e.h)) e.state = 2;
        } else {
          e.x += e.vx * 0.2;
          e.y -= 1.2;
          e.vx *= 0.95;
          if (e.y <= e.baseY) { e.y = e.baseY; e.state = 0; }
        }
        break;
      }
      case 'turret':
      case 'cturret': {
        if (onScreen && !P.dead) {
          e.cd--;
          if (e.cd <= 0) {
            const cx = e.x + e.w / 2;
            const cy = e.type === 'cturret' ? e.y + e.h - 2 : e.y + 4;
            const dx = pcx - cx, dy = pcy - cy;
            const d = Math.hypot(dx, dy) || 1;
            ebullets.push({ x: cx, y: cy, vx: dx / d * 1.7, vy: dy / d * 1.7, life: 240 });
            e.cd = 105 + Math.random() * 40;
          }
        }
        break;
      }
    }

    // contact with player
    if (!P.dead && overlap(e, P)) {
      if (P.ball) { e.hp -= 0.12; e.flash = 2; if (e.hp <= 0) killEnemy(e); }
      else hurtPlayer(1, e.x + e.w / 2);
    }
  }
}

// ---------------------------------------------------------------------------
// boss
// ---------------------------------------------------------------------------
function startBossDeath() {
  boss.dying = true;
  boss.dieT = 140;
  P.score += 5000;
  gateOn = false;
}
function orbPos(i) {
  const a = boss.orbA + i * Math.PI;
  return [boss.x + Math.cos(a) * 40, boss.y + Math.sin(a) * 40];
}
function updateBoss() {
  if (!boss.active) return;
  if (boss.flash > 0) boss.flash--;

  if (boss.dying) {
    boss.dieT--;
    if (boss.dieT % 7 === 0)
      explosion(boss.x + (Math.random() - 0.5) * 50, boss.y + (Math.random() - 0.5) * 50, boss.dieT % 21 === 0);
    if (boss.dieT <= 0) {
      boss.dying = false; boss.active = false; boss.dead = true;
      winHold = 90;
      AudioSys.sfx.jingleWin();
    }
    return;
  }

  boss.t++;
  boss.y = boss.y0 + Math.sin(boss.t * 0.02) * 38;
  boss.orbA += 0.045;

  const pcx = P.x + P.w / 2, pcy = P.y + P.h / 2;
  boss.atkT--;
  if (boss.atkT <= 0 && !P.dead) {
    const base = Math.atan2(pcy - boss.y, pcx - boss.x);
    for (let i = -2; i <= 2; i++) {
      const a = base + i * 0.22;
      ebullets.push({ x: boss.x, y: boss.y, vx: Math.cos(a) * 1.7, vy: Math.sin(a) * 1.7, life: 260 });
    }
    boss.atkT = boss.hp < 28 ? 85 : 130;
    AudioSys.sfx.spread();
  }
  boss.orbT--;
  if (boss.orbT <= 0 && !P.dead) {
    const [ox, oy] = orbPos(boss.t % 2);
    const dx = pcx - ox, dy = pcy - oy, d = Math.hypot(dx, dy) || 1;
    ebullets.push({ x: ox, y: oy, vx: dx / d * 2.1, vy: dy / d * 2.1, life: 260 });
    boss.orbT = 95;
  }

  // contact damage: core + orbs
  if (!P.dead) {
    const coreBox = { x: boss.x - 22, y: boss.y - 22, w: 44, h: 44 };
    if (overlap(coreBox, P)) hurtPlayer(1, boss.x);
    for (let i = 0; i < 2; i++) {
      const [ox, oy] = orbPos(i);
      const ob = { x: ox - 7, y: oy - 7, w: 14, h: 14 };
      if (overlap(ob, P)) hurtPlayer(1, ox);
    }
  }
}

// ---------------------------------------------------------------------------
// camera
// ---------------------------------------------------------------------------
function updateCamera() {
  let tx = P.x + P.w / 2 - VW / 2 + P.dir * 24;
  if (boss.active || boss.dying) tx = L.arenaCamX;
  camX += (clamp(tx, 0, MAXCAMX) - camX) * 0.12;
  const ty = P.y - VH * 0.55;
  camY += (clamp(ty, 0, MAXCAMY) - camY) * 0.1;
  if (shake > 0) shake--;
}

// ---------------------------------------------------------------------------
// prerendered backgrounds + level canvas
// ---------------------------------------------------------------------------
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

const skyC = makeCanvas(VW, VH + 24);
(function buildSky() {
  const g = skyC.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, skyC.height);
  gr.addColorStop(0, '#070a22'); gr.addColorStop(0.5, '#1b2a5e');
  gr.addColorStop(0.78, '#5a3a6e'); gr.addColorStop(1, '#c65a2e');
  g.fillStyle = gr; g.fillRect(0, 0, skyC.width, skyC.height);
  const rnd = mulberry(7);
  for (let i = 0; i < 90; i++) {
    const x = rnd() * VW, y = rnd() * (skyC.height * 0.62);
    g.fillStyle = rnd() < 0.3 ? '#9cc8ff' : '#ffffff';
    g.globalAlpha = 0.25 + rnd() * 0.75;
    g.fillRect(x, y, 1, 1);
  }
  g.globalAlpha = 1;
  // planet
  const px = 300, py = 54, pr = 34;
  g.save();
  g.beginPath(); g.arc(px, py, pr, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#e0b06a'; g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  g.fillStyle = '#c98f4e';
  g.fillRect(px - pr, py - 14, pr * 2, 5);
  g.fillRect(px - pr, py - 2, pr * 2, 7);
  g.fillRect(px - pr, py + 12, pr * 2, 4);
  g.fillStyle = 'rgba(30,15,50,0.45)';
  g.beginPath(); g.arc(px + 10, py + 8, pr, 0, Math.PI * 2); g.fill();
  g.restore();
  // small moon
  g.fillStyle = '#cbd4e8';
  g.beginPath(); g.arc(252, 26, 4, 0, Math.PI * 2); g.fill();
})();

function buildMountains(w, h, base, amps, color, ridge) {
  const c = makeCanvas(w, h), g = c.getContext('2d');
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= w; x++) {
    let hh = base;
    for (const [cyc, amp, ph] of amps) hh += Math.sin(x * Math.PI * 2 * cyc / w + ph) * amp;
    g.lineTo(x, h - hh);
  }
  g.lineTo(w, h);
  g.closePath(); g.fill();
  g.strokeStyle = ridge; g.lineWidth = 1;
  g.beginPath();
  for (let x = 0; x <= w; x++) {
    let hh = base;
    for (const [cyc, amp, ph] of amps) hh += Math.sin(x * Math.PI * 2 * cyc / w + ph) * amp;
    if (x === 0) g.moveTo(x, h - hh + 1); else g.lineTo(x, h - hh + 1);
  }
  g.stroke();
  return c;
}
const mtFarC = buildMountains(512, 150, 58, [[2, 20, 0], [5, 11, 1.7], [11, 5, 4]], '#171d40', '#232b58');
const mtNearC = buildMountains(512, 170, 70, [[3, 26, 2], [7, 13, 0]], '#20284f', '#2c3566');

const levelC = makeCanvas(LW * TILE, LH * TILE);
(function buildLevelCanvas() {
  const g = levelC.getContext('2d');
  for (let ty = 0; ty < LH; ty++) {
    for (let tx = 0; tx < LW; tx++) {
      const t = L.map[ty * LW + tx];
      const px = tx * TILE, py = ty * TILE;
      const v = (tx * 31 + ty * 17) & 3;
      if (t === T.SOLID) {
        g.fillStyle = '#54422e'; g.fillRect(px, py, 16, 16);
        g.fillStyle = '#5f4c35'; g.fillRect(px + 1, py + 1, 14, 14);
        g.fillStyle = '#3a2d1e';
        g.fillRect(px, py + 15, 16, 1);
        g.fillRect(px + 15, py, 1, 16);
        if (v === 0) {
          g.fillStyle = '#2c2318';
          g.fillRect(px + 2, py + 2, 2, 2); g.fillRect(px + 12, py + 11, 2, 2);
          g.fillStyle = '#7a6547';
          g.fillRect(px + 2, py + 2, 1, 1); g.fillRect(px + 12, py + 11, 1, 1);
        } else if (v === 2) {
          g.fillStyle = '#2f6b5d'; g.fillRect(px + 3, py + 7, 10, 1);
          g.fillStyle = '#54d0b0'; g.fillRect(px + 5, py + 7, 1, 1); g.fillRect(px + 10, py + 7, 1, 1);
        }
        const above = tileAt(tx, ty - 1), below = tileAt(tx, ty + 1);
        if (above !== T.SOLID) {                       // grassy floor top
          g.fillStyle = '#1c5f2a'; g.fillRect(px, py + 4, 16, 1);
          g.fillStyle = '#2f8f3f'; g.fillRect(px, py, 16, 4);
          g.fillStyle = '#6fdf6f'; g.fillRect(px, py, 16, 1);
          g.fillStyle = '#4fbf4f';
          g.fillRect(px + 2 + v, py - 2, 1, 2);
          g.fillRect(px + 8 + v, py - 1, 1, 1);
          g.fillRect(px + 13 - v, py - 2, 1, 2);
        }
        if (below !== T.SOLID && ty < LH - 1) {        // cave ceiling underside
          g.fillStyle = '#241b10'; g.fillRect(px, py + 14, 16, 2);
          if (v === 3) { g.fillStyle = '#54d0b0'; g.fillRect(px + 7, py + 13, 2, 2); }
        }
      } else if (t === T.PLAT) {
        g.fillStyle = '#6a7387'; g.fillRect(px, py, 16, 5);
        g.fillStyle = '#a5b0c6'; g.fillRect(px, py, 16, 1);
        g.fillStyle = '#454c60';
        g.fillRect(px + 2, py + 5, 2, 2); g.fillRect(px + 12, py + 5, 2, 2);
        g.fillStyle = '#2c313f'; g.fillRect(px, py + 4, 16, 1);
      } else if (t === T.SPIKE) {
        g.fillStyle = '#23262f'; g.fillRect(px, py + 13, 16, 3);
        g.fillStyle = '#9aa5bd';
        for (let i = 0; i < 4; i++) {
          g.beginPath();
          g.moveTo(px + i * 4, py + 13);
          g.lineTo(px + i * 4 + 2, py + 3);
          g.lineTo(px + i * 4 + 4, py + 13);
          g.closePath(); g.fill();
        }
        g.fillStyle = '#e8eefc';
        for (let i = 0; i < 4; i++) g.fillRect(px + i * 4 + 1, py + 4, 1, 3);
      }
    }
  }
})();

// ---------------------------------------------------------------------------
// drawing: sprites
// ---------------------------------------------------------------------------
function drawPlayer() {
  if (P.dead || state === 'title') return;
  if (P.inv > 0 && P.shieldT <= 0 && ((frame >> 2) & 1)) return;   // hit blink
  const cx = P.x + P.w / 2;

  if (P.ball) {
    ctx.save();
    ctx.translate(Math.round(cx), Math.round(P.y + P.h / 2));
    ctx.rotate(P.rollA);
    ctx.fillStyle = '#39406a';
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#cfd6e4';
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#39406a';
    ctx.fillRect(-7, -1, 14, 2);
    ctx.fillRect(-1, -7, 2, 14);
    ctx.fillStyle = (frame & 4) ? '#2bff7c' : '#b6ffd2';
    ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.translate(Math.round(cx), Math.round(P.y));
  ctx.scale(P.dir, 1);
  // legs
  let l1 = 0, l2 = 0;
  if (!P.onGround) { l1 = -2; l2 = 2; }
  else if (Math.abs(P.vx) > 0.3) {
    const ph = Math.floor(P.anim / 5) % 4;
    l1 = [0, 3, 0, -3][ph]; l2 = [0, -3, 0, 3][ph];
  }
  ctx.fillStyle = '#8e1f16';
  ctx.fillRect(-4 + l2, 13, 3, 5);
  ctx.fillRect(1 + l1, 13, 3, 5);
  ctx.fillStyle = '#39406a';
  ctx.fillRect(-5 + l2, 18, 4, 2);
  ctx.fillRect(0 + l1, 18, 4, 2);
  // torso
  ctx.fillStyle = '#d23b26'; ctx.fillRect(-5, 6, 10, 8);
  ctx.fillStyle = '#f26a3a'; ctx.fillRect(-5, 6, 10, 2);
  ctx.fillStyle = '#ffd23e'; ctx.fillRect(-2, 9, 3, 3);
  ctx.fillStyle = '#5c1810'; ctx.fillRect(-5, 13, 10, 1);
  // shoulder pads
  ctx.fillStyle = '#cfd6e4'; ctx.fillRect(-8, 6, 3, 4); ctx.fillRect(5, 6, 3, 4);
  ctx.fillStyle = '#8a94ab'; ctx.fillRect(-8, 9, 3, 1); ctx.fillRect(5, 9, 3, 1);
  // gun arm
  ctx.fillStyle = '#39406a';
  if (P.aimUp) { ctx.fillRect(2, -4, 3, 11); ctx.fillStyle = '#8a94ab'; ctx.fillRect(2, -4, 3, 2); }
  else if (P.aimDown) { ctx.fillRect(2, 10, 3, 12); ctx.fillStyle = '#8a94ab'; ctx.fillRect(2, 20, 3, 2); }
  else { ctx.fillRect(1, 9, 9, 3); ctx.fillStyle = '#8a94ab'; ctx.fillRect(8, 9, 2, 3); }
  // helmet
  ctx.fillStyle = '#cfd6e4'; ctx.fillRect(-4, 0, 9, 6);
  ctx.fillStyle = '#eef4ff'; ctx.fillRect(-4, 0, 9, 2);
  ctx.fillStyle = '#d23b26'; ctx.fillRect(-6, 1, 2, 4);
  // visor
  ctx.fillStyle = '#2bff7c'; ctx.fillRect(1, 2, 4, 3);
  ctx.fillStyle = '#b6ffd2'; ctx.fillRect(3, 2, 2, 1);
  ctx.restore();

  // muzzle flash
  if (P.flash > 0) {
    ctx.fillStyle = (frame & 1) ? '#fff8c0' : '#ffb428';
    ctx.fillRect(P.muzzle.x - 2, P.muzzle.y - 2, 4, 4);
    ctx.fillRect(P.muzzle.x - 4, P.muzzle.y - 1, 8, 2);
  }
  // shield ring
  if (P.shieldT > 0 && (P.shieldT > 120 || (frame & 4))) {
    ctx.strokeStyle = 'rgba(90,190,255,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, P.y + P.h / 2, 15 + Math.sin(frame * 0.2) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawBeam() {
  if (!P.beam || P.dead) return;
  const [mx, my, ex, ey] = beamEnd();
  const segs = 8;
  const pts = [[mx, my]];
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    const nx = -(ey - my), ny = (ex - mx);
    const nl = Math.hypot(nx, ny) || 1;
    const off = (Math.random() - 0.5) * 6 * Math.sin(t * Math.PI);
    pts.push([mx + (ex - mx) * t + nx / nl * off, my + (ey - my) * t + ny / nl * off]);
  }
  pts.push([ex, ey]);
  for (const [w, c, al] of [[3, '#4ad8ff', 0.35], [1.5, '#bef2ff', 0.9]]) {
    ctx.strokeStyle = c; ctx.globalAlpha = al; ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#eaffff';
  ctx.fillRect(ex - 1.5, ey - 1.5, 3, 3);
}

function drawEnemy(e) {
  const x = Math.round(e.x), y = Math.round(e.y);
  switch (e.type) {
    case 'walker': {
      ctx.fillStyle = '#23262f'; ctx.fillRect(x, y + 8, 16, 4);
      ctx.fillStyle = '#454c60';
      for (let i = 0; i < 3; i++) ctx.fillRect(x + 1 + ((i * 6 + (frame >> 2)) % 15), y + 9, 2, 2);
      ctx.fillStyle = '#7f8fa8'; ctx.fillRect(x + 2, y + 2, 12, 6);
      ctx.fillStyle = '#a9b6c9'; ctx.fillRect(x + 2, y + 2, 12, 2);
      ctx.fillStyle = '#ff3b30'; ctx.fillRect(x + (e.dir > 0 ? 11 : 3), y + 4, 3, 2);
      break;
    }
    case 'hopper': {
      const sq = e.onGround ? 2 : 0;
      ctx.fillStyle = '#2f7031';
      ctx.fillRect(x + 2, y + 7, 2, 5); ctx.fillRect(x + 8, y + 7, 2, 5);
      ctx.fillStyle = '#57c04a'; ctx.fillRect(x + 1, y + sq, 10, 7 - sq + 2);
      ctx.fillStyle = '#8ce87e'; ctx.fillRect(x + 1, y + sq, 10, 2);
      ctx.fillStyle = '#111'; ctx.fillRect(x + (e.dir > 0 ? 7 : 3), y + 3, 2, 2);
      break;
    }
    case 'flyer': {
      ctx.fillStyle = '#c05ae0'; ctx.fillRect(x + 1, y + 3, 12, 4);
      ctx.fillStyle = '#e08af8'; ctx.fillRect(x + 1, y + 3, 12, 1);
      ctx.fillStyle = '#84d0ff'; ctx.fillRect(x + 4, y + 1, 6, 3);
      ctx.fillStyle = '#7530a0'; ctx.fillRect(x, y + 4, 2, 2); ctx.fillRect(x + 12, y + 4, 2, 2);
      ctx.fillStyle = (frame & 4) ? '#ffb428' : '#ff7028';
      ctx.fillRect(x + 5, y + 7, 4, 2 + ((frame >> 2) & 1));
      break;
    }
    case 'turret':
    case 'cturret': {
      const ceil = e.type === 'cturret';
      const cx = x + 8, cy = ceil ? y + 4 : y + 8;
      const ang = Math.atan2((P.y + P.h / 2) - cy, (P.x + P.w / 2) - cx);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.fillStyle = '#23262f'; ctx.fillRect(0, -1.5, 10, 3);
      ctx.restore();
      ctx.fillStyle = '#39406a';
      if (ceil) ctx.fillRect(x, y, 16, 4); else ctx.fillRect(x, y + 8, 16, 4);
      ctx.fillStyle = '#7f8fa8';
      if (ceil) ctx.fillRect(x + 3, y + 2, 10, 6); else ctx.fillRect(x + 3, y + 4, 10, 6);
      ctx.fillStyle = '#ff3b30'; ctx.fillRect(x + 6, ceil ? y + 5 : y + 6, 3, 2);
      break;
    }
  }
  if (e.flash > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(x, y, e.w, e.h);
  }
}

function drawBoss() {
  if ((!boss.active && !boss.dying) || boss.dead) return;
  const x = boss.x, y = boss.y;
  // orbs
  for (let i = 0; i < 2; i++) {
    const [ox, oy] = orbPos(i);
    ctx.fillStyle = '#7530a0';
    ctx.beginPath(); ctx.arc(ox, oy, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b04ae0';
    ctx.beginPath(); ctx.arc(ox, oy, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e08af8';
    ctx.fillRect(ox - 1, oy - 4, 2, 3);
  }
  // core
  ctx.fillStyle = '#2a2f3e';
  ctx.beginPath(); ctx.arc(x, y, 24, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6a7387'; ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.arc(x, y, 20, i * Math.PI / 4 + boss.orbA * 0.5 + 0.1, (i + 0.7) * Math.PI / 4 + boss.orbA * 0.5);
    ctx.stroke();
  }
  ctx.fillStyle = '#16181f';
  ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
  const pulse = 0.6 + Math.sin(frame * 0.15) * 0.4;
  ctx.fillStyle = boss.flash > 0 ? '#ffffff' : `rgba(255,${40 + pulse * 60 | 0},40,1)`;
  ctx.beginPath(); ctx.arc(x, y, 8 + pulse * 2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd0c0';
  ctx.beginPath(); ctx.arc(x - 2, y - 2, 3, 0, Math.PI * 2); ctx.fill();
}

function drawItem(it) {
  const x = Math.round(it.x), y = Math.round(it.y + (it.isStatic ? Math.sin((frame + it.x) * 0.06) * 1.5 : 0));
  if (it.type === 'gem') {
    const cx = x + 4, cy = y + 4;
    ctx.fillStyle = '#37e6ff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5); ctx.lineTo(cx + 4, cy); ctx.lineTo(cx, cy + 5); ctx.lineTo(cx - 4, cy);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c7f8ff'; ctx.fillRect(cx - 1, cy - 2, 2, 2);
    if ((frame + x) % 60 < 6) { ctx.fillStyle = '#fff'; ctx.fillRect(cx + 2, cy - 4, 1, 1); }
    return;
  }
  const colors = {
    energy: ['#d23b26', 'E'], power: ['#ff8c1a', 'P'], spread: ['#37c837', 'S'],
    laser: ['#37a0ff', 'L'], shield: ['#4a78ff', 'D'], oneup: ['#ffd23e', '1'], bomb: ['#b8b8cc', 'B'],
  };
  const [col, letter] = colors[it.type] || ['#fff', '?'];
  ctx.fillStyle = '#16181f'; ctx.fillRect(x - 1, y - 1, 12, 12);
  ctx.fillStyle = col; ctx.fillRect(x, y, 10, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x, y, 10, 3);
  drawText(letter, x + 3, y + 3, 1, '#0a0a14');
}

function drawPod(pd) {
  const y = Math.round(pd.y + Math.sin((frame + pd.x) * 0.05) * 3);
  const x = Math.round(pd.x);
  ctx.fillStyle = '#454c60'; ctx.fillRect(x, y, 14, 14);
  ctx.fillStyle = '#9aa5bd'; ctx.fillRect(x + 1, y + 1, 12, 12);
  ctx.fillStyle = '#16181f'; ctx.fillRect(x + 3, y + 3, 8, 8);
  ctx.fillStyle = (frame & 8) ? '#2bff7c' : '#149648';
  ctx.fillRect(x + 5, y + 5, 4, 4);
  if (pd.flash > 0) { ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(x, y, 14, 14); }
}

function drawFlagAndGate() {
  // checkpoint flag
  for (let ty = 0; ty < LH; ty++)
    for (let tx = 0; tx < LW; tx++)
      if (L.map[ty * LW + tx] === T.FLAG) {
        const x = tx * TILE + 6, yb = (ty + 1) * TILE;
        ctx.fillStyle = '#9aa5bd'; ctx.fillRect(x, yb - 16, 2, 16);
        const wave = Math.sin(frame * 0.1) * 1.5;
        ctx.fillStyle = P.flagOn ? '#2bff7c' : '#d23b26';
        ctx.beginPath();
        ctx.moveTo(x + 2, yb - 16);
        ctx.lineTo(x + 11 + wave, yb - 13);
        ctx.lineTo(x + 2, yb - 10);
        ctx.closePath(); ctx.fill();
      }
  // boss gate
  if (gateOn) {
    const gx = L.gate.tx * TILE;
    for (let ty = L.gate.y0; ty <= L.gate.y1; ty++) {
      const y = ty * TILE;
      ctx.fillStyle = '#39406a'; ctx.fillRect(gx, y, 16, 16);
      ctx.fillStyle = '#5b64a0'; ctx.fillRect(gx + 1, y + 1, 14, 14);
      ctx.fillStyle = (frame + ty * 4) % 16 < 8 ? '#8fe8ff' : '#4ad8ff';
      ctx.fillRect(gx + 7, y + 2, 2, 12);
    }
  }
}

function drawParticles() {
  for (const p of particles) {
    const a = clamp(p.life / p.max, 0, 1);
    if (p.type === 'flame') {
      ctx.fillStyle = a > 0.6 ? '#fff2a0' : a > 0.3 ? '#ffb428' : '#c8401e';
      const s = p.size * a + 0.5;
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    } else if (p.type === 'smoke') {
      ctx.globalAlpha = a * 0.5;
      ctx.fillStyle = '#666a78';
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      ctx.globalAlpha = 1;
    } else if (p.type === 'ring') {
      ctx.globalAlpha = a;
      ctx.strokeStyle = '#fff2a0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, (1 - a) * 22 + 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else {  // spark
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, 1.5, 1.5);
      ctx.globalAlpha = 1;
    }
  }
}

function drawBulletsAll() {
  for (const b of bullets) {
    if (b.kind === 'l') {
      const dx = Math.sign(b.vx), dy = Math.sign(b.vy);
      ctx.fillStyle = '#37a0ff';
      if (dx) ctx.fillRect(b.x - dx * 12, b.y - 1.5, 12, 3);
      else ctx.fillRect(b.x - 1.5, b.y - dy * 12, 3, 12);
      ctx.fillStyle = '#d0ecff';
      if (dx) ctx.fillRect(b.x - dx * 12, b.y - 0.5, 12, 1);
      else ctx.fillRect(b.x - 0.5, b.y - dy * 12, 1, 12);
    } else if (b.kind === 's') {
      ctx.fillStyle = '#ffb428';
      ctx.beginPath(); ctx.arc(b.x, b.y, 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff2a0'; ctx.fillRect(b.x - 1, b.y - 1, 1.5, 1.5);
    } else {
      ctx.fillStyle = '#fff2a0'; ctx.fillRect(b.x - 2, b.y - 1, 4, 2);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(b.x - 1, b.y - 1, 2, 2);
    }
  }
  for (const b of ebullets) {
    ctx.fillStyle = '#ff40c0';
    ctx.beginPath(); ctx.arc(b.x, b.y, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffc0e8'; ctx.fillRect(b.x - 1, b.y - 1, 2, 2);
  }
  for (const m of mines) {
    ctx.fillStyle = (m.t & 4) ? '#ffd23e' : '#8e6a10';
    ctx.beginPath(); ctx.arc(m.x, m.y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#16181f'; ctx.fillRect(m.x - 1, m.y - 1, 2, 2);
  }
}

// ---------------------------------------------------------------------------
// drawing: world + HUD + screens
// ---------------------------------------------------------------------------
function drawWorld() {
  // sky
  ctx.drawImage(skyC, 0, Math.round(-camY * 0.12));
  // mountains (tiled, parallax)
  let ox = -((camX * 0.15) % 512);
  let oy = Math.round(96 - camY * 0.2);
  ctx.drawImage(mtFarC, Math.round(ox), oy);
  ctx.drawImage(mtFarC, Math.round(ox) + 512, oy);
  ox = -((camX * 0.35) % 512);
  oy = Math.round(130 - camY * 0.4);
  ctx.drawImage(mtNearC, Math.round(ox), oy);
  ctx.drawImage(mtNearC, Math.round(ox) + 512, oy);

  const sx = shake > 0 ? Math.round((Math.random() - 0.5) * Math.min(shake, 6)) : 0;
  const sy = shake > 0 ? Math.round((Math.random() - 0.5) * Math.min(shake, 6)) : 0;
  ctx.save();
  ctx.translate(-Math.round(camX) + sx, -Math.round(camY) + sy);

  ctx.drawImage(levelC, 0, 0);
  drawFlagAndGate();
  for (const pd of pods) if (pd.alive) drawPod(pd);
  for (const it of items) if (it.alive) drawItem(it);
  for (const e of enemies) if (e.alive && e.awake) drawEnemy(e);
  drawBoss();
  drawPlayer();
  drawBeam();
  drawBulletsAll();
  drawParticles();
  ctx.restore();

  // power lines (smart bomb) overlay
  if (bombFx > 0) {
    const t = 45 - bombFx;
    const px = P.x + P.w / 2 - camX;
    ctx.globalAlpha = bombFx / 45;
    ctx.fillStyle = '#eaffff';
    for (let k = 1; k <= 4; k++) {
      const off = t * 6 * k;
      ctx.fillRect(px + off, 0, 3 - k * 0.5, VH);
      ctx.fillRect(px - off, 0, 3 - k * 0.5, VH);
    }
    if (bombFx > 38) {
      ctx.globalAlpha = (bombFx - 38) / 7 * 0.7;
      ctx.fillRect(0, 0, VW, VH);
    }
    ctx.globalAlpha = 1;
  }
}

function pad(n, d) { return String(Math.max(0, n | 0)).padStart(d, '0'); }

function drawHUD() {
  ctx.fillStyle = 'rgba(4,6,16,0.6)';
  ctx.fillRect(0, 0, VW, 14);
  drawText('SCORE', 4, 4, 1, '#8f9bb8');
  drawText(pad(P.score, 7), 30, 4, 1, '#ffffff');
  // gem counter
  ctx.fillStyle = '#37e6ff';
  ctx.beginPath();
  ctx.moveTo(78, 4); ctx.lineTo(81, 7); ctx.lineTo(78, 10); ctx.lineTo(75, 7);
  ctx.closePath(); ctx.fill();
  drawText(pad(P.gems, 3), 85, 4, 1, '#c7f8ff');
  // weapon
  const wname = { multi: 'MULTI', spread: 'SPREAD', laser: 'LASER' }[P.weapon];
  const wcol = { multi: '#fff2a0', spread: '#57c04a', laser: '#37a0ff' }[P.weapon];
  drawText(wname + ' ' + P.power, 110, 4, 1, wcol);
  // energy cells
  drawText('E', 168, 4, 1, '#8f9bb8');
  for (let i = 0; i < P.maxEnergy; i++) {
    ctx.fillStyle = i < P.energy ? '#ff5040' : '#3a2028';
    ctx.fillRect(176 + i * 8, 4, 6, 5);
    if (i < P.energy) { ctx.fillStyle = '#ffb0a0'; ctx.fillRect(176 + i * 8, 4, 6, 1); }
  }
  // lives / bombs / wheels
  drawText('LIVES ' + Math.max(0, P.lives), 226, 4, 1, '#ffd23e');
  drawText('LINES ' + P.bombs, 280, 4, 1, '#8fe8ff');
  drawText('WHEEL ' + P.wheels, 330, 4, 1, '#cfd6e4');

  if (annT > 0 && ((annT > 60) || (frame & 4))) {
    centerText(annMsg, 44, 2, '#fff2a0');
  }
  // boss bar
  if (boss.active && !boss.dying) {
    const w = 120, x = (VW - w) / 2;
    ctx.fillStyle = 'rgba(4,6,16,0.6)'; ctx.fillRect(x - 2, VH - 14, w + 4, 10);
    ctx.fillStyle = '#3a2028'; ctx.fillRect(x, VH - 12, w, 6);
    ctx.fillStyle = '#ff3b30';
    ctx.fillRect(x, VH - 12, w * clamp(boss.hp / boss.maxHp, 0, 1), 6);
  }
}

function drawLogo(y) {
  const txt = 'TURRICANE', sc = 5;
  const w = textWidth(txt, sc);
  const x = Math.round((VW - w) / 2);
  drawText(txt, x + 2, y + 2, sc, '#1a0e08');          // shadow
  drawText(txt, x, y, sc, '#ff8c1a');                  // base
  ctx.save();
  ctx.beginPath(); ctx.rect(x - 2, y - 2, w + 4, sc * 2.4); ctx.clip();
  drawText(txt, x, y, sc, '#ffe66e');                  // top gradient band
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.rect(x - 2, y + sc * 4, w + 4, sc * 2); ctx.clip();
  drawText(txt, x, y, sc, '#c83c14');                  // bottom band
  ctx.restore();
}

function drawTitle() {
  camX = (titleT * 0.4) % MAXCAMX;
  camY = 60;
  drawWorld();
  ctx.fillStyle = 'rgba(4,6,18,0.55)';
  ctx.fillRect(0, 0, VW, VH);

  drawLogo(30);
  centerText('A TRIBUTE TO TURRICAN', 72, 1, '#8f9bb8');

  const lines = [
    'ARROWS OR A D : MOVE    UP : AIM UP',
    'Z OR SPACE : JUMP       X : FIRE',
    'C HOLD : PLASMA BEAM    V : MORPH WHEEL',
    'B : POWER LINES         M : SOUND  P : PAUSE',
  ];
  for (let i = 0; i < lines.length; i++)
    centerText(lines[i], 96 + i * 10, 1, '#aab6d0');

  if ((frame >> 4) & 1) centerText('PRESS ENTER TO START', 148, 2, '#ffe66e');
  centerText('HIGH SCORE ' + pad(highScore, 7), 176, 1, '#8fe8ff');
  centerText('FAN GAME : ORIGINAL CODE ART AND MUSIC', 196, 1, '#5a6480');
}

function drawWin() {
  drawWorld();
  ctx.fillStyle = 'rgba(4,6,18,0.6)';
  ctx.fillRect(0, 0, VW, VH);
  centerText('SECTOR CLEAR!', 46, 3, '#ffe66e');
  const secs = Math.floor(playFrames / 60);
  centerText('SCORE ' + pad(P.score, 7), 90, 2, '#ffffff');
  centerText('GEMS ' + pad(P.gems, 3) + ' / ' + pad(L.gems.length, 3), 112, 1, '#c7f8ff');
  centerText('TIME ' + pad(Math.floor(secs / 60), 2) + ':' + pad(secs % 60, 2), 126, 1, '#c7f8ff');
  centerText('HIGH SCORE ' + pad(highScore, 7), 144, 1, '#8fe8ff');
  if ((frame >> 4) & 1) centerText('PRESS ENTER', 170, 2, '#ffe66e');
}

function drawGameOver() {
  drawWorld();
  ctx.fillStyle = 'rgba(20,4,8,0.65)';
  ctx.fillRect(0, 0, VW, VH);
  centerText('GAME OVER', 60, 4, '#ff5040');
  centerText('SCORE ' + pad(P.score, 7), 110, 2, '#ffffff');
  centerText('HIGH SCORE ' + pad(highScore, 7), 132, 1, '#8fe8ff');
  if ((frame >> 4) & 1) centerText('PRESS ENTER', 160, 2, '#ffe66e');
}

// ---------------------------------------------------------------------------
// main loop
// ---------------------------------------------------------------------------
function updatePlay() {
  if (pressed('start') || pressed('pause')) paused = !paused;
  if (paused) return;
  playFrames++;
  if (annT > 0) annT--;
  if (bombFx > 0) bombFx--;
  updatePlayer();
  updateEnemies();
  updateBoss();
  updateBullets();
  updateEBullets();
  updateMines();
  updateItems();
  updateParticles();
  updateCamera();
  if (winHold > 0) {
    winHold--;
    if (winHold === 0) { saveHS(); state = 'win'; }
  }
}

function update() {
  frame++;
  if (pressed('mute')) AudioSys.toggleMute();
  switch (state) {
    case 'title':
      titleT++;
      if (pressed('start')) startGame();
      break;
    case 'play':
      updatePlay();
      break;
    case 'win':
    case 'gameover':
      if (pressed('start')) {
        state = 'title';
        if (!AudioSys.musicOn) AudioSys.startMusic();
      }
      break;
  }
  snapshotKeys();
}

function render() {
  if (state === 'title') { drawTitle(); return; }
  if (state === 'win') { drawWin(); return; }
  if (state === 'gameover') { drawGameOver(); return; }
  drawWorld();
  drawHUD();
  if (paused) {
    ctx.fillStyle = 'rgba(4,6,18,0.5)';
    ctx.fillRect(0, 0, VW, VH);
    centerText('PAUSE', 100, 3, '#ffe66e');
  }
}

let last = performance.now(), acc = 0;
function raf(t) {
  requestAnimationFrame(raf);
  acc += Math.min(100, t - last);
  last = t;
  let n = 0;
  while (acc >= 1000 / 60 && n < 4) {
    update();
    acc -= 1000 / 60;
    n++;
  }
  if (acc >= 1000 / 60) acc = 0;
  render();
}
resetPlayer(true);
requestAnimationFrame(raf);
