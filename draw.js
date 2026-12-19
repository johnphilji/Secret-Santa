// The draw itself, with no page code, so it can be tested on its own.
// people: [{name, fam}]. Result: the people in giving order; each gives to the next, the last to the first.
const SantaDraw = (() => {
  // Unbiased random integer below n, drawn from a pool of secure random numbers.
  const pool = new Uint32Array(4096); let at = pool.length;
  const rand = n => {
    const top = Math.floor(2 ** 32 / n) * n;
    for (;;) {
      if (at === pool.length) { crypto.getRandomValues(pool); at = 0; }
      const v = pool[at++]; if (v < top) return v % n;
    }
  };
  const shuffle = list => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const counts = list => list.reduce((m, p) => m.set(p.fam, (m.get(p.fam) || 0) + 1), new Map());

  // A circle with no siblings side by side exists exactly when no family is more than half the group.
  const check = people => {
    if (people.length < 2) return { ok: false, why: 'few' };
    const [fam, size] = [...counts(people)].sort((a, b) => b[1] - a[1])[0];
    const short = size * 2 - people.length;
    return short > 0 ? { ok: false, why: 'big', fam, size, short } : { ok: true };
  };
  const valid = c => c.every((p, i) => p.fam !== c[(i + 1) % c.length].fam);

  const circle = people => {
    if (!check(people).ok) return null;
    // Shuffle until it fits: every allowed circle is equally likely.
    for (let t = 0; t < 5000; t++) { const c = shuffle(people); if (valid(c)) return c; }
    // Very tight groups: build it person by person, backing out of dead ends.
    const first = shuffle(people)[0];
    const step = (line, left) => {
      if (!left.length) return valid(line) ? line : null;
      const last = line[line.length - 1];
      for (const [fam, n] of counts(left)) {
        const ends = (fam === last.fam) + (fam === first.fam);
        if (n > Math.ceil((left.length - ends) / 2)) return null;
      }
      for (const p of shuffle(left)) {
        if (p.fam === last.fam) continue;
        const r = step([...line, p], left.filter(q => q !== p));
        if (r) return r;
      }
      return null;
    };
    return step([first], people.filter(p => p !== first));
  };

  // Gift tokens: scrambled so nobody reads a name by accident. This is not strong encryption.
  const ABC = 'abcdefghijklmnopqrstuvwxyz234567';
  const stream = (bytes, salt) => { let s = salt * 7919 + 104729; return bytes.map(b => { s = (s * 48271) % 2147483647; return b ^ (s & 255); }); };
  const sum = bytes => bytes.reduce((a, b) => (a * 31 + b) & 255, 7);
  const seal = data => {
    const raw = [...new TextEncoder().encode(JSON.stringify(data))], salt = rand(256);
    const all = [salt, ...stream([sum(raw), ...raw], salt)];
    let bits = 0, n = 0, out = '';
    for (const b of all) { bits = (bits << 8) | b; n += 8; while (n >= 5) { n -= 5; out += ABC[(bits >> n) & 31]; } bits &= (1 << n) - 1; }
    return n ? out + ABC[(bits << (5 - n)) & 31] : out;
  };
  const open = token => {
    try {
      let bits = 0, n = 0; const all = [];
      for (const c of token) { const v = ABC.indexOf(c); if (v < 0) return null; bits = (bits << 5) | v; n += 5; if (n >= 8) { n -= 8; all.push((bits >> n) & 255); bits &= (1 << n) - 1; } }
      const [check, ...raw] = stream(all.slice(1), all[0]);
      if (check !== sum(raw)) return null;
      const d = JSON.parse(new TextDecoder().decode(new Uint8Array(raw)));
      return d && typeof d.to === 'string' && typeof d.from === 'string' ? d : null;
    } catch { return null; }
  };
  return { check, circle, valid, seal, open, rand };
})();
if (typeof module !== 'undefined') module.exports = SantaDraw;
