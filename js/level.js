'use strict';
// ===========================================================================
//  TURRICANE — level data
//  Tile map + spawn lists for Sector 1. Hand-authored layout built with
//  small helpers (ground runs, spike pits, platforms, caves, boss arena).
// ===========================================================================
const LevelData = (() => {
  const W = 224, H = 22, TILE = 16;
  const T = { EMPTY: 0, SOLID: 1, PLAT: 2, SPIKE: 3, FLAG: 4 };
  const map = new Uint8Array(W * H);

  function set(x, y, t) { if (x >= 0 && x < W && y >= 0 && y < H) map[y * W + x] = t; }
  function fill(x0, y0, x1, y1, t) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, t);
  }
  // solid ground from row `top` down to bottom of map
  function ground(x0, x1, top) { fill(x0, top, x1, H - 1, T.SOLID); }
  // jump-through platform (single row)
  function plat(x0, x1, y) { fill(x0, y, x1, y, T.PLAT); }
  // spike pit: floor at row 18, spikes on row 17
  function pit(x0, x1) { fill(x0, 18, x1, H - 1, T.SOLID); fill(x0, 17, x1, 17, T.SPIKE); }

  // ---- terrain --------------------------------------------------------------
  ground(0, 13, 15);                 // start plateau
  pit(14, 16);
  ground(17, 27, 14);
  pit(28, 30);  plat(28, 30, 13);
  ground(31, 43, 14);
  pit(44, 46);  plat(44, 46, 12);
  ground(47, 58, 15);
  ground(59, 60, 13);                // steps up
  ground(61, 63, 11);
  ground(64, 78, 10);                // mesa
  ground(79, 81, 16);  plat(79, 81, 13);   // cliff drop w/ ledge
  ground(82, 96, 16);                // valley
  fill(84, 0, 96, 7, T.SOLID);       // cave ceiling
  pit(97, 99);  plat(97, 99, 14);
  ground(100, 112, 14);              // checkpoint stretch
  pit(113, 118);                     // gauntlet A
  fill(113, 16, 113, H - 1, T.SOLID);      // escape step
  fill(118, 16, 118, H - 1, T.SOLID);
  plat(113, 115, 12);  plat(116, 118, 10);
  ground(119, 134, 9);               // highland
  ground(135, 138, 12);              // descending steps
  ground(139, 142, 14);
  ground(143, 146, 16);
  pit(147, 166);                     // gauntlet B
  fill(151, 15, 152, H - 1, T.SOLID);      // rest pillars
  fill(157, 15, 158, H - 1, T.SOLID);
  fill(163, 15, 164, H - 1, T.SOLID);
  plat(148, 150, 13);  plat(155, 156, 12);  plat(161, 162, 13);
  ground(167, 183, 15);              // recovery
  ground(184, 199, 14);              // final defenses
  ground(200, 223, 15);              // boss arena
  fill(222, 0, 223, H - 1, T.SOLID); // arena right wall
  fill(0, 0, 0, H - 1, T.SOLID);     // world left wall
  fill(0, 20, W - 1, H - 1, T.SOLID);// bedrock
  set(103, 13, T.FLAG);              // checkpoint flag

  // ---- spawns ---------------------------------------------------------------
  const enemies = [], pods = [], gems = [];
  // ground enemies: ty = ground-top row they stand on; flyers: ty = hover row
  function E(type, tx, ty) { enemies.push({ type, tx, ty }); }
  function pod(tx, ty, item) { pods.push({ x: tx * TILE + 1, y: ty * TILE + 1, item }); }
  function gemRow(x0, x1, ty) {
    for (let x = x0; x <= x1; x++) gems.push({ x: x * TILE + 4, y: ty * TILE + 4 });
  }

  E('walker', 20, 14);  E('walker', 34, 14);  E('walker', 55, 15);
  E('walker', 86, 16);  E('walker', 93, 16);
  E('walker', 136, 12); E('walker', 140, 14); E('walker', 144, 16);
  E('walker', 176, 15); E('walker', 190, 14); E('walker', 194, 14);
  E('hopper', 50, 15);  E('hopper', 110, 14); E('hopper', 180, 15);
  E('flyer', 66, 7);    E('flyer', 72, 7);
  E('flyer', 122, 6);   E('flyer', 128, 6);
  E('flyer', 153, 10);  E('flyer', 159, 10); E('flyer', 165, 10);
  E('turret', 41, 14);  E('turret', 76, 10); E('turret', 132, 9);
  E('turret', 188, 14); E('turret', 196, 14);
  E('cturret', 90, 8);

  pod(37, 11, 'spread'); pod(68, 7, 'bomb');   pod(88, 12, 'power');
  pod(108, 11, 'energy'); pod(125, 6, 'laser'); pod(158, 9, 'oneup');
  pod(172, 12, 'shield'); pod(198, 10, 'power');

  gemRow(7, 9, 13);    gemRow(23, 25, 12);  gemRow(28, 30, 11);
  gemRow(48, 52, 13);  gemRow(61, 63, 9);   gemRow(67, 71, 7);
  gemRow(85, 88, 14);  gemRow(92, 95, 14);  gemRow(104, 106, 12);
  gemRow(116, 118, 8); gemRow(127, 130, 6); gemRow(139, 142, 12);
  gemRow(148, 150, 11); gemRow(155, 156, 10); gemRow(161, 162, 11);
  gemRow(169, 171, 13); gemRow(185, 187, 12); gemRow(191, 193, 12);

  return {
    W, H, TILE, T, map, enemies, pods, gems,
    player:   { x: 3 * TILE, y: 15 * TILE - 20 },
    boss:     { x: 212 * TILE, y: 120 },
    triggerX: 204 * TILE,          // crossing this spawns the boss
    arenaCamX: 200 * TILE,         // camera locks here during boss
    gate:     { tx: 201, y0: 8, y1: 14 },   // wall that seals the arena
  };
})();
