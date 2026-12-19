// Fireworks behind the trees, for the reveal and the finale.
const Fireworks = (() => {
  const c = document.getElementById('sparks'), x = c.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, all = [], hues = ['#ffe6ad', '#ff8a96', '#9fe8cf', '#a5dcff', '#ffffff', '#ffc24d'];
  let until = 0, next = 0, last = 0, on = false;
  const burst = (a, b) => { const n = innerWidth < 600 ? 54 : 84, k = hues[Math.random() * 6 | 0], k2 = hues[Math.random() * 6 | 0], p = Math.min(innerWidth, 900) * (.36 + Math.random() * .3); for (let i = 0; i < n; i++) { const t = i / n * 6.283 + Math.random() * .1, v = p * (i % 3 ? 1 : .55) * (.9 + Math.random() * .2); all.push({ x: a, y: b, u: Math.cos(t) * v, v: Math.sin(t) * v, t: 0, l: 1.1 + Math.random() * .8, c: i % 3 ? k : k2 }); } Sound.play('spark', .5); };
  const frame = now => {
    const dt = Math.min(.04, (now - last) / 1000); last = now; x.clearRect(0, 0, innerWidth, innerHeight); x.globalCompositeOperation = 'lighter'; x.lineCap = 'round';
    if (now < until && now > next) { next = now + 330 + Math.random() * 380; burst(innerWidth * (.1 + Math.random() * .8), innerHeight * (.14 + Math.random() * .34)); }
    for (let i = all.length; i--;) { const p = all[i]; p.t += dt; if (p.t > p.l) { all.splice(i, 1); continue; } const d = Math.exp(-dt * 1.7); p.u *= d; p.v = p.v * d + 62 * dt; p.x += p.u * dt; p.y += p.v * dt; const f = 1 - p.t / p.l; x.globalAlpha = f * (p.t > p.l * .6 ? .55 + .45 * Math.sin(p.t * 60 + i) : 1); x.strokeStyle = p.c; x.lineWidth = 1 + f * 2.400; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x - p.u * .13, p.y - p.v * .13); x.stroke(); }
    if (now < until || all.length) requestAnimationFrame(frame); else { x.clearRect(0, 0, innerWidth, innerHeight); on = false; }
  };
  return { start(ms) { if (calm) return; until = performance.now() + ms; if (on) return; on = true; const d = Math.min(devicePixelRatio || 1, 1.5); c.width = innerWidth * d; c.height = innerHeight * d; x.setTransform(d, 0, 0, d, 0, 0); last = performance.now(); next = 0; requestAnimationFrame(frame); }, stop() { until = 0; } };
})();

// Page motion: the opening, the letter, new name tags, and the sleigh that crosses the sky.
// It only watches what the game puts on the page and never changes the game itself.
(() => {
  const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, panel = $('panel');

  // New cousins' tags drop in, and a new screen unfolds, without replaying every time the panel is redrawn.
  let title = '', seen = null;
  const look = () => {
    const now = panel.querySelector('h2')?.textContent || '', names = new Set([...panel.querySelectorAll('.kid')].map(k => k.firstChild?.textContent));
    if (now !== title) { if (!calm) [...panel.children].forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: Math.min(i, 9) * 55, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' })); title = now; }
    else if (seen) for (const k of panel.querySelectorAll('.kid')) if (!seen.has(k.firstChild?.textContent)) {
      if (!calm) k.animate([{ opacity: 0, transform: 'translateY(-34px) rotate(-16deg)' }, { opacity: 1, transform: 'rotate(9deg)', offset: .45 }, { transform: 'rotate(-5deg)', offset: .68 }, { transform: 'rotate(2deg)', offset: .85 }, { transform: 'none' }], { duration: 1000, easing: 'ease-out' });
      Sound.play('pop');
    }
    if (names.size || seen) seen = names;
  };
  new MutationObserver(look).observe(panel, { childList: true }); look();
  if (calm) return;

  // Santa's sleigh, then now and then a shooting star
  const deer = x => `<g transform="translate(${x} 0)"><path d="M2 17c3-4 9-5 15-4 3 0 5-1 7-4l2-4c1-2 3-3 5-2l4 2c1 1 0 2-1 2l-4 1-3 6c-1 3-2 4-4 5l5 3 4 5-1 1-5-4-7-3c-3 1-6 1-8 0l-5 4-6 3-1-1 5-4 2-4c-2-1-3-3-3-4l-2 1z"/><path d="M28 4c-1-2-4-3-4-6M26 1l-4-1M29 4c1-2 0-5 2-7M30 0l4-2" fill="none" stroke="currentColor" stroke-width="1.300" stroke-linecap="round"/></g>`;
  const fly = $('fly');
  fly.innerHTML = `<svg viewBox="0 -8 190 46" fill="currentColor"><g id="team">${deer(148)}${deer(112)}${deer(76)}</g><path d="M50 13C70 9 80 10 94 12s30 2 40 0 20-2 30 0" fill="none" stroke="currentColor" stroke-width=".9"/>
    <path d="M4 10c3-1 5 1 6 4 1 4 4 5 9 5h14c6 0 9-2 11-6 1-2 4-2 4 0 0 7-4 14-12 15H17C9 28 6 22 5 16c0-2-1-3-2-3z"/><path d="M9 34h34c5 0 8-2 9-5M16 28v6M36 28v6" fill="none" stroke="currentColor" stroke-width="1.600" stroke-linecap="round"/>
    <path d="M10 18C8 8 12 3 18 4c5 1 6 8 5 15z"/><path d="M25 19c-1-7 1-11 5-11s7 4 6 11z"/><circle cx="31.500" cy="5" r="3.400"/><path d="M28 4c0-4 3-6 6-5-3 0-2 3 1 5z"/><circle cx="26.500" cy="1.500" r="1.200"/><path d="M34 11l9 1" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/></svg><b></b><b></b><b></b><b></b><b></b><b></b>`;
  const star = $('star');
  const go = () => { if (document.hidden) return; fly.classList.remove('go'); void fly.offsetWidth; fly.classList.add('go'); };
  const shoot = () => { if (document.hidden) return; star.style.left = 12 + Math.random() * 60 + '%'; star.style.top = 9 + Math.random() * 16 + '%'; star.classList.remove('go'); void star.offsetWidth; star.classList.add('go'); };
  setTimeout(go, 3500); setInterval(go, 42000); setTimeout(shoot, 1800); setInterval(shoot, 11000);
})();
