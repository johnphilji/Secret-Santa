// The online game. Data lives in Firestore; firestore.rules decides who can read or change what.
//   game/main          host, status (open, drawing, drawn, revealed), round, date, budget
//   secrets/main       invite code, host only
//   lobby/<code>       house names, readable only with the code
//   players/<user>     name, house, and the round they last opened
//   assignments/<user> who that player buys for, readable only by that player
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, connectAuthEmulator, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signInWithCredential, getRedirectResult, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator, doc, collection, onSnapshot, getDoc, getDocFromServer, getDocsFromServer, setDoc, updateDoc, deleteDoc, writeBatch } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

const COLORS = ['#1b7d66', '#c9541f', '#3566c4', '#8746ab', '#a86c00', '#c23565', '#47802f', '#1d7f97', '#8b5a3c', '#5458bd', '#7a6a1a', '#b0447f'];
const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; k.startsWith('on') ? e[k] = v : k === 'css' ? e.style.setProperty('--c', v) : e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.filter(x => x != null && x !== false)); return e;
};
const art = (html, c) => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true" style="color:${c}">${html}</svg>`; return t.content.firstChild; };
const HOUSE = '<path d="M6 19h28v17H6z" fill="currentColor"/><path d="M28 6h5v9h-5z" fill="#8c4a3c"/><path d="M20 4 2 20l3 3L20 10l15 13 3-3z" fill="#dcebf8"/><path d="M17 26h7v10h-7z" fill="#fff3e2"/><path d="M9 24h5v5H9zM27 24h5v5h-5z" fill="#ffd98a"/>';
const GOOGLE = '<path fill="#4285F4" d="M38 20.500c0-1.300-.1-2.500-.3-3.700H20v7h10.100a8.600 8.600 0 0 1-3.700 5.700v4.700h6C36 30.800 38 26.100 38 20.500z"/><path fill="#34A853" d="M20 39c5 0 9.300-1.700 12.400-4.500l-6-4.700c-1.700 1.100-3.800 1.800-6.400 1.800-4.900 0-9-3.300-10.500-7.700H3.300v4.800A18.700 18.700 0 0 0 20 39z"/><path fill="#FBBC05" d="M9.500 23.900a11.200 11.200 0 0 1 0-7.200v-4.800H3.300a18.700 18.700 0 0 0 0 16.800z"/><path fill="#EA4335" d="M20 9c2.800 0 5.200 1 7.200 2.800l5.300-5.300A18 18 0 0 0 20 1.600 18.700 18.700 0 0 0 3.300 11.900l6.200 4.800C11 12.300 15.100 9 20 9z"/>';

/* Small UI tools */
let tt; const toast = (m, ms = 3200) => { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), ms); };
const ask = (title, text, buttons, ...body) => new Promise(done => {
  const d = $('dlg'); $('dh').textContent = title; $('dp').textContent = text; $('dbody').replaceChildren(...body);
  $('dacts').replaceChildren(...buttons.map(([label, value], i) => h('button', { value, class: i === buttons.length - 1 ? 'go' : '' }, label)));
  d.returnValue = ''; d.onclose = () => done(d.returnValue); d.showModal();
});
const sure = async (title, text, yes) => await ask(title, text, [['Cancel', ''], [yes, 'yes']]) === 'yes';
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
let quiet = store.get('quiet') === '1', ac;
const bell = (f, at = 0, vol = .12, len = 1.6) => {
  if (quiet) return;
  try { ac ||= new AudioContext(); ac.resume(); const t = ac.currentTime + at; [[1, 1], [2.76, .35], [5.4, .12]].forEach(([m, v]) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + len / m); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len); }); } catch {}
};
const muteText = () => $('mute').textContent = quiet ? 'Turn sound on' : 'Turn sound off';
$('mute').onclick = () => { quiet = !quiet; store.set('quiet', quiet ? '1' : ''); muteText(); bell(1047); }; muteText();
const day = d => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) : ''; };
const clean = s => s.trim().replace(/\s+/g, ' ').slice(0, 24);
const wait = ms => new Promise(r => setTimeout(r, calm ? Math.min(ms, 300) : ms));
// Runs a save, says so if it is slow, and explains a failure in plain words.
const attempt = async (job, btn) => {
  if (btn) btn.disabled = true;
  const slow = setTimeout(() => toast('Your connection is slow. Keep this page open and it will finish by itself.', 9000), 6000);
  try { await job(); return true; } catch (e) {
    console.warn(e);
    toast(e.code === 'permission-denied' ? 'That is not allowed right now. The list may be closed.' : e.message?.startsWith('!') ? e.message.slice(1) : 'That did not save. Check your connection and try again.', 5000); return false;
  } finally { clearTimeout(slow); if (btn) btn.disabled = false; }
};

/* Invite code, kept through sign-in */
const inHash = /^#join-([a-z0-9]{20,40})$/.exec(location.hash); if (inHash) store.set('code', inHash[1]);
const heldCode = () => inHash?.[1] || store.get('code');
// Google sign-in is most reliable when the page and the sign-in page share one address.
if (location.hostname.endsWith('.web.app')) location.replace(location.href.replace('.web.app', '.firebaseapp.com'));

/* State */
let auth, db, user = null, ready = false, game, me, code, fams = {}, players = [], mine = null, all = null, playing = false, shown = false, editing = false, invite;
const subs = {}, drop = k => { subs[k]?.(); delete subs[k]; };
const isHost = () => !!user && game?.host === user.uid;
const isDrawn = () => ['drawn', 'revealed'].includes(game?.status);
const famList = () => Object.entries(fams).map(([id, f]) => ({ id, ...f })).sort((a, b) => a.c - b.c);
const tone = c => COLORS[(c | 0) % COLORS.length], color = fam => tone(fams[fam]?.c);
const village = () => Scene.village(famList().map(f => ({ id: f.id, name: f.name, color: tone(f.c), people: players.filter(p => p.fam === f.id).map(p => p.name) })));
const inviteLink = () => location.origin + location.pathname + '#join-' + code;

// Listen to data once, ignoring our own writes until the server has accepted them.
const listen = (key, ref, next) => {
  if (subs[key]) return;
  subs[key] = onSnapshot(ref, { includeMetadataChanges: true }, s => {
    if (s.metadata.hasPendingWrites || (s.metadata.fromCache && !(s.docs ? s.size : s.exists()))) return;
    next(s);
  }, e => { console.warn(key, e.code); delete subs[key]; if (key === 'game' || key === 'me') failed(); });
};
const sync = () => {
  if (!user) return;
  listen('game', doc(db, 'game/main'), s => { const was = game?.status; game = s.exists() ? s.data() : null; if (game?.status !== 'revealed') { drop('all'); all = null; } onGame(was); });
  if (!game) return;
  listen('me', doc(db, 'players', user.uid), s => {
    const had = me; me = s.exists() ? s.data() : null; if (me) code = me.code;
    if (had && !me && !isHost()) { drop('players'); drop('lobby'); players = []; invite = undefined; village(); }
    loadGift(); sync(); render();
  });
  if (isHost()) listen('secret', doc(db, 'secrets/main'), s => { code = s.data()?.code; sync(); render(); });
  if (code && (me || isHost())) {
    listen('lobby', doc(db, 'lobby', code), s => { fams = s.data()?.fams || {}; village(); render(); });
    listen('players', collection(db, 'players'), s => { players = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name)); village(); render(); });
  }
  if (game.status === 'revealed' && (me || isHost())) listen('all', collection(db, 'assignments'), s => { all = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.round === game.round); render(); });
};
const loadGift = async () => {
  if (!me || !isDrawn()) { mine = null; return; }
  const u = user, round = game.round;
  for (let t = 0; t < 5 && mine?.round !== round; t++) {
    try { const s = await getDoc(doc(db, 'assignments', u.uid)); if (user !== u || game?.round !== round) return; if (s.exists() && s.data().round === round) { mine = s.data(); render(); return; } } catch (e) { console.warn('gift', e.code); }
    await new Promise(r => setTimeout(r, 1500 * (t + 1)));
  }
};
// Everyone who has the page open sees the globe shake at the same moment.
const onGame = async was => {
  sync(); if (isDrawn()) loadGift();
  if (game?.status === 'drawn' && ['open', 'drawing'].includes(was) && (me || isHost())) {
    await storm();
    for (let i = 0; me && i < 40 && mine?.round !== game?.round; i++) await new Promise(r => setTimeout(r, 250));
    if (game?.status === 'drawn' && me && mine) return openGift();
  }
  if (game?.status === 'open' && shown && !playing) back(); // reopened while somebody was looking at a gift
  render();
};

/* Full-screen moments */
const letters = who => [h('span', { style: 'position:absolute;opacity:0;pointer-events:none;animation:none;font-size:1px' }, who), ...who.split(/(?<=\s)/).map((w, wi, arr) => {
  const off = arr.slice(0, wi).join('').length;
  return h('i', { 'aria-hidden': 'true', style: 'font-style:normal;display:inline-block' }, ...[...w].map((c, i) => h('span', { style: `animation-delay:${.45 + (off + i) * .07}s` }, c)));
})];
const show = (title, text, who = '', more = '', acts = []) => { shown = true; document.body.classList.add('away'); $('sh').textContent = title; $('sp').textContent = text; $('more').textContent = more; $('acts').replaceChildren(...acts); $('who').replaceChildren(...(who ? letters(who) : [])); };
const back = () => { shown = false; document.body.classList.remove('away'); Scene.mode('setup', $('hole')); };
const storm = async () => {
  if (playing) return; playing = true; if ($('dlg').open) $('dlg').close();
  show('Shaking the globe', 'It is happening for everyone right now.'); Scene.mode('storm', $('stage')); Scene.storm(true);
  [0, .25, .5, .75, 1.1, 1.35, 1.6, 2, 2.3, 2.6, 3, 3.2, 3.4, 3.6].forEach((t, i) => bell([784, 988, 1175, 1568, 1319][i % 5], calm ? i * .03 : t, .05, .8));
  await wait(1900); $('sh').textContent = 'Keeping siblings apart'; $('sp').textContent = 'Checking every house in the village.';
  await wait(1900); $('sh').textContent = `Wrapping ${players.length} secrets`; $('sp').textContent = 'Yours is nearly ready.';
  await wait(1500); $('flash').classList.add('on'); bell(1047); bell(1568, .12); bell(2093, .24, .1); setTimeout(() => $('flash').classList.remove('on'), 1400);
  await wait(240); Scene.storm(false); playing = false; back(); scrollTo(0, 0);
};
const openGift = () => {
  if (!me || mine?.round !== game.round) { loadGift(); return toast('Your gift is still being wrapped. Try again in a moment.'); }
  Scene.wrap(color(me.fam)); Scene.mode('gift', $('stage'));
  show(`${me.name}, this is for you`, 'Make sure nobody else can see your screen.', '', '', [h('button', { class: 'white', id: 'open', onclick: reveal }, 'Unwrap it'), h('button', { class: 'text', onclick: close }, 'Later')]); $('open').focus({ preventScroll: true });
};
const close = () => { back(); render(); };
const factText = () => [day(game.date) && `Swap day is ${day(game.date)}.`, game.budget && `Budget: ${game.budget}.`].filter(Boolean).join(' ');
const reveal = () => {
  Scene.unwrap(); [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => bell(f, i * .09, .11, 2.2));
  show('You are the Secret Santa for', '', mine.to, factText(), [h('button', { class: 'white', id: 'shut', onclick: close }, 'Got it, hide it')]); $('shut').focus({ preventScroll: true });
  if (me.opened !== game.round) updateDoc(doc(db, 'players', user.uid), { opened: game.round }).catch(e => console.warn('opened', e.code));
};

/* Signing in */
const inApp = /FBAN|FBAV|Instagram|Line\/|; wv\)/i.test(navigator.userAgent);
const signIn = async e => {
  const p = new GoogleAuthProvider(), b = e.currentTarget; p.setCustomParameters({ prompt: 'select_account' }); b.disabled = true;
  try { await signInWithPopup(auth, p); } catch (x) {
    console.warn(x.code);
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(x.code)) return signInWithRedirect(auth, p);
    const off = 'Google sign-in is not turned on for this site yet.';
    const why = { 'auth/operation-not-allowed': off, 'auth/configuration-not-found': off, 'auth/unauthorized-domain': 'This address is not allowed to use Google sign-in.', 'auth/network-request-failed': 'No connection. Check your internet and try again.' }[x.code];
    if (why) toast(why, 6000); else if (!/cancelled|closed/.test(x.code)) toast('Sign-in did not work. Please try again.', 5000);
  }
  b.disabled = false;
};
const account = () => h('div', { class: 'who' }, 'Signed in as ' + (user.displayName || user.email || 'you'), h('button', { class: 'text', onclick: async () => { if (await sure('Sign out?', 'You can sign back in with the same Google account and nothing is lost.', 'Sign out')) signOut(auth); } }, 'Sign out'));
const failed = () => $('panel').replaceChildren(h('h2', {}, 'The game could not load'), h('p', {}, 'Check your internet connection, then try again. Nothing has been lost.'), h('button', { class: 'main', onclick: () => location.reload() }, 'Try again'));

/* Screens */
const signedOutView = () => [h('h2', {}, 'Join the game'), h('p', {}, 'Sign in so your secret stays yours. Only your Google account can open your gift.'),
  inApp && h('div', { class: 'hint bad' }, 'Google blocks sign-in inside chat apps. Open this page in Chrome or Safari from the menu at the top.'),
  h('button', { class: 'google', onclick: signIn }, art(GOOGLE, ''), 'Sign in with Google'),
  h('p', { style: 'font-size:15px' }, 'The other players see the name you type and the name on your Google account. They never see your email.')];

const create = e => attempt(async () => {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789', c = Array.from({ length: 24 }, () => abc[SantaDraw.rand(32)]).join(''), b = writeBatch(db);
  b.set(doc(db, 'game/main'), { host: user.uid, status: 'open', round: 0, date: new Date().getFullYear() + '-12-25', budget: '' });
  b.set(doc(db, 'secrets/main'), { code: c }); b.set(doc(db, 'lobby', c), { fams: {} }); await b.commit();
}, e.currentTarget);
const createView = () => [h('h2', {}, 'Start the game'), h('p', {}, 'Nobody has set this up yet. Whoever presses the button becomes the host, adds the houses and shakes the globe.'), h('button', { class: 'main', id: 'create', onclick: create }, 'I am the host'), account()];

const joinForm = edit => {
  const opts = famList(); let pick = edit ? me.fam : opts.length === 1 ? opts[0].id : '';
  const name = h('input', { id: 'myname', maxlength: 24, autocomplete: 'given-name', value: edit ? me.name : (user.displayName || '').split(' ')[0] });
  const submit = async e => {
    e.preventDefault(); const n = clean(name.value); if (!n) return name.focus(); if (!pick) return toast('Choose your house first');
    if (players.some(p => p.id !== user.uid && p.name.toLowerCase() === n.toLowerCase())) return toast(`There is already a ${n}. Add an initial to tell you apart.`);
    const ref = doc(db, 'players', user.uid), c = isHost() ? code : heldCode();
    if (await attempt(() => edit ? updateDoc(ref, { name: n, fam: pick }) : setDoc(ref, { name: n, fam: pick, code: c, acct: user.displayName || '', opened: 0 }), e.submitter)) { editing = false; bell(1319, 0, .06, .7); bell(1568, .1, .06, .9); render(); }
  };
  return h('form', { class: 'box', id: 'join', onsubmit: submit }, h('label', { class: 'f' }, 'Your name', name),
    h('fieldset', { class: 'pick' }, h('legend', {}, 'Your house (the same one as your brothers and sisters)'), ...opts.map(f => h('label', { css: tone(f.c) }, h('input', { type: 'radio', name: 'fam', id: 'r-' + f.id, value: f.id, checked: f.id === pick, onchange: () => pick = f.id }), art(HOUSE, tone(f.c)), f.name))),
    h('button', { class: 'main' }, edit ? 'Save' : 'Join the game'), edit && h('button', { type: 'button', onclick: () => { editing = false; render(); } }, 'Cancel'));
};
const joinView = () => {
  if (game.status !== 'open') return [h('h2', {}, 'The names are already drawn'), h('p', {}, 'This Google account is not in the game. If you joined with a different account, sign out and use that one. Otherwise ask the host to reopen the list.'), account()];
  const c = heldCode();
  if (!c || invite === 'bad') return [h('h2', {}, 'You need the invite link'), h('p', {}, 'This game is only for the cousins. Open the full link the host sent you, and you can join from there.'), account()];
  if (invite === undefined) { invite = null; getDocFromServer(doc(db, 'lobby', c)).then(s => { invite = s.exists() ? 'ok' : 'bad'; fams = s.data()?.fams || {}; village(); render(); }, () => { invite = undefined; failed(); }); }
  if (!invite) return [h('h2', {}, 'One moment'), h('p', {}, 'Opening your invite.')];
  if (!famList().length) return [h('h2', {}, 'Almost ready'), h('p', {}, 'The host is still adding the houses. Try again in a minute.'), h('button', { class: 'main', onclick: () => { invite = undefined; render(); } }, 'Try again'), account()];
  return [h('h2', {}, 'Who are you?'), joinForm(false), account()];
};

const note = () => {
  const c = SantaDraw.check(players), n = players.length;
  if (c.why === 'few') return ['Waiting for at least two cousins from different houses.', false];
  if (!c.ok) return [`The ${fams[c.fam]?.name} house has ${c.size} of the ${n} players, so some siblings would have to draw each other. You need ${c.short} more from other houses.`, false];
  if (n === 2) return ['With two players, each simply gives to the other. Wait for a third to keep it secret.', true];
  return [n % 2 ? `${n} cousins are in. An odd number is fine, because the draw makes a circle instead of pairs.` : `${n} cousins are in.`, true];
};
const editPlayer = async p => {
  const name = h('input', { id: 'pname', maxlength: 24, value: p.name }), sel = h('select', { id: 'pfam' }, ...famList().map(f => h('option', { value: f.id, selected: f.id === p.fam }, f.name)));
  const r = await ask(p.name, p.acct ? `Signed in to Google as ${p.acct}. If you don't know this person, remove them.` : 'This Google account has no name.', [['Remove', 'remove'], ['Cancel', ''], ['Save', 'save']], h('label', { class: 'f', style: 'margin-top:14px' }, 'Name', name), h('label', { class: 'f', style: 'margin-top:12px' }, 'House', sel));
  if (r === 'remove') attempt(() => deleteDoc(doc(db, 'players', p.id)));
  if (r === 'save' && clean(name.value)) attempt(() => updateDoc(doc(db, 'players', p.id), { name: clean(name.value), fam: sel.value }));
};
const chips = (f, host) => {
  const ps = players.filter(p => p.fam === f.id);
  return h('div', { class: 'kids' }, ...ps.map(p => host && game.status === 'open' ? h('button', { class: 'kid', css: tone(f.c), 'aria-label': 'Edit ' + p.name, onclick: () => editPlayer(p) }, p.name)
    : h('span', { class: 'kid plain', css: tone(f.c) }, p.name, isDrawn() && h('small', {}, p.opened === game.round ? 'opened' : 'not opened'))), !ps.length && h('span', { style: 'color:var(--soft)' }, 'Nobody yet'));
};
const saveFams = f => setDoc(doc(db, 'lobby', code), { fams: f });
const houses = host => famList().map(f => {
  const edit = host && game.status === 'open';
  return h('div', { class: 'fam' }, h('div', { class: 'top' }, art(HOUSE, tone(f.c)),
    edit ? h('input', { id: 'h-' + f.id, value: f.name, maxlength: 24, 'aria-label': 'House name', onchange: e => { const n = clean(e.target.value); if (n && n !== f.name) attempt(() => saveFams({ ...fams, [f.id]: { name: n, c: f.c } })); } }) : h('b', { style: 'font-size:18px;flex:1' }, f.name),
    edit && !players.some(p => p.fam === f.id) && h('button', { class: 'x', 'aria-label': `Remove the ${f.name} house`, onclick: () => { const { [f.id]: gone, ...rest } = fams; attempt(() => saveFams(rest)); } }, '×')), chips(f, host));
});
const addHouse = e => {
  e.preventDefault(); const i = $('newfam'), n = clean(i.value); if (!n) return i.focus();
  if (famList().some(f => f.name.toLowerCase() === n.toLowerCase())) return toast(`There is already a ${n} house`);
  const used = famList().map(f => f.c); let c = 0; while (used.includes(c)) c++;
  i.value = ''; attempt(() => saveFams({ ...fams, ['f' + Date.now().toString(36)]: { name: n, c } }));
};
const shareInvite = async () => {
  const text = `Join our Secret Santa: ${inviteLink()}`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { return await navigator.share({ text }); } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); toast('Invite copied. Paste it in your cousins group.'); } catch { ask('Copy this invite', '', [['Done', '']], h('input', { value: text, readonly: true, 'aria-label': 'Invite' })); }
};
const draw = async e => {
  const b = e.currentTarget, ref = doc(db, 'game/main');
  if (game.status === 'open' && !await sure(`Shake the globe for ${players.length} cousins?`, 'The list closes and everyone gets their name right away. Check that nobody is missing.', 'Shake it')) return;
  attempt(async () => {
    // Close the list first, then read it fresh, so nobody can slip in half way.
    if (game.status !== 'drawing') await updateDoc(ref, { status: 'drawing' });
    const round = (await getDocFromServer(ref)).data().round + 1;
    const ps = (await getDocsFromServer(collection(db, 'players'))).docs.map(d => ({ id: d.id, name: d.data().name, fam: d.data().fam }));
    const c = SantaDraw.circle(ps);
    if (!c) { await updateDoc(ref, { status: 'open' }); throw new Error('!The list just changed and siblings can no longer be kept apart. Check the houses.'); }
    const w = writeBatch(db); // saved all together, or not at all
    c.forEach((p, i) => { const to = c[(i + 1) % c.length]; w.set(doc(db, 'assignments', p.id), { to: to.name, toId: to.id, round }); });
    w.update(ref, { status: 'drawn', round }); await w.commit();
  }, b);
};
const setting = (k, v) => attempt(() => updateDoc(doc(db, 'game/main'), { [k]: v }));
const details = () => h('div', { class: 'two' }, h('label', {}, 'Swap day', h('input', { type: 'date', id: 'date', value: game.date || '', onchange: e => setting('date', e.target.value) })), h('label', {}, 'Budget', h('input', { id: 'budget', value: game.budget || '', maxlength: 24, placeholder: 'Optional', onchange: e => setting('budget', e.target.value.trim()) })));
const facts = () => factText() && h('p', {}, factText());
const leave = async () => { if (await sure('Leave the game?', 'You can join again until the globe is shaken.', 'Leave')) attempt(() => deleteDoc(doc(db, 'players', user.uid))); };
const mineBox = () => editing ? joinForm(true) : h('div', { class: 'who' }, `You are in as ${me.name}.`, h('span', {}, h('button', { class: 'text', onclick: () => { editing = true; render(); } }, 'Change'), h('button', { class: 'text', onclick: leave }, 'Leave')));

const hostOpen = () => {
  const [msg, ok] = note(), has = famList().length;
  return [h('h2', {}, has ? 'Invite your cousins' : 'Add the houses'), h('p', {}, 'One house for each set of brothers and sisters. People in the same house never draw each other.'), ...houses(true),
    has < 12 && h('form', { class: 'add', onsubmit: addHouse }, h('input', { id: 'newfam', placeholder: 'New house, such as a family name', 'aria-label': 'New house name', maxlength: 24, autocomplete: 'off' }), h('button', {}, 'Add')),
    has && h('div', { class: 'box' }, h('b', {}, 'Invite link'), h('span', {}, 'Send this to the cousins only. Anyone who has it can join. If a stranger appears, tap their name to remove them.'), h('button', { id: 'share', onclick: shareInvite }, 'Share the invite')),
    ...(has ? me ? [mineBox()] : [h('b', {}, 'Are you playing too?'), joinForm(false)] : []), details(),
    has && h('div', { class: ok || players.length < 2 ? 'hint' : 'hint bad' }, msg), has && h('button', { class: 'main', id: 'go', disabled: !ok, onclick: draw }, 'Shake the globe'), account()];
};
const hostDrawing = () => [h('h2', {}, 'Finish the shake'), h('p', {}, 'The list is closed, but the names were not handed out yet. This can happen if the connection dropped.'), h('button', { class: 'main', onclick: draw }, 'Shake the globe'), h('button', { onclick: e => attempt(() => updateDoc(doc(db, 'game/main'), { status: 'open' }), e.currentTarget) }, 'Go back to the list'), account()];
const waiting = () => [h('h2', {}, `You're in, ${me.name}`), h('div', { class: 'hint' }, game.status === 'drawing' ? 'The globe is about to shake.' : 'When the host shakes the globe, your gift appears here. You can close this page and open the same link later.'), facts(), ...houses(false), game.status === 'open' && mineBox(), account()];
const chain = () => {
  const by = new Map(all.map(a => [a.id, a])), seq = [], nm = id => players.find(p => p.id === id); let at = all[0];
  do { seq.push(at.id); at = by.get(at.toId); } while (at && at !== all[0] && seq.length <= all.length); seq.push(all[0].id);
  return h('ol', { id: 'chain' }, ...seq.map((id, i) => h('li', { css: color(nm(id)?.fam) }, i ? h('span', { 'aria-label': 'gives to' }, '→') : null, h('b', {}, nm(id)?.name || '?'))));
};
const revealAll = async () => { if (await sure('Show everyone the whole circle?', 'All players will see who gave to whom. Do this only after the gifts are swapped.', 'Show everyone')) setting('status', 'revealed'); };
const reopen = async () => { if (await sure('Reopen the list?', 'The current names are cancelled, and everyone gets a new name at the next shake. Warn anyone who has already bought a gift.', 'Reopen')) setting('status', 'open'); };
const drawnView = () => {
  const left = players.filter(p => p.opened !== game.round).length, out = game.status === 'revealed';
  return [h('h2', {}, out ? 'The secret is out' : me ? 'Your gift is ready' : 'The names are drawn'),
    me && h('button', { class: 'main', id: 'mygift', onclick: openGift }, me.opened === game.round ? 'See my name again' : 'Open my gift'), facts(),
    all?.length ? chain() : h('p', {}, left ? `${left} of ${players.length} still have to open theirs.` : 'Everyone has opened their gift.'), ...houses(false),
    isHost() && h('div', { class: 'links' }, !out && h('button', { class: 'text', id: 'all', onclick: revealAll }, 'Show everyone who gave to whom'), h('button', { class: 'text', id: 'reopen', onclick: reopen }, 'Reopen the list')), account()];
};

const view = () => !user ? signedOutView() : game === null ? createView() : !game || me === undefined ? null
  : isDrawn() && (me || isHost()) ? drawnView()
  : isHost() ? (code ? game.status === 'drawing' ? hostDrawing() : hostOpen() : null) : me ? waiting() : joinView();
const render = () => {
  if (!ready || playing) return; const v = view(); if (!v) return;
  // Keep whatever is being typed when someone else's change redraws the panel.
  const p = $('panel'), act = document.activeElement, focus = p.contains(act) && act.id;
  const typed = [...p.querySelectorAll('input:not([type=radio])')].filter(i => i === act || i.id === 'myname' || i.id === 'newfam').map(i => [i.id, i.value]), picked = p.querySelector('input[type=radio]:checked')?.id;
  p.replaceChildren(...v.filter(x => x instanceof Node));
  for (const [id, value] of typed) if ($(id)) $(id).value = value;
  if (picked && $(picked) && !$(picked).checked) $(picked).click();
  if (focus) $(focus)?.focus({ preventScroll: true });
};

/* Start */
addEventListener('offline', () => toast('You are offline. The page will catch up by itself.', 6000));
addEventListener('online', () => toast('Back online'));
const start = async () => {
  const test = location.hostname === 'localhost' && new URLSearchParams(location.search).get('as'); // local testing only
  let cfg; if (test) cfg = { apiKey: 'test', projectId: 'demo-santa', authDomain: 'localhost' };
  else try { cfg = await (await fetch('/__/firebase/init.json')).json(); } catch {}
  if (!cfg?.apiKey) return $('panel').replaceChildren(h('h2', {}, 'Not connected yet'), h('p', {}, 'This page has no Firebase project behind it. Follow the steps in SETUP.md to put it online.'));
  const app = initializeApp(cfg); auth = getAuth(app); db = getFirestore(app);
  if (test) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8180);
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: test, email: test + '@example.com', name: test + ' Test', email_verified: true })));
  } else getRedirectResult(auth).catch(() => toast('Sign-in did not work. Please try again.', 5000));
  onAuthStateChanged(auth, u => {
    Object.keys(subs).forEach(drop);
    user = u; game = me = code = invite = undefined; fams = {}; players = []; mine = all = null; editing = false; ready = true; if (shown) back(); village();
    if (!u) return render();
    $('panel').replaceChildren(h('h2', {}, 'One moment'), h('p', {}, 'Finding the game.')); sync();
    setTimeout(() => { if (user === u && game === undefined) failed(); }, 15000);
  });
};
start();
