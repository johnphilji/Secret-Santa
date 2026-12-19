// The night forest behind the page and the garland along the top. Painted once per size, never per frame.
{
  const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seed = 7; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
  const fit = (c, w, h) => { const d = Math.min(devicePixelRatio || 1, 2); c.width = w * d; c.height = h * d; c.style.width = w + 'px'; c.style.height = h + 'px'; const x = c.getContext('2d'); x.scale(d, d); return x; };

  // One snow-laden pine: overlapping tiers with drooping boughs, painted bottom up, snow resting on each bough.
  const pine = (x, cx, base, h, dark, light, snow) => {
    const tiers = Math.max(5, Math.min(13, Math.round(h / 30))), w = h * rnd(.17, .22), th = h * .94 / tiers;
    x.fillStyle = dark; x.fillRect(cx - h * .013, base - h * .1, h * .026, h * .11);
    for (let i = tiers - 1; i >= 0; i--) {
      const top = base - h + i * th * .97, half = w * Math.pow((i + 1) / tiers, .9) * rnd(.92, 1.08), bot = top + th * 1.7, n = Math.max(3, Math.min(9, Math.round(half / 9)));
      const tips = []; for (let k = 0; k <= n; k++) { const t = k / n * 2 - 1; tips.push([cx + t * half, bot - t * t * th * .3 + rnd(-.07, .07) * th]); }
      const slope = (side, k, lift) => x.quadraticCurveTo(cx + side * half * .2 * k, top + th * .85 - lift, cx + side * half * k, tips[side < 0 ? 0 : n][1] - lift);
      const g = x.createLinearGradient(cx - half, top, cx + half * .7, bot); g.addColorStop(0, light); g.addColorStop(.75, dark);
      x.fillStyle = g; x.beginPath(); x.moveTo(cx, top); slope(-1, 1, 0);
      for (let k = 1; k <= n; k++) { const [p, q] = tips[k - 1], [u, v] = tips[k]; x.quadraticCurveTo((p + u) / 2, Math.min(q, v) - th * .42, u, v); }
      x.quadraticCurveTo(cx + half * .2, top + th * .85, cx, top); x.fill();
      if (!snow) continue;
      // soft pads of snow along the boughs, fuller on the moonlit side
      x.fillStyle = snow; x.beginPath(); x.moveTo(cx, top - th * .06); slope(-1, .97, th * .1);
      const reach = .55, m = Math.max(2, Math.round(n * .7)); let px = cx - half * .97, py = tips[0][1] - th * .02;
      for (let k = 1; k <= m; k++) { const t = -1 + k / m * (1 + reach), u = cx + t * half * .95, v = bot - t * t * th * .3 - th * (.3 + .42 * k / m); x.quadraticCurveTo((px + u) / 2, Math.max(py, v) + th * .16, u, v); px = u; py = v; }
      x.quadraticCurveTo(cx + half * .16, top + th * .55, cx, top - th * .06); x.fill();
    }
  };
  const hill = (x, w, h, y, amp, a, b, ph) => { x.beginPath(); x.moveTo(0, h); for (let i = 0; i <= 60; i++) { const t = i / 60; x.lineTo(t * w, y + Math.sin(t * 5 + ph) * amp + Math.sin(t * 11 + ph * 2) * amp * .35); } x.lineTo(w, h); const g = x.createLinearGradient(0, y - amp, 0, h); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fill(); };

  const paint = (w, full) => {
    // On tall narrow screens the horizon follows the globe, which stops growing, instead of the screen.
    seed = 7; const wide = w > 860, h = wide ? full : Math.min(full, 890), hz = h * .7;
    let x = fit($('sky'), w, full), g = x.createLinearGradient(0, 0, 0, hz);
    [[0, '#06212c'], [.38, '#114250'], [.7, '#3b7d86'], [.9, '#a9c4bd'], [1, '#f3d3bb']].forEach(s => g.addColorStop(...s)); x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < w * h / 5200; i++) { const y = Math.pow(rnd(), 1.7) * hz * .72; x.fillStyle = `rgba(255,255,255,${rnd(.25, .95) * (1 - y / hz)})`; x.beginPath(); x.arc(rnd(0, w), y, rnd(.4, 1.35), 0, 7); x.fill(); }
    // The moon is its own layer, so it can step aside when text needs the sky (see #moon in style.css).
    { const r = wide ? 46 : 27, c = r * 7, m = fit($('moon'), c * 2, c * 2); $('moon').style.margin = `${-c}px`;
      let q = m.createRadialGradient(c, c, r * .8, c, c, c); q.addColorStop(0, 'rgba(255,244,220,.42)'); q.addColorStop(.35, 'rgba(225,238,230,.13)'); q.addColorStop(1, 'rgba(225,238,230,0)'); m.fillStyle = q; m.fillRect(0, 0, c * 2, c * 2);
      q = m.createRadialGradient(c - r * .3, c - r * .3, 2, c, c, r); q.addColorStop(0, '#fffdf4'); q.addColorStop(1, '#f6e6c6'); m.fillStyle = q; m.beginPath(); m.arc(c, c, r, 0, 7); m.fill();
      m.fillStyle = 'rgba(196,172,134,.22)'; [[-.3, .15, .24], [.28, -.28, .16], [.22, .38, .2], [-.12, -.45, .1]].forEach(([i, j, k]) => { m.beginPath(); m.arc(c + i * r, c + j * r, k * r, 0, 7); m.fill(); }); }
    // far ridge with snow on the side facing the moon
    const pk = []; for (let i = 0, n = wide ? 9 : 5; i <= n; i++) pk.push([i / n * w + rnd(-20, 20), hz - h * rnd(.07, .19)]);
    for (const [a, b] of pk) { const s = (hz - b) * 1.5; x.fillStyle = '#6f9ba0'; x.beginPath(); x.moveTo(a, b); x.lineTo(a + s, hz + 30); x.lineTo(a - s, hz + 30); x.fill(); x.fillStyle = '#d7e2dd'; x.beginPath(); x.moveTo(a, b); x.lineTo(a - s * .62, b + s * .42); x.lineTo(a - s * .34, b + s * .33); x.lineTo(a - s * .2, b + s * .5); x.lineTo(a - s * .02, b + s * .26); x.lineTo(a + s * .16, b + s * .2); x.fill(); }
    hill(x, w, full, hz + 4, 10, '#cfe0e2', '#b7d0d8', 1);
    for (let i = -20; i < w + 20; i += rnd(11, 22)) pine(x, i, hz + rnd(4, 20), h * rnd(.07, .13), '#3f737b', '#5b8d92', 'rgba(223,236,236,.6)');
    hill(x, w, full, hz + h * .045, 12, '#dbe8ee', '#b9d0de', 3);

    x = fit($('mid'), w + 40, full);
    for (let i = 0; i < w + 40; i += rnd(34, 74)) pine(x, i, hz + h * rnd(.07, .1), h * rnd(.17, .27), '#174950', '#2d656b', '#d5e6ea');
    hill(x, w + 40, full, hz + h * .1, 14, '#e6f0f6', '#c2d7e6', 5);

    x = fit($('near'), w + 80, full); const W = w + 80;
    const sides = wide ? [[-.01, .74], [.06, .5], [.115, .36], [.93, .52], [1, .78], [.86, .34], [.56, .42]] : [[-.03, .5], [.1, .31], [.97, .52], [.86, .3]];
    for (const [a, s] of sides) pine(x, a * W, h * (wide ? .9 : .86), h * s, '#06262b', '#114046', '#eef6fa');
    hill(x, W, full, h * .86, 16, '#f2f8fc', '#d3e2ee', 2);
  };

  /* Garland: pine sprigs, berries and bows, with bulbs that twinkle in CSS */
  const garland = w => {
    const hgt = 118, c = $('garland').firstElementChild, x = fit(c, w, hgt), n = Math.max(2, Math.round(w / 330)), sw = w / n, deep = w > 860 ? 46 : 34; seed = 21;
    const at = t => { const k = Math.floor(Math.min(t, n - 1e-6)), u = t - k; return [t * sw, 6 + Math.sin(u * Math.PI) * deep]; };
    const greens = ['#0c3a2c', '#14503a', '#1d6a4a', '#2c8259', '#0f4433'];
    for (let pass = 0; pass < 3; pass++) for (let t = 0; t < n; t += 3.2 / sw) {
      const [a, b] = at(t); x.strokeStyle = greens[Math.min(4, pass + Math.floor(rnd(0, 3)))]; x.lineWidth = rnd(1.1, 2.1); x.lineCap = 'round';
      for (let k = 0; k < 3; k++) { const an = rnd(0, 6.28), l = rnd(10, 21 - pass * 4); x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + Math.cos(an) * l * .6, b + Math.sin(an) * l * .6, a + Math.cos(an + .25) * l, b + Math.sin(an + .25) * l + 2); x.stroke(); }
    }
    x.strokeStyle = 'rgba(240,248,250,.75)'; x.lineWidth = 1.6; for (let t = 0; t < n; t += 9 / sw) { const [a, b] = at(t), q = rnd(-9, 9); x.beginPath(); x.moveTo(a + q, b - rnd(6, 12)); x.lineTo(a + q + rnd(3, 7), b - rnd(6, 13)); x.stroke(); }
    const ball = (a, b, r, c1, c2) => { const g = x.createRadialGradient(a - r * .35, b - r * .4, r * .1, a, b, r); g.addColorStop(0, '#fff'); g.addColorStop(.22, c1); g.addColorStop(1, c2); x.fillStyle = g; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };
    for (let k = 0; k < n; k++) for (const u of [.2, .5, .8]) { const [a, b] = at(k + u); [[-5, 3], [5, 4], [0, -4]].forEach(([p, q]) => ball(a + p, b + q, 4.6, '#e0334a', '#8c0f22')); }
    let html = ''; const cs = ['#ffcf6b', '#ff8a6b', '#fff0c4', '#ffb84d'];
    for (let k = 0, i = 0; k < n; k++) for (const u of [.1, .3, .4, .6, .7, .9]) { const [a, b] = at(k + u), y = b + 15; x.fillStyle = '#16352c'; x.fillRect(a - 2.5, y - 8, 5, 6); x.fillStyle = cs[i % 4]; x.beginPath(); x.ellipse(a, y + 3, 4.2, 6.4, 0, 0, 7); x.fill(); x.fillStyle = '#fffbe8'; x.beginPath(); x.ellipse(a - 1, y + 2, 1.6, 3, 0, 0, 7); x.fill(); html += `<i style="left:${a.toFixed(1)}px;top:${(y + 3).toFixed(1)}px;--g:${cs[i % 4]};animation-delay:-${(i++ * 1.37 % 4).toFixed(2)}s"></i>`; }
    const bow = (a, b, s) => {
      x.save(); x.translate(a, b); x.scale(s, s); const p = (d, f) => { x.fillStyle = f; x.fill(new Path2D(d)); };
      p('M-3 4C-10 20-14 34-24 48L-13 46-8 55C-2 38 2 22 3 4z', '#a3142a'); p('M3 4C10 20 14 34 24 48L13 46 8 55C2 38-2 22-3 4z', '#8a0f22');
      for (const m of [1, -1]) { x.save(); x.scale(m, 1); p('M0 0C-12-22-42-26-42-6-42 14-14 12 0 4z', m > 0 ? '#c81f38' : '#b3172f'); p('M-6 0C-16-11-33-15-34-5-34 5-17 6-6 2z', '#7d0c1e'); p('M-4-4C-14-19-36-22-40-12-32-19-16-15-4-1z', '#e5586b'); x.restore(); }
      p('M-7-6Q0-10 7-6Q9 2 7 8Q0 11-7 8Q-9 1-7-6z', '#d42a43'); p('M-5-5Q0-8 4-5L2-2Q-2-4-5-2z', '#f08493'); x.restore();
    };
    for (let k = 1; k < n; k++) bow(k * sw, 13, .72); bow(4, 13, .72); bow(w - 4, 13, .72);
    $('garland').querySelectorAll('i').forEach(e => e.remove()); $('garland').insertAdjacentHTML('beforeend', html);
  };

  // A phone's address bar changes the height while scrolling, so only a real change repaints.
  let W = 0, H = 0; const size = () => { const w = innerWidth, h = Math.max(innerHeight, 480); if (w === W && h <= H && H - h < 160) return; W = w; H = h + (w < 861 ? 90 : 0); paint(W, H); garland(W); };
  size(); let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(size, 120); });
  if (!calm && matchMedia('(pointer: fine)').matches) addEventListener('pointermove', e => { const q = e.clientX / W - .5; $('mid').style.transform = `translate3d(${-20 - q * 14}px,0,0)`; $('near').style.transform = `translate3d(${-40 - q * 34}px,0,0)`; }, { passive: true });
}
