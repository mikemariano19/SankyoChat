/* Sankyo Chat — Sankyo Village (1.21): the village that replaced the Office floor in Workspace Chat.
 *  - The game itself is assets/village.html (js/village-game.js + js/village-map.js), shown in an iframe so its
 *    full-screen layout and keys stay inside it. This file does everything that touches the shared drive and
 *    talks to the page with postMessage (the list of messages is at the end of js/village-game.js).
 *  - Each person's village (lot, avatar, house, room, garden, coins, missions, collection book, the guestbook notes
 *    and hearts they gave, their pet, their farm) is ONE file, village/<user id>.json, signed by them and written a moment after a change.
 *    Nobody writes anyone else's file: a house's guestbook is put together from the notes in every visitor's file.
 *  - Where I stand and my emote ride on the presence heartbeat (presence `vil` = {rev, pos}); `rev` is when my
 *    village file last changed, so other apps re-read it within a few seconds without listing the folder.
 *  - Lots: every lot nobody has chosen has a neighbour (drawn by the game, saved nowhere). The first time someone
 *    opens the village they choose a lot on the map: any lot without a member; its neighbour moves out. The lot is
 *    kept. If two people choose the same lot, the earlier claim (plotSince) wins and the other is asked to choose
 *    again. People removed from the workspace lose their lot.
 *  - The super admin can close the village or open it only at set times (workspace.json `village`). Admins (and
 *    roles with "Hide channel messages") can remove a guestbook note: a signed admin action of type 'vnote'.
 *  - #village carries the chat: new messages show as bubbles over the sender's head.
 *  - The game also gets each person's chat presence (away, status text) and today's calendar events.
 *  - The super admin balances the game (goal, missions, prices, sale, loyalty steps, timing) in Admin → Village: workspace.json `villageRules`.
 *  - Every workday (Mon–Fri) I am signed in is kept in my village file (`att`); 30/60/90 of them unlock exclusive pets and roofs. */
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

  /* ================= master control: the village rules (workspace.json `villageRules`) =================
   * Only the super admin can change them (Admin → Village). They balance the game for everyone: the weekly goal,
   * the daily missions, prices and timing. Left out or out of range, a value falls back to its default here, and
   * the game checks them again (js/village-game.js applyRules). */

  /** [key, label, default, min, max, unit, hint] */
  const NUMS = [
    ['goalMin', 'Count at least this many people', 5, 1, 200, 'people', 'Sized for this many even when fewer play; more people make it bigger.'],
    ['goalFish', 'Fish per person', 10, 1, 500, 'fish', ''],
    ['goalFlower', 'Flowers per person', 4, 1, 500, 'flowers', ''],
    ['goalSweep', 'Leaf piles and weeds per person', 25, 1, 2000, 'piles', ''],
    ['goalPay', 'Reward for everyone who helped', 100, 0, 100000, 'coins', ''],
    ['bonus', 'Bonus for all of the day’s missions', 50, 0, 100000, 'coins', ''],
    ['dailyExtra', 'Daily limit for small jobs', 40, 0, 100000, 'coins', 'Sweeping, fishing and flowers pay a little each time.'],
    ['startCoins', 'Starting coins', 0, 0, 1000000, 'coins', 'For people who open the village for the first time.'],
    ['houseScale', 'House parts', 100, 10, 1000, '%', 'Of the normal price (1,000 to 1,800 coins each).'],
    ['furnScale', 'Furniture', 100, 10, 1000, '%', 'Of the normal price (about 800 coins; starter items 100 to 150).'],
    ['deco', 'A floor or wallpaper', 800, 0, 1000000, 'coins', ''],
    ['big', 'The big room', 3000, 0, 1000000, 'coins', ''],
    ['pet', 'Adopting a pet', 1200, 0, 1000000, 'coins', ''],
    ['move', 'Moving house', 800, 0, 1000000, 'coins', 'The first lot is always free.'],
    ['sellBack', 'Money back when selling', 50, 0, 100, '%', 'Of the price paid.'],
    ['growMin', 'Each flower growth stage', 20, 1, 1440, 'min', 'A flower needs 3 stages, watered each time.'],
    ['litterMin', 'New leaves and weeds every', 10, 1, 240, 'min', ''],
    ['farmDay', 'Most a person can earn from farm sales a day', 100, 0, 100000, 'coins', 'Goods left over stay fresh until the next day. 0: the stall buys nothing.'],
    ['farmGoal', 'Crops needed for the bridge', 100, 1, 100000, 'crops', 'Everyone gives together. Once it’s built, it stays.'],
    ['loy1', 'Fox and crystal roof', 30, 1, 2000, 'workdays', ''],
    ['loy2', 'Panda and golden roof', 60, 1, 2000, 'workdays', ''],
    ['loy3', 'Dragon and dragon roof', 90, 1, 2000, 'workdays', ''],
  ];
  /** [key, name, count needed, coins] */
  const MISSIONS = [['sweep', 'Sweep leaf piles', 6, 25], ['weed', 'Pull weeds', 5, 25], ['plant', 'Plant seeds at home', 2, 20], ['water', 'Water dry plants', 4, 25],
    ['fish', 'Catch fish', 2, 30], ['visit', 'Visit neighbours', 2, 20], ['greet', 'Greet villagers', 4, 20]];
  /** Sale: discounts (percent off, 0–90) by furniture type and by house part. */
  const SALE_FUR = [['start', 'Starter items'], ['seat', 'Seats, beds'], ['table', 'Tables, storage'], ['home', 'Kitchen, home'], ['fun', 'Fun'], ['rug', 'Rugs'], ['wall', 'Wall decorations']];
  const SALE_HOUSE = [['style', 'Roof shape'], ['top', 'On the roof'], ['mat', 'Wall material'], ['win', 'Windows'], ['dst', 'Door style'], ['light', 'Lights'], ['fence', 'Fence'], ['path', 'Garden path'], ['yard', 'Yard decorations']];
  const SALE_MORE = [['deco', 'Floors and wallpaper'], ['big', 'The big room'], ['pet', 'Pets']];
  const GOAL_KINDS = [['auto', 'A different one each week'], ['fish', 'Always: catch fish'], ['flower', 'Always: pick flowers'], ['sweep', 'Always: clean up leaves and weeds']];
  const clampInt = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, n)) : d; };
  /** Fill in and clamp a rules object. */
  V.cleanRules = function (r) {
    r = r && typeof r === 'object' ? r : {};
    const out = { goalOn: r.goalOn !== false, farmOn: r.farmOn !== false, goalKind: GOAL_KINDS.some(g => g[0] === r.goalKind) ? r.goalKind : 'auto', mis: {} };
    for (const [k, , def, lo, hi] of NUMS) out[k] = clampInt(r[k], lo, hi, def);
    for (const [k, , c, p] of MISSIONS) { const m = r.mis && Array.isArray(r.mis[k]) ? r.mis[k] : []; out.mis[k] = [clampInt(m[0], 1, 100, c), clampInt(m[1], 0, 100000, p)]; }
    const s = r.sale && typeof r.sale === 'object' ? r.sale : {}, pct = v => clampInt(v, 0, 90, 0);
    out.sale = { fur: pct(s.fur), cat: {}, house: {}, until: /^\d{4}-\d{2}-\d{2}$/.test(s.until || '') ? s.until : '' };
    for (const [k] of SALE_FUR) out.sale.cat[k] = pct(s.cat && s.cat[k]);
    for (const [k] of SALE_HOUSE) out.sale.house[k] = pct(s.house && s.house[k]);
    for (const [k] of SALE_MORE) out.sale[k] = pct(s[k]);
    return out;
  };
  /** The rules in force now. */
  V.rules = () => V.cleanRules(A.ws && A.ws.villageRules);

  /* Admin → Village: the master control (super admin only). Compact: one sub-tab at a time, one row per setting,
   * the Save button always in view. hoursEl = the opening-hours form from js/chat.js (it saves on its own). */
  let vrTab = 'goal';
  V.controlPanel = function (hoursEl) {
    if (!A.isOwner()) return h('p', { class: 'muted' }, 'Only the super admin can change the village rules.');
    const r = V.rules();
    const err = h('div', { class: 'form-error hidden', role: 'alert' });
    const ins = {};
    const numIn = (id, value, lo, hi, label) => h('input', { class: 'input vr-num', type: 'number', id, min: lo, max: hi, step: 1, value: String(value), 'aria-label': label });
    /** One setting: label (and a short hint) · input and unit · default. */
    const row = k => {
      const [, label, def, lo, hi, unit, hint] = NUMS.find(n => n[0] === k);
      ins[k] = numIn('vr-' + k, r[k], lo, hi, label);
      return h('div', { class: 'vr-row' },
        h('label', { for: 'vr-' + k }, label, hint ? h('small', null, hint) : null),
        h('span', { class: 'vr-in' }, ins[k], h('span', { class: 'vr-unit' }, unit)),
        h('span', { class: 'vr-def', title: `From ${lo.toLocaleString()} to ${hi.toLocaleString()}` }, `Default ${def.toLocaleString()}`));
    };
    const head = t => h('div', { class: 'vr-h' }, t);

    /* goal */
    const goalOn = h('input', { type: 'checkbox', id: 'vr-goalOn', checked: r.goalOn });
    const goalKind = h('select', { class: 'select vr-sel', id: 'vr-goalKind' }, GOAL_KINDS.map(([v, l]) => h('option', { value: v, selected: r.goalKind === v }, l)));
    const farmOn = h('input', { type: 'checkbox', id: 'vr-farmOn', checked: r.farmOn });
    /* missions */
    const misIns = {};
    const misTable = h('table', { class: 'vr-table' },
      h('thead', null, h('tr', null, h('th', null, 'Mission'), h('th', null, 'How many'), h('th', null, 'Coins'), h('th', { class: 'vr-def' }, ''))),
      h('tbody', null, MISSIONS.map(([k, name, c, p]) => {
        misIns[k] = [numIn('vr-m-' + k + '-n', r.mis[k][0], 1, 100, name + ': how many'), numIn('vr-m-' + k + '-c', r.mis[k][1], 0, 100000, name + ': coins')];
        return h('tr', null, h('td', null, name), h('td', null, misIns[k][0]), h('td', null, misIns[k][1]), h('td', { class: 'vr-def' }, `Default ${c} · ${p}`));
      })));
    /* sale */
    const pctIn = (id, value, label) => h('input', { class: 'input vr-num', type: 'number', id, min: 0, max: 90, step: 1, value: String(value), 'aria-label': label + ': percent off' });
    const saleIns = { fur: pctIn('vs-fur', r.sale.fur, 'All furniture'), cat: {}, house: {}, more: {} };
    const cells = (list, store, vals) => h('div', { class: 'vr-cells' }, list.map(([k, name]) => {
      store[k] = pctIn('vs-' + k, vals[k], name);
      return h('label', { class: 'vr-cell', for: 'vs-' + k }, h('span', null, name), h('span', { class: 'vr-in' }, store[k], h('span', { class: 'vr-unit' }, '%')));
    }));
    const until = h('input', { class: 'input vr-date', type: 'date', id: 'vs-until', value: r.sale.until });
    const clearSale = h('button', { class: 'btn btn-sm', type: 'button' }, 'Clear all discounts');
    clearSale.addEventListener('click', () => {
      for (const el of [saleIns.fur, ...Object.values(saleIns.cat), ...Object.values(saleIns.house), ...Object.values(saleIns.more)]) el.value = '0';
      until.value = ''; update();
      UI.toast('Discounts cleared here. Click Save village rules to end the sale.', 'ok');
    });

    /** Read the form. strict: say which value is out of range instead of fixing it (and show its tab). */
    function read(strict) {
      const bad = (el, msg) => { if (!strict) return; const pane = el.closest('[data-pane]'); if (pane) showTab(pane.dataset.pane); el.focus(); throw new Error(msg); };
      const raw = { goalOn: goalOn.checked, farmOn: farmOn.checked, goalKind: goalKind.value, mis: {} };
      for (const [k, label, , lo, hi] of NUMS) {
        const v = ins[k].value;
        if (v === '' || !Number.isFinite(Number(v)) || Number(v) < lo || Number(v) > hi) bad(ins[k], `“${label}” must be a number from ${lo.toLocaleString()} to ${hi.toLocaleString()}.`);
        raw[k] = v;
      }
      for (const [k, name] of MISSIONS) {
        const [n, c] = misIns[k];
        if (n.value === '' || Number(n.value) < 1 || Number(n.value) > 100) bad(n, `“${name}”: how many must be from 1 to 100.`);
        if (c.value === '' || Number(c.value) < 0 || Number(c.value) > 100000) bad(c, `“${name}”: coins must be from 0 to 100,000.`);
        raw.mis[k] = [n.value, c.value];
      }
      const pct = (el, name) => { if (el.value === '' || Number(el.value) < 0 || Number(el.value) > 90) bad(el, `Sale, “${name}”: the discount must be from 0 to 90%.`); return el.value; };
      raw.sale = { fur: pct(saleIns.fur, 'All furniture'), cat: {}, house: {}, until: until.value };
      for (const [k, name] of SALE_FUR) raw.sale.cat[k] = pct(saleIns.cat[k], name);
      for (const [k, name] of SALE_HOUSE) raw.sale.house[k] = pct(saleIns.house[k], name);
      for (const [k, name] of SALE_MORE) raw.sale[k] = pct(saleIns.more[k], name);
      const today = (d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)(new Date());
      if (until.value && until.value < today) bad(until, 'The sale’s last day is already over. Pick today or a later day, or leave it empty.');
      if (Number(raw.loy2) <= Number(raw.loy1)) bad(ins.loy2, 'The panda and golden roof need more workdays than the fox and crystal roof.');
      if (Number(raw.loy3) <= Number(raw.loy2)) bad(ins.loy3, 'The dragon and dragon roof need more workdays than the panda and golden roof.');
      return V.cleanRules(raw);
    }

    /* the summary chips: what these numbers mean in play */
    const sum = h('div', { class: 'vr-sum', role: 'status', 'aria-live': 'polite' });
    const saleCount = s => [s.fur, ...Object.values(s.cat), ...Object.values(s.house), s.deco, s.big, s.pet].filter(v => v > 0).length;
    function update() {
      const x = read(false);
      const people = A.activeUsers().length, count = Math.max(x.goalMin, people);
      const size = per => Math.ceil(per * count / 5) * 5;
      const day = Math.round(MISSIONS.reduce((s, [k]) => s + x.mis[k][1], 0) / MISSIONS.length * 4 + x.bonus + x.dailyExtra);
      const days = p => { const d = p / Math.max(1, day); return d < 1 ? '<1 day' : `${Math.round(d * 10) / 10} days`; };
      const goal = { fish: `${size(x.goalFish)} fish`, flower: `${size(x.goalFlower)} flowers`, sweep: `${size(x.goalSweep)} leaf piles` }[x.goalKind];
      const n = saleCount(x.sale);
      const end = x.sale.until ? new Date(x.sale.until + 'T00:00').toLocaleDateString([], { day: 'numeric', month: 'short' }) : '';
      UI.set(sum,
        h('span', { title: `Counts ${count} people (${people} in the workspace, at least ${x.goalMin})` }, x.goalOn ? `🏆 Goal: ${goal || `${size(x.goalFish)} fish / ${size(x.goalFlower)} flowers / ${size(x.goalSweep)} piles`} a week` : '🏆 Goal off'),
        h('span', { title: '4 missions, the bonus and small jobs' }, `🪙 A full day ≈ ${day.toLocaleString()} coins`),
        h('span', null, x.farmOn ? `🌱 Farm: up to ${x.farmDay.toLocaleString()} coins a day` : '🌱 Farm closed'),
        h('span', null, `🛋 Furniture ≈ ${days(Math.round(830 * x.furnScale / 100))}`),
        h('span', null, `🏠 House part ≈ ${days(Math.round(1300 * x.houseScale / 100))}`),
        h('span', { class: n ? 'on' : '' }, n ? `🏷 Sale: ${n} ${n === 1 ? 'discount' : 'discounts'}${end ? ` until ${end}` : ''}` : '🏷 No sale'));
      saleBadge.textContent = n ? String(n) : '';
      saleBadge.hidden = !n;
    }

    /* sub-tabs */
    const saleBadge = h('span', { class: 'tab-n', hidden: true });
    const panes = {
      hours: hoursEl ? h('div', null, hoursEl) : null,
      goal: h('div', null,
        h('label', { class: 'vr-check', for: 'vr-goalOn' }, goalOn, 'Have a village goal each week'),
        h('div', { class: 'vr-row' }, h('label', { for: 'vr-goalKind' }, 'Which goal'), h('span', { class: 'vr-in' }, goalKind), h('span', { class: 'vr-def' }, 'Default: each week')),
        row('goalMin'), row('goalFish'), row('goalFlower'), row('goalSweep'), row('goalPay')),
      farm: h('div', null,
        h('p', { class: 'vr-note' }, 'The farm outside the village gate. Closing it doesn’t delete anyone’s plants or goods.'),
        h('label', { class: 'vr-check', for: 'vr-farmOn' }, farmOn, 'The farm is open'),
        row('farmDay'), row('farmGoal')),
      missions: h('div', null,
        h('p', { class: 'vr-note' }, 'Each person gets 4 a day: sweeping, planting and 2 others at random. No watering on rainy days.'),
        misTable, row('bonus'), row('dailyExtra'), row('startCoins')),
      prices: h('div', null, row('houseScale'), row('furnScale'), row('deco'), row('big'), row('pet'), row('move'), row('sellBack')),
      sale: h('div', null,
        h('p', { class: 'vr-note' }, 'Percent off, 0 to 90. Discounted items get a red sale tag with the old price crossed out. A furniture type’s discount replaces “All furniture” for that type.'),
        h('label', { class: 'vr-cell vr-cell-all', for: 'vs-fur' }, h('b', null, 'All furniture'), h('span', { class: 'vr-in' }, saleIns.fur, h('span', { class: 'vr-unit' }, '%'))),
        head('Furniture type'), cells(SALE_FUR, saleIns.cat, r.sale.cat),
        head('House part'), cells(SALE_HOUSE, saleIns.house, r.sale.house),
        head('Room and pets'), cells(SALE_MORE, saleIns.more, r.sale),
        h('div', { class: 'vr-row vr-row-wide' }, h('label', { for: 'vs-until' }, 'Last day of the sale', h('small', null, 'Ends by itself after this day. Empty: on until you clear it.')), h('span', { class: 'vr-in' }, until), h('span', { class: 'vr-def' }, clearSale))),
      timing: h('div', null, row('growMin'), row('litterMin')),
      loyalty: h('div', null,
        h('p', { class: 'vr-note' }, 'Exclusive pets and roofs, free for logging in to Sankyo Chat on this many workdays (Monday to Friday; weekends don’t count). People keep what they earned if you raise these later.'),
        row('loy1'), row('loy2'), row('loy3')),
    };
    const TABS = [['hours', 'Opening hours'], ['goal', 'Weekly goal'], ['missions', 'Missions'], ['farm', 'Farm'], ['prices', 'Prices'], ['sale', 'Sale'], ['loyalty', 'Loyalty'], ['timing', 'Timing']].filter(([k]) => panes[k]);
    const btns = {};
    const tabBar = h('div', { class: 'tabs vr-tabs', role: 'tablist', 'aria-label': 'Village settings' }, TABS.map(([k, label]) =>
      btns[k] = h('button', { type: 'button', role: 'tab', id: 'vr-tab-' + k, 'aria-controls': 'vr-pane-' + k, onclick: () => showTab(k) }, label, k === 'sale' ? saleBadge : null)));
    for (const [k] of TABS) Object.assign(panes[k], { id: 'vr-pane-' + k, role: 'tabpanel' }), panes[k].setAttribute('aria-labelledby', 'vr-tab-' + k), panes[k].classList.add('vr-pane'), panes[k].dataset.pane = k;
    const save = h('button', { class: 'btn btn-primary' }, 'Save village rules');
    save.addEventListener('click', () => UI.busy(save, null, async () => {
      await A.saveWorkspace({ villageRules: read(true) });
      UI.toast('Village rules saved. Everyone gets them within about a minute.', 'ok');
    }, err));
    const reset = h('button', { class: 'btn' }, 'Back to the defaults');
    reset.addEventListener('click', async () => {
      if (!(await UI.confirm({ title: 'Use the default village rules?', ok: 'Use the defaults', text: 'All prices, missions, the weekly goal, the sale and the timing go back to how the village started. Nobody loses coins or things they already have.' }))) return;
      try { await A.saveWorkspace({ villageRules: null }); UI.toast('The village uses the default rules again.', 'ok'); }
      catch (e) { UI.toast(e.message, 'error'); }
    });
    const foot = h('div', { class: 'vr-foot' }, save, reset, h('span', { class: 'vr-foot-note' }, 'Coins and things people own aren’t touched.'));
    function showTab(k) {
      if (!panes[k]) k = TABS[0][0];
      vrTab = k;
      for (const [id] of TABS) { panes[id].hidden = id !== k; btns[id].setAttribute('aria-selected', String(id === k)); btns[id].tabIndex = id === k ? 0 : -1; }
      foot.hidden = k === 'hours'; // opening hours have their own Save button
    }
    tabBar.addEventListener('keydown', e => { // arrow keys move between tabs
      const i = TABS.findIndex(([k]) => k === vrTab), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return; e.preventDefault(); const k = TABS[(i + d + TABS.length) % TABS.length][0]; showTab(k); btns[k].focus();
    });
    const box = h('div', { class: 'vr' },
      h('p', { class: 'vr-intro muted' }, 'Balance the village for everyone. Only you can change this; people get changes within about a minute.'),
      sum, tabBar, TABS.map(([k]) => panes[k]), err, foot);
    box.addEventListener('input', update);
    box.addEventListener('change', update);
    showTab(vrTab);
    update();
    return box;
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
    if (uid === meId()) for (const s of attOf(r.data.d)) att.add(s); // days logged in on another PC
    return true;
  }

  /* ================= attendance: workdays logged in (the exclusive pets and roofs) =================
   * Each workday (Monday to Friday, by this PC's clock) that I'm signed in to Sankyo Chat goes into my village file
   * as `att` (a list of 'YYYY-MM-DD'), even if I never open the village. The game gets the count: {days}. */
  const ATT_MAX = 500;
  const att = new Set();
  let attDay = '', attTimer = 0;
  const dayStr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const attOf = d => (d && Array.isArray(d.att) ? d.att : []).filter(s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && (n => n >= 1 && n <= 5)(new Date(s + 'T12:00').getDay()));
  const attList = () => Array.from(att).sort().slice(-ATT_MAX);
  const loyalty = () => ({ days: att.size });
  async function checkIn() {
    const now = new Date(), today = dayStr(now);
    if (!A.me || today === attDay) return;
    try { await readOne(meId()); } catch (e) { return; } // can't read the share now: try again later, never write over my file blind
    const mine = files.get(meId());
    if (!mine && bad.has(meId())) return; // my file is there but didn't pass the checks: leave it alone
    attDay = today;
    const day = now.getDay();
    if (day < 1 || day > 5) return; // weekends don't count
    const saved = attOf(mine && mine.d).includes(today);
    att.add(today);
    if (!saved) queueSave(pending || (mine && mine.d) || {}, true);
    if (v && v.ready) post('loyalty', loyalty());
  }
  /** From js/chat.js once signed in: count today (and each new day while the app stays open). @returns stop */
  V.startAttendance = function () {
    clearInterval(attTimer);
    checkIn().catch(() => {});
    attTimer = setInterval(() => checkIn().catch(() => {}), 5 * 60000);
    return () => clearInterval(attTimer);
  };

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
    for (const s of attOf(d)) att.add(s);
    if (att.size) d.att = attList(); // the game doesn't keep the days: add them to every save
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
      const p = Y.presenceOf(uid);
      // people without a lot (yet) aren't drawn, but the notes, hearts, gifts and goal counts they gave still count
      out.push({ id: uid, name: A.name(uid), plot: placed.has(uid) ? placed.get(uid) : null, online: V.isHere(uid), pos: vil && vil.pos,
        away: p.state === 'away', status: p.statusText || '',
        avatar: d.avatar, house: d.house, room: d.room, garden: d.garden, notes: d.notes, hearts: d.hearts, hide: d.hide, pet: d.pet,
        gifts: d.gifts, wk: d.wk, won: d.won, fg: (d.farm && d.farm.given) || 0, fb: !!(d.farm && d.farm.br) });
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

  /* ================= today's calendar events (js/calendar.js) ================= */

  /** Today's events I can see, for the banner and bunting in the plaza. */
  function eventsToday() {
    const K = SC.calendar;
    try {
      if (!K || !A.me || !K.ready()) return [];
      return K.onDay(K.today()).slice(0, 6).map(e => ({ title: String(e.title || '').slice(0, 80), time: e.time || '', place: String(e.place || '').slice(0, 60) }));
    } catch (e) { return []; }
  }
  function sendRules() {
    const rules = V.rules(), key = JSON.stringify(rules);
    if (key !== v.lastRules) { v.lastRules = key; post('rules', { rules }); }
  }
  function sendEvents() {
    if (!v || !v.ready) return;
    const list = eventsToday(), key = JSON.stringify(list);
    if (key !== v.lastEvents) { v.lastEvents = key; post('events', { list }); }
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
    v.offs.push(A.events.on('workspace', () => { if (!v) return; refreshOpen(); if (v.ready) { post('gone', gone()); sendRules(); } }));
    if (SC.calendar) v.offs.push(SC.calendar.events.on('change', sendEvents)); // also fires each minute, so the day rolls over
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
    const events = eventsToday(), rules = V.rules();
    v.lastEvents = JSON.stringify(events);
    v.lastRules = JSON.stringify(rules);
    // a file with only the days logged in counts as new: the game shows the welcome and the starting coins
    post('init', { me: { id: meId(), name: A.name(meId()) }, plot: status === 'ok' ? mine.plot : null, data: mine && mine.d && Object.keys(mine.d).some(k => k !== 'att') ? mine.d : null,
      members: memberList(), names: userNames(), hunt: huntState(), events, rules, loyalty: loyalty(), ...(g => ({ gone: g.keys, mod: g.mod }))(gone()) });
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
      case 'profile': if (v.ready && (isUser(m.id) || m.id === meId()) && v.cb.profile) v.cb.profile(m.id); break; // my own: I clicked my name tag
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
  V.reset = function () { V.unmount(); files.clear(); bad.clear(); pending = null; clearTimeout(saveTimer); clearInterval(attTimer); att.clear(); attDay = ''; };

  SC.village = V;
})(window);
