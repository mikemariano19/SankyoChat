/* Sankyo Chat — Sankyo Village (1.21): the village that replaced the Office floor in Workspace Chat.
 *  - The game itself is assets/village.html (js/village-game.js + js/village-map.js), shown in an iframe so its
 *    full-screen layout and keys stay inside it. This file does everything that touches the shared drive and
 *    talks to the page with postMessage (the list of messages is at the end of js/village-game.js).
 *  - Each person's village (lot, avatar, house, room, garden, coins, missions, collection book, the guestbook notes
 *    and hearts they gave, their pet) is ONE file, village/<user id>.json, signed by them and written a moment after a change.
 *    Nobody writes anyone else's file: a house's guestbook is put together from the notes in every visitor's file.
 *  - Where I stand and my emote ride on the presence heartbeat (presence `vil` = {rev, pos}); `rev` is when my
 *    village file last changed, so other apps re-read it within a few seconds without listing the folder.
 *  - Lots: every lot nobody has chosen has a neighbour (drawn by the game, saved nowhere). The first time someone
 *    opens the village they choose a lot on the map: any lot without a member; its neighbour moves out. The lot is
 *    kept. If two people choose the same lot, the earlier claim (plotSince) wins and the other is asked to choose
 *    again. People removed from the workspace lose their lot.
 *  - The super admin can close the village or open it only at set times (workspace.json `village`). Admins (and
 *    roles with "Hide channel messages") can remove a guestbook note: a signed admin action of type 'vnote'.
 *  - #village carries the chat: new messages show as bubbles over the sender's head. */
(function (root) {
  'use strict';
  const SC = root.SC;
  const U = SC.util, A = SC.account, Y = SC.sync, UI = SC.ui, S = SC.store, C = SC.crypto, MAP = SC.villageMap;
  const h = UI.h;
  /** @namespace SC.village */
  const V = {};
  V.events = U.emitter(); // 'change': who is in the village, or the opening hours, changed

  const DIR = 'village';
  const FILE_RE = /^([a-z0-9]{4})\.json$/;
  const SAVE_MS = 1500;           // write my file this long after the last change
  const LIST_MS = 60000;          // look for new village files this often while the village is open
  const HOURS_MS = 30000;         // check the opening hours this often
  const MAX_BYTES = 200000;
  const BUBBLE_MS = 8000;

  /** uid → { d, ts, plot, plotSince, mtime } (verified village files) */
  const files = new Map();
  const bad = new Map(); // uid → mtime of a file that failed the checks (try again when it changes)
  let listing = null;
  let v = null; // the mounted view

  const meId = () => A.me && A.me.id;

  /* ================= opening hours (workspace.json `village`) ================= */

  /** { mode: 'all' | 'hours' | 'off', hours: [{ from: 'HH:MM', to: 'HH:MM' }] } */
  V.settings = function () {
    const s = (A.ws && A.ws.village) || {};
    const mode = ['all', 'hours', 'off'].includes(s.mode) ? s.mode : 'all';
    const hours = (Array.isArray(s.hours) ? s.hours : []).filter(r => r && V.timeOk(r.from) && V.timeOk(r.to) && r.from < r.to).slice(0, 4);
    return { mode, hours };
  };
  V.timeOk = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  const fmt = t => { const [hh, mm] = t.split(':').map(Number); return new Date(2000, 0, 1, hh, mm).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
  /** "12:00 PM–1:00 PM and 5:30 PM–7:00 PM" */
  V.hoursText = hours => hours.map(r => `${fmt(r.from)}–${fmt(r.to)}`).join(' and ');
  /** Is the village open right now (by this PC's clock)? */
  V.isOpen = function () {
    const s = V.settings();
    if (s.mode === 'off') return false;
    if (s.mode === 'all') return true;
    const d = new Date(), t = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    return s.hours.some(r => t >= r.from && t < r.to);
  };
  /** Words for the header: '' when open all day. */
  V.hoursNote = function () {
    const s = V.settings();
    if (s.mode === 'off') return 'Closed by the admin';
    if (s.mode === 'hours') return s.hours.length ? 'Open ' + V.hoursText(s.hours) : 'Closed';
    return '';
  };

  /* ================= village files ================= */

  async function verify(uid, raw) {
    if (!raw || raw.type !== 'village' || raw.userId !== uid || typeof raw.ts !== 'number' || !raw.d || typeof raw.d !== 'object') return false;
    if (!(raw.plot === null || (Number.isInteger(raw.plot) && raw.plot >= 0 && raw.plot < MAP.PLOTS.length))) return false;
    if (typeof raw.plotSince !== 'number') return false;
    const u = A.users.get(uid) || await A.loadUser(uid);
    const key = u && A.findKey(u, raw.kid, 'sign');
    return !!key && C.verify(key, raw);
  }

  /** Read someone's village file if it changed. @returns {Promise<boolean>} changed */
  async function readOne(uid) {
    const prev = files.get(uid);
    const r = await S.readJSONIfChanged(`${DIR}/${uid}.json`, prev ? prev.mtime : bad.get(uid));
    if (r.unchanged || r.missing) return false;
    if (!(await verify(uid, r.data))) { bad.set(uid, r.lastModified); return false; }
    if (prev && prev.ts >= r.data.ts) { prev.mtime = r.lastModified; return false; } // never go back to an older copy
    files.set(uid, { d: r.data.d, ts: r.data.ts, plot: r.data.plot, plotSince: r.data.plotSince, mtime: r.lastModified });
    bad.delete(uid);
    return true;
  }

  /** List the folder and read every file that is new or changed. */
  function readAll() {
    if (listing) return listing;
    listing = (async () => {
      const names = (await S.list(DIR, 'file')).filter(n => FILE_RE.test(n));
      let changed = false;
      await U.mapLimit(names, 8, async n => { if (await readOne(n.slice(0, 4)).catch(() => false)) changed = true; });
      return changed;
    })().finally(() => { listing = null; });
    return listing;
  }

  /** Files whose `rev` in the presence file is newer than the copy we have. */
  async function readChanged() {
    const want = [];
    for (const u of A.activeUsers()) {
      if (u.id === meId()) continue;
      const vil = Y.villageOf(u.id);
      const f = files.get(u.id);
      if (vil && vil.rev && (!f || vil.rev > f.ts)) want.push(u.id);
    }
    let changed = false;
    await U.mapLimit(want, 8, async uid => { if (await readOne(uid).catch(() => false)) changed = true; });
    return changed;
  }

  /* ================= lots ================= */

  /** Who holds each lot: the earliest claim wins. @returns {Map<number, string>} lot → uid */
  function lotOwners() {
    const claims = [];
    for (const [uid, f] of files) {
      if (f.plot === null || !A.users.has(uid) || A.isRemoved(uid)) continue;
      claims.push({ uid, plot: f.plot, since: f.plotSince });
    }
    claims.sort((a, b) => a.since - b.since || (a.uid < b.uid ? -1 : 1));
    const owners = new Map(), placed = new Set();
    for (const c of claims) if (!owners.has(c.plot) && !placed.has(c.uid)) { owners.set(c.plot, c.uid); placed.add(c.uid); }
    return owners;
  }

  /** 'ok' = I hold my lot; 'choose' = I have none (or lost it) and there's one without a member; 'full' = 50 members. */
  function lotStatus() {
    const mine = files.get(meId());
    const owners = lotOwners();
    if (mine && mine.plot !== null && owners.get(mine.plot) === meId()) return 'ok';
    return MAP.PLOTS.some(p => !owners.has(p.i)) ? 'choose' : 'full';
  }

  /** I chose `plot` on the map: take it unless a member holds it (checked against the share first). */
  async function claimLot(plot) {
    await readAll().catch(() => false);
    if (!v || !v.ready) return;
    const owners = lotOwners();
    if (owners.has(plot) && owners.get(plot) !== meId()) { post('claimFail', { plot }); sendMembers(); return; }
    const mine = files.get(meId()) || { d: null, ts: 0, mtime: 0 };
    files.set(meId(), Object.assign({}, mine, { plot, plotSince: Date.now() }));
    queueSave(pending || mine.d || {}, true);
    v.choosing = false;
    post('plot', { plot });
    sendMembers();
  }
  /** Everyone's name in the workspace: a neighbour with the same name takes another one. */
  const userNames = () => A.activeUsers().map(u => String(u.name || ''));
  function sendMembers() {
    const list = memberList(), names = userNames(), key = JSON.stringify([list, names]);
    if (key !== v.lastList) { v.lastList = key; post('members', { list, names }); } // presence arrives every 5 s: only when something changed
  }

  /* ================= saving my file ================= */

  let pending = null, saveTimer = 0, saving = null;
  function queueSave(d, soon) {
    pending = d;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => flush().catch(() => {}), soon ? 200 : SAVE_MS);
  }
  /** Write my village file now if something is waiting. */
  async function flush() {
    clearTimeout(saveTimer);
    if (saving) { await saving.catch(() => {}); }
    if (!pending || !A.me) return;
    const d = JSON.parse(JSON.stringify(pending));
    pending = null;
    const mine = files.get(meId()) || { plot: null, plotSince: 0 };
    const raw = { v: 1, type: 'village', userId: meId(), ts: Math.max(Date.now(), (mine.ts || 0) + 1), plot: mine.plot, plotSince: mine.plotSince || 0, d, kid: A.me.signFp };
    if (JSON.stringify(raw).length > MAX_BYTES) { UI.toast('Your village is too big to save. Remove some furniture or notes.', 'error'); return; }
    saving = (async () => {
      raw.sig = await C.sign(A.me.priv.sign, raw);
      await S.writeJSON(`${DIR}/${meId()}.json`, raw);
      files.set(meId(), { d, ts: raw.ts, plot: raw.plot, plotSince: raw.plotSince, mtime: 0 });
      Y.setVillageRev(raw.ts);
    })();
    try { await saving; } catch (e) {
      console.warn('Village: could not save', e);
      if (!pending) pending = d; // try again
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => flush().catch(() => {}), 10000);
    } finally { saving = null; }
  }
  V.flush = flush;

  /* ================= who is in the village ================= */

  /** Is this person in the village right now (online, with the village open)? */
  V.isHere = function (uid) {
    if (uid === meId()) return !!v;
    const vil = Y.villageOf(uid);
    return !!(vil && vil.pos) && Y.presenceOf(uid).state !== 'offline';
  };
  V.hereCount = () => A.activeUsers().filter(u => V.isHere(u.id)).length;

  function memberList() {
    const owners = lotOwners();
    const placed = new Map(Array.from(owners, ([plot, uid]) => [uid, plot]));
    const out = [];
    for (const [uid, f] of files) {
      if (uid === meId() || !A.users.has(uid) || A.isRemoved(uid)) continue;
      const d = f.d || {};
      const vil = Y.villageOf(uid);
      // people without a lot (yet) aren't drawn, but the notes and hearts they gave still count
      out.push({ id: uid, name: A.name(uid), plot: placed.has(uid) ? placed.get(uid) : null, online: V.isHere(uid), pos: vil && vil.pos,
        avatar: d.avatar, house: d.house, room: d.room, garden: d.garden, notes: d.notes, hearts: d.hearts, hide: d.hide, pet: d.pet });
    }
    return out;
  }

  /* ================= the treasure hunt (js/hunt.js) ================= */

  function huntState() {
    const H = SC.hunt;
    if (!H) return null;
    const info = H.mapInfo('village');
    const sc = H.scoreToday();
    const items = H.today().items.map(it => {
      const px = [];
      it.item.draw((dx, dy, w, hh, col) => px.push([dx, dy, w, hh, col]));
      return { n: it.n, x: it.x, y: it.y, found: H.found(it.n), px };
    });
    const t = H.heatText;
    return { items, reveal: info.reveal, pick: info.pick, hot: info.hot, warm: info.warm, done: sc.found === H.COUNT,
      text: { cold: t.cold, warm: t.warm, hot: t.hot, here: t.here, done: `🎉 Treasure hunt: all ${H.COUNT} found · ${sc.points} points` } };
  }
  function onHuntPick(x, y) {
    const H = SC.hunt;
    if (!H.itemAt(x, y)) return;
    H.collect(x, y).then(res => {
      if (!res || !v) return;
      const pts = H.points(res.rank), left = H.COUNT - H.scoreToday().found;
      UI.toast(`You found ${res.item.item.name}! ${H.ordinal(res.rank)}: +${pts} ${pts === 1 ? 'point' : 'points'}. ${left ? `${left} more to find today.` : 'That’s all three for today!'}`, 'ok');
      post('say', { id: meId(), text: `Found ${res.item.item.short}! ${H.MEDALS[res.rank - 1] || '🎉'}` });
      post('hunt', { hunt: huntState() });
    });
  }
  function onHuntFind(f) {
    const it = SC.hunt.today().items[f.n];
    if (it && f.day === SC.hunt.todayKey()) post('say', { id: f.userId, text: `Found ${it.item.short}! ${SC.hunt.MEDALS[f.rank - 1] || '🎉'}` });
  }

  /* ================= the view ================= */

  function post(t, o) {
    if (v && v.frame && v.frame.contentWindow) v.frame.contentWindow.postMessage(Object.assign({ sv: 1, t }, o || {}), '*');
  }
  const gone = () => ({ keys: Array.from(A.eff.vnotes || []), mod: A.can('msg.hide') });

  /** Put the village in `box`. cb: { focusComposer(), openDM(userId), profile(userId) } */
  V.mount = function (box, cb = {}) {
    if (v && v.box === box) return;
    V.unmount();
    v = { box, cb, frame: null, ready: false, open: null, timers: [], offs: [], seen: new Set(), since: Date.now(), shownText: new Map() };
    v.onMsg = e => onFrameMessage(e);
    root.addEventListener('message', v.onMsg);
    v.offs.push(A.events.on('workspace', () => { if (!v) return; refreshOpen(); if (v.ready) post('gone', gone()); }));
    v.timers.push(setInterval(refreshOpen, HOURS_MS));
    v.timers.push(setInterval(() => { if (v && v.ready && document.visibilityState === 'visible') readAll().then(ch => { if (ch) V.update(); }).catch(() => {}); }, LIST_MS));
    refreshOpen();
  };

  /** Open or closed changed: show the game or the closed notice. */
  function refreshOpen() {
    if (!v) return;
    const open = V.isOpen();
    if (open === v.open) return;
    v.open = open;
    V.events.emit('change');
    if (open) showGame(); else showClosed();
  }

  function showClosed() {
    leaveGame();
    const s = V.settings();
    UI.set(v.box, h('div', { class: 'vl-note', role: 'status' },
      h('h2', null, 'Sankyo Village is closed'),
      h('p', null, s.mode === 'off' ? 'The admin has closed the village for now. Chat still works on the right.'
        : s.hours.length ? `The village is open ${V.hoursText(s.hours)}. Chat still works on the right.` : 'The admin hasn’t set any opening times yet.')));
  }

  function showGame() {
    const frame = h('iframe', { class: 'vl-frame', title: 'Sankyo Village', src: new URL('assets/village.html', location.href).href });
    const wait = h('div', { class: 'vl-note vl-wait', role: 'status' }, h('p', null, 'Opening the village…'));
    v.frame = frame; v.ready = false; v.wait = wait;
    UI.set(v.box, frame, wait);
    SC.hunt.start();
    v.huntOffs = [SC.hunt.events.on('change', () => { if (v && v.ready) post('hunt', { hunt: huntState() }); }), SC.hunt.events.on('find', onHuntFind)];
  }

  /** Stop the game (closed, or leaving Workspace Chat): save, and tell the others I've left. */
  function leaveGame() {
    if (!v || !v.frame) return;
    flush().catch(() => {});
    Y.setVillagePos(null, true);
    (v.huntOffs || []).forEach(off => off());
    v.huntOffs = null;
    SC.hunt.stop();
    v.frame = null; v.ready = false;
  }

  async function start() {
    try {
      await readAll();
      await readOne(meId()).catch(() => false); // my own file as it is on the share now (another PC may have changed it)
    } catch (e) { console.warn('Village: could not read the village folder', e); }
    if (!v || !v.frame) return;
    const status = lotStatus();
    if (status === 'full') {
      leaveGame();
      UI.set(v.box, h('div', { class: 'vl-note', role: 'status' }, h('h2', null, 'The village is full'),
        h('p', null, 'All 50 house lots belong to members. Ask the admin to remove people who have left the workspace.')));
      return;
    }
    const mine = files.get(meId());
    v.choosing = status === 'choose';
    post('init', { me: { id: meId(), name: A.me.name }, plot: status === 'ok' ? mine.plot : null, data: mine && mine.d && Object.keys(mine.d).length ? mine.d : null,
      members: memberList(), names: userNames(), hunt: huntState(), ...(g => ({ gone: g.keys, mod: g.mod }))(gone()) });
    v.ready = true;
    if (v.wait) { v.wait.remove(); v.wait = null; }
  }

  /** A real, active person other than me (the game also knows neighbours, which are not people). */
  const isUser = id => typeof id === 'string' && id !== meId() && A.users.has(id) && !A.isRemoved(id);
  function onFrameMessage(e) {
    if (!v || !v.frame || e.source !== v.frame.contentWindow) return;
    const m = e.data;
    if (!m || m.sv !== 1 || typeof m.t !== 'string') return;
    switch (m.t) {
      case 'ready': start(); break;
      case 'save': if (v.ready && m.data && typeof m.data === 'object') queueSave(m.data); break;
      case 'pos': if (v.ready) Y.setVillagePos(m.pos, !!m.now); break;
      case 'claim': if (v.ready && Number.isInteger(m.plot) && m.plot >= 0 && m.plot < MAP.PLOTS.length) claimLot(m.plot); break;
      case 'huntPick': if (v.ready && Number.isInteger(m.x) && Number.isInteger(m.y)) onHuntPick(m.x, m.y); break;
      case 'hunt': SC.hunt.dialog(); break;
      case 'composer': if (v.cb.focusComposer) v.cb.focusComposer(); break;
      case 'dm': if (v.ready && isUser(m.id) && v.cb.openDM) v.cb.openDM(m.id); break;
      case 'profile': if (v.ready && isUser(m.id) && v.cb.profile) v.cb.profile(m.id); break;
      case 'removeNote':
        if (typeof m.key === 'string' && m.key.length < 80) A.removeVillageNote(m.key).catch(err => { UI.toast(err.message, 'error'); post('gone', gone()); });
        break;
    }
  }

  /** Presence or people changed: re-read changed village files, then refresh the people in the game. */
  let updating = false, updateAgain = false;
  V.update = async function () {
    if (!v || !v.ready) return;
    if (updating) { updateAgain = true; return; }
    updating = true;
    try {
      await readChanged().catch(() => false);
      if (v && v.ready) {
        if (lotStatus() !== 'ok' && !v.choosing) { v.choosing = true; post('choose'); } // someone claimed my lot first
        sendMembers();
      }
    } finally {
      updating = false;
      if (updateAgain) { updateAgain = false; V.update(); }
    }
  };

  /** New #village messages: a bubble over each sender's head (from chat.js, like the Office did). */
  V.onMessages = function (ch) {
    if (!v || !ch) return;
    const now = Date.now();
    const list = Y.sorted(ch).concat(ch.outbox || []);
    for (const m of list.slice(-20)) {
      if (!m || m.deleted || m.hidden || m.verified === false || v.seen.has(m.id)) continue;
      v.seen.add(m.id);
      if (m.ts < v.since - 1000 || now - m.ts > BUBBLE_MS) continue;
      const text = shortText(m);
      // my message shows once: its local copy first, then the saved copy with the same text
      const prev = v.shownText.get(m.userId);
      if (prev && prev.text === text && Math.abs(prev.ts - m.ts) < 15000) continue;
      v.shownText.set(m.userId, { text, ts: m.ts });
      if (v.ready) post('say', { id: m.userId, text });
    }
  };
  /** The text without formatting marks (the game cuts it to 40 characters). */
  function shortText(m) {
    let t = String(m.text || '').replace(/```[\s\S]*?```/g, ' code ').replace(/[*_~`>]+/g, '').replace(/\s+/g, ' ').trim();
    if (!t && m.attachments && m.attachments.length) return '📎 ' + m.attachments[0].name;
    if (m.attachments && m.attachments.length) t += ' 📎';
    return t;
  }

  V.unmount = function () {
    if (!v) return;
    leaveGame();
    root.removeEventListener('message', v.onMsg);
    v.timers.forEach(t => clearInterval(t));
    v.offs.forEach(off => off());
    UI.set(v.box);
    v = null;
  };
  V.mounted = () => !!v;
  V.isOpenNow = () => !!(v && v.open);

  /** Forget everything (sign-out). */
  V.reset = function () { V.unmount(); files.clear(); bad.clear(); pending = null; clearTimeout(saveTimer); };

  SC.village = V;
})(window);
