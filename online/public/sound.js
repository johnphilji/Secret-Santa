// Background music and sound effects. Browsers only allow sound after a first tap, so nothing loads before that.
// Sound.play(name) plays an effect, Sound.duck(level, seconds) turns the music down for a moment.
const Sound = (() => {
  const $ = id => document.getElementById(id), get = k => { try { return localStorage.getItem(k); } catch { return null; } }, set = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const FX = ['tap', 'pop', 'join', 'shake', 'land', 'storm', 'unwrap', 'charge', 'spark'], LEVEL = .5;
  let quiet = get('quiet') === '1', music = (get('music') ?? (quiet ? '0' : '1')) === '1', ac, fx, tune, level, el, loading, ducked = 1, duckT, last = {};
  const bank = {}, live = {};
  const grab = async name => (await fetch(`audio/${name}.m4a`)).arrayBuffer();
  const fade = (to, s) => { if (!level) return; const t = ac.currentTime, g = level.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + s); };
  const loadFx = () => { if (!quiet && !bank.asked) { bank.asked = true; FX.forEach(async n => { try { const b = await grab(n); ac.decodeAudioData(b, d => bank[n] = d, () => {}); } catch { bank.asked = false; } }); } };

  const startMusic = async () => {
    if (!ac || !music || document.hidden) return;
    try {
      if (!el) {
        if (loading) return; loading = true;
        const r = await fetch('audio/music.m4a'); if (!r.ok) throw 0;
        el = new Audio(URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'audio/mp4' }))); el.loop = true;
        tune = ac.createMediaElementSource(el); level = ac.createGain(); level.gain.value = 0; tune.connect(level).connect(ac.destination);
      }
      if (!music || document.hidden) return;
      await el.play(); fade(LEVEL * ducked, 4);
    } catch {} finally { loading = false; }
  };
  const stopMusic = (s = .8) => { fade(0, s); setTimeout(() => { if (!music || document.hidden) el?.pause(); }, s * 1000 + 50); };

  // Every tap may wake the sound: phones put it to sleep after calls and screen locks.
  const wake = () => {
    try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (!fx) { fx = ac.createGain(); fx.gain.value = .8; fx.connect(ac.destination); } if (ac.state !== 'running') ac.resume(); } catch { return; }
    loadFx(); if (music && (!el || el.paused)) startMusic();
  };
  for (const n of ['pointerup', 'keydown']) addEventListener(n, wake, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) { if (el) stopMusic(.2); } else { if (ac.state !== 'running') ac.resume(); startMusic(); } });

  const play = (name, vol = 1) => {
    const now = performance.now(); if (quiet || !bank[name] || ac.state !== 'running' || now - (last[name] || -1e4) < 90) return; last[name] = now;
    const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = bank[name]; g.gain.value = vol; s.connect(g).connect(fx); s.start(); live[name] = g;
  };
  const hush = name => { const g = live[name]; if (g) { g.gain.setTargetAtTime(0, ac.currentTime, .25); delete live[name]; } };
  const duck = (to, s) => { ducked = to; clearTimeout(duckT); if (music) fade(LEVEL * to, .8); duckT = setTimeout(() => { ducked = 1; if (music && !document.hidden) fade(LEVEL, 4); }, s * 1000); };

  const text = () => {
    $('mute').textContent = quiet ? 'Turn sound effects on' : 'Turn sound effects off'; $('tune').textContent = music ? 'Turn music off' : 'Turn music on';
    $('note').classList.toggle('off', !music); $('note').setAttribute('aria-pressed', music); $('note').title = music ? 'Music is on' : 'Music is off';
  };
  const flip = () => { music = !music; set('music', music ? '1' : '0'); text(); music ? (wake(), startMusic()) : stopMusic(); };
  $('note').onclick = $('tune').onclick = flip;
  $('mute').onclick = () => { quiet = !quiet; set('quiet', quiet ? '1' : ''); text(); if (!quiet) { wake(); setTimeout(play, 350, 'pop'); } };
  text();

  // Soft tick on buttons, unless that button has its own sound.
  addEventListener('click', e => { const b = e.target.closest?.('button, .pick label'); if (b && !b.matches('#open, #note, #tune, #mute')) play('tap'); }, true);
  return { play, duck, hush, state: () => ({ quiet, music, ctx: ac?.state, loaded: Object.keys(bank).length - 1, playing: !!el && !el.paused, level: level?.gain.value, at: el?.currentTime }) };
})();
