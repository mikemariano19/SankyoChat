/* Sankyo Chat — Treasure Hunt (1.20): three small lost items hidden every day.
 *  - Since 1.21 they are hidden in Sankyo Village (js/village-map.js tiles; finds are hunt/<day>/<user id>_v<n>.json with
 *    map 'village'). Finds made on the old Office floor (map 'office', <user id>_<n>.json) still count in the rankings.
 *  - Nobody hides them: every PC works out the same items and spots (at least 90 floor units apart) from the date
 *    and the workspace id, so there is nothing to write until someone finds one. New items appear at midnight.
 *  - An item stays invisible until you walk (Shift + arrow keys) close to it; the walk bar says Cold / Warm / Hot
 *    for the nearest one you haven't picked up. Walk over it to pick it up.
 *  - A find is one signed file, hunt/<day>/<user id>_<item 0–2>.json, written once. Each item is its own race:
 *    by signed time, 1st 5 points, 2nd 3, 3rd 2, everyone else who finds it 1 (up to 15 points a day).
 *  - Leaderboards: today, this week (Monday to Sunday) and this month. Day folders older than 62 days are deleted.
 * js/office.js draws the item and calls in here; this file owns the rules, the files and the leaderboard pop-up. */
(function (root) {
  'use strict';
  const SC = root.SC;
  const U = SC.util, A = SC.account, Y = SC.sync, UI = SC.ui, S = SC.store, C = SC.crypto, L = SC.officeLayout;
  const h = UI.h;
  /** @namespace SC.hunt */
  const H = {};
  H.events = U.emitter(); // 'change', 'find' (a find by someone else, seen while the village is open)

  const DIR = 'hunt';
  const KEEP_DAYS = 62;
  /** Per map, in its own units (Office floor units, village tiles): the item shows within `reveal`, you pick it up
   *  within `pick`; `hot` / `warm` = the Hot and Warm hint distances; `apart` = how far apart the three items are. */
  const MAPS = {
    office: { reveal: 26, pick: 10, hot: 60, warm: 120, apart: 90, slack: 4 },
    village: { reveal: 2.5, pick: 0.9, hot: 7, warm: 15, apart: 18, slack: 0.6 },
  };
  /** Where today's items are hidden. */
  H.MAP = 'village';
  H.mapInfo = map => MAPS[map || H.MAP];
  H.REVEAL = MAPS.office.reveal;
  H.PICK = MAPS.office.pick;
  const POINTS = [5, 3, 2], POINTS_OTHER = 1;
  const POLL_MS = 10000;
  const MEDALS = ['🥇', '🥈', '🥉'];
  const ORD = ['1st', '2nd', '3rd'];
  const ordinal = n => ORD[n - 1] || n + 'th';

  /* ================= days ================= */
  const pad = n => String(n).padStart(2, '0');
  const dayOf = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const parseDay = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (key, n) => { const d = parseDay(key); d.setDate(d.getDate() + n); return dayOf(d.getTime()); };
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  H.todayKey = () => dayOf(Date.now());
  /** Monday of the week `key` is in. */
  const weekStart = key => addDays(key, -((parseDay(key).getDay() + 6) % 7));
  const monthStart = key => key.slice(0, 8) + '01';
  function daysFrom(from, to) {
    const out = [];
    for (let k = from; k <= to && out.length < 40; k = addDays(k, 1)) out.push(k);
    return out;
  }

  /* ================= today's item and spot ================= */

  /** Each item: name ("a lost stapler"), short ("the stapler") and a little pixel drawing whose feet are at (x, y). */
  const ITEMS = [
    { id: 'stapler', name: 'a lost stapler', short: 'the stapler', draw: R => {
      R(-6, -5, 12, 3, '#DC2626'); R(-5, -5, 10, 1, '#F87171'); R(-6, -2, 12, 2, '#374151'); } },
    { id: 'mug', name: 'a coffee mug', short: 'the coffee mug', draw: R => {
      R(-4, -8, 7, 8, '#F9FAFB'); R(-4, -8, 7, 1, '#6B4226'); R(-4, -5, 7, 2, '#2563EB'); R(3, -6, 2, 1, '#F9FAFB'); R(4, -6, 1, 4, '#F9FAFB'); R(3, -3, 2, 1, '#F9FAFB'); } },
    { id: 'badge', name: 'someone’s ID badge', short: 'the ID badge', draw: R => {
      R(-1, -11, 2, 4, '#2563EB'); R(-4, -7, 8, 7, '#F9FAFB'); R(-3, -6, 3, 3, '#94A3B8'); R(1, -6, 2, 1, '#64748B'); R(1, -4, 2, 1, '#64748B'); R(-4, -2, 8, 2, '#16A34A'); } },
    { id: 'duck', name: 'a rubber duck', short: 'the rubber duck', draw: R => {
      R(-4, -5, 8, 5, '#FACC15'); R(-1, -9, 5, 4, '#FACC15'); R(4, -7, 2, 2, '#F97316'); R(2, -8, 1, 1, '#1F2937'); R(-4, -5, 2, 1, '#FDE68A'); } },
    { id: 'pen', name: 'a golden pen', short: 'the golden pen', draw: R => {
      R(-6, -3, 11, 2, '#EAB308'); R(5, -3, 2, 2, '#1F2937'); R(-4, -4, 4, 1, '#CA8A04'); R(-6, -3, 11, 1, '#FDE047'); } },
    { id: 'notes', name: 'a pad of sticky notes', short: 'the sticky notes', draw: R => {
      R(-4, -8, 8, 8, '#FDE047'); R(2, -2, 2, 2, '#EAB308'); R(-3, -6, 6, 1, '#A16207'); R(-3, -4, 4, 1, '#A16207'); } },
    { id: 'usb', name: 'a USB stick', short: 'the USB stick', draw: R => {
      R(-5, -4, 8, 4, '#1D4ED8'); R(3, -3, 3, 2, '#D1D5DB'); R(-4, -3, 1, 1, '#60A5FA'); } },
    { id: 'donut', name: 'a pink donut', short: 'the donut', draw: R => {
      R(-4, -6, 8, 6, '#D97706'); R(-3, -6, 6, 3, '#F472B6'); R(-1, -4, 2, 2, '#E9E2D2'); R(-2, -6, 1, 1, '#22D3EE'); R(2, -5, 1, 1, '#FDE047'); } },
    { id: 'calc', name: 'a calculator', short: 'the calculator', draw: R => {
      R(-4, -9, 8, 9, '#374151'); R(-3, -8, 6, 2, '#A3E635');
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) R(-3 + c * 2, -5 + r * 2, 1, 1, '#E5E7EB'); } },
    { id: 'keys', name: 'a set of keys', short: 'the keys', draw: R => {
      R(-5, -6, 4, 1, '#9CA3AF'); R(-5, -3, 4, 1, '#9CA3AF'); R(-5, -6, 1, 4, '#9CA3AF'); R(-2, -6, 1, 4, '#9CA3AF');
      R(-1, -5, 6, 2, '#FCD34D'); R(2, -3, 1, 1, '#FCD34D'); R(4, -3, 1, 1, '#FCD34D'); } },
  ];

  /** A 32-bit hash that spreads nearby inputs (dates one day apart) far apart. */
  function mix(str) {
    let x = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; }
    x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b) >>> 0; x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35) >>> 0; x ^= x >>> 16;
    return x >>> 0;
  }

  /** Every place the item could be: open floor (not in a desk, printer or wall), not right at the main entrance. */
  let spots = null;
  function allSpots(map) {
    if (map === 'village') return SC.villageMap.huntSpots();
    if (spots) return spots;
    const ok = SC.office.canStand;
    spots = [];
    for (let y = L.wall + 40; y < L.h - L.wall - 2; y += 4) {
      for (let x = L.wall + 10; x < L.w - L.wall - 10; x += 4) {
        if (!ok(x, y) || !ok(x - 6, y) || !ok(x + 6, y)) continue;
        if (Math.hypot(x - L.entrance.x, y - L.entrance.y) < 30) continue;
        spots.push({ x, y });
      }
    }
    return spots;
  }

  /** Where it is, in words: the part of the floor and the nearest landmark. */
  function hintFor(x, y, map) {
    if (map === 'village') { const s = SC.villageMap.placeName(x, y); return s[0].toUpperCase() + s.slice(1); }
    const row = y < L.h / 3 ? 'top' : y < (L.h * 2) / 3 ? 'middle' : 'bottom';
    const col = x >= L.corridorX ? 'the corridor by the windows' : x < 118 ? 'the left side' : 'the right side';
    const marks = [].concat(
      L.printers.map(p => ({ name: p.label, x: p.x + p.w / 2, y: p.y + p.h / 2 })),
      L.doors.map(d => ({ name: 'the ' + d.label.toLowerCase(), x: d.side === 'left' ? 0 : (d.from + d.to) / 2, y: d.side === 'left' ? (d.from + d.to) / 2 : L.h })),
      L.singles.map(m => ({ name: 'the boss’s desk', x: m.x + m.w / 2, y: m.y + m.h / 2 })));
    let near = null, best = 55;
    for (const m of marks) { const d = Math.hypot(m.x - x, m.y - y); if (d < best) { best = d; near = m.name; } }
    return `${row === 'middle' ? 'Halfway down' : row === 'top' ? 'Near the top of' : 'Near the bottom of'} ${col}${near ? ', close to ' + near : ''}`;
  }

  /** Three items a day, each in its own spot, at least this far apart (floor units). */
  H.COUNT = 3;

  /** The hunt for `day` on `map` (the same on every PC): { day, map, items: [{ n, item, x, y, hint }] }. */
  const huntCache = new Map();
  function huntFor(day, map = H.MAP) {
    const ws = A.ws ? A.ws.id : '';
    const key = ws + ':' + map + ':' + day;
    if (huntCache.has(key)) return huntCache.get(key);
    const APART = MAPS[map].apart;
    const sp = allSpots(map);
    const items = [], usedItems = new Set();
    for (let n = 0; n < H.COUNT; n++) {
      let spot = null;
      for (let tries = 0; tries < 60 && sp.length; tries++) {
        const s = sp[mix(`${ws}:${day}:spot:${n}:${tries}`) % sp.length];
        if (items.every(o => Math.hypot(o.x - s.x, o.y - s.y) >= (tries < 40 ? APART : APART / 2))) { spot = s; break; }
      }
      if (!spot) spot = sp.length ? sp[(mix(`${ws}:${day}:spot:${n}`) + n * 97) % sp.length] : map === 'village' ? { x: 47, y: 34 + n * 2 } : { x: L.entrance.x, y: L.entrance.y - 40 - n * 40 };
      let i = mix(`${ws}:${day}:item:${n}`) % ITEMS.length;
      while (usedItems.has(i)) i = (i + 1) % ITEMS.length;
      usedItems.add(i);
      items.push({ n, item: ITEMS[i], x: spot.x, y: spot.y, hint: hintFor(spot.x, spot.y, map) });
    }
    const val = { day, map, items };
    if (huntCache.size > 60) huntCache.clear();
    huntCache.set(key, val);
    return val;
  }
  H.today = () => huntFor(H.todayKey());

  /* ================= finds (hunt/<day>/<user id>_[v]<item number>.json) ================= */

  /** day → Map('<map>:<uid>_<n>' → { userId, n, ts, day, map }) */
  const finds = new Map();
  const tried = new Set(); // file paths already read (finds never change once written)
  let timer = 0, running = false, pruned = false, pastLoaded = '';

  const meId = () => A.me && A.me.id;
  const FILE_RE = /^([a-z0-9]{4})_(v?)([0-2])\.json$/;
  const fileOf = (uid, n, map) => `${uid}_${map === 'village' ? 'v' : ''}${n}.json`;

  async function readDay(day, announce) {
    const names = (await S.list(`${DIR}/${day}`, 'file')).filter(n => FILE_RE.test(n));
    let changed = false;
    const fresh = [];
    await U.mapLimit(names, 8, async name => {
      const path = `${DIR}/${day}/${name}`;
      if (tried.has(path)) return;
      const [, uid, vs, ns] = FILE_RE.exec(name);
      const n = Number(ns), map = vs ? 'village' : 'office';
      const raw = await S.readJSON(path);
      if (!raw) return; // still being written, or broken: try again next time
      tried.add(path);
      const spot = huntFor(day, map).items[n];
      if ((raw.map || 'office') !== map) return;
      if (!spot || raw.type !== 'hunt' || raw.userId !== uid || raw.day !== day || raw.n !== n || raw.item !== spot.item.id) return;
      if (typeof raw.ts !== 'number' || dayOf(raw.ts) !== day || raw.ts > Date.now() + 5 * 60000) return; // wrong day, or a clock far ahead
      if (!(Math.hypot(raw.x - spot.x, raw.y - spot.y) <= MAPS[map].pick + MAPS[map].slack + 1)) return;
      const u = A.users.get(uid);
      const key = u && A.findKey(u, raw.kid, 'sign');
      if (!key || !(await C.verify(key, raw))) return;
      let m = finds.get(day);
      if (!m) finds.set(day, m = new Map());
      if (m.has(`${map}:${uid}_${n}`)) return;
      const rec = { userId: uid, n, ts: raw.ts, day, map };
      m.set(`${map}:${uid}_${n}`, rec);
      changed = true;
      if (announce && uid !== meId()) fresh.push(rec);
    });
    if (changed) H.events.emit('change');
    fresh.sort((a, b) => a.ts - b.ts).forEach(rec => H.events.emit('find', Object.assign({ rank: H.rankOf(rec.userId, rec.n, day, rec.map) }, rec)));
  }

  /** Who found item `n` on `day`, in order: [{ userId, n, ts, rank, points }] (people removed from the workspace left out). */
  H.findsOn = function (day, n, map = H.MAP) {
    const m = finds.get(day);
    if (!m) return [];
    return Array.from(m.values()).filter(r => r.n === n && r.map === map && A.users.has(r.userId) && !A.isRemoved(r.userId))
      .sort((a, b) => a.ts - b.ts || (a.userId < b.userId ? -1 : 1))
      .map((r, i) => Object.assign({}, r, { rank: i + 1, points: POINTS[i] || POINTS_OTHER }));
  };
  /** Every find of the day, all items. */
  H.allFindsOn = function (day) {
    const maps = new Set(Array.from((finds.get(day) || new Map()).values()).map(r => r.map));
    return [].concat(...Array.from(maps).map(map => [0, 1, 2].map(n => H.findsOn(day, n, map))).flat());
  };
  /** 1-based place of `uid` for item `n` (0 = not found). */
  H.rankOf = function (uid, n, day = H.todayKey(), map = H.MAP) {
    const f = H.findsOn(day, n, map).find(r => r.userId === uid);
    return f ? f.rank : 0;
  };
  /** Have I picked up item `n` today? */
  H.found = n => { const m = finds.get(H.todayKey()); return !!(meId() && m && m.has(`${H.MAP}:${meId()}_${n}`)); };
  /** How many of today's items `uid` has found, and the points (points also count finds on the Office floor). */
  H.scoreToday = function (uid = meId()) {
    const mine = H.allFindsOn(H.todayKey()).filter(f => f.userId === uid);
    const here = mine.filter(f => f.map === H.MAP);
    return { found: here.length, points: mine.reduce((s, f) => s + f.points, 0), best: mine.reduce((b, f) => Math.min(b, f.rank), Infinity) };
  };
  /** Today's medal for a name tag: the best place someone got on any item (top three only). */
  H.medal = uid => { const b = H.scoreToday(uid).best; return b <= 3 ? MEDALS[b - 1] : ''; };

  /** Points per person over a range of days: [{ uid, points, finds, firsts }], best first. */
  H.board = function (range) {
    const today = H.todayKey();
    const from = range === 'week' ? weekStart(today) : range === 'month' ? monthStart(today) : today;
    const by = new Map();
    for (const day of daysFrom(from, today)) {
      for (const f of H.allFindsOn(day)) {
        let e = by.get(f.userId);
        if (!e) by.set(f.userId, e = { uid: f.userId, points: 0, finds: 0, firsts: 0 });
        e.points += f.points; e.finds++; if (f.rank === 1) e.firsts++;
      }
    }
    return Array.from(by.values()).sort((a, b) => b.points - a.points || b.firsts - a.firsts || b.finds - a.finds || A.name(a.uid).localeCompare(A.name(b.uid)));
  };

  /** My place in today's ranking (ties share a place), 0 = not ranked yet. */
  H.placeToday = function (uid = meId()) {
    const rows = H.board('today');
    const i = rows.findIndex(r => r.uid === uid);
    if (i < 0) return 0;
    const me = rows[i];
    return rows.findIndex(r => r.points === me.points && r.firsts === me.firsts && r.finds === me.finds) + 1;
  };

  /** The item I'm standing on (not picked up yet), or null. */
  function itemAt(x, y, within) {
    let best = null, bd = within;
    for (const it of H.today().items) {
      if (H.found(it.n)) continue;
      const d = Math.hypot(x - it.x, y - it.y);
      if (d <= bd) { bd = d; best = it; }
    }
    return best;
  }
  H.itemAt = (x, y) => itemAt(x, y, MAPS[H.MAP].pick);

  /** Pick up the item I'm standing on. Resolves { item, rank } (item = today's entry), or null if nothing counted.
   *  Called on every walking frame while I stand on it: only the first call (while the save is under way) reports
   *  the find; the others resolve null, so there's one message, not one per frame. */
  let collecting = null;
  H.collect = function (x, y) {
    if (collecting) return Promise.resolve(null);
    collecting = (async () => {
      const it = itemAt(x, y, MAPS[H.MAP].pick + MAPS[H.MAP].slack);
      if (!A.me || !it) return null;
      const day = H.todayKey();
      if (!Y.connected) { UI.toast('Lost access to the shared folder, so the find couldn’t be saved. Try again when it’s back.', 'error'); return null; }
      const map = H.MAP;
      const path = `${DIR}/${day}/${fileOf(meId(), it.n, map)}`;
      if (await S.exists(path)) { await readDay(day); return null; }
      const raw = { v: 1, type: 'hunt', day, n: it.n, item: it.item.id, x: Math.round(x), y: Math.round(y), userId: meId(), ts: Date.now(), kid: A.me.signFp };
      if (map !== 'office') raw.map = map;
      raw.sig = await C.sign(A.me.priv.sign, raw);
      await S.writeJSON(path, raw);
      tried.add(path);
      let m = finds.get(day);
      if (!m) finds.set(day, m = new Map());
      m.set(`${map}:${meId()}_${it.n}`, { userId: meId(), n: it.n, ts: raw.ts, day, map });
      await readDay(day).catch(() => {}); // anyone who beat me to it by a moment
      H.events.emit('change');
      return { item: it, rank: H.rankOf(meId(), it.n, day, map) };
    })().catch(e => { console.warn('Treasure hunt: could not save the find', e); UI.toast('The find couldn’t be saved. Try walking over it again.', 'error'); return null; })
      .finally(() => { collecting = null; });
    return collecting;
  };
  H.points = rank => POINTS[rank - 1] || POINTS_OTHER;
  H.ordinal = ordinal;
  H.MEDALS = MEDALS;

  /** Start reading finds (while the village is open): every past day of this week and month once, today every 10 s. */
  H.start = function () {
    if (running) return;
    running = true;
    const today = H.todayKey();
    const load = async () => {
      if (pastLoaded !== today) {
        const from = weekStart(today) < monthStart(today) ? weekStart(today) : monthStart(today);
        for (const day of daysFrom(from, addDays(today, -1))) await readDay(day).catch(() => {});
        pastLoaded = today;
      }
      await readDay(today).catch(() => {});
      prune();
    };
    load().finally(() => { if (running) schedule(); });
  };
  H.stop = function () { running = false; clearTimeout(timer); };
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (!running) return;
      if (document.visibilityState === 'visible') {
        const today = H.todayKey();
        if (pastLoaded && pastLoaded !== today) { await readDay(addDays(today, -1)).catch(() => {}); pastLoaded = today; H.events.emit('change'); }
        await readDay(today, true).catch(() => {});
      }
      if (running) schedule();
    }, POLL_MS);
  }
  /** Delete day folders older than 62 days (once a session; any PC may do it). */
  async function prune() {
    if (pruned) return;
    pruned = true;
    try {
      const cut = addDays(H.todayKey(), -KEEP_DAYS);
      for (const d of await S.list(DIR, 'directory')) if (DAY_RE.test(d) && d < cut) await S.remove(`${DIR}/${d}`, true).catch(() => {});
    } catch { /* not important */ }
  }

  /* ================= drawing (called by js/office.js) ================= */

  /** How close I am to the nearest item I haven't picked up: 'cold' | 'warm' | 'hot' | 'here', or null when I have all three. */
  H.heat = function (x, y) {
    let d = Infinity;
    for (const it of H.today().items) if (!H.found(it.n)) d = Math.min(d, Math.hypot(x - it.x, y - it.y));
    if (d === Infinity) return null;
    const mp = MAPS[H.MAP];
    return d <= mp.reveal ? 'here' : d <= mp.hot ? 'hot' : d <= mp.warm ? 'warm' : 'cold';
  };
  H.heatText = {
    cold: '❄️ Cold: no item near here',
    warm: '🌤️ Warm: an item is getting closer',
    hot: '🔥 Hot: an item is very close',
    here: '✨ There it is! Walk over it to pick it up',
  };

  /** Draw the items I'm walking close enough to see (and haven't picked up). */
  H.drawItem = function (ctx, k, me) {
    if (!me) return;
    for (const it of H.today().items) {
      if (H.found(it.n) || Math.hypot(me.x - it.x, me.y - it.y) > H.REVEAL) continue;
      const R = (dx, dy, w, hh, col) => { ctx.fillStyle = col; ctx.fillRect((it.x + dx) * k, (it.y + dy) * k, w * k, hh * k); };
      R(-7, 0, 14, 2, 'rgba(0,0,0,.18)'); // shadow
      it.item.draw(R);
      R(-8, -13, 1, 3, '#FFFFFF'); R(-9, -12, 3, 1, '#FFFFFF'); // a little sparkle
    }
  };

  /* ================= the leaderboard pop-up ================= */

  H.dialog = function () {
    let tab = 'today';
    const box = h('div', { class: 'hunt-body' });
    const tabs = h('div', { class: 'of-zoom', role: 'group', 'aria-label': 'Show' });
    function render() {
      UI.set(tabs, [['today', 'Today'], ['week', 'This week'], ['month', 'This month']].map(([id, label]) =>
        h('button', { type: 'button', 'aria-pressed': String(tab === id), onclick: () => { tab = id; render(); } }, label)));
      UI.set(box, tab === 'today' ? todayView() : boardView(tab));
    }
    const when = ts => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const pts = p => `${p} ${p === 1 ? 'point' : 'points'}`;
    /** "Stapler", "Coffee mug": the item's short name without "the". */
    const label = item => { const s = item.short.replace(/^the /, ''); return s[0].toUpperCase() + s.slice(1); };
    function todayView() {
      const t = H.today();
      const me = H.scoreToday();
      const place = H.placeToday();
      const stat = (value, lbl) => h('div', { class: 'hunt-stat' }, h('b', null, value), h('span', null, lbl));
      return [
        h('div', { class: 'hunt-stats', role: 'group', 'aria-label': 'Your day' },
          stat(String(me.points), me.points === 1 ? 'point today' : 'points today'),
          stat(place ? (place <= 3 ? MEDALS[place - 1] + ' ' : '') + ordinal(place) : '–', 'place today'),
          stat(`${me.found} of ${H.COUNT}`, 'items found')),
        me.found ? null : h('p', { class: 'hunt-tip' }, 'Walk around Sankyo Village with the arrow keys. The box at the top left of the village says Cold, Warm or Hot, and an item appears when you’re close. Walk over it to pick it up.'),
        h('section', { class: 'hunt-sec', 'aria-labelledby': 'hunt-items-h' },
          h('h3', { id: 'hunt-items-h' }, 'Today’s items'),
          h('ul', { class: 'hunt-items' }, t.items.map(it => {
            const list = H.findsOn(t.day, it.n);
            const mine = H.rankOf(meId(), it.n, t.day);
            const others = list.length - (mine ? 1 : 0);
            const pic = h('canvas', { class: 'pix hunt-pic', width: 48, height: 48, 'aria-hidden': 'true' });
            paintItem(pic, it.item);
            const first = list[0];
            return h('li', { class: 'hunt-item' + (mine ? ' got' : '') }, pic,
              h('b', { class: 'hunt-name' }, label(it.item)),
              mine ? h('span', { class: 'hunt-state' }, `✓ Found · ${MEDALS[mine - 1] ? MEDALS[mine - 1] + ' ' : ''}${ordinal(mine)} · +${H.points(mine)}`)
                : h('span', { class: 'hunt-hint' }, it.hint),
              h('span', { class: 'hunt-who' }, mine ? (others ? `You and ${others} ${others === 1 ? 'other' : 'others'}` : 'Only you so far')
                : first ? `${A.name(first.userId)} found it first at ${when(first.ts)}${list.length > 1 ? ` · ${list.length} found it` : ''}` : 'Nobody has found it yet'));
          }))),
        h('section', { class: 'hunt-sec', 'aria-labelledby': 'hunt-rank-h' },
          h('h3', { id: 'hunt-rank-h' }, 'Today’s ranking'),
          rankTable(H.board('today'), 'Nobody has found anything yet today. Be the first!', true)),
      ];
    }
    const boardView = range => h('section', { class: 'hunt-sec', 'aria-labelledby': 'hunt-board-h' },
      h('h3', { id: 'hunt-board-h' }, range === 'week' ? 'This week’s ranking' : 'This month’s ranking'),
      rankTable(H.board(range), range === 'week' ? 'No finds yet this week.' : 'No finds yet this month.'));
    /** People ranked by points (then first finds, then items found); ties share a place. day = "2 of 3" items. */
    function rankTable(rows, empty, day) {
      if (!rows.length) return h('p', { class: 'sub' }, empty);
      let place = 0, last = null;
      return h('table', { class: 'table hunt-rank' },
        h('thead', null, h('tr', null, h('th', null, 'Place'), h('th', null, 'Who'), h('th', null, 'Points'), h('th', null, 'Items'), h('th', { title: 'Items they found before anyone else' }, 'Firsts'))),
        h('tbody', null, rows.map((r, i) => {
          if (!last || last.points !== r.points || last.firsts !== r.firsts || last.finds !== r.finds) place = i + 1;
          last = r;
          return h('tr', { class: r.uid === meId() ? 'me' : null },
            h('td', null, (place <= 3 ? MEDALS[place - 1] + ' ' : '') + ordinal(place)),
            h('td', null, who(r.uid)), h('td', null, String(r.points)),
            h('td', null, day ? `${r.finds} of ${H.COUNT}` : String(r.finds)), h('td', null, String(r.firsts)));
        })));
    }
    const who = uid => h('span', { class: 'row', style: { gap: '6px' } }, UI.avatar(A.users.get(uid), 22), A.name(uid) + (uid === meId() ? ' (you)' : ''));
    const off = H.events.on('change', () => render());
    render();
    UI.modal({ title: 'Treasure hunt', cls: 'mid hunt-dlg', body: [tabs, box,
      h('p', { class: 'hunt-rules' }, `Each item is its own race: 1st +5, 2nd +3, 3rd +2, everyone after +1. ${H.COUNT} new items every day at midnight; weeks start on Monday.`)],
    onClose: () => off() });
  };

  /** The item, big, for the pop-up. */
  function paintItem(c, item) {
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const k = 3, cx = 8, cy = 14;
    item.draw((dx, dy, w, hh, col) => { ctx.fillStyle = col; ctx.fillRect((cx + dx) * k, (cy + dy) * k, w * k, hh * k); });
  }

  SC.hunt = H;
})(window);
