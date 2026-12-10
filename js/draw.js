/* Sankyo Chat — Draw & Guess (1.20): one person draws a secret word, everyone else in the workspace guesses.
 *  - Anyone can start a round when nobody is drawing. Rounds last 90 seconds; a letter is revealed at 45 s and 70 s.
 *    Two people starting at the same moment: the earlier round wins and the other is cancelled (with a note).
 *  - The drawer's PC is the referee. The word never leaves it until the round ends: guesses are small signed files
 *    (draw/<round>/g/<ts>_<user>_<rand>.json) that the drawer's app reads, checks and answers in round.json.
 *  - Files, all written by the drawer only except the guesses:
 *      draw/<round>/round.json   status, the hint (letters as _), solvers and points, the guess feed (signed)
 *      draw/<round>/ink.json     the drawing: strokes on a 480 × 320 board (signed), rewritten at most 2.5× a second
 *  - Every PC learns about a round from the drawer's presence heartbeat (js/sync.js: Y.drawingOf), so nothing is
 *    listed until a round is on. While the Draw & Guess window is open, it reads round.json and ink.json every 0.6 s.
 *  - Points: guessers 10, 8, 6, 5 in order, then 4 each; the drawer 2 for every correct guess (at most 10).
 *    Ranking for today, this week (from Monday) and this month. Rounds older than 62 days are deleted. */
(function (root) {
  'use strict';
  const SC = root.SC;
  const U = SC.util, A = SC.account, Y = SC.sync, UI = SC.ui, S = SC.store, C = SC.crypto;
  const h = UI.h, icon = UI.icon;
  /** @namespace SC.draw */
  const D = {};
  D.events = U.emitter(); // 'change'

  const DIR = 'draw';
  D.ROUND_MS = 90000;
  const HINTS_AT = [45000, 70000];
  const TICK_MS = 700, INK_MS = 400, BEAT_MS = 3000, STALE_MS = 15000, VIEW_MS = 600;
  const BW = 480, BH = 320; // the board, in drawing units
  const MAX_POINTS = 20000, MAX_FEED = 60, GUESS_GAP = 1200, MAX_GUESS = 40;
  const KEEP_DAYS = 62;
  const SOLVE_POINTS = [10, 8, 6, 5], SOLVE_OTHER = 4, DRAW_PER = 2, DRAW_MAX = 10;
  const RID_RE = /^(\d{13})_([a-z0-9]{4})_[a-z0-9]{4}$/;
  const GUESS_RE = /^(\d{13})_([a-z0-9]{4})_[a-z0-9]{4}\.json$/;
  const COLORS = [['#111827', 'Black'], ['#6B7280', 'Grey'], ['#DC2626', 'Red'], ['#F97316', 'Orange'], ['#FACC15', 'Yellow'],
    ['#16A34A', 'Green'], ['#2563EB', 'Blue'], ['#9333EA', 'Purple'], ['#92400E', 'Brown'], ['#F9A8D4', 'Pink']];
  const SIZES = [[3, 'Thin'], [7, 'Medium'], [14, 'Thick']];
  const ERASER = '#FFFFFF';
  const MEDALS = ['🥇', '🥈', '🥉'];
  const ordinal = n => ['1st', '2nd', '3rd'][n - 1] || n + 'th';

  /** Words to draw: things in and around the office, food, animals, everyday objects. */
  const WORDS = ['stapler', 'printer', 'coffee', 'laptop', 'keyboard', 'computer mouse', 'calendar', 'umbrella', 'pizza', 'sandwich',
    'banana', 'apple', 'donut', 'birthday cake', 'ice cream', 'noodles', 'sushi', 'burger', 'fries', 'hot dog', 'cat', 'dog', 'fish',
    'bird', 'elephant', 'giraffe', 'snake', 'rabbit', 'turtle', 'spider', 'butterfly', 'sun', 'moon', 'rain', 'cloud', 'rainbow', 'tree',
    'flower', 'cactus', 'mountain', 'beach', 'island', 'volcano', 'house', 'bridge', 'castle', 'car', 'bicycle', 'bus', 'train',
    'airplane', 'rocket', 'boat', 'traffic light', 'clock', 'phone', 'camera', 'headphones', 'glasses', 'hat', 'shoe', 'sock', 'shirt',
    'necktie', 'backpack', 'key', 'lock', 'door', 'window', 'chair', 'desk', 'lamp', 'bed', 'toothbrush', 'scissors', 'pencil',
    'paper clip', 'envelope', 'book', 'magnifying glass', 'light bulb', 'battery', 'robot', 'ghost', 'crown', 'sword', 'guitar', 'drum',
    'piano', 'football', 'basketball', 'trophy', 'gift', 'balloon', 'candle', 'fire', 'snowman', 'star', 'heart', 'tooth', 'eye', 'hand',
    'ladder', 'hammer', 'anchor', 'kite', 'tent', 'map', 'elevator', 'stairs', 'coffee mug', 'water bottle', 'sticky note', 'trash can',
    'calculator', 'electric fan', 'plant', 'whiteboard', 'meeting', 'lunch break', 'deadline', 'overtime', 'password', 'email', 'wifi',
    'spreadsheet', 'photocopier', 'name badge', 'office chair', 'vending machine', 'payday', 'coffee break', 'boss', 'video call'];

  const meId = () => A.me && A.me.id;

  /* ================= words and guesses ================= */

  const norm = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const squash = s => norm(s).replace(/ /g, '');
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  /** 'ok' | 'close' | 'no'. Spaces, capitals, accents and a plural "s" don't matter. */
  function judge(text, word) {
    const a = squash(text), b = squash(word);
    if (!a) return 'no';
    if (a === b || a === b + 's' || a + 's' === b) return 'ok';
    const d = lev(a, b);
    return (b.length >= 4 && d <= 1) || (b.length >= 8 && d <= 2) ? 'close' : 'no';
  }
  D.judge = judge;
  /** The hint everyone sees: letters as _, spaces kept, revealed letters shown. */
  function maskOf(word, shown) {
    return Array.from(word).map((ch, i) => (/[a-z0-9]/i.test(ch) ? (shown.has(i) ? ch : '_') : ch)).join('');
  }
  /** A custom word: 2–30 letters, numbers, spaces or hyphens. */
  D.cleanWord = w => { const s = String(w || '').replace(/\s+/g, ' ').trim().toLowerCase(); return /^[a-z0-9][a-z0-9 -]{1,29}$/.test(s) && /[a-z]/.test(s) ? s : ''; };
  let lastWords = [];
  /** Three words to choose from (not the last few offered). */
  D.choices = function () {
    const pool = WORDS.filter(w => !lastWords.includes(w));
    const out = [];
    while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    lastWords = lastWords.concat(out).slice(-12);
    return out;
  };

  /* ================= reading rounds ================= */

  async function signedBy(raw, uid) {
    if (!raw || typeof raw.sig !== 'string') return false;
    const u = A.users.get(uid) || await A.loadUser(uid).catch(() => null);
    const key = u && A.findKey(u, raw.kid, 'sign');
    return !!key && C.verify(key, raw);
  }
  const isLive = d => !!d && d.status === 'drawing' && Date.now() - d.beat < STALE_MS && Date.now() < d.until + 3000;
  const isFinal = d => d.status !== 'drawing' || Date.now() - d.beat > 10 * 60000;

  /** rid → { data, mtime, final } (finished rounds never change, so they're read once) */
  const rounds = new Map();
  async function readRound(rid) {
    const c = rounds.get(rid);
    if (c && c.final) return c.data;
    const r = await S.readJSONIfChanged(`${DIR}/${rid}/round.json`, c && c.mtime);
    if (r.missing) return null;
    if (r.unchanged) return c.data;
    const d = r.data, m = RID_RE.exec(rid);
    const ok = !!d && !!m && d.type === 'draw' && d.rid === rid && d.userId === m[2] && typeof d.start === 'number' && typeof d.until === 'number'
      && typeof d.beat === 'number' && Array.isArray(d.solvers) && Array.isArray(d.feed) && await signedBy(d, d.userId);
    const data = ok ? d : null;
    rounds.set(rid, { data, mtime: r.lastModified, final: !!data && isFinal(data) });
    return data;
  }

  /* ================= the round I'm drawing ================= */

  let mine = null;
  D.mine = () => mine;

  function roundData() {
    const m = mine;
    const out = { v: 1, type: 'draw', rid: m.rid, userId: m.userId, start: m.start, until: m.until, status: m.status, beat: Date.now(),
      mask: maskOf(m.word, m.shown), solvers: m.solvers, feed: m.feed.slice(-MAX_FEED), drawerPoints: Math.min(DRAW_MAX, DRAW_PER * m.solvers.length),
      kid: m.kid };
    if (m.status !== 'drawing') { out.word = m.word; out.endedAt = m.endedAt; out.reason = m.reason; }
    return out;
  }
  async function writeRound() {
    const m = mine;
    const raw = roundData();
    raw.sig = await C.sign(A.me.priv.sign, raw);
    await S.writeJSON(`${DIR}/${m.rid}/round.json`, raw);
    m.lastRound = Date.now(); m.roundDirty = false;
    return raw;
  }
  async function writeInk() {
    const m = mine;
    m.inkDirty = false; m.lastInk = Date.now();
    const raw = { v: 1, type: 'ink', rid: m.rid, userId: m.userId, ver: ++m.inkVer, strokes: m.strokes, kid: m.kid };
    raw.sig = await C.sign(A.me.priv.sign, raw);
    await S.writeJSON(`${DIR}/${m.rid}/ink.json`, raw);
  }

  /** Rounds started in the last few minutes that are still on (read straight from the folder, not the heartbeat). */
  async function liveRecent() {
    const since = Date.now() - 3 * 60000;
    const out = [];
    for (const n of await S.list(DIR, 'directory')) {
      const m = RID_RE.exec(n);
      if (!m || Number(m[1]) < since || (mine && n === mine.rid)) continue;
      const d = await readRound(n).catch(() => null);
      if (isLive(d)) out.push(d);
    }
    return out.sort((a, b) => (a.rid < b.rid ? -1 : 1));
  }

  /** Start drawing `word`. Throws (with a message) if someone else is drawing. */
  D.start = async function (word) {
    if (!A.me) throw new Error('Sign in first.');
    if (mine && mine.status === 'drawing') throw new Error('You’re already drawing.');
    if (!Y.connected) throw new Error('Lost access to the shared folder. Try again when it’s back.');
    const w = D.cleanWord(word);
    if (!w) throw new Error('Use 2 to 30 letters, numbers or spaces.');
    const other = (await liveRecent())[0] || (D.cur && D.cur.data.userId !== meId() && isLive(D.cur.data) ? D.cur.data : null);
    if (other) throw new Error(`${A.name(other.userId)} is drawing right now. Guess their word, then draw the next one.`);
    const start = Date.now();
    const letters = Array.from(w).map((ch, i) => (/[a-z0-9]/.test(ch) ? i : -1)).filter(i => i >= 0);
    for (let i = letters.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [letters[i], letters[j]] = [letters[j], letters[i]]; }
    mine = { rid: `${start}_${meId()}_${U.rand(4)}`, userId: meId(), kid: A.me.signFp, word: w, start, until: start + D.ROUND_MS, status: 'drawing',
      strokes: [], points: 0, solvers: [], feed: [], seen: new Set(), shown: new Set(), order: letters,
      inkVer: 0, inkDirty: false, roundDirty: false, lastInk: 0, lastRound: 0, lastConflict: start, busy: false, timer: 0 };
    try {
      await writeInk();
      await writeRound();
    } catch (e) { mine = null; throw e; }
    Y.setDrawing({ rid: mine.rid, until: mine.until });
    mine.timer = setInterval(tick, TICK_MS);
    setTimeout(() => checkConflict().catch(() => {}), 1500);
    D.cur = { rid: mine.rid, data: roundData() };
    D.events.emit('change');
  };

  /** Someone else started a round a moment before me: theirs wins, mine is cancelled. */
  async function checkConflict() {
    if (!mine || mine.status !== 'drawing') return;
    mine.lastConflict = Date.now();
    const earlier = (await liveRecent()).find(d => d.rid < mine.rid);
    if (!earlier || !mine || mine.status !== 'drawing') return;
    await D.end('conflict');
    UI.toast(`${A.name(earlier.userId)} started drawing a moment before you, so your round was cancelled. Guess theirs!`, 'error');
  }

  async function tick() {
    const m = mine;
    if (!m || m.status !== 'drawing' || m.busy) return;
    m.busy = true;
    try {
      const now = Date.now();
      if (now >= m.until) { await D.end('time'); return; }
      // hints: a letter at 45 s and another at 70 s (fewer for very short words)
      const want = Math.min(HINTS_AT.filter(t => now - m.start >= t).length, m.order.length >= 4 ? 2 : m.order.length >= 3 ? 1 : 0);
      while (m.shown.size < want) { m.shown.add(m.order[m.shown.size]); m.roundDirty = true; }
      await readGuesses(m);
      // everyone online has guessed it: end early
      const others = A.activeUsers().filter(u => u.id !== m.userId && Y.presenceOf(u.id).state === 'online');
      if (others.length && others.every(u => m.solvers.some(s => s.userId === u.id))) { await D.end('all'); return; }
      if (m.inkDirty && now - m.lastInk >= INK_MS) await writeInk();
      if (m.roundDirty || now - m.lastRound >= BEAT_MS) { await writeRound(); D.cur = { rid: m.rid, data: roundData() }; D.events.emit('change'); }
      if (now - m.lastConflict > 5000) await checkConflict();
    } catch (e) { console.warn('Draw & Guess: tick failed', e); } finally { m.busy = false; }
  }

  async function readGuesses(m) {
    const names = (await S.list(`${DIR}/${m.rid}/g`, 'file')).filter(n => GUESS_RE.test(n) && !m.seen.has(n)).sort();
    for (const n of names) {
      const [, , uid] = GUESS_RE.exec(n);
      const raw = await S.readJSON(`${DIR}/${m.rid}/g/${n}`);
      if (!raw) continue; // still being written
      m.seen.add(n);
      if (raw.type !== 'guess' || raw.rid !== m.rid || raw.userId !== uid || uid === m.userId || typeof raw.text !== 'string') continue;
      if (!(raw.ts >= m.start - 5000 && raw.ts <= m.until + 5000) || m.solvers.some(s => s.userId === uid)) continue;
      if (!(await signedBy(raw, uid))) continue;
      const text = raw.text.slice(0, MAX_GUESS);
      const verdict = judge(text, m.word);
      const id = n.slice(0, -5);
      if (verdict === 'ok') {
        const points = SOLVE_POINTS[m.solvers.length] || SOLVE_OTHER;
        m.solvers.push({ userId: uid, ts: raw.ts, points });
        m.feed.push({ id, userId: uid, ts: raw.ts, text: null, ok: true, points });
      } else m.feed.push({ id, userId: uid, ts: raw.ts, text, ok: false, close: verdict === 'close' });
      m.roundDirty = true;
    }
  }

  /** End my round: 'time' | 'all' | 'stop' (I clicked End) | 'conflict' (cancelled). */
  D.end = async function (reason = 'stop') {
    const m = mine;
    if (!m || m.status !== 'drawing') return;
    clearInterval(m.timer);
    m.status = reason === 'conflict' ? 'cancelled' : 'done';
    m.reason = reason; m.endedAt = Date.now();
    try {
      await readGuesses(m).catch(() => {}); // guesses that came in at the last moment
      if (m.inkDirty) await writeInk();
      const final = await writeRound();
      rounds.set(m.rid, { data: final, mtime: 0, final: true });
      if (reason !== 'conflict') { D.last = { data: final, at: Date.now() }; noteRound(final); }
    } catch (e) { console.warn('Draw & Guess: could not save the end of the round', e); }
    Y.setDrawing(null);
    mine = null;
    D.cur = null;
    if (reason !== 'conflict') UI.toast(m.solvers.length ? `Round over: ${m.solvers.length} ${m.solvers.length === 1 ? 'person' : 'people'} guessed “${m.word}”. +${Math.min(DRAW_MAX, DRAW_PER * m.solvers.length)} points for you.` : `Round over. Nobody guessed “${m.word}”.`, 'ok');
    refreshActive();
    D.events.emit('change');
  };

  /* drawing on my board (called by the window) */
  D.beginStroke = function (x, y, color, width) {
    if (!mine || mine.status !== 'drawing') return null;
    if (mine.strokes.reduce((n, s) => n + s.p.length / 2, 0) > MAX_POINTS) { UI.toast('The board is full. Undo or clear some of it first.', 'error'); return null; }
    const s = { c: color, w: width, p: [Math.round(x), Math.round(y)] };
    mine.strokes.push(s); mine.inkDirty = true;
    return s;
  };
  D.extendStroke = function (s, x, y) {
    if (!mine || !s) return false;
    const lx = s.p[s.p.length - 2], ly = s.p[s.p.length - 1];
    x = Math.round(Math.max(0, Math.min(BW, x))); y = Math.round(Math.max(0, Math.min(BH, y)));
    if (Math.abs(x - lx) + Math.abs(y - ly) < 2) return false;
    s.p.push(x, y); mine.inkDirty = true;
    return true;
  };
  D.undo = () => { if (mine && mine.strokes.length) { mine.strokes.pop(); mine.inkDirty = true; } };
  D.clear = () => { if (mine && mine.strokes.length) { mine.strokes = []; mine.inkDirty = true; } };

  /* ================= the round on now (as a guesser) ================= */

  /** { rid, data } of the round on now (mine or someone else's), or null. */
  D.cur = null;
  /** The last round that ended while I watched: { data, at }. */
  D.last = null;
  const view = { rid: '', ink: null, inkMtime: 0, pending: [], lastGuess: 0 };
  D.ink = () => (mine ? { ver: mine.inkVer, strokes: mine.strokes } : view.rid && D.cur && view.rid === D.cur.rid ? view.ink : null);
  D.pending = () => (D.cur && view.rid === D.cur.rid ? view.pending : []);

  let refreshing = null;
  /** Work out the round on now from the heartbeats (and the round files). */
  function refreshActive() {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      if (!A.me) return;
      if (mine && mine.status === 'drawing') { D.cur = { rid: mine.rid, data: roundData() }; return; }
      const cands = new Set();
      for (const u of A.activeUsers()) {
        if (u.id === meId()) continue;
        const d = Y.drawingOf(u.id);
        if (d && Date.now() < d.until + 5000) cands.add(d.rid);
      }
      if (D.cur) cands.add(D.cur.rid);
      let best = null;
      for (const rid of Array.from(cands).sort()) {
        const d = await readRound(rid).catch(() => null);
        if (isLive(d)) { best = { rid, data: d }; break; }
      }
      const prev = D.cur;
      if (prev && (!best || best.rid !== prev.rid)) {
        const d = await readRound(prev.rid).catch(() => null);
        if (d && d.status === 'done') { D.last = { data: d, at: Date.now() }; noteRound(d); }
      }
      const changed = (prev && prev.rid) !== (best && best.rid) || (best && prev && best.data !== prev.data);
      D.cur = best;
      if (changed) D.events.emit('change');
    })().catch(e => console.warn('Draw & Guess: refresh failed', e)).finally(() => { refreshing = null; });
    return refreshing;
  }
  D.refresh = refreshActive;
  Y.events.on('presence', () => { refreshActive(); });

  /** While the window is open: read the round and the drawing often. Returns a stop function. */
  let watchers = 0, watchTimer = 0, lastRefresh = 0;
  D.watch = function () {
    watchers++;
    if (watchers === 1) watchLoop();
    return () => { watchers = Math.max(0, watchers - 1); if (!watchers) clearTimeout(watchTimer); };
  };
  async function watchLoop() {
    clearTimeout(watchTimer);
    if (!watchers) return;
    try {
      const cur = D.cur;
      if (cur && !mine) {
        if (view.rid !== cur.rid) Object.assign(view, { rid: cur.rid, ink: null, inkMtime: 0, pending: [] });
        let changed = false;
        const d = await readRound(cur.rid);
        if (d && D.cur && D.cur.rid === cur.rid && d !== D.cur.data) { D.cur = { rid: cur.rid, data: d }; changed = true; }
        const r = await S.readJSONIfChanged(`${DIR}/${cur.rid}/ink.json`, view.inkMtime);
        if (!r.unchanged && !r.missing && r.data && r.data.rid === cur.rid && r.data.userId === cur.data.userId && Array.isArray(r.data.strokes)
          && (!view.ink || r.data.ver > view.ink.ver) && await signedBy(r.data, cur.data.userId)) {
          view.ink = { ver: r.data.ver, strokes: r.data.strokes }; view.inkMtime = r.lastModified; changed = true;
        }
        if (d) { const fed = new Set(d.feed.map(f => f.id)); const before = view.pending.length; view.pending = view.pending.filter(p => !fed.has(p.id)); if (before !== view.pending.length) changed = true; }
        if (!isLive(d)) await refreshActive();
        else if (changed) D.events.emit('change');
      } else if (!cur && Date.now() - lastRefresh > 2000) { lastRefresh = Date.now(); await refreshActive(); }
    } catch { /* the share is busy: try again */ }
    if (watchers) watchTimer = setTimeout(watchLoop, VIEW_MS);
  }

  /** Send a guess for the round on now. */
  D.guess = async function (text) {
    const cur = D.cur;
    const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_GUESS);
    if (!t || !cur || !A.me || cur.data.userId === meId() || !isLive(cur.data)) return false;
    if (D.solved()) return false;
    if (Date.now() - view.lastGuess < GUESS_GAP) { UI.toast('One guess a second, please.'); return false; }
    view.lastGuess = Date.now();
    const ts = Date.now();
    const id = `${ts}_${meId()}_${U.rand(4)}`;
    const raw = { v: 1, type: 'guess', rid: cur.rid, userId: meId(), ts, text: t, kid: A.me.signFp };
    raw.sig = await C.sign(A.me.priv.sign, raw);
    if (view.rid !== cur.rid) Object.assign(view, { rid: cur.rid, ink: null, inkMtime: 0, pending: [] });
    view.pending.push({ id, text: t, ts });
    D.events.emit('change');
    try { await S.writeJSON(`${DIR}/${cur.rid}/g/${id}.json`, raw); } catch (e) {
      view.pending = view.pending.filter(p => p.id !== id);
      D.events.emit('change');
      UI.toast('Your guess couldn’t be sent. Check the connection and try again.', 'error');
      return false;
    }
    return true;
  };
  /** My entry in the round's solvers (I guessed it), or null. */
  D.solved = () => (D.cur && D.cur.data.solvers.find(s => s.userId === meId())) || null;

  /* ================= ranking ================= */

  const pad = n => String(n).padStart(2, '0');
  const dayOf = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  function rangeStart(range) {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    if (range === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    if (range === 'month') d.setDate(1);
    return d.getTime();
  }
  /** Finished rounds I've already read (so the ranking can update without reading the folder again). */
  const done = new Map();
  function noteRound(d) { if (d && d.status === 'done') done.set(d.rid, d); }
  let pruned = false, scanned = 0;
  /** Read every round of this month (once; later only new ones). */
  async function scan() {
    const from = Math.min(rangeStart('month'), rangeStart('week'));
    const names = await S.list(DIR, 'directory');
    await U.mapLimit(names.filter(n => { const m = RID_RE.exec(n); return m && Number(m[1]) >= from && !done.has(n); }), 8, async n => {
      const d = await readRound(n).catch(() => null);
      if (d && isFinal(d) && d.status !== 'cancelled') done.set(n, d);
    });
    scanned = Date.now();
    if (!pruned) {
      pruned = true;
      const cut = Date.now() - KEEP_DAYS * U.DAY_MS;
      for (const n of names) { const m = RID_RE.exec(n); if (m && Number(m[1]) < cut) await S.remove(`${DIR}/${n}`, true).catch(() => {}); }
    }
  }
  /** Points per person: [{ uid, points, guessed, drew }], best first. */
  D.board = async function (range) {
    if (Date.now() - scanned > 5000) await scan().catch(() => {});
    const from = rangeStart(range);
    const by = new Map();
    const row = uid => { let e = by.get(uid); if (!e) by.set(uid, e = { uid, points: 0, guessed: 0, drew: 0 }); return e; };
    for (const d of done.values()) {
      if (d.start < from || d.status === 'cancelled') continue;
      for (const s of d.solvers) if (A.users.has(s.userId) && !A.isRemoved(s.userId)) { const e = row(s.userId); e.points += s.points || 0; e.guessed++; }
      if (A.users.has(d.userId) && !A.isRemoved(d.userId)) { const e = row(d.userId); e.points += d.drawerPoints || 0; e.drew++; }
    }
    return Array.from(by.values()).sort((a, b) => b.points - a.points || b.guessed - a.guessed || A.name(a.uid).localeCompare(A.name(b.uid)));
  };

  /* ================= the window ================= */

  function paint(canvas, strokes) {
    const ctx = canvas.getContext('2d');
    const k = canvas.width / BW;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const s of strokes || []) drawStroke(ctx, k, s, 0);
  }
  /** Draw a stroke from point `from` (index into its points) on. */
  function drawStroke(ctx, k, s, from) {
    if (!s || !Array.isArray(s.p) || s.p.length < 2) return;
    ctx.strokeStyle = ctx.fillStyle = typeof s.c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(s.c) ? s.c : '#111827';
    const w = Math.max(1, Math.min(40, Number(s.w) || 3)) * k;
    if (s.p.length === 2) { ctx.beginPath(); ctx.arc(s.p[0] * k, s.p[1] * k, w / 2, 0, Math.PI * 2); ctx.fill(); return; }
    ctx.lineWidth = w;
    ctx.beginPath();
    const i0 = Math.max(0, from - 2);
    ctx.moveTo(s.p[i0] * k, s.p[i0 + 1] * k);
    for (let i = i0 + 2; i < s.p.length; i += 2) ctx.lineTo(s.p[i] * k, s.p[i + 1] * k);
    ctx.stroke();
  }
  const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${pad(s % 60)}`; };
  const who = uid => h('span', { class: 'row', style: { gap: '6px' } }, UI.avatar(A.users.get(uid), 22), A.name(uid) + (uid === meId() ? ' (you)' : ''));

  let win = null;
  D.isOpen = () => !!win;
  /** Open the Draw & Guess window (from Workspace Chat, or the "is drawing" banner). */
  D.open = function () {
    if (win) return;
    const st = { tab: 'play', choosing: null, mode: '', color: COLORS[0][0], size: 7, eraser: false, range: 'today', refs: {}, inkVer: -1, feedLen: -1 };
    const tabs = h('div', { class: 'of-zoom', role: 'group', 'aria-label': 'Show' });
    const box = h('div', { class: 'dg-body' });
    const live = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });

    const modeKey = () => (st.tab === 'rank' ? 'rank:' + st.range : mine ? 'draw:' + mine.rid : D.cur ? 'guess:' + D.cur.rid : st.choosing ? 'choose' : 'idle');
    function render() {
      st.mode = modeKey(); st.refs = {}; st.inkVer = -1; st.feedLen = -1;
      UI.set(tabs, [['play', 'Play'], ['rank', 'Ranking']].map(([id, label]) =>
        h('button', { type: 'button', 'aria-pressed': String(st.tab === id), onclick: () => { st.tab = id; render(); } }, label)));
      const m = st.mode.split(':')[0];
      UI.set(box, m === 'rank' ? rankView() : m === 'draw' ? playView(true) : m === 'guess' ? playView(false) : m === 'choose' ? chooseView() : idleView());
      update();
    }
    function update() {
      if (!win) return;
      if (modeKey() !== st.mode) { render(); return; }
      const r = st.refs;
      if (r.canvas && !mine) { // the drawer's own board is painted as they draw
        const ink = D.ink();
        if (ink && ink.ver !== st.inkVer) { st.inkVer = ink.ver; paint(r.canvas, ink.strokes); }
      }
      if (r.feed) renderFeed();
      if (r.mask && D.cur) r.mask.textContent = D.cur.data.mask.split('').join(' ');
      if (r.form) renderForm();
      tickClock();
    }
    function tickClock() {
      const r = st.refs;
      if (!r.clock || !D.cur) return;
      const left = D.cur.data.until - Date.now();
      r.clock.textContent = clock(left);
      r.clock.classList.toggle('low', left < 15000);
    }

    /* ---- no round on ---- */
    function idleView() {
      const last = D.last && Date.now() - D.last.at < 10 * 60000 ? D.last.data : null;
      const start = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { st.choosing = D.choices(); render(); } }, icon('edit'), 'Start drawing');
      return h('div', { class: 'dg-idle' },
        last ? lastCard(last) : null,
        h('div', { class: 'dg-empty' },
          h('h3', null, last ? 'Draw the next one?' : 'Nobody is drawing right now'),
          h('p', null, `Draw a secret word in ${D.ROUND_MS / 1000} seconds while everyone in the workspace guesses. The faster they guess, the more points: 10, 8, 6, 5, then 4. You get 2 for every correct guess.`),
          start));
    }
    function lastCard(d) {
      const solvers = d.solvers.slice().sort((a, b) => b.points - a.points);
      return h('section', { class: 'dg-last', 'aria-label': 'Last round' },
        h('p', { class: 'dg-last-k' }, `${A.name(d.userId)}’s drawing`),
        h('p', { class: 'dg-last-word' }, 'The word was ', h('b', null, d.word)),
        h('p', { class: 'sub' }, solvers.length ? solvers.map(s => `${A.name(s.userId)} +${s.points}`).join(' · ') + ` · ${A.name(d.userId)} +${d.drawerPoints || 0} for drawing` : 'Nobody guessed it.'));
    }

    /* ---- choosing a word ---- */
    function chooseView() {
      const input = h('input', { class: 'input', type: 'text', maxlength: '30', placeholder: 'Or type your own word', 'aria-label': 'Your own word' });
      const go = async (word, btn) => {
        const w = D.cleanWord(word);
        if (!w) { UI.toast('Use 2 to 30 letters, numbers or spaces.', 'error'); input.focus(); return; }
        await UI.busy(btn, 'Starting…', async () => {
          try { await D.start(w); st.choosing = null; render(); } catch (e) { UI.toast(e.message, 'error'); st.choosing = null; render(); }
        });
      };
      const own = h('button', { class: 'btn', type: 'submit' }, 'Draw this');
      return h('div', { class: 'dg-choose' },
        h('h3', null, 'Pick a word to draw'),
        h('p', { class: 'sub' }, 'Only you see it. No letters or numbers in the drawing!'),
        h('div', { class: 'dg-words' }, st.choosing.map(w => { const b = h('button', { class: 'dg-word', type: 'button', onclick: () => go(w, b) }, w); return b; })),
        h('form', { class: 'dg-own', onsubmit: e => { e.preventDefault(); go(input.value, own); } }, input, own),
        h('div', { class: 'dg-choose-foot' },
          h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { st.choosing = D.choices(); render(); } }, icon('refresh'), 'Other words'),
          h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { st.choosing = null; render(); } }, 'Cancel')));
    }

    /* ---- drawing or guessing ---- */
    function playView(drawing) {
      const d = D.cur.data;
      const r = st.refs;
      r.canvas = h('canvas', { class: 'dg-canvas' + (drawing ? ' can-draw' : ''), width: BW * 2, height: BH * 2, role: 'img',
        'aria-label': drawing ? 'Your drawing board. Draw with the mouse or a pen.' : `${A.name(d.userId)}’s drawing` });
      r.clock = h('span', { class: 'dg-clock', role: 'timer', 'aria-label': 'Time left' });
      r.mask = h('span', { class: 'dg-mask', 'aria-label': `The word has ${d.mask.replace(/[^_a-z0-9]/gi, '').length} letters` });
      r.feed = h('ol', { class: 'dg-feed', 'aria-label': 'Guesses' });
      const top = drawing
        ? h('div', { class: 'dg-top' },
          h('div', { class: 'dg-who' }, h('span', { class: 'sub' }, 'You’re drawing'), h('b', { class: 'dg-secret' }, mine.word)),
          h('div', { class: 'dg-who' }, h('span', { class: 'sub' }, 'They see'), r.mask), r.clock)
        : h('div', { class: 'dg-top' },
          h('div', { class: 'dg-who' }, h('span', { class: 'sub' }, `${A.name(d.userId)} is drawing`), r.mask), r.clock);
      if (drawing) setupDrawing(r.canvas);
      const side = h('div', { class: 'dg-side' }, h('h3', null, 'Guesses'), r.feed);
      if (!drawing) { r.form = h('div', { class: 'dg-form' }); side.appendChild(r.form); }
      else side.appendChild(h('p', { class: 'sub dg-note' }, 'Closing this window doesn’t stop your round. Click End round to finish early.'));
      return h('div', { class: 'dg-play' },
        h('div', { class: 'dg-main' }, top, h('div', { class: 'dg-board' }, r.canvas), drawing ? tools() : null),
        side);
    }
    function tools() {
      const sw = h('div', { class: 'dg-swatches', role: 'radiogroup', 'aria-label': 'Colour' }, COLORS.map(([c, name]) =>
        h('button', { type: 'button', role: 'radio', class: 'dg-sw', 'aria-checked': String(!st.eraser && st.color === c), 'aria-label': name, title: name, style: { background: c },
          onclick: () => { st.color = c; st.eraser = false; refreshTools(); } })));
      const sizes = h('div', { class: 'of-zoom', role: 'radiogroup', 'aria-label': 'Brush size' }, SIZES.map(([s, name]) =>
        h('button', { type: 'button', role: 'radio', 'aria-checked': String(st.size === s), 'aria-pressed': String(st.size === s), title: name, 'aria-label': name,
          onclick: () => { st.size = s; refreshTools(); } }, h('span', { class: 'dg-dot', style: { width: Math.max(4, s) + 'px', height: Math.max(4, s) + 'px' } }))));
      const eraser = h('button', { class: 'btn btn-sm', type: 'button', 'aria-pressed': String(st.eraser), onclick: () => { st.eraser = !st.eraser; refreshTools(); } }, 'Eraser');
      const end = h('button', { class: 'btn btn-sm btn-danger', type: 'button' }, 'End round');
      end.addEventListener('click', () => UI.busy(end, 'Ending…', () => D.end('stop')));
      st.refs.tools = h('div', { class: 'dg-tools' }, sw, sizes, eraser,
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { D.undo(); repaintMine(); } }, 'Undo'),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { D.clear(); repaintMine(); } }, 'Clear'),
        h('span', { class: 'grow' }), end);
      return st.refs.tools;
    }
    function refreshTools() {
      const t = st.refs.tools;
      if (!t) return;
      t.querySelectorAll('.dg-sw').forEach(b => b.setAttribute('aria-checked', String(!st.eraser && b.title === (COLORS.find(c => c[0] === st.color) || [])[1])));
      t.querySelectorAll('[role="radiogroup"][aria-label="Brush size"] button').forEach((b, i) => { b.setAttribute('aria-checked', String(SIZES[i][0] === st.size)); b.setAttribute('aria-pressed', String(SIZES[i][0] === st.size)); });
      const er = Array.from(t.querySelectorAll('button')).find(b => b.textContent === 'Eraser');
      if (er) er.setAttribute('aria-pressed', String(st.eraser));
    }
    function repaintMine() { if (mine && st.refs.canvas) { paint(st.refs.canvas, mine.strokes); st.inkVer = -1; } }
    function setupDrawing(canvas) {
      paint(canvas, mine.strokes);
      let stroke = null, drawn = 0;
      const pos = e => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) * BW / b.width, (e.clientY - b.top) * BH / b.height]; };
      const ctx = canvas.getContext('2d');
      canvas.addEventListener('pointerdown', e => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        const [x, y] = pos(e);
        stroke = D.beginStroke(x, y, st.eraser ? ERASER : st.color, st.eraser ? Math.max(14, st.size * 2) : st.size);
        if (!stroke) return;
        st.drawing = true; drawn = 0;
        canvas.setPointerCapture(e.pointerId);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        drawStroke(ctx, canvas.width / BW, stroke, 0);
      });
      canvas.addEventListener('pointermove', e => {
        if (!stroke) return;
        const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
        for (const ev of evs) { const [x, y] = pos(ev); D.extendStroke(stroke, x, y); }
        drawStroke(ctx, canvas.width / BW, stroke, Math.max(0, drawn - 2));
        drawn = stroke.p.length;
      });
      const up = () => { stroke = null; st.drawing = false; };
      canvas.addEventListener('pointerup', up);
      canvas.addEventListener('pointercancel', up);
    }
    function renderFeed() {
      const f = st.refs.feed;
      const d = D.cur ? D.cur.data : null;
      if (!d) return;
      const pend = D.pending();
      const key = d.feed.length + ':' + pend.length + ':' + d.solvers.length;
      if (key === st.feedLen) return;
      const grew = st.feedLen !== -1;
      st.feedLen = key;
      const items = d.feed.map(g => g.ok
        ? h('li', { class: 'ok' }, h('b', null, g.userId === meId() ? 'You' : A.name(g.userId)), ` guessed it! +${g.points}`)
        : h('li', null, h('b', null, g.userId === meId() ? 'You' : A.name(g.userId)), ': ', g.text,
          g.close && (g.userId === meId() || mine) ? h('span', { class: 'dg-close' }, ' · so close!') : null));
      for (const p of pend) items.push(h('li', { class: 'pending' }, h('b', null, 'You'), ': ', p.text, h('span', { class: 'sub' }, ' · checking…')));
      if (!items.length) items.push(h('li', { class: 'sub dg-none' }, mine ? 'Guesses show up here. Correct ones stay hidden.' : 'No guesses yet. Be the first!'));
      UI.set(f, items);
      f.scrollTop = f.scrollHeight;
      if (grew && d.feed.length) {
        const g = d.feed[d.feed.length - 1];
        if (g.ok) live.textContent = `${g.userId === meId() ? 'You' : A.name(g.userId)} guessed it, plus ${g.points} points.`;
      }
    }
    function renderForm() {
      const r = st.refs, f = r.form;
      const solved = D.solved();
      const state = solved ? 'solved:' + solved.points : 'open';
      if (f.dataset.state === state) return;
      f.dataset.state = state;
      if (solved) { UI.set(f, h('p', { class: 'dg-solved' }, `✓ You got it! +${solved.points} points`)); return; }
      const input = h('input', { class: 'input', type: 'text', maxlength: String(MAX_GUESS), placeholder: 'Type your guess', 'aria-label': 'Your guess', autocomplete: 'off', autofocus: true });
      const send = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Guess');
      UI.set(f, h('form', { onsubmit: async e => { e.preventDefault(); const t = input.value; if (!t.trim()) return; input.value = ''; await D.guess(t); input.focus(); } }, input, send));
      setTimeout(() => input.focus(), 0);
    }

    /* ---- ranking ---- */
    function rankView() {
      const box2 = h('div', null, h('p', { class: 'sub' }, 'Loading…'));
      const ranges = h('div', { class: 'of-zoom', role: 'group', 'aria-label': 'Period' }, [['today', 'Today'], ['week', 'This week'], ['month', 'This month']].map(([id, label]) =>
        h('button', { type: 'button', 'aria-pressed': String(st.range === id), onclick: () => { st.range = id; render(); } }, label)));
      const want = st.mode;
      D.board(st.range).then(rows => {
        if (!win || st.mode !== want) return;
        if (!rows.length) { UI.set(box2, h('p', { class: 'sub' }, st.range === 'today' ? 'Nobody has played today yet.' : st.range === 'week' ? 'Nobody has played this week yet.' : 'Nobody has played this month yet.')); return; }
        let place = 0, last = null;
        UI.set(box2, h('table', { class: 'table hunt-rank' },
          h('thead', null, h('tr', null, h('th', null, 'Place'), h('th', null, 'Who'), h('th', null, 'Points'), h('th', { title: 'Words they guessed' }, 'Guessed'), h('th', { title: 'Rounds they drew' }, 'Drew'))),
          h('tbody', null, rows.map((r, i) => {
            if (!last || last.points !== r.points || last.guessed !== r.guessed) place = i + 1;
            last = r;
            return h('tr', { class: r.uid === meId() ? 'me' : null },
              h('td', null, (place <= 3 ? MEDALS[place - 1] + ' ' : '') + ordinal(place)), h('td', null, who(r.uid)),
              h('td', null, String(r.points)), h('td', null, String(r.guessed)), h('td', null, String(r.drew)));
          }))));
      });
      return h('section', { class: 'hunt-sec' }, ranges, box2);
    }

    const off = D.events.on('change', () => update());
    const stopWatch = D.watch();
    const iv = setInterval(tickClock, 250);
    const m = UI.modal({ title: 'Draw & Guess', cls: 'dg-dlg', body: [tabs, box, live],
      onClose: () => { off(); stopWatch(); clearInterval(iv); win = null; D.events.emit('change'); } });
    win = { m };
    refreshActive();
    render();
  };

  SC.draw = D;
})(window);
