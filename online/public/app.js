// The online game. Data lives in Firestore; firestore.rules decides who can read or change what.
//   game/main          host, status (open, drawing, drawn, revealed), round, date, budget
//   secrets/main       invite code, host only
//   lobby/<code>       house names, readable only with the code
//   players/<user>     name, house, and the round they last opened
//   assignments/<user> who that player buys for, readable only by that player
//   wishes/<user>      that player's wish list, readable only by them and whoever drew them
//   notes/<user>       an unsigned note to that player from whoever drew them
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, connectAuthEmulator, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signInWithCredential, getRedirectResult, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator, doc, collection, onSnapshot, getDoc, getDocFromServer, getDocsFromServer, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, deleteField } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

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
const day = d => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) : ''; };
// Tidy a typed name: no invisible characters or doubled spaces, at most 24 long without cutting an emoji in half.
const clean = s => {
  const t = s.normalize('NFC').replace(/[\u0000-\u001f\u007f\u200b\u2060\ufeff\u202a-\u202e\u2066-\u2069]/g, ' ').trim().replace(/\s+/g, ' ');
  let out = ''; for (const c of t) { if (out.length + c.length > 24) break; out += c; }
  return /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(out) ? out.trim() : '';
};
const same = (a, b) => a.normalize('NFKC').toLocaleLowerCase() === b.normalize('NFKC').toLocaleLowerCase();
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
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
const inHash = /#join-([a-z0-9]{24})/.exec(location.hash); if (inHash) store.set('code', inHash[1]);
addEventListener('hashchange', () => { if (/#join-[a-z0-9]{24}/.test(location.hash)) location.reload(); });
const heldCode = () => inHash?.[1] || store.get('code');
// Google sign-in is most reliable when the page and the sign-in page share one address.
if (location.hostname.endsWith('.web.app')) location.replace(location.href.replace('.web.app', '.firebaseapp.com'));

/* State */
let auth, db, user = null, ready = false, game, me, code, fams = {}, players = [], mine = null, all = null, playing = false, shown = false, editing = false, invite, wish = '', theirWish = null, noteIn = '', noteOut = '', extraRound = null, tale = null;
const subs = {}, drop = k => { subs[k]?.(); delete subs[k]; };
const isHost = () => !!user && game?.host === user.uid;
const isDrawn = () => ['drawn', 'revealed'].includes(game?.status);
const famList = () => Object.entries(fams).map(([id, f]) => ({ id, ...f })).sort((a, b) => a.c - b.c);
const tone = c => COLORS[(c | 0) % COLORS.length], color = fam => tone(fams[fam]?.c);
const village = () => Scene.village(famList().map(f => ({ id: f.id, name: f.name, color: tone(f.c), people: players.filter(p => p.fam === f.id).map(p => p.name) })));
// Two cousins can share a name, so wherever that could confuse someone the house is added.
const houseOf = p => fams[p?.fam]?.name || '';
const label = p => !p ? '?' : players.some(q => q.id !== p.id && same(q.name, p.name)) && houseOf(p) ? `${p.name} (${houseOf(p)})` : p.name;
const twinOf = p => players.find(q => q.id !== p.id && same(q.name, p.name));
// The reason this list can't be drawn yet, or '' when it can. Used on screen and again on the locked list.
const problem = (ps, fs) => {
  const lost = ps.find(p => !fs[p.fam]); if (lost) return `${lost.name} has no house. Tap their name and choose one.`;
  for (const p of ps) if (ps.some(q => q.id !== p.id && q.fam === p.fam && same(q.name, p.name))) return `There are two players called ${p.name} in the ${fs[p.fam].name} house. If it is one person who joined twice, remove one. If not, add an initial to tell them apart.`;
  const c = SantaDraw.check(ps);
  if (c.why === 'few') return 'Waiting for at least two cousins from different houses.';
  return c.ok ? '' : `The ${fs[c.fam].name} house has ${c.size} of the ${ps.length} players, so some siblings would have to draw each other. You need ${c.short} more from other houses.`;
};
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
  extras();
  if (game.status === 'revealed' && (me || isHost())) listen('all', collection(db, 'assignments'), s => { all = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.round === game.round); render(); });
};
// The wish lists and notes this player may see. Each is dropped as soon as the draw it belongs to is gone.
const extras = () => {
  if (me) listen('wish', doc(db, 'wishes', user.uid), s => { wish = s.data()?.text || ''; render(); });
  const now = me && isDrawn() ? game.round : null;
  if (extraRound !== now) { ['noteIn', 'noteOut', 'theirWish'].forEach(drop); noteIn = noteOut = ''; theirWish = null; extraRound = now; }
  if (now === null) return;
  listen('noteIn', doc(db, 'notes', user.uid), s => { const d = s.data(), t = d?.round === game?.round ? d.text : ''; if (t && t !== noteIn && subs.heard) { toast('Your Secret Santa sent you a note'); Sound.play('join'); } noteIn = t; subs.heard = () => {}; render(); });
  if (mine?.round !== now) return;
  listen('theirWish', doc(db, 'wishes', mine.toId), s => { theirWish = s.data()?.text || ''; if ($('towish')) $('towish').textContent = wishLine(); });
  listen('noteOut', doc(db, 'notes', mine.toId), s => { const d = s.data(); noteOut = d?.round === game?.round ? d.text : ''; });
};
const loadGift = async () => {
  if (!me || !isDrawn()) { mine = null; return; }
  const u = user, round = game.round;
  for (let t = 0; t < 5 && mine?.round !== round; t++) {
    try { const s = await getDoc(doc(db, 'assignments', u.uid)); if (user !== u || game?.round !== round) return; if (s.exists() && s.data().round === round) { mine = s.data(); extras(); render(); return; } } catch (e) { console.warn('gift', e.code); }
    await new Promise(r => setTimeout(r, 1500 * (t + 1)));
  }
};
// Everyone who has the page open sees the globe shake at the same moment.
const onGame = async was => {
  sync(); if (isDrawn()) loadGift();
  if (tale && game?.status !== 'revealed') tale.stop();
  if (game?.status === 'revealed' && was === 'drawn' && (me || isHost())) {
    // A phone on a weak signal keeps asking for a while
    for (let i = 0; i < 160 && game?.status === 'revealed' && !ringOrder(); i++) { if (i % 8 === 7) sync(); await new Promise(r => setTimeout(r, 250)); }
    if (game?.status === 'revealed' && ringOrder()) { if ($('dlg').open) $('dlg').close(); return finale(); }
  }
  if (game?.status === 'drawn' && ['open', 'drawing'].includes(was) && (me || isHost())) {
    await storm();
    for (let i = 0; me && i < 40 && mine?.round !== game?.round; i++) await new Promise(r => setTimeout(r, 250));
    if (game?.status === 'drawn' && me && mine) return openGift();
  }
  if (game?.status === 'open' && shown && !playing) back(); // reopened while somebody was looking at a gift
  render();
};

/* Full-screen moments */
const glyphs = w => /\p{Script=Arabic}/u.test(w) ? [w] : window.Intl?.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(w)].map(x => x.segment) : /^[\x20-\u024f]*$/.test(w) ? [...w] : [w];
const letters = who => [h('span', { style: 'position:absolute;opacity:0;pointer-events:none;animation:none;font-size:1px' }, who), ...who.split(/(?<=\s)/).map((w, wi, arr) => {
  const off = arr.slice(0, wi).join('').length;
  return h('i', { 'aria-hidden': 'true', style: 'font-style:normal;display:inline-block' }, ...glyphs(w).map((c, i) => h('span', { style: `animation-delay:${.45 + (off + i) * .07}s` }, c)));
})];
const show = (title, text, who = '', more = '', acts = []) => { shown = true; document.body.classList.add('away'); $('sh').textContent = title; $('sp').textContent = text; $('more').replaceChildren(...[more].flat().filter(Boolean).map(m => m instanceof Node ? m : h('p', {}, m))); $('acts').replaceChildren(...acts); $('who').replaceChildren(...(who ? letters(who) : [])); $('who').classList.toggle('tall', /[^\u0000-\u024f]/.test(who)); };
const back = () => { shown = false; document.body.classList.remove('away', 'tale'); Fireworks.stop(); Confetti.stop(); Scene.mode('setup', $('hole')); };
const storm = async () => {
  if (playing) return; playing = true; if ($('dlg').open) $('dlg').close();
  show('Shaking the globe', 'It is happening for everyone right now.'); Scene.mode('storm', $('stage')); Scene.storm(true);
  Sound.duck(.12, 9); Sound.play(calm ? 'join' : 'storm');
  await wait(1900); $('sh').textContent = 'Keeping siblings apart'; $('sp').textContent = 'Checking every house in the village.';
  await wait(1900); $('sh').textContent = `Wrapping ${players.length} secrets`; $('sp').textContent = 'Yours is nearly ready.';
  await wait(1500); $('flash').classList.add('on'); setTimeout(() => $('flash').classList.remove('on'), 1400);
  await wait(240); Scene.storm(false); playing = false; back(); scrollTo(0, 0);
};
const openGift = () => {
  if (!me || mine?.round !== game.round) { loadGift(); return toast('Your gift is still being wrapped. Try again in a moment.'); }
  Scene.wrap(color(me.fam)); Scene.mode('gift', $('stage')); if (!calm) Sound.play('land');
  show(`${me.name}, this is for you`, 'Make sure nobody else can see your screen.', '', '', [h('button', { class: 'white', id: 'open', onclick: reveal }, 'Unwrap it'), h('button', { class: 'text', onclick: close }, 'Later')]); $('open').focus({ preventScroll: true });
};
const close = () => { back(); render(); };
const daysLeft = () => { if (!day(game.date)) return ''; const n = Math.round((new Date(game.date + 'T00:00') - new Date(today() + 'T00:00')) / 864e5); return n > 1 ? `${n} days to go.` : n === 1 ? 'That is tomorrow.' : n === 0 ? 'That is today.' : ''; };
const factText = () => [day(game.date) && `Swap day ${game.date < today() ? 'was' : 'is'} ${day(game.date)}.`, daysLeft(), game.budget && `Budget: ${game.budget}.`].filter(Boolean).join(' ');
const wishLine = () => theirWish ? `${mine.to}'s wish list: ${theirWish}` : `${mine.to} has not written a wish list yet. Look again later.`;
const writeNote = async () => {
  const t = h('textarea', { id: 'note-text', maxlength: 200, 'aria-label': 'Your note', placeholder: 'Give a clue, or just say hello' }); t.value = noteOut;
  const round = mine.round, to = mine.toId, yes = await ask(`A note to ${mine.to}`, 'They will see it in the game as a note from their Secret Santa. It never says who you are, so do not sign it.', [['Cancel', ''], ['Send', 'send']], t);
  if (yes === 'send' && await attempt(() => setDoc(doc(db, 'notes', to), { text: t.value.trim().slice(0, 200), round }))) toast(t.value.trim() ? 'Note sent. They will not know it was you.' : 'Note removed');
};
const reveal = async () => {
  // The gift strains at the lid first, so the name is worth waiting for.
  const round = mine.round; Scene.charge(); Sound.hush('storm'); Sound.duck(.15, 8); if (!calm) Sound.play('charge');
  show('Here it comes', ''); try { navigator.vibrate?.([30, 220, 40, 180, 50, 140, 60, 90, 80]); } catch {}
  await wait(1900); if (!shown || !isDrawn() || mine?.round !== round || $('sh').textContent !== 'Here it comes') return;
  Scene.unwrap(); Fireworks.start(5200); try { navigator.vibrate?.(220); } catch {} Sound.duck(.3, 5); Sound.play('unwrap');
  const home = houseOf(players.find(p => p.id === mine.toId));
  show('You are the Secret Santa for', '', mine.to, [[home && `${mine.to} is in the ${home} house.`, factText()].filter(Boolean).join(' '), h('p', { id: 'towish' }, wishLine())],
    [h('button', { class: 'white', id: 'shut', onclick: close }, 'Got it, hide it'), game.status === 'drawn' && h('button', { class: 'text', id: 'write', onclick: writeNote }, 'Send a secret note')].filter(Boolean)); $('shut').focus({ preventScroll: true });
  if (me.opened !== game.round) updateDoc(doc(db, 'players', user.uid), { opened: game.round }).catch(e => console.warn('opened', e.code));
};

$('gl').addEventListener('click', () => { if (shown) $('open')?.click(); }); // tapping the gift works too

/* The finale: after the swap, everyone watches the circle light up one gift at a time */
const ringOrder = () => {
  if (!all?.length) return null; const by = new Map(all.map(a => [a.id, a])), seq = []; let at = all[0];
  while (at && seq.length < all.length && !seq.includes(at)) { seq.push(at); at = by.get(at.toId); }
  return seq.length === all.length && at === all[0] ? seq : null;
};
const guessKey = () => `guess-${user.uid}-${game.round}`;
const placeRing = () => { const r = $('orb').getBoundingClientRect(), s = $('stage').getBoundingClientRect(), u = Math.min(r.height / 5.5, r.width / 5.2), d = u * 2.62 * 2.5, e = $('ring').style; e.width = e.height = d + 'px'; e.left = r.left - s.left + r.width / 2 - d / 2 + 'px'; e.top = r.height - 2.5 * u - d / 2 + 'px'; };
addEventListener('resize', () => { if (tale) placeRing(); });
// Keeps the phone's screen on during the show. Phones that cannot do this simply carry on.
let awake = null;
const stayAwake = async on => { try { if (on) awake = await navigator.wakeLock?.request('screen'); else { await awake?.release(); awake = null; } } catch {} };
document.addEventListener('visibilitychange', () => { if (tale && !document.hidden) stayAwake(true); });
const finale = async () => {
  const seq = ringOrder(); if (playing) return; if (!seq) return toast('Still loading. Try again in a moment.');
  let end; const stopped = new Promise(r => end = r), run = tale = { over: false, stop() { this.over = true; end(); } }, nap = ms => Promise.race([new Promise(r => setTimeout(r, ms)), stopped]);
  playing = true; stayAwake(true); document.body.classList.add('tale');
  const n = seq.length, arc = 240 / (n - 1), deg = i => (i === n ? 360 : i * arc) - 210, at = i => { const a = deg(i) * Math.PI / 180; return [Math.cos(a) * 100, Math.sin(a) * 100].map(v => v.toFixed(2)); };
  const person = id => players.find(p => p.id === id), hue = id => color(person(id)?.fam), size = n <= 12 ? 12 : n <= 24 ? 8 : 4.5, svg = (t, p, x = '') => `<${t} ${Object.entries(p).map(([k, v]) => `${k}="${v}"`).join(' ')}>${x}</${t}>`;
  // Everyone sits on the part of the ring above the snow, as a question mark until their turn. The last gift closes the circle underneath it.
  $('ring').classList.remove('full');
  $('ring').innerHTML = svg('circle', { class: 'base', r: 100, style: 'fill:none' }) + seq.map((a, i) => svg('path', { pathLength: 1, d: `M${at(i)}A100 100 0 ${i < n - 1 && arc > 180 ? 1 : 0} 1 ${at(i + 1)}` })).join('') + seq.map((a, i) => svg('g', { class: 'dot hid', style: `--c:${hue(a.id)}` }, svg('circle', { cx: at(i)[0], cy: at(i)[1], r: size }) + (n <= 12 ? svg('text', { x: at(i)[0], y: at(i)[1], 'font-size': 13 }, '?') : ''))).join('')
    + svg('g', { class: 'comet' }, Array.from({ length: 16 }, (_, k) => { const a = -k * 3.2 * Math.PI / 180; return svg('circle', { cx: (Math.cos(a) * 100).toFixed(2), cy: (Math.sin(a) * 100).toFixed(2), r: (6.5 * (1 - k / 17)).toFixed(2), style: `--o:${(1 - k / 16).toFixed(2)}` }); }).join('')) + svg('circle', { class: 'wave', r: size });
  const paths = [...$('ring').querySelectorAll('path')], dots = [...$('ring').querySelectorAll('.dot')], comet = $('ring').querySelector('.comet'), wave = $('ring').querySelector('.wave');
  const lift = i => { const d = dots[i % n]; d.classList.remove('hid'); d.classList.add('lit'); if (n <= 12) d.querySelector('text').textContent = glyphs(person(seq[i % n].id)?.name || '?')[0]; };
  const skip = () => h('button', { class: 'text', id: 'skip', onclick: () => run.stop() }, 'Skip'), step = Math.max(2000, Math.min(5200, 75000 / n)), chase = Math.min(2100, step * .42), guess = store.get(guessKey()), tense = on => { document.body.classList.toggle('tense', on); Scene.storm(on); };
  scrollTo(0, 0); show('The big reveal', `${n} gifts, one secret circle.`, '', '', [skip()]); Scene.mode('setup', $('orb')); placeRing(); Sound.play('join');
  await nap(2400);
  for (const c of ['3', '2', '1']) { if (run.over) break; show('Ready?', '', c, '', [skip()]); $('who').classList.remove('count'); void $('who').offsetWidth; $('who').classList.add('count'); placeRing(); Sound.play('pop'); try { navigator.vibrate?.(40); } catch {} await nap(900); }
  $('who').classList.remove('count'); if (!run.over) lift(0);
  for (let i = 0; i < n && !run.over; i++) {
    const a = seq[i], g = person(a.id), t = person(a.toId), lines = [], forMe = a.toId === user.uid, byMe = a.id === user.uid;
    // First the giver, while a light races round the circle looking for the right cousin
    show(`${label(g)} gave to`, '', '', '', [skip()]); placeRing(); dots.forEach((d, j) => d.classList.toggle('now', j === i)); tense(true); Sound.duck(.3, chase / 1000 + 1); if (!calm) Sound.play('charge', .8);
    if (!calm) comet.animate([{ transform: `rotate(${deg(i)}deg)`, opacity: 1 }, { transform: `rotate(${deg(i + 1) + 720}deg)`, opacity: 1 }], { duration: chase, easing: 'cubic-bezier(.35,0,.25,1)' });
    await nap(calm ? 700 : chase); Sound.hush('charge'); tense(false); if (run.over) break;
    // Then the name
    if (twinOf(t || { id: a.toId, name: a.to })) lines.push(`${a.to} from the ${houseOf(t)} house.`);
    if (byMe) lines.push('That was you!');
    if (forMe) lines.push(`${g?.name} was your Secret Santa.${guess ? guess === a.id ? ' You guessed right!' : ` You guessed ${person(guess)?.name || 'someone else'}.` : ''}`);
    show(`${label(g)} gave to`, '', a.to, lines, [skip()]); placeRing(); lift(i + 1); paths[i].classList.add('lit'); dots.forEach((d, j) => d.classList.toggle('now', j === i || j === (i + 1) % n));
    const [wx, wy] = at((i + 1) % n), spot = dots[(i + 1) % n].getBoundingClientRect(); wave.setAttribute('cx', wx); wave.setAttribute('cy', wy);
    if (!calm) wave.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(6)', opacity: 0 }], { duration: 900, easing: 'ease-out' });
    Confetti.pop(spot.left + spot.width / 2, spot.top + spot.height / 2, hue(a.toId), forMe ? 130 : 55); Sound.play(forMe ? 'unwrap' : 'join');
    if (forMe) { Fireworks.start(2600); try { navigator.vibrate?.([80, 60, 200]); } catch {} }
    await nap(forMe || byMe ? Math.max(step - chase, 4200) : step - chase);
  }
  tense(false); Sound.hush('charge'); stayAwake(false); comet.getAnimations?.().forEach(x => x.cancel());
  const gone = !user || game?.status !== 'revealed'; playing = false; tale = null; if (gone) { if (shown) back(); return render(); }
  dots.forEach((d, i) => { lift(i); d.classList.remove('now'); }); paths.forEach(p => p.classList.add('lit')); $('ring').classList.add('full');
  if (!calm) comet.animate([{ transform: 'rotate(-210deg)', opacity: 1 }, { transform: 'rotate(150deg)', opacity: 1 }], { duration: 3600, iterations: Infinity });
  const santa = seq.find(a => a.toId === user.uid);
  if (!calm) { $('flash').classList.add('on'); setTimeout(() => $('flash').classList.remove('on'), 1400); }
  show('Merry Christmas', 'Every gift found its way home.', '', santa ? `${label(person(santa.id))} was your Secret Santa.` : '', [h('button', { class: 'white', id: 'shut', onclick: close }, 'Done'), h('button', { class: 'text', id: 'again', onclick: () => finale() }, 'Watch again')]); placeRing(); Sound.duck(.3, 5); Sound.play('unwrap'); Fireworks.start(12000); Confetti.rain(9000);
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
  b.set(doc(db, 'game/main'), { host: user.uid, status: 'open', round: 0, date: new Date().getFullYear() + (today().slice(5) > '12-25') + '-12-25', budget: '' });
  b.set(doc(db, 'secrets/main'), { code: c }); b.set(doc(db, 'lobby', c), { fams: {} }); await b.commit();
}, e.currentTarget);
const createView = () => [h('h2', {}, 'Start the game'), h('p', {}, 'Nobody has set this up yet. Whoever presses the button becomes the host, adds the houses and shakes the globe.'), h('button', { class: 'main', id: 'create', onclick: create }, 'I am the host'), account()];

const joinForm = edit => {
  const opts = famList(); let pick = edit ? me.fam : opts.length === 1 ? opts[0].id : '';
  const name = h('input', { id: 'myname', maxlength: 24, autocomplete: 'given-name', value: edit ? me.name : (user.displayName || '').split(' ')[0] });
  const submit = async e => {
    e.preventDefault(); const n = clean(name.value); if (!n) { name.focus(); return toast('Type your name first'); } if (!fams[pick]) return toast('Choose your house first');
    if (players.some(p => p.id !== user.uid && p.fam === pick && same(p.name, n))) return toast(`There is already a ${n} in that house. Add an initial to tell you apart.`, 5000);
    const ref = doc(db, 'players', user.uid), c = isHost() ? code : heldCode();
    if (await attempt(() => edit ? updateDoc(ref, { name: n, fam: pick }) : setDoc(ref, { name: n, fam: pick, code: c, acct: user.displayName || '', opened: 0 }), e.submitter)) { editing = false; Sound.play('join'); render(); }
  };
  return h('form', { class: 'box', id: 'join', onsubmit: submit }, h('label', { class: 'f' }, 'Your name', name),
    h('fieldset', { class: 'pick' }, h('legend', {}, 'Your house (the same one as your brothers and sisters)'), ...opts.map(f => h('label', { css: tone(f.c) }, h('input', { type: 'radio', name: 'fam', id: 'r-' + f.id, value: f.id, checked: f.id === pick, onchange: () => pick = f.id }), art(HOUSE, tone(f.c)), f.name))),
    h('p', { style: 'font-size:15px' }, 'Is your house missing? Ask the host to add it before you join.'),
    h('button', { class: 'main' }, edit ? 'Save' : 'Join the game'), edit && h('button', { type: 'button', onclick: () => { editing = false; render(); } }, 'Cancel'));
};
const pasteForm = () => h('form', { class: 'add', onsubmit: e => {
  e.preventDefault(); const m = /join-([a-z0-9]{24})/.exec($('paste').value); if (!m) return toast('That is not the full invite link. Copy the whole message the host sent.', 5000);
  store.set('code', m[1]); history.replaceState(null, '', location.pathname + location.search + '#join-' + m[1]); location.reload();
} }, h('input', { id: 'paste', placeholder: 'Paste the invite link', 'aria-label': 'Invite link', autocomplete: 'off' }), h('button', {}, 'Open'));
const joinView = () => {
  if (game.status !== 'open') return [h('h2', {}, 'The names are already drawn'), h('p', {}, 'This Google account is not in the game. If you joined with a different account, sign out and use that one. Otherwise ask the host to reopen the list.'), account()];
  const c = heldCode();
  if (!c || invite === 'bad') return [h('h2', {}, 'You need the invite link'), h('p', {}, 'This game is only for the cousins. Open the full link the host sent you, or paste it here.'), pasteForm(), account()];
  if (invite === undefined) { invite = null; getDocFromServer(doc(db, 'lobby', c)).then(s => { invite = s.exists() ? 'ok' : 'bad'; fams = s.data()?.fams || {}; village(); render(); }, () => { invite = undefined; failed(); }); }
  if (!invite) return [h('h2', {}, 'One moment'), h('p', {}, 'Opening your invite.')];
  if (!famList().length) return [h('h2', {}, 'Almost ready'), h('p', {}, 'The host is still adding the houses. Try again in a minute.'), h('button', { class: 'main', onclick: () => { invite = undefined; render(); } }, 'Try again'), account()];
  return [h('h2', {}, 'Who are you?'), joinForm(false), account()];
};

const note = () => {
  const n = players.length, why = problem(players, fams); if (why) return [why, false];
  const twice = players.find(p => p.acct && players.some(q => q.id !== p.id && q.acct === p.acct)), twin = players.find(twinOf);
  const extra = twice ? ` Two players use the Google name ${twice.acct}. If one person joined twice, remove one.` : twin ? ` Two cousins are called ${twin.name}, so their house is shown next to the name.` : '';
  if (n === 2) return ['With two players, each simply gives to the other. Wait for a fourth to keep it secret.' + extra, true];
  if (n === 3) return ['With three players, everyone can work out who has whom. Wait for a fourth to keep it secret.' + extra, true];
  return [(n % 2 ? `${n} cousins are in. An odd number is fine, because the draw makes a circle instead of pairs.` : `${n} cousins are in.`) + extra, true];
};
const editPlayer = async p => {
  const name = h('input', { id: 'pname', maxlength: 24, value: p.name }), sel = h('select', { id: 'pfam' }, !fams[p.fam] && h('option', { value: '' }, 'Choose a house'), ...famList().map(f => h('option', { value: f.id, selected: f.id === p.fam }, f.name)));
  const r = await ask(p.name, p.acct ? `Signed in to Google as ${p.acct}. If you don't know this person, remove them.` : 'This Google account has no name.', [['Remove', 'remove'], ['Cancel', ''], ['Save', 'save']], h('label', { class: 'f', style: 'margin-top:14px' }, 'Name', name), h('label', { class: 'f', style: 'margin-top:12px' }, 'House', sel));
  const n = clean(name.value);
  if (r === 'save') {
    if (!n) return toast('A name needs at least one letter. Nothing was changed.'); if (!fams[sel.value]) return toast('Choose a house. Nothing was changed.');
    if (players.some(q => q.id !== p.id && q.fam === sel.value && same(q.name, n))) return toast(`There is already a ${n} in that house. Nothing was changed.`, 5000);
  }
  if (r === 'remove' && await sure(`Remove ${p.name}?`, 'They can join again with the invite link until the globe is shaken.', 'Remove')) attempt(() => deleteDoc(doc(db, 'players', p.id)));
  if (r === 'save') attempt(() => updateDoc(doc(db, 'players', p.id), { name: n, fam: sel.value }));
};
const chips = (f, host) => {
  const ps = players.filter(p => p.fam === f.id);
  return h('div', { class: 'kids' }, ...ps.map(p => host && game.status === 'open' ? h('button', { class: 'kid', css: tone(f.c), 'aria-label': 'Edit ' + p.name, onclick: () => editPlayer(p) }, p.name)
    : h('span', { class: 'kid plain', css: tone(f.c) }, p.name, isDrawn() && h('small', {}, p.opened === game.round ? 'opened' : 'not opened'))), !ps.length && h('span', { style: 'color:var(--soft)' }, 'Nobody yet'));
};
// Saves one house on its own, so quick edits or a second device never undo each other.
const saveFam = async (id, f) => { if (!await attempt(() => updateDoc(doc(db, 'lobby', code), { ['fams.' + id]: f || deleteField() }))) { try { fams = (await getDocFromServer(doc(db, 'lobby', code))).data()?.fams || {}; village(); render(); } catch {} } };
const renameHouse = (f, e) => {
  const n = clean(e.target.value), no = why => { e.target.value = f.name; toast(why); };
  if (!n) return no('A house needs a name'); if (n === f.name) { e.target.value = n; return; }
  if (famList().some(x => x.id !== f.id && same(x.name, n))) return no(`There is already a ${n} house`);
  fams = { ...fams, [f.id]: { name: n, c: f.c } }; saveFam(f.id, fams[f.id]);
};
const dropHouse = async f => {
  // Someone may have joined this house a moment ago.
  if (players.some(p => p.fam === f.id)) return toast(`Someone just joined the ${f.name} house`);
  const { [f.id]: gone, ...rest } = fams; fams = rest; render(); saveFam(f.id, null);
};
// Anyone whose house was removed while they were joining
const homeless = host => { const ps = players.filter(p => !fams[p.fam]); return ps.length && famList().length ? h('div', { class: 'fam' }, h('div', { class: 'top' }, h('b', {}, 'No house')), h('div', { class: 'kids' }, ...ps.map(p => host && game.status === 'open' ? h('button', { class: 'kid', css: '#4c6562', 'aria-label': 'Edit ' + p.name, onclick: () => editPlayer(p) }, p.name) : h('span', { class: 'kid plain', css: '#4c6562' }, p.name)))) : null; };
const houses = host => [...famList().map(f => {
  const edit = host && game.status === 'open';
  return h('div', { class: 'fam' }, h('div', { class: 'top' }, art(HOUSE, tone(f.c)),
    edit ? h('input', { id: 'h-' + f.id, value: f.name, maxlength: 24, 'aria-label': 'House name', onchange: e => renameHouse(f, e) }) : h('b', { style: 'font-size:18px;flex:1' }, f.name),
    edit && !players.some(p => p.fam === f.id) && h('button', { class: 'x', 'aria-label': `Remove the ${f.name} house`, onclick: () => dropHouse(f) }, '×')), chips(f, host));
}), homeless(host)].filter(Boolean);
const addHouse = e => {
  e.preventDefault(); const i = $('newfam'), n = clean(i.value); if (!n) { i.focus(); return toast('Type a house name first'); }
  if (famList().length >= 12) return toast('Twelve houses is the most the globe can hold');
  if (famList().some(f => same(f.name, n))) return toast(`There is already a ${n} house`);
  const used = famList().map(f => f.c); let c = 0; while (used.includes(c)) c++;
  const id = 'f' + Date.now().toString(36) + SantaDraw.rand(1296).toString(36); i.value = ''; fams = { ...fams, [id]: { name: n, c } }; village(); render(); saveFam(id, fams[id]);
};
const shareInvite = async () => {
  const text = `Join our Secret Santa: ${inviteLink()}`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { return await navigator.share({ text }); } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); toast('Invite copied. Paste it in your cousins group.'); } catch { ask('Copy this invite', '', [['Done', '']], h('input', { value: text, readonly: true, 'aria-label': 'Invite' })); }
};
const draw = async e => {
  const b = e.currentTarget, ref = doc(db, 'game/main');
  const key = ps => ps.map(p => [p.id, p.name, p.fam].join('|')).sort().join('\n'), agreed = game.status === 'open' ? key(players) : null;
  if (agreed !== null && await ask(`Shake the globe for ${players.length} cousins?`, 'The list closes and everyone gets their name right away. Check that nobody is missing, and that there is nobody you do not know.', [['Cancel', ''], ['Shake it', 'yes']],
    h('ul', { class: 'roll' }, ...famList().map(f => [f, players.filter(p => p.fam === f.id)]).filter(x => x[1].length).map(([f, ps]) => h('li', {}, h('b', {}, f.name + ': '), ps.map(p => p.name).join(', '))))) !== 'yes') return;
  attempt(async () => {
    // Close the list first, then read it fresh, so nobody can slip in half way.
    // A transaction never waits offline and goes through later, so a second device can't redraw names already handed out.
    await runTransaction(db, async t => {
      const now = (await t.get(ref)).data().status;
      if (!['open', 'drawing'].includes(now)) throw new Error('!The names are already drawn, so nothing was changed.');
      t.update(ref, { status: 'drawing' });
    });
    const round = (await getDocFromServer(ref)).data().round + 1;
    const ps = (await getDocsFromServer(collection(db, 'players'))).docs.map(d => ({ id: d.id, name: d.data().name, fam: d.data().fam }));
    const fs = (await getDocFromServer(doc(db, 'lobby', code))).data()?.fams || {};
    const why = agreed !== null && key(ps) !== agreed ? 'Someone joined, left or changed their name just now. Check the list and shake again.' : problem(ps, fs), c = !why && SantaDraw.circle(ps);
    if (!c) { await updateDoc(ref, { status: 'open' }); throw new Error('!' + (why || 'Siblings could not be kept apart. Check the houses.')); }
    const w = writeBatch(db); // saved all together, or not at all
    c.forEach((p, i) => { const to = c[(i + 1) % c.length]; w.set(doc(db, 'assignments', p.id), { to: to.name, toId: to.id, round }); });
    w.update(ref, { status: 'drawn', round }); await w.commit();
  }, b);
};
const setting = (k, v) => attempt(() => updateDoc(doc(db, 'game/main'), { [k]: v }));
const details = () => h('div', { class: 'two' }, h('label', {}, 'Swap day', h('input', { type: 'date', id: 'date', value: game.date || '', onchange: e => setting('date', e.target.value) })), h('label', {}, 'Budget', h('input', { id: 'budget', value: game.budget || '', maxlength: 24, placeholder: 'Optional', onchange: e => setting('budget', e.target.value.trim()) })));
const facts = () => factText() && h('p', {}, factText());
const leave = async () => { if (await sure('Leave the game?', 'You can join again until the globe is shaken.', 'Leave')) attempt(() => deleteDoc(doc(db, 'players', user.uid))); };
const saveWish = e => { e.preventDefault(); const t = $('wish').value.trim().slice(0, 200); attempt(() => setDoc(doc(db, 'wishes', user.uid), { text: t }), e.submitter).then(ok => ok && toast(t ? 'Saved. Only your Secret Santa will see it.' : 'Wish list cleared')); };
const wishForm = () => { const t = h('textarea', { id: 'wish', maxlength: 200, placeholder: 'Books, dark chocolate, size M, nothing scented' }); t.value = t.defaultValue = wish; return h('form', { class: 'box slip', onsubmit: saveWish }, h('label', { class: 'f' }, 'Your wish list', h('small', {}, 'Only the cousin who draws you will see this.'), t), h('button', {}, 'Save my wish list')); };
const noteCard = () => noteIn && h('div', { class: 'note' }, h('b', {}, 'From your Secret Santa'), noteIn);
const guessForm = () => { const now = store.get(guessKey()); return h('label', { class: 'f slip' }, 'Who do you think has you?', h('small', {}, 'Just for fun. Your guess stays on this device until the big reveal.'), h('select', { id: 'guess', onchange: e => { store.set(guessKey(), e.target.value); toast('Guess locked in'); } }, h('option', { value: '' }, 'Make a guess'), ...players.filter(p => p.id !== user.uid && p.fam !== me.fam).map(p => h('option', { value: p.id, selected: p.id === now }, label(p))))); };
const mineBox = () => editing ? joinForm(true) : h('div', { class: 'who' }, `You are in as ${me.name}.`, h('span', {}, h('button', { class: 'text', onclick: () => { editing = true; render(); } }, 'Change'), h('button', { class: 'text', onclick: leave }, 'Leave')));

const hostOpen = () => {
  const [msg, ok] = note(), has = famList().length;
  return [h('h2', {}, has ? 'Invite your cousins' : 'Add the houses'), h('p', {}, 'One house for each set of brothers and sisters. People in the same house never draw each other.'), ...houses(true),
    has >= 12 && h('p', {}, 'Twelve houses is the most the globe can hold.'), has < 12 && h('form', { class: 'add', onsubmit: addHouse }, h('input', { id: 'newfam', placeholder: 'New house, such as a family name', 'aria-label': 'New house name', maxlength: 24, autocomplete: 'off' }), h('button', {}, 'Add')),
    has && h('div', { class: 'box' }, h('b', {}, 'Invite link'), h('span', {}, 'Send this to the cousins only. Anyone who has it can join. If a stranger appears, tap their name to remove them.'), h('button', { id: 'share', onclick: shareInvite }, 'Share the invite')),
    ...(has ? me ? [mineBox(), !editing && wishForm()] : [h('b', {}, 'Are you playing too?'), joinForm(false)] : []), details(),
    has && h('div', { class: ok || players.length < 2 ? 'hint' : 'hint bad' }, msg), has && h('button', { class: 'main', id: 'go', disabled: !ok, onclick: draw }, 'Shake the globe'), account()];
};
const hostDrawing = () => [h('h2', {}, 'Finish the shake'), h('p', {}, 'The list is closed, but the names were not handed out yet. This can happen if the connection dropped.'), h('button', { class: 'main', onclick: draw }, 'Shake the globe'), h('button', { onclick: e => attempt(() => updateDoc(doc(db, 'game/main'), { status: 'open' }), e.currentTarget) }, 'Go back to the list'), account()];
const waiting = () => [h('h2', {}, `You're in, ${me.name}`), h('div', { class: 'hint' }, game.status === 'drawing' ? 'The globe is about to shake.' : 'When the host shakes the globe, your gift appears here. You can close this page and open the same link later.'), game.status === 'open' && twinOf({ id: user.uid, name: me.name }) && h('div', { class: 'hint bad' }, `There is another ${me.name} in the game. Press Change and add an initial so people can tell you apart.`), facts(), !editing && wishForm(), ...houses(false), game.status === 'open' && mineBox(), account()];
const chain = () => {
  const by = new Map(all.map(a => [a.id, a])), seq = [], nm = id => players.find(p => p.id === id); let at = all[0];
  do { seq.push(at.id); at = by.get(at.toId); } while (at && at !== all[0] && seq.length <= all.length); seq.push(all[0].id);
  return h('ol', { id: 'chain' }, ...seq.map((id, i) => h('li', { css: color(nm(id)?.fam) }, i ? h('span', { 'aria-label': 'gives to' }, '→') : null, h('b', {}, label(nm(id))))));
};
const revealAll = async () => { if (await sure('Start the big reveal?', (n => `All players will see who gave to whom. Do this only after the gifts are swapped.${n ? ` ${n} of ${players.length} have not opened theirs yet.` : ''}`)(players.filter(p => p.opened !== game.round).length), 'Start')) setting('status', 'revealed'); };
const reopen = async () => { if (await sure('Reopen the list?', (n => `Do this if someone has to drop out or was missed. Every name is cancelled, and everyone gets a new one at the next shake.${n ? ` ${n} of ${players.length} have already seen theirs, so warn them before they buy a gift.` : ''}`)(players.filter(p => p.opened === game.round).length), 'Reopen')) setting('status', 'open'); };
const drawnView = () => {
  const left = players.filter(p => p.opened !== game.round).length, out = game.status === 'revealed';
  return [h('h2', {}, out ? 'The secret is out' : me ? 'Your gift is ready' : 'The names are drawn'),
    out && h('button', { class: 'main', id: 'watch', onclick: () => finale() }, 'Watch the big reveal'), me && h('button', { class: out ? 'text' : 'main', id: 'mygift', onclick: openGift }, me.opened === game.round ? 'See my name again' : 'Open my gift'), me && noteCard(), facts(),
    me && !out && wishForm(), me && !out && me.opened === game.round && guessForm(),
    all?.length ? chain() : h('p', {}, left ? `${left} of ${players.length} still have to open theirs.` : 'Everyone has opened their gift.'), ...houses(false),
    isHost() && !out && h('div', { class: 'box' }, h('b', {}, 'The big reveal'), h('span', {}, 'After the gifts are swapped, press this. Everyone with the page open watches who had whom, one gift at a time. Others can watch it later.'), h('button', { id: 'all', onclick: revealAll }, 'Start the big reveal')),
    isHost() && h('div', { class: 'links' }, h('button', { class: 'text', id: 'reopen', onclick: reopen }, 'Reopen the list')), account()];
};

const view = () => !user ? signedOutView() : game === null ? createView() : !game || me === undefined ? null
  : isDrawn() && (me || isHost()) ? drawnView()
  : isHost() ? (code ? game.status === 'drawing' ? hostDrawing() : hostOpen() : null) : me ? waiting() : joinView();
const render = () => {
  if (!ready || playing) return; const v = view(); if (!v) return;
  // Keep whatever is being typed when someone else's change redraws the panel.
  const p = $('panel'), act = document.activeElement, focus = p.contains(act) && act.id;
  const typed = [...p.querySelectorAll('input:not([type=radio]), textarea')].filter(i => i === act || i.id === 'myname' || i.id === 'newfam' || (i.id === 'wish' && i.value !== i.defaultValue)).map(i => [i.id, i.value]), picked = p.querySelector('input[type=radio]:checked')?.id;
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
    if (tale) tale.stop(); Object.keys(subs).forEach(drop); wish = noteIn = noteOut = ''; theirWish = extraRound = null;
    user = u; game = me = code = invite = undefined; fams = {}; players = []; mine = all = null; editing = false; ready = true; if (shown) back(); village();
    if (!u) return render();
    $('panel').replaceChildren(h('h2', {}, 'One moment'), h('p', {}, 'Finding the game.')); sync();
    setTimeout(() => { if (user === u && game === undefined) failed(); }, 15000);
  });
};
start();
