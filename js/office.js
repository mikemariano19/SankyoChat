/* Sankyo Chat — the Office: a top-down pixel-art floor of the real office (js/office-layout.js) where everyone
 * has a seat and a small pixel character (js/avatar.js). js/chat.js shows it beside the #office channel and
 * calls SC.office.
 *  - Seats ride on each person's presence heartbeat (js/sync.js: Y.seatOf). No server hands them out, so every PC
 *    works it out the same way: the earliest claim to a chair wins; a seat frees up after 30 days without sign-in.
 *  - New #office messages pop up as a speech bubble over the sender's head: first 40 characters, 8 seconds.
 *  - Chairs are buttons (keyboard: Tab to the floor, arrow keys between chairs), and "Who's here" lists the same
 *    information as the picture. */
(function (root) {
  'use strict';
  const SC = root.SC;
  const U = SC.util, A = SC.account, Y = SC.sync, UI = SC.ui, AV = SC.avatar, L = SC.officeLayout;
  const h = UI.h, icon = UI.icon;
  /** @namespace SC.office */
  const OF = {};

  const SEAT_TTL = 30 * U.DAY_MS;
  const BUBBLE_MS = 8000, BUBBLE_MAX = 10, BUBBLE_CHARS = 40;
  const IDLE_MS = 10 * 60000;
  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const meId = () => A.me.id;
  const SEATS = new Map(L.seats.map(s => [s.id, s]));

  let v = null; // the mounted view
  let cb = {};  // callbacks from chat.js: profile(uid), openDM(uid), jump(msg)
  /** seat claims I've already been told I lost (by claim time), so the notice shows once */
  let lostNoted = 0;

  /* ================= people & seats ================= */

  /** The character someone made, or a stand-in until they do. */
  OF.lookOf = uid => { const u = A.users.get(uid); return u && u.office ? AV.normalize(u.office) : AV.fromId(uid); };
  OF.hasAvatar = () => { const u = A.users.get(meId()); return !!(u && u.office); };
  OF.mySeat = () => { const r = resolve(); return r.byUser.get(meId()) || null; };

  /** Who sits where: the earliest claim to a chair wins (ties: lower id). People removed from the workspace, or
   *  not signed in for 30 days, lose their seat. */
  function resolve() {
    const now = Date.now();
    const bySeat = new Map();
    for (const u of A.activeUsers()) {
      const s = Y.seatOf(u.id);
      if (!s || !SEATS.has(s.id) || SEATS.get(s.id).boss) continue; // the bosses' seats are reserved
      if (u.id !== meId() && now - Y.lastSeenOf(u.id) > SEAT_TTL) continue;
      const cur = bySeat.get(s.id);
      if (!cur || s.since < cur.since || (s.since === cur.since && u.id < cur.uid)) bySeat.set(s.id, { uid: u.id, since: s.since });
    }
    const byUser = new Map();
    for (const [sid, c] of bySeat) byUser.set(c.uid, sid);
    return { bySeat, byUser };
  }

  /** online | away | offline, with "away" also after 10 minutes without activity here. */
  function stateOf(uid) {
    const p = Y.presenceOf(uid);
    return p.state;
  }

  /** I claimed a chair someone else had claimed a moment earlier: free mine and say so. */
  function checkClash(r) {
    const mine = Y.mySeat();
    if (!mine.id || r.byUser.get(meId()) === mine.id) return;
    if (lostNoted === mine.since) return;
    lostNoted = mine.since;
    const winner = r.bySeat.get(mine.id);
    Y.setSeat(null);
    if (winner) UI.toast(`${A.name(winner.uid)} took seat ${mine.id} a moment earlier. Please pick another.`, 'error');
    if (v) { v.picking = true; draw(); }
  }

  async function claim(seatId) {
    const r = resolve();
    const owner = r.bySeat.get(seatId);
    if (SEATS.get(seatId).boss) { UI.toast('That’s the boss’s seat.'); return; }
    if (owner && owner.uid !== meId()) { UI.toast(`${A.name(owner.uid)} sits there.`); return; }
    Y.setSeat(seatId);
    if (v) { v.picking = false; v.focusSeat = seatId; }
    UI.toast(`You’re at ${seatId}. It’s your desk until you move.`, 'ok');
    draw();
  }

  /* ================= view ================= */

  /** Build the floor inside `box`. opts: { profile(uid), openDM(uid), jump(msg) } */
  OF.mount = function (box, opts = {}) {
    if (v && v.box === box) return;
    OF.unmount();
    cb = opts;
    const canvas = h('canvas', { class: 'of-canvas', 'aria-hidden': 'true' });
    const seats = h('div', { class: 'of-seats', role: 'group', 'aria-label': 'Workspace Chat floor. Arrow keys move between chairs' });
    const bubbles = h('div', { class: 'of-bubbles', 'aria-hidden': 'true' });
    const labels = h('div', { class: 'of-labels', 'aria-hidden': 'true' });
    const world = h('div', { class: 'of-world' }, canvas, labels, seats, bubbles);
    const stage = h('div', { class: 'of-stage', tabindex: '-1' }, world);
    const pickBar = h('div', { class: 'of-pick', role: 'status' });
    const walkBar = h('div', { class: 'of-pick of-walkbar', role: 'status', hidden: true });
    const legend = h('details', { class: 'of-legend' });
    const huntChip = h('button', { class: 'of-hunt', type: 'button', onclick: () => SC.hunt.dialog() });
    UI.set(box, stage, pickBar, walkBar, huntChip, legend);
    v = { box, stage, world, canvas, seats, bubbles, labels, pickBar, legend, zoom: 1, mode: zoomPref(),
      picking: false, focusSeat: null, shown: new Map(), seenMsgs: new Set(), since: Date.now(), bg: null, bgK: 0, legendOpen: !!U.ls.get('officeLegend', false), timers: new Set(),
      walkBar, walk: null, keys: new Set(), walkRaf: 0, huntChip };
    v.huntOff = [SC.hunt.events.on('change', () => { if (v) draw(); }), SC.hunt.events.on('find', onHuntFind)];
    SC.hunt.start();
    document.addEventListener('keydown', onWalkKey, true);
    document.addEventListener('keyup', onWalkKeyUp, true);
    window.addEventListener('blur', onWalkKeyUp);
    schedulePoll(200);
    legend.open = v.legendOpen;
    legend.addEventListener('toggle', () => { v.legendOpen = legend.open; U.ls.set('officeLegend', legend.open); });
    seats.addEventListener('click', onSeatClick);
    seats.addEventListener('keydown', onSeatKey);
    seats.addEventListener('focusin', e => { const b = e.target.closest('.of-seat'); if (b) setRoving(b.dataset.seat); });
    v.ro = new ResizeObserver(() => { if (v) layout(true); });
    v.ro.observe(stage);
    if (!Y.mySeat().id) v.picking = true;
    layout();
    // zoomed in: start with my desk (or the top of the floor) in view
    const mine = OF.mySeat();
    if (v.mode === 'zoom' && mine) { const s = SEATS.get(mine); v.stage.scrollTop = Math.max(0, s.y * v.zoom - v.stage.clientHeight / 2); }
  };

  OF.unmount = function () {
    if (!v) return;
    v.ro.disconnect();
    v.timers.forEach(t => clearTimeout(t));
    if (v.walkRaf) cancelAnimationFrame(v.walkRaf);
    clearTimeout(v.pollTimer); clearTimeout(v.seatsTimer);
    if (v.walk) { v.walk = null; Y.setWalk(null); sendLive(true); } // leaving the Office: back to my desk
    ghosts.clear();
    v.huntOff.forEach(off => off());
    SC.hunt.stop();
    document.removeEventListener('keydown', onWalkKey, true);
    document.removeEventListener('keyup', onWalkKeyUp, true);
    window.removeEventListener('blur', onWalkKeyUp);
    if (v.raf) cancelAnimationFrame(v.raf);
    v = null;
  };
  OF.mounted = () => !!v;

  OF.setZoom = function (mode) {
    if (!v) return;
    v.mode = mode === 'fit' ? 'fit' : 'zoom';
    U.ls.set('officeZoom2', v.mode);
    layout();
  };
  /** 'zoom' (default: fills the width so you can see what people look like, scroll up and down) or 'fit' (whole floor). */
  const zoomPref = () => (U.ls.get('officeZoom2', 'zoom') === 'fit' ? 'fit' : 'zoom');
  OF.zoomMode = () => (v ? v.mode : zoomPref());
  OF.startPicking = function () {
    if (!v) return;
    v.picking = true;
    draw();
    const first = v.seats.querySelector('.of-seat.free');
    if (first) { setRoving(first.dataset.seat); first.focus(); }
  };
  OF.picking = () => !!(v && v.picking);

  /** resized = only redo it if the zoom actually changed */
  function layout(resized) {
    if (!v) return;
    const pad = 24;
    const fit = Math.min((v.stage.clientWidth - pad * 2) / L.w, (v.stage.clientHeight - pad * 2) / L.h);
    const fill = (v.stage.clientWidth - pad * 2 - 12) / L.w; // 12 = room for the scroll bar
    const z = v.mode === 'zoom' ? Math.max(2, Math.min(3.5, fill || 2)) : Math.max(0.5, Math.min(3, fit || 1));
    if (resized && Math.abs(z - v.zoom) < 0.01) return;
    v.zoom = z;
    v.world.style.width = Math.round(L.w * v.zoom) + 'px';
    v.world.style.height = Math.round(L.h * v.zoom) + 'px';
    v.stage.classList.toggle('scroll', v.mode === 'zoom');
    draw();
  }

  /** Redraw after a presence, profile or seat change (cheap: ~74 chairs, a few hundred rectangles). */
  OF.update = function () { if (v) draw(); };

  /** fast = a walking frame: repaint the canvas and bubbles only, not the 74 chair buttons and lists */
  function draw(fast) {
    if (!v) return;
    const r = resolve();
    checkClash(r);
    const dpr = window.devicePixelRatio || 1;
    const k = Math.max(1, Math.round(v.zoom * dpr)); // whole canvas pixels per floor pixel: crisp edges
    if (v.canvas.width !== L.w * k) { v.canvas.width = L.w * k; v.canvas.height = L.h * k; }
    const ctx = v.canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    if (!v.bg || v.bgK !== k) { v.bg = drawFloor(k); v.bgK = k; }
    ctx.drawImage(v.bg, 0, 0);
    const people = new Map();
    for (const [sid, c] of r.bySeat) people.set(sid, { uid: c.uid, state: stateOf(c.uid), walk: walkPos(c.uid) });
    for (const s of L.seats) if (s.boss) people.set(s.id, { boss: s.boss, state: 'online' });
    drawFurniture(ctx, k, people);
    SC.hunt.drawItem(ctx, k, v.walk);
    drawWalkers(ctx, k, people);
    if (fast) { placeBubbles(r); return; }
    renderHuntChip();
    renderSeats(r, people);
    renderLabels();
    renderPickBar(r);
    renderLegend(r, people);
    placeBubbles(r);
  }

  /* ---------- floor (walls, carpet, corridor, doors, windows, printers, plants): cached ---------- */
  function drawFloor(k) {
    const c = document.createElement('canvas');
    c.width = L.w * k; c.height = L.h * k;
    const ctx = c.getContext('2d');
    const R = (x, y, w, hh, col) => { ctx.fillStyle = col; ctx.fillRect(x * k, y * k, w * k, hh * k); };
    const W = L.wall;
    // light tiles over the whole floor (16 × 16, thin grout lines)
    R(0, 0, L.w, L.h, '#E9E2D2');
    for (let y = W; y < L.h - W; y += 16) R(W, y, L.w - W * 2, 1, '#D9D2C1');
    for (let x = W + 16; x < L.w - W; x += 16) R(x, W, 1, L.h - W * 2, '#D9D2C1');
    // window light on the floor
    for (const [a, b] of L.windows) { ctx.fillStyle = 'rgba(255,255,240,.45)'; ctx.fillRect((L.w - W - 30) * k, a * k, 30 * k, (b - a) * k); }
    // walls
    const wall = '#5B5148', wallTop = '#776B5F';
    R(0, 0, L.w, W, wall); R(0, L.h - W, L.w, W, wall); R(0, 0, W, L.h, wall); R(L.w - W, 0, W, L.h, wall);
    R(0, W - 2, L.w, 2, wallTop);
    // windows (blue strips in the right wall)
    for (const [a, b] of L.windows) { R(L.w - W, a, W, b - a, '#93C5FD'); R(L.w - W + 2, a, 1, b - a, '#DBEAFE'); for (let y = a + 20; y < b; y += 20) R(L.w - W, y, W, 1, '#64748B'); }
    // doors
    for (const d of L.doors) {
      if (d.side === 'left') { R(0, d.from, W, d.to - d.from, '#B45309'); R(W, d.from, 2, d.to - d.from, '#92400E'); R(2, d.from + (d.to - d.from) / 2, 2, 2, '#FCD34D'); }
      if (d.side === 'bottom') {
        R(d.from, L.h - W, d.to - d.from, W, '#B45309');
        // welcome mat
        R(d.from + 2, L.h - W - 12, d.to - d.from - 4, 10, '#9F1239');
        for (let x = d.from + 4; x < d.to - 4; x += 3) R(x, L.h - W - 10, 1, 6, '#BE123C');
      }
    }
    // printers
    for (const p of L.printers) {
      R(p.x, p.y, p.w, p.h, '#E5E7EB'); R(p.x, p.y + p.h - 2, p.w, 2, '#9CA3AF');
      if (p.w > p.h) { // turned sideways: control panel down the left side, paper tray beside it
        R(p.x + 2, p.y + 2, 4, p.h - 4, '#374151'); R(p.x + 3, p.y + 3, 1, p.h - 6, '#60A5FA');
        R(p.x + 8, p.y + 3, Math.max(2, p.w - 14), p.h - 7, '#F9FAFB');
      } else {
        R(p.x + 2, p.y + 2, p.w - 4, 4, '#374151'); R(p.x + 3, p.y + 3, p.w - 6, 1, '#60A5FA');
        R(p.x + 3, p.y + 8, p.w - 6, Math.max(2, p.h - 14), '#F9FAFB');
      }
      R(p.x + p.w - 4, p.y + p.h - 5, 2, 2, '#22C55E');
    }
    // plants (none at the moment; [x, y] pairs in the layout)
    for (const [x, y] of L.plants) {
      R(x - 4, y + 2, 8, 6, '#9A3412'); R(x - 3, y + 7, 6, 1, '#7C2D12');
      R(x - 5, y - 4, 4, 5, '#16A34A'); R(x + 1, y - 4, 4, 5, '#15803D'); R(x - 2, y - 7, 4, 5, '#22C55E');
    }
    return c;
  }

  /* ---------- desks, chairs and people (drawn back to front) ---------- */
  /** How far above the chair point a seated character's top edge is. */
  /** People are drawn bigger than the furniture (2 × their 12 × 18 pixels, with a dark outline) so you can see what they look like. */
  const CS = 2;
  /** Where a seated character's body ends (floor y): behind the desk edge (front), at the chair (back), by the desk (side). */
  const bodyBottom = s => (s.facing === 'front' ? s.y + 9 : s.y + 12);
  /** How far above the chair point a seated character's head starts. */
  const headOff = s => s.y - (bodyBottom(s) - 15 * CS);
  /** A character with a 1-pixel dark outline, cached by look and size (drawn once, copied after). */
  const spriteCache = new Map();
  function sprite(look, ps, back, standing) {
    const key = JSON.stringify(look) + ps + (back ? 'b' : 'f') + (standing ? 's' : '');
    let c = spriteCache.get(key);
    if (c) return c;
    const o = Math.max(1, Math.round(ps / 2));
    const w = AV.W * ps + o * 2, hh = AV.H * ps + o * 2;
    const body = document.createElement('canvas'); body.width = w; body.height = hh;
    AV.draw(body.getContext('2d'), look, o, o, ps, { back, seated: !standing });
    const sil = document.createElement('canvas'); sil.width = w; sil.height = hh;
    const sx = sil.getContext('2d'); sx.drawImage(body, 0, 0); sx.globalCompositeOperation = 'source-in'; sx.fillStyle = '#1B1410'; sx.fillRect(0, 0, w, hh);
    c = document.createElement('canvas'); c.width = w; c.height = hh;
    const cx = c.getContext('2d');
    for (const [dx, dy] of [[-o, 0], [o, 0], [0, -o], [0, o]]) cx.drawImage(sil, dx, dy);
    cx.drawImage(body, 0, 0);
    if (spriteCache.size > 400) spriteCache.clear();
    spriteCache.set(key, c);
    return c;
  }
  function hash(s) { let x = 0; for (const ch of s) x = (x * 33 + ch.charCodeAt(0)) >>> 0; return x; }

  function drawFurniture(ctx, k, people) {
    const R = (x, y, w, hh, col) => { ctx.fillStyle = col; ctx.fillRect(x * k, y * k, w * k, hh * k); };
    const D = L.desk;
    const chair = (cx, cy, glow) => { // a dark office chair seen from above (glows while you pick a seat)
      const o = glow ? '#6366F1' : '#1F2329', i = glow ? '#C7D2FE' : '#4A505A', hi = glow ? '#E0E7FF' : '#666D78';
      R(cx - 4, cy - 5, 8, 10, o); R(cx - 5, cy - 4, 10, 8, o);
      R(cx - 3, cy - 4, 6, 8, i); R(cx - 4, cy - 3, 8, 6, i);
      R(cx - 2, cy - 3, 3, 1, hi);
    };
    const person = (s, p) => {
      if (!p || p.state === 'offline' || p.walk) return;
      const look = p.boss ? AV.normalize(p.boss.look) : OF.lookOf(p.uid);
      ctx.save();
      if (p.state === 'away') ctx.globalAlpha = 0.5;
      const ps = Math.max(1, Math.round(k * CS)); // whole canvas pixels per character pixel: crisp
      const img = sprite(look, ps, s.facing === 'back'), o = (img.width - AV.W * ps) / 2;
      ctx.drawImage(img, Math.round(s.x * k - 6 * ps - o), Math.round(bodyBottom(s) * k - 15 * ps - o));
      ctx.restore();
      if (p.state === 'away') zz(s.x + 8, s.y - headOff(s) - 2);
    };
    const zz = (x, y) => { // two tiny pixel z's
      for (const [ox, oy] of [[0, 2], [4, -2]]) { R(x + ox, y + oy, 3, 1, '#475569'); R(x + ox + 1, y + oy + 1, 1, 1, '#475569'); R(x + ox, y + oy + 2, 3, 1, '#475569'); }
    };
    const plate = (x, y) => { R(x - 5, y, 10, 3, '#F9FAFB'); R(x - 4, y + 1, 8, 1, '#9CA3AF'); };
    const glowFree = sid => v.picking && !people.has(sid);

    for (const b of L.blocks) {
      const top = [1, 2, 3].map(i => SEATS.get(`${b.id}-${i}`));
      const bottom = [4, 5, 6].map(i => SEATS.get(`${b.id}-${i}`));
      // top side: chair, then the person, then the desk in front of them
      for (const s of top) { const p = people.get(s.id); if (!p || p.state === 'offline' || p.walk) chair(s.x, s.y - 4, glowFree(s.id)); else chair(s.x, s.y - 8, false); }
      for (const s of top) person(s, people.get(s.id));
      // the 3 × 2 desks
      R(b.x - 1, b.y - 1, D.w * 3 + 2, D.d * 2 + 3, '#4A2E17');
      for (let row = 0; row < 2; row++) for (let i = 0; i < 3; i++) {
        const x = b.x + i * D.w, y = b.y + row * D.d;
        R(x, y, D.w, D.d, '#F0C487'); R(x, y, D.w, 1, '#FADDB0'); R(x + D.w - 1, y, 1, D.d, '#C9955A');
        const sid = `${b.id}-${row === 0 ? i + 1 : i + 4}`;
        const monY = row === 0 ? y + D.d - 5 : y + 2, kbY = row === 0 ? y + 3 : y + D.d - 4;
        R(x + 3, monY, 8, 3, '#1F2937'); R(x + 4, monY + (row === 0 ? 0 : 2), 6, 1, '#60A5FA');
        R(x + 13, monY, 8, 3, '#1F2937'); R(x + 14, monY + (row === 0 ? 0 : 2), 6, 1, '#60A5FA');
        R(x + 8, kbY, 8, 2, '#E5E7EB');
        const hs = hash(sid);
        if (hs % 3 === 0) R(x + 2, kbY, 3, 3, '#FDE68A');
        if (hs % 4 === 1) R(x + D.w - 4, kbY, 2, 2, '#DC2626');
        const p = people.get(sid);
        if (p && p.state === 'offline') plate(x + D.w / 2, row === 0 ? y + 1 : y + D.d - 4);
      }
      // bottom side: the person (back to us) leaning at the desk, then their chair
      for (const s of bottom) person(s, people.get(s.id));
      for (const s of bottom) { const p = people.get(s.id); if (!p || p.state === 'offline' || p.walk) chair(s.x, s.y, glowFree(s.id)); else chair(s.x, s.y + 10, false); }
    }
    // single desks M1 / M2: the boss sits to the right (by the wall), screens facing them
    for (const m of L.singles) {
      const s = SEATS.get(m.id);
      R(m.x - 1, m.y - 1, m.w + 2, m.h + 3, '#4A2E17'); R(m.x, m.y, m.w, m.h, '#F0C487'); R(m.x, m.y, m.w, 1, '#FADDB0');
      R(m.x + 2, m.y + 6, 3, 10, '#1F2937'); R(m.x + 2, m.y + 22, 3, 10, '#1F2937'); R(m.x + 4, m.y + 7, 1, 8, '#60A5FA'); R(m.x + 4, m.y + 23, 1, 8, '#60A5FA');
      R(m.x + m.w - 5, m.y + 14, 3, 12, '#E5E7EB');
      const p = people.get(m.id);
      chair(s.x, s.y + 8, glowFree(m.id));
      if (p && p.state === 'offline') plate(m.x + m.w / 2, m.y + m.h - 6);
      person(s, p);
    }
  }

  /* ---------- walking (Shift + arrow keys) ----------
   * Live for everyone: while I walk, my position goes to office/walk/<my id>.json at most 4 times a second (and
   * once more when I stop or sit). PCs with the Office open read that folder about 3 times a second while someone
   * is moving (every 1.5 s when nobody is) and glide each walker smoothly to their latest spot. My presence
   * heartbeat still carries where I stopped, for PCs that open the Office later. */
  const SPEED = 70; // floor units per second
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const WALK_DIR = 'office/walk';
  const SEND_MS = 250, POLL_FAST = 300, POLL_SLOW = 1500;
  /** Live walkers seen on other PCs: uid → { x, y (shown, gliding), tx, ty (latest), dir, moving, step, ts, mtime } */
  const ghosts = new Map();
  let sending = null, sendAgain = false, lastSent = 0;

  /** Where someone is standing: my live position, a live walker, or where they stopped (from their heartbeat). */
  function walkPos(uid) {
    if (uid === meId()) return v && v.walk ? v.walk : null;
    if (stateOf(uid) === 'offline') return null;
    const g = ghosts.get(uid);
    const w = Y.walkOf(uid);
    if (g && (!w || g.ts >= w.ts)) return g.tx == null ? null : g;
    return w && w.x > L.wall && w.x < L.w - L.wall && w.y > L.wall && w.y < L.h ? w : null;
  }
  /** Things you can't walk through (floor rectangles): desk blocks, single desks, printers. */
  const OBSTACLES = [].concat(
    L.blocks.map(b => ({ x: b.x - 1, y: b.y - 1, w: L.desk.w * 3 + 2, h: L.desk.d * 2 + 3 })),
    L.singles.map(m => ({ x: m.x - 1, y: m.y - 1, w: m.w + 2, h: m.h + 3 })),
    L.printers.map(p => ({ x: p.x, y: p.y, w: p.w, h: p.h })));
  /** Feet are a small box at (x, y): free if inside the walls and off every obstacle. */
  function canStand(x, y) {
    if (x < L.wall + 6 || x > L.w - L.wall - 6 || y < L.wall + AV.H * CS - 4 || y > L.h - L.wall - 1) return false;
    return !OBSTACLES.some(o => x + 4 > o.x && x - 4 < o.x + o.w && y > o.y && y - 3 < o.y + o.h);
  }
  OF.canStand = canStand; // js/hunt.js hides its item only where people can walk
  const editable = t => !!(t && t.closest && t.closest('input, textarea, select, [contenteditable]'));

  function onWalkKey(e) {
    if (!v || UI.dialogOpen() || editable(e.target)) return;
    if (v.walk && !e.shiftKey && (e.key === 'Enter' || e.key === 'Escape')) {
      e.preventDefault(); e.stopPropagation();
      return e.key === 'Enter' ? sitHere() : stopWalking(true);
    }
    if (!e.shiftKey || !ARROWS[e.key]) return;
    e.preventDefault(); e.stopPropagation();
    if (!v.walk) startWalking();
    v.keys.add(e.key);
    kick();
  }
  function onWalkKeyUp(e) {
    if (!v) return;
    if (!e || e.type === 'blur' || e.key === 'Shift') v.keys.clear();
    else v.keys.delete(e.key);
  }
  function startWalking() {
    const mine = OF.mySeat();
    const s = mine && SEATS.get(mine);
    // stand up in the aisle beside my chair (or come in through the main entrance)
    let x = s ? s.x : L.entrance.x, y = s ? (s.facing === 'front' ? s.y - 10 : s.y + 14) : L.entrance.y;
    if (!canStand(x, y)) { const sp = nearestFree(x, y); x = sp.x; y = sp.y; }
    v.walk = { x, y, dir: s && s.facing === 'back' ? 'back' : 'front', step: 0, moving: false };
    v.picking = false;
    if (v.seats.contains(document.activeElement)) v.stage.focus({ preventScroll: true });
    sendLive(true);
    draw();
    renderWalkBar();
  }
  function nearestFree(x, y) {
    for (let r = 2; r < 80; r += 2) for (const [dx, dy] of [[0, r], [0, -r], [r, 0], [-r, 0], [r, r], [-r, r], [r, -r], [-r, -r]]) if (canStand(x + dx, y + dy)) return { x: x + dx, y: y + dy };
    return { x: L.entrance.x, y: L.entrance.y };
  }

  /** One animation loop for my walking and everyone else's gliding; stops by itself when nothing moves. */
  function kick() { if (v && !v.walkRaf) { v.walkLast = performance.now(); v.walkRaf = requestAnimationFrame(frame); } }
  function frame(now) {
    if (!v) return;
    v.walkRaf = 0;
    const dt = Math.min(0.05, (now - v.walkLast) / 1000);
    v.walkLast = now;
    let busy = false;
    // me
    if (v.walk) {
      let dx = 0, dy = 0;
      v.keys.forEach(k => { dx += ARROWS[k][0]; dy += ARROWS[k][1]; });
      if (dx || dy) {
        const len = Math.hypot(dx, dy), d = SPEED * dt;
        const nx = v.walk.x + (dx / len) * d, ny = v.walk.y + (dy / len) * d;
        if (canStand(nx, v.walk.y)) v.walk.x = nx;
        if (canStand(v.walk.x, ny)) v.walk.y = ny;
        v.walk.dir = dy < 0 ? 'back' : 'front';
        v.walk.step += d;
        v.walk.moving = true;
        keepInView();
        sendLive();
        checkHunt();
        busy = true;
      } else if (v.walk.moving) {
        v.walk.moving = false; v.walk.step = 0;
        sendLive(true);
        Y.setWalk(v.walk);
        renderWalkBar();
      }
    }
    // everyone else: glide toward their latest position (a touch faster than walking, so they catch up)
    const snap = reduced();
    for (const g of ghosts.values()) {
      if (g.tx == null) continue;
      const ddx = g.tx - g.x, ddy = g.ty - g.y, dist = Math.hypot(ddx, ddy);
      if (dist < 0.5) { g.x = g.tx; g.y = g.ty; if (!g.moving) g.step = 0; continue; }
      if (snap || dist > 120) { g.x = g.tx; g.y = g.ty; continue; } // reduced motion, or they came back from far away
      const d = Math.min(dist, SPEED * 1.25 * dt);
      g.x += (ddx / dist) * d; g.y += (ddy / dist) * d; g.step += d;
      busy = true;
    }
    if (busy || (v.walk && v.walk.moving)) { draw(true); if (v.walk) renderWalkBar(); v.walkRaf = requestAnimationFrame(frame); }
    else draw(true);
  }

  /** Write my live position (throttled; `force` = write now, e.g. stopped or sat down). */
  function sendLive(force) {
    if (!A.me) return;
    const now = Date.now();
    if (!force && now - lastSent < SEND_MS) return;
    if (sending) { sendAgain = true; return; }
    lastSent = now;
    const w = v && v.walk;
    const data = w ? { v: 1, userId: meId(), x: Math.round(w.x * 10) / 10, y: Math.round(w.y * 10) / 10, dir: w.dir, moving: !!w.moving, ts: now }
      : { v: 1, userId: meId(), x: null, y: null, ts: now };
    sending = SC.store.writeJSON(`${WALK_DIR}/${meId()}.json`, data).catch(() => {}).finally(() => {
      sending = null;
      if (sendAgain) { sendAgain = false; sendLive(true); }
    });
  }

  /** Read the other walkers (only while the Office is open and the window is visible). */
  async function pollLive() {
    if (!v || v.polling) return;
    if (document.visibilityState !== 'visible') { schedulePoll(POLL_SLOW); return; }
    v.polling = true;
    let anyMoving = false;
    try {
      const names = (await SC.store.list(WALK_DIR, 'file')).filter(n => /^[a-z0-9]{4}\.json$/.test(n));
      const seen = new Set();
      await U.mapLimit(names, 8, async n => {
        const uid = n.slice(0, 4);
        if (!A.me || uid === meId()) return;
        seen.add(uid);
        const g = ghosts.get(uid);
        const r = await SC.store.readJSONIfChanged(`${WALK_DIR}/${n}`, g && g.mtime);
        if (r.unchanged) { if (g && g.moving && Date.now() - g.ts < 3000) anyMoving = true; return; }
        const d = r.data;
        if (!d || d.userId !== uid || typeof d.ts !== 'number') return;
        const stale = Date.now() - d.ts > 30 * 60000;
        if (d.x == null || stale || !Number.isFinite(d.x) || !Number.isFinite(d.y)) { ghosts.set(uid, { tx: null, ts: d.ts, mtime: r.lastModified }); return; }
        const moving = !!d.moving && Date.now() - d.ts < 3000;
        if (moving) anyMoving = true;
        if (g && g.tx != null) Object.assign(g, { tx: d.x, ty: d.y, dir: d.dir === 'back' ? 'back' : 'front', moving, ts: d.ts, mtime: r.lastModified });
        else {
          // first sight: start from their chair (or where they last stopped) so they visibly walk out
          const sid = resolve().byUser.get(uid), s = sid && SEATS.get(sid), w = Y.walkOf(uid);
          const from = w || (s ? { x: s.x, y: s.facing === 'front' ? s.y - 10 : s.y + 14 } : { x: d.x, y: d.y });
          ghosts.set(uid, { x: from.x, y: from.y, tx: d.x, ty: d.y, dir: d.dir === 'back' ? 'back' : 'front', moving, step: 0, ts: d.ts, mtime: r.lastModified });
        }
      });
      for (const uid of Array.from(ghosts.keys())) if (!seen.has(uid)) ghosts.delete(uid);
      if (v) { kick(); if (!v.walk) renderSeatsSoon(); }
    } catch { /* the share is busy or offline: try again later */ } finally {
      if (v) { v.polling = false; schedulePoll(anyMoving ? POLL_FAST : POLL_SLOW); }
    }
  }
  function schedulePoll(ms) {
    if (!v) return;
    clearTimeout(v.pollTimer);
    v.pollTimer = setTimeout(pollLive, ms);
  }
  /** Chair buttons (empty chair while someone's up) follow at most twice a second, not every frame. */
  function renderSeatsSoon() {
    if (!v || v.seatsTimer) return;
    v.seatsTimer = setTimeout(() => { if (v) { v.seatsTimer = 0; draw(); } }, 500);
  }

  function keepInView() {
    const st = v.stage, z = v.zoom, px = v.walk.x * z, py = v.walk.y * z, m = 80;
    const top = py - AV.H * CS * z;
    if (top - m < st.scrollTop) st.scrollTop = top - m;
    else if (py + m > st.scrollTop + st.clientHeight) st.scrollTop = py + m - st.clientHeight;
    if (px - m < st.scrollLeft) st.scrollLeft = px - m;
    else if (px + m > st.scrollLeft + st.clientWidth) st.scrollLeft = px + m - st.clientWidth;
  }
  /** The chair I'm standing next to that I could sit on (mine or a free one). */
  function chairHere() {
    if (!v.walk) return null;
    const r = resolve();
    let best = null, bd = 18;
    for (const s of L.seats) {
      if (s.boss) continue;
      const owner = r.bySeat.get(s.id);
      if (owner && owner.uid !== meId()) continue;
      const d = Math.hypot(s.x - v.walk.x, s.y - v.walk.y);
      if (d < bd) { bd = d; best = s.id; }
    }
    return best;
  }
  function sitHere() {
    const sid = chairHere();
    if (!sid) { UI.toast('Walk up to an empty chair to sit, or press Esc to go back to your desk.'); return; }
    const mine = OF.mySeat();
    v.walk = null; Y.setWalk(null); sendLive(true);
    renderWalkBar();
    if (sid !== mine) claim(sid); else { v.focusSeat = sid; draw(); }
  }
  function stopWalking(back) {
    v.keys.clear();
    v.walk = null; Y.setWalk(null); sendLive(true);
    const mine = OF.mySeat();
    if (back && mine) v.focusSeat = mine;
    draw();
    renderWalkBar();
  }
  function renderWalkBar() {
    if (!v) return;
    const bar = v.walkBar;
    if (!v.walk) { bar.hidden = true; bar.dataset.text = ''; UI.set(bar); return; }
    const sid = chairHere(), mine = OF.mySeat();
    const heat = SC.hunt.heat(v.walk.x, v.walk.y);
    const text = (heat ? SC.hunt.heatText[heat] + ' · ' : '') + (sid ? (sid === mine ? 'Press Enter to sit back down at your desk' : 'Press Enter to sit at ' + sid)
      : mine ? 'Walking · Enter next to a chair to sit · Esc to go back to your desk' : 'Walking · walk up to an empty chair and press Enter to sit');
    if (bar.dataset.text === text) return;
    bar.dataset.text = text; bar.hidden = false;
    UI.set(bar, h('span', null, text));
  }
  /** People standing (walking around): drawn after the furniture, full body, facing the way they last moved. */
  function drawWalkers(ctx, k, people) {
    const list = [];
    for (const p of people.values()) {
      if (!p.walk || p.uid === meId()) continue;
      const g = ghosts.get(p.uid);
      list.push({ uid: p.uid, w: p.walk, dir: (g && g.tx != null && g.dir) || 'front', step: g && g.tx != null ? g.step : 0, away: p.state === 'away' });
    }
    // live walkers who haven't picked a seat yet
    for (const [uid, g] of ghosts) {
      if (g.tx == null || list.some(x => x.uid === uid) || !A.users.has(uid) || A.isRemoved(uid) || stateOf(uid) === 'offline') continue;
      list.push({ uid, w: g, dir: g.dir || 'front', step: g.step, away: stateOf(uid) === 'away' });
    }
    if (v.walk) list.push({ uid: meId(), w: v.walk, dir: v.walk.dir, step: v.walk.step });
    list.sort((a, b) => a.w.y - b.w.y);
    const ps = Math.max(1, Math.round(k * CS));
    for (const it of list) {
      const img = sprite(OF.lookOf(it.uid), ps, it.dir === 'back', true), o = (img.width - AV.W * ps) / 2;
      const bob = Math.floor(it.step / 6) % 2 ? ps : 0; // a little bounce while walking
      ctx.save();
      if (it.away) ctx.globalAlpha = 0.5;
      ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(Math.round((it.w.x - 7) * k), Math.round((it.w.y - 1) * k), 14 * k, 3 * k); // shadow
      ctx.drawImage(img, Math.round(it.w.x * k - 6 * ps - o), Math.round(it.w.y * k - AV.H * ps - o - bob));
      ctx.restore();
    }
  }

  /* ---------- chairs as buttons (hover, click, keyboard, screen readers) ---------- */
  function seatLabel(s, p, mine) {
    if (!p) return `Seat ${s.id}, empty`;
    if (p.boss) return `Seat ${s.id}, ${p.boss.name}’s seat, reserved`;
    const nm = mine ? 'you' : A.name(p.uid);
    return `Seat ${s.id}, ${nm}, ${p.state === 'offline' ? 'offline, seat kept' : UI.stateLabel(p.state).toLowerCase()}`;
  }
  /** Where the chair's hit box sits (floor pixels). */
  function seatBox(s) {
    const top = s.y - headOff(s) - 1;
    const bottom = s.facing === 'front' ? s.y + 2 : s.y + 16;
    return { x: s.x - 12, y: top, w: 24, h: bottom - top };
  }
  function renderSeats(r, people) {
    const focusWas = document.activeElement && v.seats.contains(document.activeElement) ? document.activeElement.dataset.seat : null;
    const z = v.zoom;
    if (!v.roving || !SEATS.has(v.roving)) v.roving = r.byUser.get(meId()) || L.seats[0].id;
    const kids = L.seats.map(s => {
      const p = people.get(s.id);
      const mine = !!p && !p.boss && p.uid === meId();
      const bx = seatBox(s);
      const cls = 'of-seat' + (p ? ' taken' : ' free') + (mine ? ' mine' : '') + (p ? ' ' + p.state : '') + (p && p.boss ? ' boss' : '');
      return h('button', { class: cls, type: 'button', 'data-seat': s.id, 'data-uid': p && !p.boss ? p.uid : null, tabindex: s.id === v.roving ? '0' : '-1',
        title: p && p.boss ? `${p.boss.name} · ${s.id} (reserved)` : p ? `${mine ? 'You' : A.name(p.uid)} · ${s.id}${p.state === 'offline' ? ' (offline)' : ''}` : (v.picking ? `Sit at ${s.id}` : `${s.id} · empty`),
        style: { left: bx.x * z + 'px', top: bx.y * z + 'px', width: bx.w * z + 'px', height: bx.h * z + 'px' } },
      h('span', { class: 'sr-only' }, seatLabel(s, p, mine)),
      p && p.state !== 'offline' && !p.walk ? h('span', { class: 'of-tag', 'aria-hidden': 'true' }, p.boss ? p.boss.name : (SC.hunt.medal(p.uid) ? SC.hunt.medal(p.uid) + ' ' : '') + (mine ? 'You' : A.name(p.uid).split(/\s+/)[0])) : null);
    });
    v.seats.classList.toggle('small', z < 1.4);
    UI.set(v.seats, kids);
    const want = v.focusSeat || focusWas;
    if (want) { v.focusSeat = null; const b = v.seats.querySelector(`[data-seat="${CSS.escape(want)}"]`); if (b) { setRoving(want); b.focus({ preventScroll: true }); } }
  }
  function setRoving(id) {
    if (!v) return;
    v.roving = id;
    v.seats.querySelectorAll('.of-seat').forEach(b => { b.tabIndex = b.dataset.seat === id ? 0 : -1; });
  }
  function onSeatKey(e) {
    if (e.shiftKey) return; // Shift + arrows = walk
    const b = e.target.closest('.of-seat');
    if (!b) return;
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    let next = null;
    if (dirs[e.key]) {
      const [dx, dy] = dirs[e.key];
      const s = SEATS.get(b.dataset.seat);
      let best = Infinity;
      for (const o of L.seats) {
        const ox = o.x - s.x, oy = o.y - s.y;
        const along = ox * dx + oy * dy, across = Math.abs(ox * dy) + Math.abs(oy * dx);
        if (along <= 0) continue;
        const score = along + across * 3;
        if (score < best) { best = score; next = o.id; }
      }
    } else if (e.key === 'Home') next = L.seats[0].id;
    else if (e.key === 'End') next = L.seats[L.seats.length - 1].id;
    else if (e.key === 'Escape' && v.picking && Y.mySeat().id) { e.preventDefault(); e.stopPropagation(); v.picking = false; draw(); return; }
    if (!next) return;
    e.preventDefault();
    setRoving(next);
    const nb = v.seats.querySelector(`[data-seat="${CSS.escape(next)}"]`);
    if (nb) { nb.focus(); nb.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
  async function onSeatClick(e) {
    const b = e.target.closest('.of-seat');
    if (!b) return;
    const sid = b.dataset.seat;
    setRoving(sid);
    if (b.dataset.uid) return card(b.dataset.uid, b);
    const boss = SEATS.get(sid).boss;
    if (boss) return bossCard(boss, sid, b);
    const mine = OF.mySeat();
    if (!mine || v.picking) return claim(sid);
    if (await UI.confirm({ title: `Move to ${sid}?`, text: `Your seat ${mine} frees up for someone else.`, ok: 'Move here' })) claim(sid);
  }

  /** The boss's desk: their character, big. */
  function bossCard(boss, sid, anchor) {
    UI.popover(anchor, h('div', { class: 'of-card' },
      h('div', { class: 'row' }, h('span', { class: 'of-card-pix' }, AV.canvas(boss.look, 4, { label: boss.name + ' avatar', seated: false })),
        h('div', { class: 'of-card-who' }, h('b', null, boss.name), h('span', { class: 'sub' }, `Seat ${sid} · reserved`), h('span', { class: 'sub' }, AV.describe(boss.look)))),
      h('div', { class: 'of-card-acts' }, h('button', { class: 'btn btn-sm', autofocus: true, onclick: () => UI.closePopover() }, 'Close'))),
    { label: boss.name + ' card', cls: 'of-pop' });
  }
  /** Small card for a person on the floor: name, animal avatar, status, Send DM. */
  function card(uid, anchor) {
    const u = A.users.get(uid);
    const p = Y.presenceOf(uid);
    const sid = resolve().byUser.get(uid);
    const me = uid === meId();
    UI.popover(anchor, h('div', { class: 'of-card' },
      h('div', { class: 'row' }, h('span', { class: 'of-card-pix' }, AV.canvas(OF.lookOf(uid), 4, { label: (u ? u.name : 'Their') + ' office avatar' })),
        h('div', { class: 'of-card-who' }, h('b', { class: 'row', style: { gap: '6px' } }, UI.avatar(u, 22), u ? u.name : 'Unknown'),
        h('span', { class: 'sub' }, UI.dot(p.state), UI.stateLabel(p.state) + (p.statusText ? ' · ' + p.statusText : '')),
        h('span', { class: 'sub' }, sid ? `Seat ${sid}` : 'No seat'))),
      h('div', { class: 'of-card-acts' },
        me ? h('button', { class: 'btn btn-sm', autofocus: true, onclick: () => { UI.closePopover(); OF.startPicking(); } }, 'Change seat')
          : h('button', { class: 'btn btn-sm btn-primary', autofocus: true, onclick: () => { UI.closePopover(); if (cb.openDM) cb.openDM(uid); } }, icon('message'), 'Send DM'),
        h('button', { class: 'btn btn-sm', onclick: () => { UI.closePopover(); if (cb.profile) cb.profile(uid); } }, 'Profile'))),
    { label: (u ? u.name : 'Person') + ' card', cls: 'of-pop' });
  }
  OF.showPerson = function (uid) {
    if (!v) return;
    const b = v.seats.querySelector(`.of-seat[data-uid="${CSS.escape(uid)}"]`);
    if (!b) return;
    setRoving(b.dataset.seat);
    b.scrollIntoView({ block: 'center', inline: 'center' });
    b.focus({ preventScroll: true });
    card(uid, b);
  };

  /* ---------- printed labels (doors, printers, corridor) ---------- */
  function renderLabels() {
    const z = v.zoom;
    if (v.labelsZ === z) return;
    v.labelsZ = z;
    v.labels.hidden = z < 0.9; // the floor is too small for printed labels: they'd cover each other
    const lab = (text, x, y, cls) => h('span', { class: 'of-label' + (cls ? ' ' + cls : ''), style: { left: x * z + 'px', top: y * z + 'px' } }, text);
    // no printed labels on the floor: doors, printers and the corridor speak for themselves (people have name tags).
    // To label something, add e.g. lab('Corridor', x, y) here.
    void lab;
    UI.set(v.labels);
  }

  /* ---------- "Pick your seat" bar ---------- */
  function renderPickBar(r) {
    const mine = r.byUser.get(meId());
    if (!v.picking) { UI.set(v.pickBar); v.pickBar.hidden = true; return; }
    v.pickBar.hidden = false;
    UI.set(v.pickBar, h('span', null, mine ? `Pick a new seat: click any empty chair (you’re at ${mine})` : 'Pick your seat: click any empty chair'),
      mine ? h('button', { class: 'btn btn-sm', onclick: () => { v.picking = false; draw(); } }, 'Cancel') : null);
  }

  /* ---------- Who's here + legend ---------- */
  function renderLegend(r, people) {
    const list = Array.from(people.values()).filter(p => !p.boss).map(p => ({ p, sid: r.byUser.get(p.uid), name: p.uid === meId() ? A.name(p.uid) + ' (you)' : A.name(p.uid) }));
    const order = { online: 0, away: 1, offline: 2 };
    list.sort((a, b) => order[a.p.state] - order[b.p.state] || a.name.localeCompare(b.name));
    const here = list.filter(x => x.p.state !== 'offline').length;
    const unseated = A.activeUsers().filter(u => !r.byUser.has(u.id) && Y.presenceOf(u.id).state !== 'offline');
    const scrollWas = v.legend.querySelector('.of-who') ? v.legend.querySelector('.of-who').scrollTop : 0;
    UI.set(v.legend,
      h('summary', null, h('b', null, 'Who’s here'), h('span', { class: 'sub' }, ` · ${here} at their desk · ${list.length} of ${L.seats.length} seats taken`)),
      h('ul', { class: 'of-key', 'aria-label': 'What the floor shows' },
        h('li', null, UI.dot('online'), 'Sitting = online'), h('li', null, UI.dot('away'), 'Faded with zz = away'),
        h('li', null, h('span', { class: 'of-plate', 'aria-hidden': 'true' }), 'Name plate = offline, seat kept'),
        h('li', null, h('kbd', null, 'Shift'), '+', h('kbd', null, '← ↑ → ↓'), ' walk around')),
      h('ul', { class: 'of-who' }, list.map(x => h('li', null, h('button', { type: 'button', onclick: () => OF.showPerson(x.p.uid) },
        UI.dot(x.p.state), h('span', { class: 'nm' }, x.name), h('span', { class: 'sr-only' }, ', seat '), h('span', { class: 'seat' }, x.sid),
        h('span', { class: 'sr-only' }, ', ' + UI.stateLabel(x.p.state)))))),
      unseated.length ? h('p', { class: 'sub of-nosit' }, `Online without a seat: ${unseated.map(u => A.name(u.id)).join(', ')}`) : null);
    const w = v.legend.querySelector('.of-who'); if (w) w.scrollTop = scrollWas;
  }

  /* ================= treasure hunt (js/hunt.js) ================= */

  /** Walking over one of today's items picks it up. */
  function checkHunt() {
    const w = v.walk;
    if (!w || !SC.hunt.itemAt(w.x, w.y)) return;
    SC.hunt.collect(w.x, w.y).then(res => {
      if (!res) return;
      const pts = SC.hunt.points(res.rank), sc = SC.hunt.scoreToday(), left = SC.hunt.COUNT - sc.found;
      UI.toast(`You found ${res.item.item.name}! ${SC.hunt.ordinal(res.rank)}: +${pts} ${pts === 1 ? 'point' : 'points'}. ${left ? `${left} more to find today.` : 'That’s all three for today!'}`, 'ok');
      say(meId(), `Found ${res.item.item.short}! ${SC.hunt.MEDALS[res.rank - 1] || '🎉'}`);
      if (v) { draw(); if (v.walk) renderWalkBar(); }
    });
  }
  /** Someone else found one (seen while the Office is open): a bubble over them, and a note for a first find. */
  function onHuntFind(f) {
    if (!v) return;
    const t = SC.hunt.today();
    const it = t.items[f.n];
    if (f.day !== t.day || !it) return;
    say(f.userId, `Found ${it.item.short}! ${SC.hunt.MEDALS[f.rank - 1] || '🎉'}`);
    if (f.rank === 1) UI.toast(`${A.name(f.userId)} found ${it.item.short} first.`);
  }
  /** The chip at the top right: how many of today's items I've found. Hidden while picking a seat. */
  function renderHuntChip() {
    const chip = v.huntChip;
    chip.hidden = v.picking;
    const H = SC.hunt, t = H.today(), sc = H.scoreToday(), place = H.placeToday();
    const ranked = place ? ` · ${H.ordinal(place)} today` : '';
    const line = sc.found === H.COUNT ? `All ${H.COUNT} found · ${sc.points} points${ranked}`
      : sc.found ? `${sc.found} of ${H.COUNT} found · ${sc.points} ${sc.points === 1 ? 'point' : 'points'}${ranked}`
        : `${H.COUNT} items are lost today · click for hints`;
    const key = line + chip.hidden;
    if (chip.dataset.key === key) return;
    chip.dataset.key = key;
    chip.title = sc.found === H.COUNT ? 'Open the treasure hunt leaderboard' : 'Hints: ' + t.items.filter(it => !H.found(it.n)).map(it => `${it.item.name}: ${it.hint.toLowerCase()}`).join('; ') + '. Click for the leaderboard.';
    UI.set(chip, h('span', { class: 'of-hunt-k', 'aria-hidden': 'true' }, sc.found === H.COUNT ? (H.medal(meId()) || '🎉') : '🔍'),
      h('span', { class: 'of-hunt-t' }, h('b', null, 'Treasure hunt'), h('span', null, line)));
  }
  /** A speech bubble that isn't a chat message (clicking it does nothing). */
  function say(uid, text) {
    if (!v) return;
    bubble({ id: 'say_' + U.rand(6), userId: uid, text, ts: Date.now(), local: true, attachments: [] });
  }

  /* ================= speech bubbles ================= */

  /** The first 40 characters, cut at a word, without formatting marks. */
  function short(m) {
    let t = String(m.text || '').replace(/```[\s\S]*?```/g, ' code ').replace(/[*_~`>]+/g, '').replace(/\s+/g, ' ').trim();
    if (!t && m.attachments && m.attachments.length) return '📎 ' + m.attachments[0].name;
    if (t.length > BUBBLE_CHARS) {
      const cut = t.slice(0, BUBBLE_CHARS + 1);
      const sp = cut.lastIndexOf(' ');
      t = (sp > 20 ? cut.slice(0, sp) : cut.slice(0, BUBBLE_CHARS)).replace(/[\s,.;:!?-]+$/, '') + '…';
    }
    if (m.attachments && m.attachments.length) t += ' 📎';
    return t;
  }

  /** New #office messages (from the chat.js 'messages' event): a bubble over each sender's head. */
  OF.onMessages = function (ch) {
    if (!v) return;
    const now = Date.now();
    const list = Y.sorted(ch).concat(ch.outbox || []);
    for (const m of list.slice(-20)) {
      if (!m || m.deleted || m.verified === false || v.seenMsgs.has(m.id)) continue;
      v.seenMsgs.add(m.id);
      if (m.ts < v.since - 1000 || now - m.ts > BUBBLE_MS) continue;
      const prev = v.shown.get(m.userId);
      // my message shows once: its local copy first, then the saved one replaces it with the same text
      if (prev && prev.text === m.text && Math.abs(prev.ts - m.ts) < 15000) { prev.msg = m.local ? prev.msg : m; continue; }
      bubble(m);
    }
  };

  function bubble(m) {
    const uid = m.userId;
    const old = v.shown.get(uid);
    if (old) clearTimeout(old.timer);
    const entry = { uid, msg: m, text: m.text, ts: m.ts, at: Date.now(), mention: (m.mentions || []).includes(meId()) || (m.mentions || []).includes('channel') };
    entry.timer = setTimeout(() => fade(uid, entry), BUBBLE_MS);
    v.timers.add(entry.timer);
    v.shown.set(uid, entry);
    // at most 10 on screen: the oldest go first
    const all = Array.from(v.shown.values()).sort((a, b) => b.at - a.at);
    all.slice(BUBBLE_MAX).forEach(x => { clearTimeout(x.timer); v.shown.delete(x.uid); });
    placeBubbles(resolve());
  }
  function fade(uid, entry) {
    if (!v || v.shown.get(uid) !== entry) return;
    const el = v.bubbles.querySelector(`[data-uid="${CSS.escape(uid)}"]`);
    if (el && !reduced()) {
      el.classList.add('gone');
      const t = setTimeout(() => { if (v && v.shown.get(uid) === entry) { v.shown.delete(uid); placeBubbles(resolve()); } }, 400);
      v.timers.add(t);
      return;
    }
    v.shown.delete(uid);
    placeBubbles(resolve());
  }
  function placeBubbles(r) {
    if (!v) return;
    const z = v.zoom;
    const kids = [];
    const entries = Array.from(v.shown.values()).sort((a, b) => a.at - b.at); // newest drawn last = on top
    for (const e of entries) {
      const sid = r.byUser.get(e.uid);
      const w = walkPos(e.uid);
      const s = w ? { x: w.x, y: w.y } : sid && SEATS.get(sid);
      if (!s) continue;
      const headY = w ? w.y - AV.H * CS : s.y - headOff(s);
      const el = h('button', { class: 'of-bubble' + (e.mention ? ' mention' : '') + (Date.now() - e.at > BUBBLE_MS ? ' gone' : ''), type: 'button', tabindex: '-1', 'data-uid': e.uid,
        style: { left: s.x * z + 'px', top: headY * z + 'px' }, title: 'Show this message', onclick: () => { if (cb.jump) cb.jump(e.msg); } },
      h('b', null, e.uid === meId() ? 'You' : A.name(e.uid)), h('span', null, short(e.msg)));
      kids.push(el);
    }
    UI.set(v.bubbles, kids);
  }

  /* ================= avatar creator ================= */

  /** Open the creator. first = the first visit (the button says "Save and pick a seat"). Resolves true when saved. */
  OF.avatarDialog = function ({ first = false } = {}) {
    return new Promise(resolveP => {
      const u = A.users.get(meId());
      let look = u && u.office ? AV.normalize(u.office) : AV.fromId(meId());
      let saved = false;
      const big = h('canvas', { class: 'pix av-big', width: 16 * 12, height: 23 * 12, role: 'img' });
      const small = h('canvas', { class: 'pix av-back', width: 14 * 5, height: 15 * 5, 'aria-hidden': 'true' });
      const desc = h('span', { class: 'av-desc' });
      const groups = h('div', { class: 'av-groups' });
      function paint() {
        const ctx = big.getContext('2d'); ctx.clearRect(0, 0, big.width, big.height); ctx.imageSmoothingEnabled = false;
        AV.draw(ctx, look, 2 * 12, 1 * 12, 12, { seated: true });
        // the desk in front
        ctx.fillStyle = '#7C5A36'; ctx.fillRect(0, 15 * 12, 16 * 12, 5 * 12);
        ctx.fillStyle = '#D2A46C'; ctx.fillRect(6, 15 * 12 + 6, 16 * 12 - 12, 5 * 12 - 12);
        ctx.fillStyle = '#1F2937'; ctx.fillRect(3 * 12, 16 * 12, 4 * 12, 12); ctx.fillRect(9 * 12, 16 * 12, 4 * 12, 12);
        ctx.fillStyle = '#60A5FA'; ctx.fillRect(3 * 12, 16 * 12, 4 * 12, 3); ctx.fillRect(9 * 12, 16 * 12, 4 * 12, 3);
        const c2 = small.getContext('2d'); c2.clearRect(0, 0, small.width, small.height); c2.imageSmoothingEnabled = false;
        AV.draw(c2, look, 5, 0, 5, { back: true, seated: true });
        big.setAttribute('aria-label', 'Preview: ' + AV.describe(look));
        desc.textContent = AV.describe(look);
      }
      const O = AV.OPTIONS;
      const group = (title, key, items, render) => {
        const id = 'avg' + U.rand(5);
        return h('div', { class: 'av-group', role: 'radiogroup', 'aria-labelledby': id },
          h('div', { class: 'av-label', id }, title, items.length > 2 ? h('span', { class: 'sub' }, ` (${items.length})`) : null),
          h('div', { class: 'av-opts' + (render === 'swatch' ? ' swatches' : render === 'hair' ? ' hairs' : '') }, items.map((it, i) => {
            const val = render === 'swatch' ? i : it[0];
            const on = look[key] === val;
            const label = render === 'swatch' ? (Array.isArray(it) ? it[1] : `tone ${i + 1}`) : it[1];
            const color = render === 'swatch' ? (Array.isArray(it) ? it[0] : it) : null;
            return h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), tabindex: on ? '0' : '-1', class: 'av-opt' + (render === 'swatch' ? ' sw' : render === 'hair' ? ' hair' : ''),
              'data-key': key, 'data-i': String(i), title: render === 'swatch' ? label : null, 'aria-label': render === 'swatch' ? label : null,
              style: color ? { background: color } : null,
              onclick: () => { look = Object.assign({}, look, { [key]: val }); build(key, i); } },
            render === 'hair' ? AV.canvas(Object.assign({}, look, { hair: val }), 3, { crop: 12, seated: true }) : null,
            render === 'swatch' ? null : h('span', null, label));
          })));
      };
      function build(focusKey, focusI) {
        UI.set(groups,
          group('Body', 'body', O.body),
          group('Skin tone', 'skin', O.skin, 'swatch'),
          group('Hair style', 'hair', O.hair, 'hair'),
          group('Hair, cap or hijab colour', 'hairColor', O.hairColor, 'swatch'),
          group('Outfit', 'outfit', O.outfit),
          group('Outfit colour', 'shirt', O.shirt, 'swatch'),
          group('Face', 'face', O.face),
          group('Accessory', 'extra', O.extra));
        paint();
        if (focusKey) { const b = groups.querySelector(`[data-key="${focusKey}"][data-i="${focusI}"]`); if (b) b.focus(); }
      }
      // arrow keys inside each option group (radio group pattern)
      groups.addEventListener('keydown', e => {
        const b = e.target.closest('.av-opt');
        if (!b || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const sibs = Array.from(b.parentNode.children);
        let i = sibs.indexOf(b);
        i = e.key === 'Home' ? 0 : e.key === 'End' ? sibs.length - 1 : (i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + sibs.length) % sibs.length;
        sibs[i].click();
      });
      const me = A.users.get(meId());
      const saveBtn = h('button', { class: 'btn btn-primary', type: 'button' }, first ? 'Save and pick a seat' : 'Save');
      const body = h('div', { class: 'av-dlg-in' },
        h('div', { class: 'av-side' },
          h('h2', { class: 'av-title', id: 'av-title' }, 'Your office avatar'),
          h('p', { class: 'av-sub' }, 'This is you in Workspace Chat. Your animal avatar stays in the other chats.'),
          h('div', { class: 'av-stage' }, big, h('div', { class: 'av-backbox' }, small, h('span', null, 'From behind'))),
          h('div', { class: 'av-name' }, h('b', null, me ? me.name : ''), desc)),
        h('div', { class: 'av-main' }, groups,
          h('div', { class: 'av-foot' },
            h('button', { class: 'btn', type: 'button', onclick: () => { look = AV.random(); build(); } }, icon('refresh'), 'Randomize'),
            h('span', { class: 'grow' }),
            h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => dlg.close() }, first ? 'Later' : 'Cancel'),
            saveBtn)));
      const dlg = UI.modal({ bare: true, body, cls: 'av-dlg', label: 'Your office avatar', onClose: () => resolveP(saved) });
      dlg.el.setAttribute('aria-labelledby', 'av-title'); dlg.el.removeAttribute('aria-label');
      saveBtn.addEventListener('click', () => UI.busy(saveBtn, 'Saving…', async () => {
        await A.updateOffice(look);
        saved = true;
        dlg.close(true);
        UI.toast('Your avatar is saved.', 'ok');
      }));
      build();
      setTimeout(() => { const f = groups.querySelector('.av-opt[aria-checked="true"]'); if (f) f.focus(); }, 0);
    });
  };

  SC.office = OF;
})(window);
