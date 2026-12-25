/* Sankyo Chat — Admin settings (People, Roles, Channels, Activity, Settings, Village, Backups, App files) and the
 * admin / role guide. Moved out of js/chat.js in 1.22; chat.js opens them with SC.adminUI.open(tab) and SC.adminUI.guide(),
 * and passes the few chat helpers they use through SC.adminUI.init(). */
(function (root) {
  'use strict';
  const SC = root.SC;
  const U = SC.util, A = SC.account, Y = SC.sync, UI = SC.ui, N = SC.notify, B = SC.board, KV = SC.calendarView, VL = SC.village;
  const h = UI.h, icon = UI.icon;
  /** @namespace SC.adminUI */
  const AD = {};
  /** Helpers from js/chat.js (see SC.adminUI.init there). */
  let hk = {};
  AD.init = hooks => { hk = Object.assign({}, hooks); };
  const meId = () => A.me.id;
  const article = w => (/^[aeiou]/i.test(w || '') ? 'an' : 'a');
  const schedule = (...parts) => hk.schedule(...parts);
  const channelInfoDialog = ch => hk.channelInfoDialog(ch);
  const finishUpdate = () => hk.finishUpdate();
  const updaterLink = cls => hk.updaterLink(cls);
  const newAnnouncementDialog = preset => hk.newAnnouncementDialog(preset);
  const newChannelDialog = preset => hk.newChannelDialog(preset);
  const recoveryDialog = () => hk.recoveryDialog();

  /** Admin settings tabs I may open. */
  const adminTabs = () => {
    if (A.isOwner()) return ['people', 'roles', 'channels', 'activity', 'settings', 'village', 'backup', 'files'];
    if (A.isAdmin()) return ['people', 'channels', 'activity'];
    return [A.can('grp.accept') ? 'people' : null, A.can('ch.manage') ? 'channels' : null, A.can('log.view') ? 'activity' : null].filter(Boolean);
  };
  AD.tabs = adminTabs;

  /** Everything an admin (and the super admin) can do, each with a way to try it. */
  function adminGuide() {
    U.ls.set(`adminGuideSeen.${A.ws.id}.${meId()}`, true);
    const owner = A.isOwner();
    const go = fn => () => { m.close(); fn(); };
    const openIn = (label, fn) => h('button', { class: 'btn btn-sm', onclick: go(fn) }, label);
    const where = t => h('span', { class: 'guide-where' }, t);
    const sections = [
      ['Announcements', 'megaphone', [
        ['Post to everyone', 'A pop-up for all staff, kept in Announcements for a year. Add pictures, a poll, and @mention people (they get a notification). You can see who has read it.', openIn('New announcement', newAnnouncementDialog), 'ann.post'],
        ['Announce privately', 'Send it only to chosen people (encrypted for them). Use “Add everyone in…” to send to a whole private channel or group at once.', openIn('New announcement', newAnnouncementDialog), 'ann.private'],
        ['Withdraw an announcement', 'It disappears for everyone.', where('Announcements → hover it → 🗑'), 'ann.withdraw'],
      ]],
      ['Channels', 'hash', [
        ['Create a public channel', 'Everyone can read and post.', openIn('Create a channel', () => newChannelDialog()), 'ch.create'],
        ['Create a private channel', `Invite-only and encrypted, up to ${Y.MAX_GROUP} people. History is kept. Not even other admins can read it unless invited.`, openIn('Create a private channel', () => newChannelDialog({ private: true })), 'ch.createPrivate'],
        ['Make a channel private', 'Creates a private copy for the people you choose and archives the public one.', where('Channel → ⓘ Details → Make private'), 'ch.makePrivate'],
        ['Invite or remove people in a private channel', 'The creator and channel admins manage members; the creator picks channel admins.', where('Private channel → ⓘ Details → Add people / Remove'), 'ch.createPrivate'],
        ['Rename, describe, archive, export', 'Archived channels stay readable from Admin settings → Channels.', where('Channel → ⓘ Details'), 'ch.manage'],
      ]],
      ['In conversations', 'message', [
        ['Create a poll', 'In any conversation you’re in. Everyone gets one vote and can change it.', where('Chart button next to 📎 in the message box'), 'msg.poll'],
        ['Pin messages', 'Shown in a bar at the top of the channel. Group creators and group admins can pin in their groups too.', where('Hover a message → 📌'), 'msg.pin'],
        ['Hide a message in a channel', 'Everyone sees “Message hidden”.', where('Hover a message → eye icon'), 'msg.hide'],
      ]],
      ['Groups and project boards', 'users', [
        ['Accept someone’s group', A.ownGroupOnly('grp.accept') ? `Only for ${A.teamName(A.teamOf(meId())) || 'your own group'}. A group only counts once it’s accepted, so a wrong pick never shows someone another group’s messages.` : 'Everyone picks a group when they make their profile. It only counts once it’s accepted, so a wrong pick never shows them another group’s messages.', openIn('Review groups', () => adminDialog('people')), 'grp.accept'],
        ['Move someone to another group', 'If they picked the wrong one, put them in the right group.', where('Admin settings → People → Change'), 'grp.accept'],
        ['Manage the project board', A.ownGroupOnly('board.manage') ? 'Create, assign, move, approve and receive projects on your group’s board.' : 'Create, assign, move, approve and receive projects on every group’s board.', where('Sidebar → Project boards'), 'board.manage'],
        ['Announce to one group', 'New announcement → Chosen people → Group name.', openIn('New announcement', newAnnouncementDialog), 'ann.private'],
        ['Add events to the calendar', A.isOwner() ? 'For everyone or for one group. Everyone sees them under the calendar button next to the bell.' : 'For everyone or for your own group. Everyone sees them under the calendar button next to the bell.', openIn('Open the calendar', () => KV.open()), 'cal.manage'],
      ]],
      ['People', 'users', [
        ['Reset a password', 'Gives them a temporary password. Their direct messages from before the reset can’t be opened any more.', openIn('Admin settings', adminDialog), 'ppl.reset'],
        ['Remove someone', 'They can’t sign in any more and disappear from the sign-in list. Their channel messages stay.', openIn('Admin settings', adminDialog), 'ppl.remove'],
        ['See what admins did', 'Every rename, archive, reset and removal, with who did it.', where('Admin settings → Activity'), 'log.view'],
      ]],
    ].map(([title, ic, rows]) => [title, ic, rows.filter(r => A.can(r[3]))]).filter(([, , rows]) => rows.length);
    const custom = !A.isAdmin() && A.customRoleOf(meId());
    if (owner) sections.push(['Only you, the super admin', 'shield', [
      ['Roles and permissions', 'See what every role can do, create roles like Moderator, and give them to people. Only you can.', openIn('Roles', () => adminDialog('roles'))],
      ['Appoint or remove admins', 'Admins can do everything above. They can’t manage other admins.', openIn('Admin settings', adminDialog)],
      ['Workspace settings', 'Workspace name and auto-lock time.', where('Admin settings → Settings')],
      ['Feedback inbox', 'Staff feedback, encrypted so only you can read it.', where('Sidebar → Feedback inbox')],
      ['Check the app files', 'Detects if anyone changed the app’s code on the shared drive.', where('Admin settings → App files')],
      ['Security question', 'Lets you recover your own password. Nobody else can reset yours.', openIn('Set it', recoveryDialog)],
    ]]);
    const m = UI.modal({ title: owner ? 'Super admin guide' : custom ? 'Role guide' : 'Admin guide', cls: 'mid guide', body: [
      h('p', { class: 'muted', style: { marginTop: 0 } }, 'What you can do as ' + (owner ? 'the super admin' : custom ? `${article(custom.name)} ${custom.name}` : 'an admin') + '. Click a button to try it, or follow the hint.'),
      custom ? h('div', { class: 'note note-info' }, icon('shield'), h('div', null, h('b', null, `${custom.name}${custom.desc ? ': ' + custom.desc : ''}`),
        h('div', null, 'The super admin chose these rights for your role. Password resets, removing people and real names stay with admins.'))) : null,
      sections.length ? null : h('p', null, 'Your role has no permissions right now.'),
      sections.map(([title, ic, rows]) => h('section', { class: 'guide-sec' },
        h('h3', null, icon(ic), title),
        rows.map(([t, d, action]) => h('div', { class: 'guide-row' }, h('div', null, h('div', { class: 'guide-t' }, t), h('div', { class: 'guide-d' }, d)), action)))),
      h('p', { class: 'muted', style: { fontSize: '13px' } }, 'Nobody, including admins, can read direct messages, group chats or private channels they aren’t in.')],
    foot: [h('button', { class: 'btn btn-primary', onclick: () => m.close() }, 'Got it')] });
  }
  AD.guide = adminGuide;

  /* ---- admin settings ---- */
  function adminDialog(start) {
    const allowed = adminTabs();
    if (!allowed.length) return;
    let tab = typeof start === 'string' && allowed.includes(start) ? start : allowed[0];
    const tabs = h('div', { class: 'tabs', role: 'tablist' });
    const panel = h('div', { role: 'tabpanel' });
    const tabBtn = (id, label) => h('button', { role: 'tab', 'aria-selected': String(tab === id), onclick: () => { tab = id; draw(); } }, label);
    const owner = A.isOwner();
    const LABELS = { people: 'People', roles: 'Roles', channels: 'Channels', activity: 'Activity', settings: 'Settings', village: 'Village', backup: 'Backups', files: 'App files' };
    function draw() {
      UI.set(tabs, allowed.map(id => tabBtn(id, LABELS[id])));
      UI.set(panel, ({ people, roles, channels, activity, settings, village, backup, files })[tab]());
    }
    /** Super admin: opening hours and the village master control (js/village.js). */
    function village() { return VL.controlPanel(villageSection()); }
    function backup() {
      const BK = SC.backup;
      const s = BK.state();
      const err = h('div', { class: 'form-error hidden', role: 'alert' });
      const when = ts => new Date(ts).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
      const statusText = {
        off: 'Off: no backup folder chosen on this PC',
        ok: 'On: checks every hour while you’re signed in, and saves only what changed',
        running: 'Backing up now…' + (s.progress ? ' ' + s.progress : ''),
        needsPermission: 'Paused: the browser needs your OK to open the backup folder',
        error: 'Last backup failed',
      }[s.status] || 'Checking…';
      const choose = h('button', { class: 'btn' + (s.folder ? '' : ' btn-primary') }, icon('folder'), s.folder ? 'Change backup folder' : 'Choose backup folder');
      choose.addEventListener('click', () => UI.busy(choose, null, async () => { if (await BK.choose()) UI.toast('Backup folder saved. Today’s backup is done.', 'ok'); draw(); }, err));
      const now = s.folder ? h('button', { class: 'btn btn-primary' }, icon(s.status === 'needsPermission' ? 'key' : 'download'), s.status === 'needsPermission' ? 'Allow and back up now' : 'Back up now') : null;
      if (now) now.addEventListener('click', () => UI.busy(now, 'Backing up…', async () => { const r = await BK.runNow({ ask: true }); if (r) UI.toast(r.changed ? `Backed up ${r.changed} changed file${r.changed === 1 ? '' : 's'} into ${r.name}` : 'Nothing changed since the last backup', 'ok'); draw(); }, err));
      const off = s.folder ? h('button', { class: 'btn btn-danger' }, 'Turn off') : null;
      if (off) off.addEventListener('click', async () => {
        if (!(await UI.confirm({ title: 'Turn off backups?', ok: 'Turn off', danger: true, text: 'This PC stops checking for changes. Backups already in the folder are kept. (The Windows task, if you set one up, keeps running.)' }))) return;
        await BK.turnOff(); draw();
      });
      return h('div', null, err,
        h('p', { class: 'muted', style: { fontSize: '14px' } }, 'Every hour the app compares the data folder with today’s backup. If nothing changed, nothing is written. If something changed, the new and changed files are copied into today’s folder (data-YYYY-MM-DD), and each new day gets a new folder. Files are never deleted from a day’s backup. If the data folder is ever emptied or deleted, the app asks for a backup when it opens and copies it back into data, so it keeps working on its own copy and the backup stays as it is.'),
        h('dl', { class: 'kv' },
          h('dt', null, 'Backup folder'), h('dd', null, s.folder || 'Not chosen'),
          h('dt', null, 'Status'), h('dd', null, statusText),
          s.error && s.status === 'error' ? [h('dt', null, 'Error'), h('dd', null, s.error)] : null,
          h('dt', null, 'Last checked'), h('dd', null, s.lastCheck ? when(s.lastCheck) : 'Not yet'),
          h('dt', null, 'Last change saved'), h('dd', null, s.last ? `${when(s.last.ts)} · ${s.last.name}${s.last.changed ? ` · ${s.last.changed} file${s.last.changed === 1 ? '' : 's'} updated` : ''}${s.last.bytes != null ? ` · ${BK.formatSize(s.last.bytes)} in all` : ''}` : 'None yet'),
          h('dt', null, 'Kept'), h('dd', null, `One folder per day, for ${BK.KEEP_DAYS} days`)),
        h('div', { class: 'note note-info' }, icon('alert'), h('div', null,
          h('b', null, 'Pick a folder outside the SankyoChat folder, '), 'e.g. make “SankyoChat-Backups” next to it on the shared storage. Then deleting the app folder or the data folder can’t delete the backups. ',
          h('b', null, 'When your app is closed, '), 'the browser can’t back up. To keep backing up then, set up the Windows task once on the file server or a PC that’s always on: double-click ', h('code', null, 'backup\\1 Set up hourly backup.bat'), ' in the SankyoChat folder and give it the same backup folder. It writes the same daily folders, and also runs when nobody is signed in to Windows.')),
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap', marginTop: '12px' } }, choose, now, off));
    }
    function roles() { return SC.rolesUI.render(draw); }
    function people() {
      const RU = SC.rolesUI;
      // people waiting for their group first, then by name
      const users = Array.from(A.users.values()).sort((a, b) => (!!A.teamRequest(b.id) - !!A.teamRequest(a.id)) || a.name.localeCompare(b.name));
      const mine = A.teamName(A.teamOf(meId()));
      const intro = h('p', { class: 'muted', style: { fontSize: '14px' } }, owner
        ? 'You are the super admin. Give each person a role here: Staff, Admin, or a role you made in the Roles tab. There’s always exactly one super admin; Admin and custom roles have no limit.'
        : A.isAdmin() ? 'As an admin you can reset passwords and remove regular staff. Only the super admin can change roles.'
          : A.ownGroupOnly('grp.accept') ? `Your role lets you accept and move people for ${mine || 'your own group'}.` : 'Your role lets you accept people’s groups and move them between groups.');
      return h('div', null, intro, h('table', { class: 'table' }, h('thead', null, h('tr', null, h('th', null, 'Person'), h('th', null, 'Role'), h('th', null, 'Group'), h('th', null, 'Status'), h('th', null, 'Joined'), h('th', null, ''))),
        h('tbody', null, users.map(u => {
          const removed = A.isRemoved(u.id);
          const p = Y.presenceOf(u.id);
          const role = A.roleLabel(u.id);
          const isAdm = A.isUserAdmin(u.id);
          const canManage = u.id !== meId() && !removed && u.id !== A.ws.adminId && (owner || !isAdm);
          const canTeam = !removed && A.canAcceptTeam(u.id);
          return h('tr', { class: owner && RU.rowDirty(u.id) ? 'rl-dirty' : null },
            h('td', null, h('span', { class: 'row' }, UI.avatar(u, 28), u.name)),
            h('td', null, removed ? '—' : owner ? RU.roleSelect(u, draw) : role ? h('span', { class: 'rl-pill', style: { '--rc': A.roleColorOf(u.id) || 'var(--muted)' } }, role) : h('span', { class: 'muted' }, 'Staff')),
            h('td', { class: 'team-cell' }, removed ? '—' : [
              h('div', null, A.teamName(A.teamOf(u.id)) || h('span', { class: 'muted' }, 'None')),
              A.teamRequest(u.id) ? h('div', { class: 'team-req' }, 'Requested: ', h('b', null, A.teamName(A.teamRequest(u.id)))) : null,
              canTeam ? h('div', { class: 'row', style: { gap: '4px', marginTop: '4px' } },
                A.teamRequest(u.id) ? h('button', { class: 'btn btn-sm btn-primary', onclick: () => setTeam(u, A.teamRequest(u.id)) }, icon('check'), 'Accept') : null,
                h('button', { class: 'btn btn-sm', onclick: () => changeTeam(u) }, 'Change')) : null]),
            h('td', null, removed ? h('span', { class: 'pill grey' }, 'Removed') : h('span', { class: 'row', style: { gap: '6px' } }, UI.dot(p.state), UI.stateLabel(p.state))),
            h('td', null, new Date(u.created).toLocaleDateString()),
            h('td', { class: 'act' }, canManage ? [
              A.can('ppl.reset') ? h('button', { class: 'btn btn-sm', onclick: () => resetPw(u) }, icon('key'), 'Reset password') : null, ' ',
              A.can('ppl.remove') ? h('button', { class: 'btn btn-sm btn-danger', onclick: () => removeUser(u) }, icon('userX'), 'Remove') : null] : null));
        }))), owner ? RU.saveBar(draw) : null);
    }
    async function setTeam(u, team) {
      try { await A.assignTeam(u.id, team); UI.toast(`${u.name} is now in ${A.teamName(A.teamOf(u.id))}`, 'ok'); draw(); schedule('banners'); } catch (e) { UI.toast(e.message, 'error'); }
    }
    function changeTeam(u) {
      const err = h('div', { class: 'form-error hidden', role: 'alert' });
      const tf = UI.teamInput('ct-team', A.teamOf(u.id) || A.teamRequest(u.id));
      const ok = h('button', { class: 'btn btn-primary' }, 'Save');
      ok.addEventListener('click', () => UI.busy(ok, null, async () => { await A.assignTeam(u.id, tf.input.value); cm.close(); UI.toast(`${u.name} is now in ${A.teamName(A.teamOf(u.id))}`, 'ok'); draw(); schedule('banners'); }, err));
      const cm = UI.modal({ title: `${u.name}’s group`, body: [err,
        A.teamRequest(u.id) ? h('p', { class: 'muted', style: { fontSize: '14px' } }, `They asked for ${A.teamName(A.teamRequest(u.id))}.`) : null,
        h('div', { class: 'field' }, h('span', { class: 'label' }, 'Group'), tf.el),
        h('p', { class: 'muted', style: { fontSize: '13px' } }, 'Group-only announcements go to the people accepted in that group.')],
      foot: [h('button', { class: 'btn', onclick: () => cm.close() }, 'Cancel'), ok] });
    }
    function activity() {
      const describe = a => {
        const who = A.name(a.target);
        if (a.type === 'remove') return `removed ${who}`;
        if (a.type === 'reset') return `reset ${who}’s password`;
        if (a.type === 'team') return `put ${who} in ${A.teamName(a.team) || a.team}`;
        const ch = Y.chans.get(a.target);
        const label = ch ? '#' + (ch.meta && ch.meta.name) : 'a channel';
        const p = a.patch || {};
        if (typeof p.archived === 'boolean') return `${p.archived ? 'archived' : 'unarchived'} ${label}`;
        if (typeof p.name === 'string') return `renamed ${label} to #${p.name}`;
        return `edited the description of ${label}`;
      };
      // the super admin also sees admins' private channels, group chats and private announcements (audit records)
      const audits = owner ? Array.from(A.auditLog.values()).map(a => ({ ts: a.ts, userId: a.userId, valid: true,
        text: N.describe({ type: 'aud', kind: a.kind, actor: a.userId, count: a.count, name: a.name, title: a.title, label: a.label }).title.replace(A.name(a.userId) + ' ', '') })) : [];
      const list = Array.from(A.adminLog.values()).map(a => Object.assign({ text: describe(a) }, a)).concat(audits).sort((a, b) => b.ts - a.ts).slice(0, 200);
      if (!list.length) return h('p', { class: 'muted' }, 'No admin actions yet. Renames, archives, password resets and removals show up here.');
      return h('table', { class: 'table' }, h('thead', null, h('tr', null, h('th', null, 'When'), h('th', null, 'Who'), h('th', null, 'What'))),
        h('tbody', null, list.map(a => h('tr', null,
          h('td', { class: 'muted' }, U.formatDateTime(a.ts)),
          h('td', null, A.name(a.userId), (r => (r ? h('span', { class: 'muted' }, ` (${r})`) : null))(a.kid ? A.roleNameAt(a.userId, a.kid, a.ts) : A.roleLabel(a.userId))),
          h('td', null, a.text, a.valid ? null : [' ', h('span', { class: 'pill grey', title: 'Not allowed for this person, so every app ignores it' }, 'Ignored')])))));
    }
    async function resetPw(u) {
      const temp = U.rand(4, 'abcdefghjkmnpqrstuvwxyz') + '-' + U.rand(4, '23456789') + '-' + U.rand(4, 'abcdefghjkmnpqrstuvwxyz');
      const hasQ = await A.hasRecovery(u.id).catch(() => false);
      const ok = await new Promise(resolve => {
        let result = false;
        const typed = h('input', { class: 'input', id: 'rp-confirm', autocomplete: 'off', placeholder: u.name });
        const go = h('button', { class: 'btn btn-danger', disabled: true, onclick: () => { result = true; m.close(); } }, hasQ ? 'Reset anyway' : 'Reset password');
        typed.addEventListener('input', () => { go.disabled = typed.value.trim().toLowerCase() !== u.name.toLowerCase(); });
        const m = UI.modal({ title: `Reset ${u.name}’s password?`, cls: 'mid', onClose: () => resolve(result), body: [
          hasQ ? h('div', { class: 'note note-info' }, icon('key'), h('div', null, h('b', null, `${u.name} has a security question. `),
            'Ask them to click “Forgot password?” on the sign-in screen instead. That keeps all their messages. Only reset if they’ve forgotten the answer too.')) : null,
          h('div', { class: 'note note-warn', style: { marginBottom: '14px' } }, icon('alert'), h('div', null, h('b', null, 'This can’t be undone. '), `${u.name} gets new security keys, so:`,
            h('ul', { style: { margin: '6px 0 0', paddingLeft: '18px' } },
              h('li', null, 'their direct messages from before the reset can’t be opened any more (by them or anyone else)'),
              h('li', null, 'their security question is deleted, and they must set a new one'),
              h('li', null, 'they must enter their real name again'),
              h('li', null, 'they must choose a new password with the temporary one you give them')))),
          h('div', { class: 'field' }, h('label', { for: 'rp-confirm' }, `Type ${u.name} to confirm`), typed)],
          foot: [h('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'), go] });
        setTimeout(() => typed.focus(), 0);
      });
      if (!ok) return;
      try {
        await A.resetPassword(u.id, temp);
        UI.modal({ title: 'Temporary password', body: [h('p', null, `Give this temporary password to ${u.name} in person:`), h('div', { class: 'fingerprint', style: { fontSize: '20px', textAlign: 'center' } }, temp),
          h('p', { class: 'muted', style: { fontSize: '13px', marginTop: '12px' } }, 'It is shown only once. They’ll be asked to pick a new password right away.')] });
      } catch (e) { UI.toast(e.message, 'error'); }
    }
    async function removeUser(u) {
      if (!(await UI.confirm({ title: `Remove ${u.name}?`, text: `${u.name} won’t be able to sign in any more. Their messages stay in channels.`, ok: 'Remove', danger: true }))) return;
      try { await A.removeUser(u.id); draw(); schedule('side'); UI.toast(`${u.name} was removed`, 'ok'); } catch (e) { UI.toast(e.message, 'error'); }
    }
    function channels() {
      const list = Array.from(Y.chans.values()).filter(c => c.kind === 'public').sort((a, b) => Y.info(a).name.localeCompare(Y.info(b).name));
      return h('table', { class: 'table' }, h('thead', null, h('tr', null, h('th', null, 'Channel'), h('th', null, 'Description'), h('th', null, ''))),
        h('tbody', null, list.map(c => {
          const info = Y.info(c);
          return h('tr', null, h('td', null, '#' + info.name, info.archived ? [' ', h('span', { class: 'pill grey' }, 'Archived')] : null),
            h('td', { class: 'muted' }, info.description || '—'),
            h('td', { class: 'act' },
              h('button', { class: 'btn btn-sm', onclick: () => { m.close(); channelInfoDialog(c); } }, 'Manage'), ' ',
              c.id !== 'general' ? h('button', { class: 'btn btn-sm', onclick: async () => { try { await A.setChannelOverride(c.id, { archived: !info.archived }); draw(); } catch (e) { UI.toast(e.message, 'error'); } } }, info.archived ? 'Unarchive' : 'Archive') : null));
        })));
    }
    function settings() {
      const err = h('div', { class: 'form-error hidden', role: 'alert' });
      const name = h('input', { class: 'input', id: 'ad-name', value: A.ws.name, maxlength: 40 });
      const lock = h('select', { class: 'select', id: 'ad-lock' }, [0, 5, 10, 15, 30, 60, 120, 240].map(v => h('option', { value: String(v), selected: v === A.autoLockMinutes() }, v ? `${v} minutes` : 'Never')));
      const ok = h('button', { class: 'btn btn-primary' }, 'Save settings');
      ok.addEventListener('click', () => UI.busy(ok, null, async () => {
        const n = name.value.trim();
        if (!n) throw new Error('Workspace name can’t be empty.');
        await A.saveWorkspace({ name: n, autoLockMin: Number(lock.value) });
        UI.toast('Settings saved', 'ok');
      }, err));
      return h('div', null, err,
        h('div', { class: 'field' }, h('label', { for: 'ad-name' }, 'Workspace name'), name),
        h('div', { class: 'field' }, h('label', { for: 'ad-lock' }, 'Auto-lock when idle'), lock, h('div', { class: 'hint' }, 'Signs people out after this long without using the PC. Doesn’t apply where someone ticked “Keep me signed in”.')),
        ok, groupNames(), holidaysSection(), updateSection());
    }
    /** Project board reminders don't count weekends or these days (workspace.json `boardHolidays`, js/board.js). */
    function holidaysSection() {
      const err = h('div', { class: 'form-error hidden', role: 'alert' });
      const today = B.localYmd(Date.now());
      const box = h('textarea', { class: 'input', id: 'ad-hol', rows: '5', placeholder: 'One date per line, e.g.\n2027-01-01\n2027-04-09', spellcheck: 'false', style: { fontFamily: 'inherit', resize: 'vertical' } });
      // past holidays don't matter any more; leave them out so the list stays short
      box.value = B.holidays().filter(d => d >= today).join('\n');
      const btn = h('button', { class: 'btn' }, 'Save holidays');
      btn.addEventListener('click', () => UI.busy(btn, null, async () => {
        // keep the last 90 days of past holidays: reminders for projects waiting since then still skip them
        const recent = B.localYmd(Date.now() - 90 * 864e5);
        await B.saveHolidays(B.holidays().filter(d => d < today && d >= recent).concat(box.value.split(/[\s,]+/)));
        box.value = B.holidays().filter(d => d >= today).join('\n');
        UI.toast('Holidays saved', 'ok');
      }, err));
      return h('div', { class: 'group-names' }, h('h3', null, 'Holidays'), err,
        h('p', { class: 'muted', style: { fontSize: '13px' } }, `Progress reminders on the project boards count working days only: weekends and these dates don’t count. Admins’ morning summary also skips them. Members get a reminder after 1 working day without an update; admins see projects still not updated after ${B.DIGEST_DAYS}.`),
        h('div', { class: 'field' }, h('label', { for: 'ad-hol' }, 'Dates (YYYY-MM-DD)'), box), btn);
    }
    /** Sankyo Village opening hours (workspace.json `village`, js/village.js). */
    function villageSection() {
      const s = VL.settings();
      const err = h('div', { class: 'form-error hidden', role: 'alert' });
      const mode = h('select', { class: 'select', id: 'ad-vmode' },
        [['all', 'Open all day'], ['hours', 'Open only at these times'], ['off', 'Closed']].map(([val, label]) => h('option', { value: val, selected: s.mode === val }, label)));
      const def = [{ from: '12:00', to: '13:00' }, { from: '17:30', to: '19:00' }];
      const rows = [0, 1].map(i => {
        const r = s.hours[i] || (s.hours.length ? { from: '', to: '' } : def[i]);
        const from = h('input', { class: 'input', type: 'time', value: r.from, 'aria-label': `Time ${i + 1}: opens` });
        const to = h('input', { class: 'input', type: 'time', value: r.to, 'aria-label': `Time ${i + 1}: closes` });
        return { from, to, el: h('div', { class: 'row', style: { gap: '8px', marginBottom: '6px' } }, from, h('span', null, 'to'), to) };
      });
      const times = h('div', { class: 'field' }, h('label', null, 'Opening times (this PC’s clock)'), rows.map(r => r.el),
        h('div', { class: 'hint' }, 'Leave the second row empty for one opening time. People in the village when it closes are taken out within 30 seconds; their progress is saved.'));
      const sync = () => { times.hidden = mode.value !== 'hours'; };
      mode.addEventListener('change', sync); sync();
      const btn = h('button', { class: 'btn' }, 'Save village hours');
      btn.addEventListener('click', () => UI.busy(btn, null, async () => {
        const hours = [];
        for (const r of rows) {
          if (!r.from.value && !r.to.value) continue;
          if (!VL.timeOk(r.from.value) || !VL.timeOk(r.to.value) || r.from.value >= r.to.value) throw new Error('Each opening time needs a start and an end, and the end must be later the same day.');
          hours.push({ from: r.from.value, to: r.to.value });
        }
        if (mode.value === 'hours' && !hours.length) throw new Error('Add at least one opening time, or choose Open all day.');
        await A.saveWorkspace({ village: { mode: mode.value, hours } });
        UI.toast('Village hours saved', 'ok');
      }, err));
      return h('div', { class: 'group-names' }, h('h3', null, 'Sankyo Village'), err,
        h('div', { class: 'field' }, h('label', { for: 'ad-vmode' }, 'When the village is open'), mode,
          h('div', { class: 'hint' }, 'When it’s closed, #village chat still works; only the game is hidden.')),
        times, btn);
    }
    function updateSection() {
      const on = !!A.maintenance();
      const msg = h('input', { class: 'input', id: 'ad-maint', maxlength: 200, placeholder: 'Optional message, e.g. “Back in 10 minutes.”' });
      const btn = h('button', { class: on ? 'btn' : 'btn btn-danger' }, icon('refresh'), on ? 'Finish update' : 'Start update');
      btn.addEventListener('click', async () => {
        if (on) { m.close(); return finishUpdate(); }
        if (!(await UI.confirm({ title: 'Start update mode?', ok: 'Disconnect everyone', danger: true,
          text: 'Within a few seconds everyone else sees “Sankyo Chat is being updated” and stops reading or writing the shared drive. Messages they were typing stay on their PC. When you click Finish update, their app reloads with the new files.' }))) return;
        try { await A.setMaintenance(true, msg.value); m.close(); UI.toast('Update mode is on. Now click Open the updater.', 'ok'); schedule('banners'); } catch (e) { UI.toast(e.message, 'error'); }
      });
      return h('div', { class: 'group-names' }, h('h3', null, 'Update the app'),
        h('p', { class: 'muted', style: { fontSize: '13px' } }, on
          ? 'Update mode is on: everyone else is disconnected. Click Open the updater, choose the update package and install it. When the updater says it’s installed, click Finish update.'
          : 'Updating takes three steps: Start update (everyone is told and disconnected, so nobody writes to the share while files change), Open the updater to install the new version, then Finish update. Apps older than 1.9 don’t know update mode: the first time, ask people to reload.'),
        on ? null : h('div', { class: 'field' }, h('label', { for: 'ad-maint' }, 'Message to show'), msg),
        h('div', { class: 'row', style: { gap: '10px', flexWrap: 'wrap' } }, btn, on ? updaterLink('btn btn-primary') : null),
        h('p', { class: 'hint', style: { marginTop: '10px' } }, 'Open the updater does nothing? On this PC, open the SankyoChat folder → update and double-click “Set up updater button” once. When the browser asks to open Windows PowerShell, tick “Always allow” and click Open. The updater is also in that folder: “Update Sankyo Chat”.'));
    }
    function groupNames() {
      const err = h('div', { class: 'form-error hidden', role: 'alert' });
      const inputs = A.teamList().map((t, i) => h('input', { class: 'input', id: 'ad-team' + i, value: t.name, maxlength: 40 }));
      const ok = h('button', { class: 'btn' }, 'Rename groups');
      ok.addEventListener('click', () => UI.busy(ok, null, async () => {
        await A.renameTeams(inputs.map(x => x.value));
        UI.toast('Groups renamed. Everyone stays in their group.', 'ok'); draw();
      }, err));
      return h('div', { class: 'group-names' }, h('h3', null, 'Groups'), err,
        h('p', { class: 'muted', style: { fontSize: '13px' } }, 'Everyone chooses one of these two groups. Renaming keeps everyone in their group.'),
        h('div', { class: 'row', style: { gap: '10px', alignItems: 'flex-end' } },
          inputs.map((x, i) => h('div', { class: 'field', style: { flex: 1, marginBottom: 0 } }, h('label', { for: 'ad-team' + i }, `Group ${i + 1}`), x)), ok));
    }
    function files() {
      const out = h('div');
      const saved = A.ws.appFingerprint;
      const btn = h('button', { class: 'btn' }, icon('shield'), 'Check app files');
      btn.addEventListener('click', () => UI.busy(btn, 'Reading files…', async () => {
        let dir;
        try { dir = await window.showDirectoryPicker({ id: 'sankyo-app', mode: 'read' }); } catch (e) { if (e.name === 'AbortError') return; throw e; }
        const fp = await SC.app.fingerprint(dir);
        const match = saved && saved.hash === fp.hash;
        UI.set(out, 
          h('dl', { class: 'kv' }, h('dt', null, 'Folder'), h('dd', null, dir.name), h('dt', null, 'Files checked'), h('dd', null, String(fp.count)),
            fp.missing.length ? [h('dt', null, 'Missing'), h('dd', null, fp.missing.join(', '))] : null,
            h('dt', null, 'Fingerprint'), h('dd', null, h('div', { class: 'fingerprint' }, fp.pretty))),
          saved ? h('div', { class: 'note ' + (match ? 'note-ok' : 'note-warn') }, icon(match ? 'check' : 'alert'),
            h('div', null, match ? 'The app files match the trusted fingerprint.' : `The app files are different from the trusted fingerprint saved on ${new Date(saved.ts).toLocaleString()} (version ${saved.version}). If you didn’t update the app, someone may have changed it.`)) : null,
          h('div', { style: { marginTop: '12px' } }, h('button', { class: 'btn btn-primary', onclick: async () => {
            try { await A.saveWorkspace({ appFingerprint: { hash: fp.hash, ts: Date.now(), version: SC.VERSION } }); UI.toast('Saved as the trusted fingerprint', 'ok'); draw(); } catch (e) { UI.toast(e.message, 'error'); }
          } }, 'Save as trusted fingerprint')));
      }));
      return h('div', null,
        h('dl', { class: 'kv' }, h('dt', null, 'Running version'), h('dd', null, SC.VERSION),
          h('dt', null, 'Trusted fingerprint'), h('dd', null, saved ? h('div', { class: 'fingerprint' }, saved.hash.match(/.{4}/g).slice(0, 8).join(' ')) : 'Not saved yet'),
          saved ? [h('dt', null, 'Saved'), h('dd', null, `${new Date(saved.ts).toLocaleString()} · version ${saved.version}`)] : null),
        h('p', { class: 'muted', style: { fontSize: '14px' } }, 'Anyone who can change the app’s own files could change the code to capture passwords. Keep the app folder read-only for staff. To check it, pick the SankyoChat folder (the one with index.html) and compare its fingerprint.'),
        btn, out);
    }
    // unsaved role changes: offer to save them when the dialog closes
    const m = UI.modal({ title: 'Admin settings', cls: 'wide', body: [tabs, panel], onClose: async () => {
      if (!owner || !SC.rolesUI.dirty()) { SC.rolesUI.reset(); return; }
      const n = SC.rolesUI.changes().length;
      const save = await UI.confirm({ title: `Save ${n} role change${n === 1 ? '' : 's'}?`, ok: 'Review and save', text: 'You changed roles but didn’t save. If you don’t, the changes are discarded and nobody sees them.' });
      if (save) await SC.rolesUI.review(() => {});
      SC.rolesUI.reset();
    } });
    draw();
  }

  AD.open = adminDialog;

  SC.adminUI = AD;
})(typeof window !== 'undefined' ? window : globalThis);
