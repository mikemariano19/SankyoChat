/* Sankyo Village — the village map (1.21). Loaded twice: by the village page (assets/village.html, which draws and
 * plays it) and by the app itself (js/hunt.js hides the treasure hunt items on it). It only builds arrays and
 * touches no page, so both copies work out exactly the same map.
 *  - The map is 94 × 70 tiles of 16 pixels. G = ground (0 grass, 1 path, 2 water, 3 stone, 4 soil);
 *    S = solid tiles (trees, water, benches, lamps…). The village page also marks owned yards as solid.
 *  - 50 house lots (PLOTS) in 5 rows of 10. */
(function (root) {
  'use strict';
  const T = 16, W = 94, H = 70;
  const hs = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ h >>> 15) >>> 0; };
  const rng = s => { let a = hs(s); return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const pick = (r, a) => a[Math.floor(r() * a.length)];

  const G = new Uint8Array(W * H), S = new Uint8Array(W * H), I = (x, y) => y * W + x;
  const ROWS = [3, 13, 37, 47, 57], PLOTS = [];
  for (const y of ROWS) for (let i = 0; i < 10; i++) PLOTS.push({ i: PLOTS.length, x: i < 5 ? 4 + i * 8 : 50 + (i - 5) * 8, y });
  const door = p => [p.x + 3, p.y + 4], plots = p => [[p.x + 4, p.y + 5], [p.x + 5, p.y + 5], [p.x + 4, p.y + 6], [p.x + 5, p.y + 6]];
  const rect = (a, v, x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < W && j < H) a[I(i, j)] = v; };
  rect(G, 1, 45, 6, 4, H - 12); for (const y of ROWS) rect(G, 1, 4, y + 7, 86, 2); rect(G, 1, 27, 29, 62, 2); rect(G, 3, 36, 24, 22, 12);
  for (let y = 24; y < 36; y++) for (let x = 8; x < 28; x++) if (((x - 17) / 7.6) ** 2 + ((y - 29.5) / 4.6) ** 2 < 1) { G[I(x, y)] = 2; S[I(x, y)] = 1; }
  for (const p of PLOTS) rect(G, 1, p.x + 3, p.y + 5, 1, 2);
  const BEDS = []; for (const y of [26, 33]) for (let x = 65; x <= 80; x += 3) { BEDS.push([x, y]); G[I(x, y)] = 4; S[I(x, y)] = 1; }
  const TREES = [], BENCH = [[39, 26], [53, 26], [39, 33], [53, 33]], LAMPS = [[37, 28], [56, 28], [37, 31], [56, 31], [44, 11], [49, 11], [44, 21], [49, 21], [44, 45], [49, 45], [44, 55], [49, 55]], BOARD = [43, 25], FTN = [46, 29];
  const canTree = (x, y) => { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) if (x + i >= W || y + j >= H || S[I(x + i, y + j)] || G[I(x + i, y + j)]) return false; return true; };
  const addTree = (x, y, k) => { if (canTree(x, y)) { TREES.push([x, y, k]); rect(S, 1, x, y, 2, 2); } };
  for (let x = 0; x < W; x += 2) { addTree(x, 0, x % 3 ? 0 : 1); addTree(x, H - 2, x % 3 ? 0 : 1); } for (let y = 2; y < H - 2; y += 2) { addTree(0, y, y % 3 ? 0 : 1); addTree(W - 2, y, y % 3 ? 1 : 0); }
  for (const p of PLOTS) rect(S, 1, p.x + 1, p.y + 1, 5, 4);
  { const r = rng('trees'); for (let i = 0; i < 26; i++) { const x = Math.floor(4 + r() * 84), y = Math.floor(23 + r() * 12); if (x > 30 && x < 62) continue; if (y >= 28 && y <= 30) continue; if (BEDS.some(b => Math.abs(b[0] - x) < 3 && Math.abs(b[1] - y) < 3)) continue; if (((x - 17) / 10) ** 2 + ((y - 29.5) / 6.6) ** 2 < 1) continue; addTree(x, y, [0, 0, 1, 2, 2, 3][Math.floor(r() * 6)]); } }
  for (const [x, y] of BENCH) rect(S, 1, x, y, 2, 1); for (const [x, y] of LAMPS) S[I(x, y)] = 1; rect(S, 1, BOARD[0], BOARD[1], 2, 1); rect(S, 1, FTN[0], FTN[1], 2, 2);
  const free = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !S[I(x, y)];

  /* ---- treasure hunt (js/hunt.js) ---- */
  /** Every tile a hunt item may lie on: open ground anyone can walk to, outside every house lot and its garden. */
  const inLot = (x, y) => PLOTS.some(p => x >= p.x && x <= p.x + 6 && y >= p.y && y <= p.y + 6);
  const base = S.slice(); // before the village page marks yards as solid
  let spots = null;
  /* The gate to the farm (1.23, js/village-farm.js) at the south end of the main road. Added after `base` on purpose:
   * the treasure hunt spots stay exactly the same, so PCs still on an older version hide the items in the same places. */
  const GATE = [46, 68];
  { const i = TREES.findIndex(t => t[0] === GATE[0] && t[1] === GATE[1]); if (i >= 0) TREES.splice(i, 1); }
  rect(G, 1, 46, 66, 2, 4); rect(S, 0, 46, 68, 2, 1);
  const atGate = (x, y) => y === GATE[1] && (x === GATE[0] || x === GATE[0] + 1);
  function huntSpots() {
    if (spots) return spots;
    spots = [];
    // only tiles you can walk to from the plaza
    const reach = new Uint8Array(W * H), q = [I(47, 33)];
    reach[q[0]] = 1;
    for (let i = 0; i < q.length; i++) {
      const n = q[i], x = n % W, y = (n - x) / W;
      for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const X = x + a, Y = y + b, k = I(X, Y);
        if (X < 0 || Y < 0 || X >= W || Y >= H || reach[k] || base[k] || inLot(X, Y)) continue;
        reach[k] = 1; q.push(k);
      }
    }
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      if (!reach[I(x, y)] || G[I(x, y)] === 2 || G[I(x, y)] === 4 || inLot(x, y)) continue;
      if (Math.abs(x - 47) < 3 && Math.abs(y - 30) < 3) continue; // not right at the fountain
      spots.push({ x, y });
    }
    return spots;
  }
  /** Where a tile is, in words. */
  function placeName(x, y) {
    if (y >= 22 && y <= 37) {
      if (x < 31) return 'around the pond';
      if (x >= 35 && x <= 58) return 'in the plaza';
      if (x >= 62) return 'by the flower beds';
      return 'on the road between the pond and the plaza';
    }
    if (x >= 44 && x <= 49) return y < 30 ? 'on the main road, north side' : 'on the main road, south side';
    return `among the ${y < 30 ? 'north' : 'south'}-${x < 47 ? 'west' : 'east'} houses`;
  }

  const M = { T, W, H, G, S, I, hs, rng, pick, ROWS, PLOTS, door, plots, rect, BEDS, TREES, BENCH, LAMPS, BOARD, FTN, free, huntSpots, placeName, GATE, atGate };
  root.SankyoVillageMap = M;
  if (root.SC) root.SC.villageMap = M;
})(typeof window !== 'undefined' ? window : globalThis);
