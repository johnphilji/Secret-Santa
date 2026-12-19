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
