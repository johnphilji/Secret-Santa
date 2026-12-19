// The 3D world: a snow globe with one house per family and one snowman per cousin, and the gift box.
// Scene.village(families) rebuilds it, Scene.mode(name) moves the camera, Scene.storm(on) shakes it.
const Scene = (() => {
  const off = { village() {}, mode() {}, storm() {}, wrap() {}, charge() {}, unwrap() {}, ok: false };
  if (!window.THREE) return off;
  const T = THREE, canvas = document.getElementById('gl');
  let R;
  try { R = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }); } catch { return off; }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  R.outputEncoding = T.sRGBEncoding; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.08;
  R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(), FOV = 28, cam = new T.PerspectiveCamera(FOV, 1, .5, 120);
  const world = new T.Group(), giftWorld = new T.Group();
  scene.add(world, giftWorld); giftWorld.visible = false;
  const rnd = (a, b) => a + Math.random() * (b - a), lin = c => new T.Color(c).convertSRGBToLinear();

  /* Light and reflections */
  scene.add(new T.HemisphereLight(0xdfeaff, 0x9a5f70, .62));
  const sun = new T.DirectionalLight(0xfff0e2, 1.5);
  sun.position.set(-5, 8, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3.4, bottom: -3, near: 1, far: 20 });
  sun.shadow.bias = -.0015; sun.shadow.normalBias = .02; scene.add(sun);
  const rim = new T.DirectionalLight(0xbfe2ff, .6); rim.position.set(6, 2, -5); scene.add(rim);
  {
    const env = new T.Scene(), card = (c, x, y, z, w, h) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: c, side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
    env.background = new T.Color(0x16343a);
    card(0xffffff, -6, 5, 5, 6, 5); card(0xffd9c4, 7, 2, 3, 2, 8); card(0xbfdcff, 0, 8, -4, 9, 3); card(0xffc890, 4, -3, 6, 9, 3);
    const pm = new T.PMREMGenerator(R); scene.environment = pm.fromScene(env, .04).texture;
  }

  /* Merge coloured parts into one mesh, so a whole house is one draw */
  const part = (g, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
    ({ g, c: lin(c), m: new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz)) });
  const merge = parts => {
    const p = [], n = [], c = [];
    for (const q of parts) {
      const g = (q.g.index ? q.g.toNonIndexed() : q.g.clone()).applyMatrix4(q.m), a = g.attributes;
      for (const v of a.position.array) p.push(v);
      for (const v of a.normal.array) n.push(v);
      for (let i = 0; i < a.position.count; i++) c.push(q.c.r, q.c.g, q.c.b);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
    return g;
  };
  const matte = new T.MeshStandardMaterial({ vertexColors: true, roughness: .78, envMapIntensity: .35 });
  const lit = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const solid = (g, m = matte) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };

  /* Round glowing points, used for snow, lights, comets and confetti */
  const scaleU = { value: 1 }, timeU = { value: 0 };
  const points = (n, glow) => {
    const g = new T.BufferGeometry(), at = (k, s) => { const a = new T.BufferAttribute(new Float32Array(n * s), s); g.setAttribute(k, a); return a; };
    const o = new T.Points(g, new T.ShaderMaterial({
      uniforms: { s: scaleU, t: timeU, k: { value: 1 }, m: { value: 1 } }, transparent: true, depthWrite: false, blending: glow ? T.AdditiveBlending : T.NormalBlending,
      vertexShader: 'attribute vec3 col;attribute vec2 dat;uniform float s,t,m;varying vec3 c;varying float a;void main(){c=col;a=dat.y<0.?.45+.55*sin(t*2.2-dat.y*40.):dat.y;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=max(1.,dat.x*m*s/-p.z);gl_Position=projectionMatrix*p;}',
      fragmentShader: `uniform float k;varying vec3 c;varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float f=${glow ? 'pow(1.-d,2.4)+smoothstep(.28,.1,d)' : 'smoothstep(1.,.45,d)'};gl_FragColor=vec4(${glow ? 'mix(c,vec3(1.),smoothstep(.25,0.,d)*.7)' : 'c'},min(f,1.)*a*k);}`
    }));
    o.pos = at('position', 3); o.col = at('col', 3); o.dat = at('dat', 2); o.frustumCulled = false;
    o.tint = (i, hex) => { const c = new T.Color(hex); o.col.setXYZ(i, c.r, c.g, c.b); };
    o.touch = () => { o.pos.needsUpdate = o.col.needsUpdate = o.dat.needsUpdate = true; };
    return o;
  };

  /* Globe */
  const GR = 2.2, globe = new T.Group(), inside = new T.Group(); world.add(globe); globe.add(inside);
  const ground = (x, z) => { const r = Math.hypot(x, z); return -.72 + .26 * Math.exp(-r * r / .5) + .05 * Math.sin(x * 2.3 + .6) * Math.cos(z * 2.1) + .03 * Math.sin(x * 4 + z * 3); };
  const sky = new T.Mesh(new T.SphereGeometry(GR * .985, 64, 48), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: { t: timeU },
    vertexShader: 'varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float t;varying vec3 p;float h(vec2 v){return fract(sin(dot(v,vec2(41.3,289.1)))*43758.5);}
    void main(){float y=p.y/2.2;vec3 c=mix(vec3(1.,.78,.76),vec3(.55,.62,.86),smoothstep(-.35,.12,y));c=mix(c,vec3(.12,.25,.5),smoothstep(.05,.55,y));c=mix(c,vec3(.04,.1,.27),smoothstep(.5,1.,y));
    float w=sin(p.x*1.6+t*.16)*.16+sin(p.x*3.7-t*.11)*.06;float b=y-.42-w;float ray=.65+.35*sin(p.x*17.+sin(p.x*5.+t*.4)*2.);
    c+=vec3(.25,.95,.72)*exp(-abs(b)*(b>0.?5.:16.))*.5*ray;c+=vec3(.75,.3,.75)*exp(-abs(b-.2)*7.)*.22*ray;
    vec2 g=vec2(atan(p.x,p.z)*22.,y*26.),i=floor(g);float s=h(i);if(s>.9){float d=length(fract(g)-.5);c+=smoothstep(.16,0.,d)*smoothstep(.1,.5,y)*(.5+.5*sin(t*1.5+s*90.));}
    gl_FragColor=vec4(c,1.);}`
  }));
  sky.renderOrder = -2; globe.add(sky);
  {
    const g = new T.CircleGeometry(1, 72), rings = 26, pos = [], idx = [], seg = 80;
    for (let r = 0; r <= rings; r++) for (let s = 0; s <= seg; s++) { const q = r / rings * 2.06, a = s / seg * Math.PI * 2, x = Math.cos(a) * q, z = Math.sin(a) * q; pos.push(x, ground(x, z), z); }
    for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = r * (seg + 1) + s, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const s = new T.BufferGeometry(); s.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); s.setIndex(idx); s.computeVertexNormals(); g.dispose();
    const m = solid(s, new T.MeshStandardMaterial({ color: lin('#f4f7ff'), roughness: .9, envMapIntensity: .3, side: 2 })); m.castShadow = false; inside.add(m);
    const bank = new T.Mesh(new T.SphereGeometry(2.13, 80, 16, 0, Math.PI * 2, 1.885, .22), m.material); bank.receiveShadow = true; globe.add(bank);
  }
  const glass = new T.Mesh(new T.SphereGeometry(GR, 96, 64), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: 'varying vec3 n,v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
    fragmentShader: `varying vec3 n,v;void main(){vec3 N=normalize(n);float f=pow(1.-max(dot(N,v),0.),2.8);vec3 r=reflect(-v,N);
    float a=pow(max(dot(r,normalize(vec3(-.62,.62,.48))),0.),260.);float w=smoothstep(.5,.56,r.x*-1.)*smoothstep(.86,.8,r.x*-1.)*smoothstep(.12,.2,r.y)*smoothstep(.74,.66,r.y)*step(0.,r.z+.35);
    float low=pow(max(dot(r,normalize(vec3(.75,-.35,.1))),0.),10.);vec3 c=vec3(.8,.92,1.)*f*.95+vec3(1.)*(a*.5+w*.13)+vec3(1.,.5,.52)*low*.3;gl_FragColor=vec4(c,clamp(f+a+w*.5+low*.4,0.,1.));}`
  }));
  glass.renderOrder = 5; globe.add(glass);

  /* Base: turned wood, brass bands and a name plate */
  {
    const V = (a) => a.map(([x, y]) => new T.Vector2(x, y));
    const wood = new T.MeshStandardMaterial({ color: lin('#4b1a16'), roughness: .32, metalness: .05, envMapIntensity: 1.1 });
    const brass = new T.MeshStandardMaterial({ color: lin('#f2c877'), roughness: .34, metalness: .7, envMapIntensity: 1.15 });
    const lathe = (p, m) => { const o = solid(new T.LatheGeometry(V(p).reverse(), 96), m); world.add(o); };
    lathe([[0, -1.02], [1.72, -1.02], [1.84, -1.1], [1.86, -1.22], [1.78, -1.34], [1.8, -1.5], [1.94, -1.86], [2.08, -2.06], [2.3, -2.18], [2.34, -2.3], [2.34, -2.42], [0, -2.42]], wood);
    lathe([[1.83, -1.0], [1.95, -1.03], [1.99, -1.1], [1.95, -1.17], [1.83, -1.2]], brass);
    lathe([[2.28, -2.17], [2.39, -2.2], [2.42, -2.26], [2.39, -2.32], [2.28, -2.34]], brass);
    const c = document.createElement('canvas'); c.width = 1024; c.height = 230;
    const x = c.getContext('2d'), tex = new T.CanvasTexture(c); tex.encoding = T.sRGBEncoding; tex.anisotropy = 8;
    const write = () => {
      const g = x.createLinearGradient(0, 0, 1024, 230); g.addColorStop(0, '#f6d9a6'); g.addColorStop(.5, '#d9a861'); g.addColorStop(1, '#f3d29b');
      x.fillStyle = g; x.fillRect(0, 0, 1024, 230); x.strokeStyle = '#6b3a14'; x.lineWidth = 5; x.strokeRect(20, 20, 984, 190);
      x.fillStyle = '#4a1d10'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '150px "Grand Hotel", Georgia, serif'; x.fillText('Secret Santa ' + new Date().getFullYear(), 512, 112, 900); tex.needsUpdate = true;
    };
    write(); document.fonts?.load('150px "Grand Hotel"').then(write, () => {});
    const plate = new T.Mesh(new T.CylinderGeometry(1.875, 1.955, .38, 40, 1, true, -.44, .88), new T.MeshStandardMaterial({ map: tex, roughness: .38, metalness: .35, envMapIntensity: .9 }));
    plate.position.y = -1.67; world.add(plate);
    const sc = document.createElement('canvas'); sc.width = sc.height = 128; const sx = sc.getContext('2d'), sg = sx.createRadialGradient(64, 64, 20, 64, 64, 64);
    sg.addColorStop(0, 'rgba(38,66,96,.55)'); sg.addColorStop(1, 'rgba(38,66,96,0)'); sx.fillStyle = sg; sx.fillRect(0, 0, 128, 128);
    const st = new T.CanvasTexture(sc), shade = (s, y, to) => { const o = new T.Mesh(new T.PlaneGeometry(s, s), new T.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false })); o.rotation.x = -Math.PI / 2; o.position.y = y; o.renderOrder = -5; to.add(o); return o; };
    shade(7.4, -2.43, world); shade(5.6, -1.02, giftWorld);
  }

  /* Tree */
  const tree = new T.Group(); inside.add(tree);
  {
    const p = [part(new T.CylinderGeometry(.07, .1, .3, 10), '#5a3526', 0, .1)];
    for (let i = 0; i < 6; i++) {
      const r = .62 - i * .095, h = .46 - i * .025, y = .36 + i * .235;
      p.push(part(new T.ConeGeometry(r, h, 18, 1), i % 2 ? '#1d6b4c' : '#17593f', 0, y, 0, 0, i * .4));
      for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2 + i * .5; p.push(part(new T.SphereGeometry(.075 - i * .006, 8, 6), '#f4f8ff', Math.cos(a) * r * .86, y - h * .42, Math.sin(a) * r * .86, 0, 0, 0, 1, .5, 1)); }
    }
    tree.add(solid(merge(p))); tree.position.y = ground(0, 0) - .03;
    const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + Math.PI / 2, r = i % 2 ? .06 : .145; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const star = new T.Mesh(new T.ExtrudeGeometry(s, { depth: .04, bevelEnabled: false }), new T.MeshBasicMaterial({ color: 0xffe9a8, toneMapped: false })); star.position.set(0, 1.83, -.02); tree.add(star); tree.star = star;
    const L = points(91, true), cs = ['#ffd27a', '#ff6b78', '#8fdcff', '#ffffff', '#ffb35c'];
    for (let i = 0; i < 90; i++) { const q = i / 90, a = i * 1.02, r = .6 * (1 - q) + .03; L.pos.setXYZ(i, Math.cos(a) * r, .26 + q * 1.42, Math.sin(a) * r); L.tint(i, cs[i % 5]); L.dat.setXY(i, .13, -Math.random()); }
    L.pos.setXYZ(90, 0, 1.83, 0); L.tint(90, '#ffdf9a'); L.dat.setXY(90, .95, .6); L.touch(); tree.add(L);
  }

  /* Houses and snowmen */
  const prism = (w, h, d) => { const s = new T.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath(); const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); return g; };
  const B = (x, y, z) => new T.BoxGeometry(x, y, z), Sp = r => new T.SphereGeometry(r, 16, 12);
  const houseGeo = color => {
    const wall = '#' + new T.Color(color).lerp(new T.Color('#ffffff'), .12).getHexString(), p = [part(B(.5, .36, .42), wall, 0, .18), part(prism(.5, .27, .42), wall, 0, .36), part(B(.09, .24, .09), '#8c4a3c', .15, .6, -.07), part(B(.12, .05, .12), '#ffffff', .15, .73, -.07), part(B(.13, .2, .02), '#fff3e2', 0, .1, .216), part(B(.1, .17, .03), '#6d1522', 0, .085, .216), part(Sp(.012), '#ffd98c', .03, .09, .236), part(new T.TorusGeometry(.032, .011, 6, 14), '#1d6b4c', 0, .13, .236), part(B(.58, .06, .5), '#eef4ff', 0, .0, 0)];
    for (const s of [-1, 1]) {
      p.push(part(B(.42, .06, .54), '#fbfdff', s * .145, .515, 0, 0, 0, -s * .82), part(B(.14, .15, .02), '#fff3e2', s * .155, .21, .215));
      for (let i = 0; i < 4; i++) p.push(part(new T.ConeGeometry(.014, rnd(.05, .09), 6), '#e8f4ff', s * .283, .33, -.2 + i * .13, Math.PI));
    }
    return merge(p);
  };
  const winGeo = merge([part(B(.05, .055, .02), '#ffd98a', -.185, .243, .221), part(B(.05, .055, .02), '#ffd98a', -.125, .243, .221), part(B(.05, .055, .02), '#ffd98a', -.185, .177, .221), part(B(.05, .055, .02), '#ffd98a', -.125, .177, .221), part(B(.05, .055, .02), '#ffd98a', .185, .243, .221), part(B(.05, .055, .02), '#ffd98a', .125, .243, .221), part(B(.05, .055, .02), '#ffd98a', .185, .177, .221), part(B(.05, .055, .02), '#ffd98a', .125, .177, .221), part(new T.CylinderGeometry(.045, .045, .02, 16), '#ffe2a0', 0, .45, .205, Math.PI / 2), part(B(.02, .07, .07), '#ffd98a', .245, .2, .04), part(B(.02, .07, .07), '#ffd98a', -.245, .2, .04)]);
  const manGeo = color => merge([
    part(Sp(.09), '#ffffff', 0, .075), part(Sp(.062), '#ffffff', 0, .19), part(new T.TorusGeometry(.05, .02, 8, 18), color, 0, .145, 0, Math.PI / 2), part(B(.028, .08, .016), color, .035, .11, .082, -.15, 0, .12),
    part(new T.ConeGeometry(.012, .06, 8), '#f07a28', 0, .188, .082, Math.PI / 2), part(Sp(.008), '#231a22', -.022, .207, .057), part(Sp(.008), '#231a22', .022, .207, .057), part(Sp(.008), '#231a22', 0, .09, .09), part(Sp(.008), '#231a22', 0, .055, .088),
    part(new T.ConeGeometry(.052, .1, 14), color, 0, .275, 0, 0, 0, -.12), part(new T.TorusGeometry(.046, .014, 8, 18), '#ffffff', 0, .232, 0, Math.PI / 2), part(Sp(.019), '#ffffff', .008, .33),
    part(new T.CylinderGeometry(.005, .005, .1, 5), '#5a3526', -.115, .14, 0, 0, 0, .9), part(new T.CylinderGeometry(.005, .005, .1, 5), '#5a3526', .115, .14, 0, 0, 0, -.9)]);
  const town = new T.Group(); inside.add(town);
  const houses = new Map(), labels = document.getElementById('labels');
  let men = [];
  const free = o => { town.remove(o); o.traverse(m => { if (m.geometry && m.geometry !== winGeo) m.geometry.dispose(); }); };
  const place = (o, x, z, s, ry) => { o.to = { x, y: ground(x, z) - .01, z, s, ry }; if (!o.born) { o.born = true; o.position.set(x, o.to.y, z); o.rotation.y = ry; o.scale.setScalar(calm ? s : .001); o.v = 0; } };
  const village = fams => {
    const keep = new Set(), n = Math.max(fams.length, 1), hs = Math.min(1, 5.4 / n + .12) * (n < 4 ? 1.12 : 1); men = [];
    fams.forEach((f, i) => {
      keep.add(f.id); let h = houses.get(f.id);
      if (h && h.color !== f.color) { free(h.home); h.men.forEach(free); h.tag.remove(); houses.delete(f.id); h = null; }
      if (!h) {
        const home = new T.Group(), g = points(2, true); home.add(solid(houseGeo(f.color)), new T.Mesh(winGeo, lit));
        [-1, 1].forEach((s, k) => { g.pos.setXYZ(k, s * .155, .21, .26); g.tint(k, '#ffb650'); g.dat.setXY(k, .5, .42); }); g.touch(); home.add(g); town.add(home);
        const tag = document.createElement('span'); labels.append(tag); h = { home, men: [], tag, color: f.color }; houses.set(f.id, h);
      }
      h.tag.textContent = f.name; h.tag.style.setProperty('--c', f.color);
      const a = i / n * Math.PI * 2 + .5, R0 = 1.22; place(h.home, Math.sin(a) * R0, Math.cos(a) * R0, hs, a);
      while (h.men.length > f.people.length) free(h.men.pop());
      while (h.men.length < f.people.length) { const m = solid(manGeo(f.color)); town.add(m); h.men.push(m); }
      const k = f.people.length, arc = Math.min(Math.PI * 2 / n * .84, 1.5), gap = k > 1 ? Math.min(arc / (k - 1), .2) : 0, ms = Math.min(1.2, Math.max(.6, gap ? gap / .13 : 1.2));
      h.men.forEach((m, j) => { const b = a + (j - (k - 1) / 2) * gap, q = 1.73 + (j % 2 ? .07 : -.04); place(m, Math.sin(b) * q, Math.cos(b) * q, ms, b); men.push(m); });
    });
    for (const [id, h] of houses) if (!keep.has(id)) { free(h.home); h.men.forEach(free); h.tag.remove(); houses.delete(id); }
  };

  /* A toy train round the tree, and smoke from its funnel and the chimneys */
  const TR = .79, train = []; let cheer = 0, tra = 0;
  {
    for (const q of [-.035, .035]) { const c = []; for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, x = Math.sin(a) * (TR + q), z = Math.cos(a) * (TR + q); c.push(new T.Vector3(x, ground(x, z) + .012, z)); } inside.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(c, true), 120, .006, 5, true), new T.MeshStandardMaterial({ color: lin('#8a6a4a'), roughness: .6 }))); }
    const wheel = (x, z, r) => part(new T.CylinderGeometry(r, r, .016, 14), '#2b2226', x, r, z, 0, 0, Math.PI / 2), wheels = (zs, r) => zs.flatMap(z => [wheel(-.042, z, r), wheel(.042, z, r)]);
    const car = (c, load) => [part(B(.085, .05, .15), c, 0, .055), part(B(.095, .012, .16), '#f2c877', 0, .084), part(B(.016, .014, .05), '#2b2226', 0, .04, .095), ...wheels([-.048, .048], .022), ...load];
    const box = (c, rib, z, s) => [part(B(s, s, s), c, 0, .088 + s / 2, z), part(B(s * 1.03, s * 1.03, s * .25), rib, 0, .088 + s / 2, z), part(Sp(s * .2), rib, 0, .095 + s, z)];
    const cars = [
      [part(new T.CylinderGeometry(.038, .038, .13, 18), '#c21f35', 0, .085, .035, Math.PI / 2), part(new T.CylinderGeometry(.04, .04, .014, 18), '#f2c877', 0, .085, .1, Math.PI / 2), part(B(.09, .115, .07), '#14604a', 0, .1, -.06), part(B(.108, .014, .09), '#fbfdff', 0, .163, -.06), part(new T.CylinderGeometry(.018, .011, .05, 12), '#2b2226', 0, .14, .07), part(Sp(.016), '#f2c877', 0, .125, .02), part(B(.084, .03, .2), '#2b2226', 0, .04), part(new T.ConeGeometry(.045, .05, 4), '#f2c877', 0, .03, .115, Math.PI / 2, Math.PI / 4), ...wheels([-.06, 0, .055], .026)],
      car('#14604a', [...box('#f4c24d', '#c21f35', -.035, .06), ...box('#ffffff', '#3566c4', .04, .048)]),
      car('#c21f35', [part(new T.ConeGeometry(.04, .07, 12), '#1d6b4c', 0, .125), part(new T.ConeGeometry(.03, .06, 12), '#1d6b4c', 0, .165), part(Sp(.01), '#ffe9a8', 0, .2)]),
      car('#3566c4', [...box('#c21f35', '#ffffff', -.035, .056), ...box('#8746ab', '#f4c24d', .038, .05)])];
    cars.forEach((p, i) => { const m = solid(merge(p)); m.scale.setScalar(1.15); inside.add(m); train.push(m); });
    const g = points(1, true); g.pos.setXYZ(0, 0, .085, .13); g.tint(0, '#ffe2a0'); g.dat.setXY(0, .28, .8); g.touch(); train[0].add(g);
  }
  const PN = 64, puffs = points(PN, false), pf = Array.from({ length: PN }, () => ({ t: 9, life: 1 })); puffs.renderOrder = 2; inside.add(puffs); let pn = 0, pt = 0;
  for (let i = 0; i < PN; i++) { puffs.tint(i, '#f1f5fb'); puffs.dat.setXY(i, 0, 0); }
  const pv = new T.Vector3(), puff = (o, x, y, z, s) => { pv.set(x, y, z).applyQuaternion(o.quaternion).multiplyScalar(o.scale.x).add(o.position); pf[pn++ % PN] = { x: pv.x, y: pv.y, z: pv.z, t: 0, life: rnd(1.3, 2), s }; };
  const stepTrain = dt => {
    tra += dt * (storming ? 1.5 : .32);
    train.forEach((m, i) => { const a = tra - i * .262, x = Math.sin(a) * TR, z = Math.cos(a) * TR; m.position.set(x, ground(x, z) + .014 + (storming ? Math.abs(Math.sin(timeU.value * 20 + i)) * .03 : 0), z); m.rotation.y = a + Math.PI / 2; });
    if (calm) return;
    if ((pt += dt) > .2) { pt = 0; puff(train[0], 0, .18, .07, .6); const hs = [...houses.values()]; if (hs.length && Math.random() < .75) { const h = hs[Math.random() * hs.length | 0].home; if (h.scale.x > .3) puff(h, .15, .78, -.07, 1); } }
    pf.forEach((p, i) => { p.t += dt; const k = p.t / p.life; if (k < 1) { puffs.pos.setXYZ(i, p.x + Math.sin(p.t * 2 + i) * .03 + k * .06, p.y + p.t * .17, p.z); puffs.dat.setXY(i, (.06 + k * .13) * p.s, .6 * (1 - k) * Math.min(1, k * 8)); } else puffs.dat.setXY(i, 0, 0); }); puffs.touch();
  };

  /* Snow in the globe, snow outside, and the comets of the draw */
  const N = 1500, snow = points(N, false), vel = new Float32Array(N * 3); snow.renderOrder = 3; globe.add(snow);
  const drop = (i, any) => { const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * 1.9, y = any ? rnd(-.6, 1.9) : rnd(1.1, 2); const lim = Math.sqrt(Math.max(.1, 4.4 - y * y)); const q = Math.min(r, lim); snow.pos.setXYZ(i, Math.cos(a) * q, y, Math.sin(a) * q); vel[i * 3] = vel[i * 3 + 1] = vel[i * 3 + 2] = 0; };
  for (let i = 0; i < N; i++) { drop(i, true); snow.tint(i, '#ffffff'); snow.dat.setXY(i, rnd(.02, .05), rnd(.65, 1)); } snow.touch();
  const air = points(150, false); air.renderOrder = 8; scene.add(air); const airv = [];
  for (let i = 0; i < 150; i++) { air.pos.setXYZ(i, rnd(-11, 11), rnd(-6, 6), rnd(-9, 4)); air.tint(i, '#ffffff'); air.dat.setXY(i, rnd(.04, .14), rnd(.15, .5)); airv.push([rnd(.12, .4), rnd(0, 6)]); } air.touch();
  const CN = 16, CL = 22, comets = points(CN * CL, true); comets.renderOrder = 4; inside.add(comets); const runs = Array(CN).fill(null);
  const cc = ['#ffe39c', '#ff8a96', '#a5e6ff', '#ffffff'];

  let agit = calm ? 0 : .5, storming = false, spin = 0, vspin = .0022, shake = 0;
  const storm = on => { storming = on && !calm; if (on && !calm) agit = 1; };
  const stepSnow = dt => {
    snow.material.uniforms.m.value = 1 + agit * .9;
    for (let i = 0; i < N; i++) {
      let x = snow.pos.getX(i), y = snow.pos.getY(i), z = snow.pos.getZ(i), j = i * 3; const w = .5 + (i % 7) / 7;
      const s = agit * 8;
      vel[j] += (-z * s * w - x * s * .35 + rnd(-9, 9) * agit) * dt; vel[j + 2] += (x * s * w - z * s * .35 + rnd(-9, 9) * agit) * dt;
      vel[j + 1] += (-.5 * w + agit * (2.6 * Math.sin(x * 2 + i) + .25) + rnd(-7, 7) * agit) * dt;
      const d = Math.exp(-dt * (agit > .05 ? 1.4 : 2.6)); vel[j] *= d; vel[j + 1] *= d; vel[j + 2] *= d;
      x += (vel[j] + Math.sin(timeU.value + i) * .03) * dt; y += vel[j + 1] * dt; z += vel[j + 2] * dt;
      const r = Math.hypot(x, y, z); if (r > 2.1) { x *= 2.1 / r; y *= 2.1 / r; z *= 2.1 / r; vel[j] *= -.3; vel[j + 1] *= -.3; vel[j + 2] *= -.3; }
      if (y < ground(x, z)) { if (agit > .2) { y = ground(x, z) + .02; vel[j + 1] = rnd(.4, 2.4) * agit; } else { drop(i); continue; } }
      snow.pos.setXYZ(i, x, y, z);
    } snow.pos.needsUpdate = true;
  };
  // These lights fly between random snowmen. They never trace the real result.
  const stepComets = dt => {
    const v = new T.Vector3();
    runs.forEach((r, i) => {
      if (!r && storming && men.length > 1 && Math.random() < dt * 5) { const a = men[Math.random() * men.length | 0], b = men[Math.random() * men.length | 0]; if (a !== b) { const p = a.position.clone(), q = b.position.clone(); p.y += .2; q.y += .2; const m = p.clone().add(q).multiplyScalar(.35); m.y = rnd(1.2, 2.3); runs[i] = r = { c: new T.QuadraticBezierCurve3(p, m, q), t: 0, v: rnd(.7, 1.1), k: cc[Math.random() * 4 | 0] }; } }
      for (let j = 0; j < CL; j++) { const n = i * CL + j, u = r ? r.t - j * .016 : -1; if (u >= 0 && u <= 1) { r.c.getPoint(u, v); comets.pos.setXYZ(n, v.x, v.y, v.z); comets.tint(n, r.k); comets.dat.setXY(n, .17 * (1 - j / CL) + .03, 1 - j / CL); } else comets.dat.setXY(n, 0, 0); }
      if (r && (r.t += dt * r.v) > 1.4) runs[i] = null;
    }); comets.touch();
  };

  /* Gift box */
  const gift = new T.Group(), lid = new T.Group(); giftWorld.add(gift); gift.add(lid);
  const paperC = document.createElement('canvas'); paperC.width = paperC.height = 512; const paperT = new T.CanvasTexture(paperC); paperT.encoding = T.sRGBEncoding; paperT.anisotropy = 8;
  const paper = new T.MeshStandardMaterial({ map: paperT, roughness: .5, envMapIntensity: .55 }), ribbon = new T.MeshStandardMaterial({ roughness: .26, metalness: .12, envMapIntensity: 1.2, side: 2 });
  const print = color => {
    const x = paperC.getContext('2d'); x.fillStyle = '#fff6ee'; x.fillRect(0, 0, 512, 512); x.strokeStyle = x.fillStyle = color; x.lineCap = 'round';
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      x.save(); x.translate(64 + c * 128, 64 + r * 128);
      if ((r + c) % 2) { x.lineWidth = 5; for (let k = 0; k < 6; k++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -36); x.moveTo(-11, -32); x.lineTo(0, -21); x.lineTo(11, -32); x.stroke(); } }
      else { for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(0, -38 + k * 18); x.lineTo(15 + k * 5, -12 + k * 18); x.lineTo(-15 - k * 5, -12 + k * 18); x.fill(); } x.fillRect(-4, 20, 8, 14); }
      x.restore();
    } paperT.needsUpdate = true; ribbon.color.copy(lin(color)); if (beamU) beamU.value = 0;
  };
  const mk = (g, m, x, y, z, to) => { const o = solid(g, m); o.position.set(x, y, z); to.add(o); return o; };
  mk(B(2.1, 1.5, 2.1), paper, 0, -.25, 0, gift); mk(B(2.13, 1.5, .36), ribbon, 0, -.25, 0, gift); mk(B(.36, 1.5, 2.13), ribbon, 0, -.25, 0, gift);
  const inner = new T.Mesh(new T.PlaneGeometry(1.96, 1.96), new T.MeshBasicMaterial({ color: 0xfff1c9, toneMapped: false })); inner.rotation.x = -Math.PI / 2; inner.position.y = .506; gift.add(inner);
  mk(B(2.26, .4, 2.26), paper, 0, 0, 0, lid); mk(B(2.29, .41, .36), ribbon, 0, .003, 0, lid); mk(B(.36, .41, 2.29), ribbon, 0, .003, 0, lid);
  {
    const loop = (l, w, t) => { const s = new T.Shape(), o = (p, l, w, d) => { p.moveTo(d, 0); p.bezierCurveTo(l * .35, w * 1.5, l, w * 1.5, l, w * .35); p.bezierCurveTo(l, -w * .35, l * .4, -w * .35, d, 0); }; o(s, l, w, 0); const h = new T.Path(); o(h, l - t, w - t, t * 1.6); s.holes.push(h); const g = new T.ExtrudeGeometry(s, { depth: .34, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 2, curveSegments: 20 }); g.translate(0, 0, -.17); return g; };
    const big = loop(.95, .42, .05), small = loop(.66, .34, .045);
    for (let i = 0; i < 4; i++) { const o = mk(i % 2 ? small : big, ribbon, 0, .22, 0, lid); o.rotation.y = i * Math.PI / 2 + .5; o.rotation.order = 'YXZ'; o.rotation.z = .18; }
    for (let i = 0; i < 3; i++) { const o = mk(small, ribbon, 0, .28, 0, lid); o.rotation.order = 'YXZ'; o.rotation.y = i * 2.1 + 1; o.rotation.z = .75; o.scale.setScalar(.8); }
    mk(Sp(.15), ribbon, 0, .34, 0, lid);
  }
  const beamU = { value: 0 }, beam = new T.Mesh(new T.CylinderGeometry(2.3, .98, 5, 48, 1, true), new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: 2, blending: T.AdditiveBlending, uniforms: { k: beamU, t: timeU },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float k,t;varying vec2 u;void main(){float r=.6+.25*sin(u.x*40.+t*.7)+.15*sin(u.x*90.-t);gl_FragColor=vec4(1.,.86,.66,pow(1.-u.y,1.8)*.42*k*r);}'
  })); beam.position.y = 3; beam.renderOrder = 6; gift.add(beam);
  const BN = 420, burst = points(BN, true), bv = []; burst.renderOrder = 7; giftWorld.add(burst); let opened = -1, dropIn = 0, tense = -1;
  const wrap = color => { print(color || '#1f8a70'); opened = tense = -1; gift.position.x = 0; gift.scale.setScalar(1); dropIn = calm ? 1 : 0; lid.position.set(0, .68, 0); lid.rotation.set(0, 0, 0); lid.visible = true; beamU.value = 0; burst.visible = false; };
  const charge = () => { if (!calm) { tense = 0; dropIn = 1; } };
  const unwrap = () => {
    opened = 0; tense = -1; gift.position.x = 0; burst.visible = !calm;
    for (let i = 0; i < BN; i++) { const a = rnd(0, 6.28), s = rnd(.3, 2.6); bv[i] = [Math.cos(a) * s, rnd(3, 8.5), Math.sin(a) * s, rnd(.6, 1.7)]; burst.pos.setXYZ(i, rnd(-.6, .6), .5, rnd(-.6, .6)); burst.tint(i, ['#ffe3a0', '#ffffff', '#ff9aa6', '#b5ecff'][i % 4]); } burst.touch();
  };
  const stepGift = dt => {
    if (dropIn < 1) dropIn = Math.min(1, dropIn + dt * 1.1);
    const b = 1 - dropIn, bounce = dropIn < .5 ? 5 * (1 - 4 * dropIn * dropIn) : Math.abs(Math.sin((dropIn - .5) * Math.PI * 4)) * .5 * b;
    gift.position.y = bounce; gift.rotation.y = calm ? .6 : .6 + Math.sin(timeU.value * .5) * .16 + b * 2.4;
    if (opened < 0 && tense >= 0) { // light pushes at the lid, harder and harder
      tense += dt; const k = Math.min(1, tense / 1.8) ** 1.5, t = timeU.value;
      gift.position.x = Math.sin(t * 53) * .05 * k; gift.rotation.z = Math.sin(t * 41) * .05 * k; gift.scale.set(1 + .05 * k, 1 + .08 * k * Math.abs(Math.sin(t * 9)), 1 + .05 * k);
      lid.position.y = .68 + (.03 + Math.abs(Math.sin(t * 19)) * .14) * k; lid.rotation.z = Math.sin(t * 29) * .07 * k; beamU.value = .5 * k * (.7 + .3 * Math.sin(t * 23)); return;
    }
    if (opened < 0) { if (!calm && dropIn === 1) { const w = Math.max(0, Math.sin(timeU.value * 1.3) - .8) * 5; gift.rotation.z = Math.sin(timeU.value * 34) * .016 * w; lid.position.y = .68 + w * .025; } return; }
    opened += dt; const o = opened;  gift.rotation.z = 0;
    if (calm) { lid.visible = false; beamU.value = .8; return; }
    lid.position.set(o * o * 1.2 + o * .8, .68 + o * 7 - o * o * 1.9, -o * 1.2); lid.rotation.set(-o * 2.2, o * 1.5, -o * 3); lid.visible = o < 3.2;
    beamU.value = Math.min(1, o * 2.4) * (.82 + .18 * Math.sin(timeU.value * 2));
    const sq = Math.exp(-o * 5) * Math.sin(o * 22) * .12; gift.scale.set(1 + sq, 1 - sq, 1 + sq);
    if (o < 5) { for (let i = 0; i < BN; i++) { const v = bv[i], d = Math.exp(-dt * 1.1); v[1] = (v[1] - 4.2 * dt) * d; v[0] *= d; v[2] *= d; burst.pos.setXYZ(i, burst.pos.getX(i) + v[0] * dt, burst.pos.getY(i) + v[1] * dt, burst.pos.getZ(i) + v[2] * dt); burst.dat.setXY(i, .16 * v[3], Math.max(0, 1 - o / (2.2 * v[3] + .6))); } burst.touch(); } else burst.visible = false;
  };

  /* Camera: the globe or gift is fitted into whichever element is the current "hole" */
  let mode = 'setup', hole = document.getElementById('hole'), ease = 1, cur = null, W = 0, H = 0;
  const setMode = (m, el) => { if (hole !== el) ease = calm ? 1 : 0; mode = m; hole = el; world.visible = m !== 'gift'; giftWorld.visible = m === 'gift'; labels.hidden = m === 'gift'; if (m === 'gift') cur = null; };
  const size = () => { if (W === innerWidth && H === innerHeight) return; W = innerWidth; H = innerHeight; R.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); R.setSize(W, H, false); cam.aspect = W / H; };
  let drag = null, tap = 0, tapT = 0;
  canvas.addEventListener('pointerdown', e => { if (mode === 'gift') return; drag = tap = e.clientX; tapT = e.timeStamp; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; });
  canvas.addEventListener('pointermove', e => { if (drag === null) return; const d = e.clientX - drag; drag = e.clientX; vspin = d * .006; spin += vspin; if (!calm) agit = Math.min(.8, agit + Math.abs(d) * .004); });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, e => { if (n === 'pointerup' && drag !== null && Math.abs(e.clientX - tap) < 8 && e.timeStamp - tapT < 400 && !storming) { const b = hole.getBoundingClientRect(); if (e.clientY > b.top && e.clientY < b.bottom) { if (!calm) { agit = .75; shake = .5; cheer = timeU.value + 1.6; } Sound.play('shake'); } } drag = null; canvas.style.cursor = ''; });
  let last = performance.now(); const tv = new T.Vector3(), TAN = Math.tan(FOV * Math.PI / 360);
  const frame = now => {
    requestAnimationFrame(frame); const dt = Math.min(.04, (now - last) / 1000); last = now; size();
    const r = hole.getBoundingClientRect(); if (!r.width || r.bottom < -40) { if (cur?.blank) return; R.clear(); cur = { blank: true }; for (const h of houses.values()) h.tag.style.opacity = 0; return; }
    if (!calm) timeU.value += dt;
    const isGift = mode === 'gift', units = isGift ? Math.max(4.6 * H / r.height, 4.4 * W / r.width * H / W) : Math.max(5.5 * H / r.height, 5.2 * H / r.width);
    const want = { x: r.left + r.width / 2, y: r.bottom - (isGift ? 1.62 : 2.5) * H / units, d: units / (2 * TAN) };
    if (!cur || cur.blank) cur = want; ease = Math.min(1, ease + dt / 1.5); const k = ease >= 1 ? 1 : Math.min(1, .03 + ease * ease * .5); for (const q of 'xyd') cur[q] += (want[q] - cur[q]) * k;
    const el = isGift ? .34 : .2; cam.position.set(0, Math.sin(el) * cur.d - .1, Math.cos(el) * cur.d); cam.lookAt(0, isGift ? .25 : -.3, 0);
    cam.setViewOffset(W, H, W / 2 - cur.x, H / 2 - cur.y, W, H); cam.updateMatrixWorld();
    scaleU.value = H * R.getPixelRatio() / (2 * TAN);
    for (let i = 0; i < 150; i++) { const v = airv[i]; let y = air.pos.getY(i) - (calm ? 0 : v[0] * dt); if (y < -6) y = 6; air.pos.setXYZ(i, air.pos.getX(i) + (calm ? 0 : Math.sin(timeU.value * .6 + v[1]) * .002), y, air.pos.getZ(i)); } air.pos.needsUpdate = true;
    if (isGift) stepGift(dt);
    else {
      if (storming) { agit = 1; shake = Math.min(1, shake + dt * 2); vspin += (.05 - vspin) * dt; } else { agit *= Math.exp(-dt * .9); if (agit < .02) agit = 0; shake *= Math.exp(-dt * 4); if (drag === null) vspin += ((calm ? 0 : .0022) - vspin) * Math.min(1, dt * 1.6); }
      if (drag === null) spin += vspin * dt * 60; inside.rotation.y = spin;
      const t = timeU.value; world.position.set(Math.sin(t * 31) * .05 * shake, Math.abs(Math.sin(t * 23)) * .07 * shake, 0); world.rotation.z = Math.sin(t * 17) * .05 * shake;
      tree.star.rotation.y = t * .8; if (!calm) { stepTrain(dt); stepSnow(dt); stepComets(dt); }
      for (const o of town.children) { const q = o.to; if (!q) continue; o.v += ((q.s - o.scale.x) * 190 - o.v * 13) * dt; o.scale.setScalar(calm ? q.s : Math.max(.001, o.scale.x + o.v * dt)); const m = calm ? 1 : Math.min(1, dt * 5); o.position.x += (q.x - o.position.x) * m; o.position.z += (q.z - o.position.z) * m; o.position.y = ground(o.position.x, o.position.z) - .01; o.rotation.y += (q.ry - o.rotation.y) * m; }
      // Snowmen sway, and hop now and then, or all together when the globe is shaken or tapped.
      if (!calm) men.forEach((m, i) => { const p = i * 2.4, w = (t * .16 + i * .381) % 1, up = storming || t < cheer ? Math.abs(Math.sin(t * 7 + p)) * .13 : w < .07 ? Math.sin(w / .07 * Math.PI) * .1 : 0; m.position.y += up; m.rotation.z = Math.sin(t * 1.5 + p) * .06; });
      scene.updateMatrixWorld();
      for (const h of houses.values()) { tv.set(0, .88, 0).applyMatrix4(h.home.matrixWorld); const front = tv.z; tv.project(cam); h.tag.style.transform = `translate(-50%,-100%) translate(${((tv.x + 1) * W / 2).toFixed(1)}px,${((1 - tv.y) * H / 2).toFixed(1)}px)`; h.tag.style.opacity = storming ? 0 : Math.max(0, Math.min(1, front * 2 - .2)); }
    }
    R.render(scene, cam);
  };
  stepTrain(0); requestAnimationFrame(frame);
  return { village, mode: setMode, storm, wrap, charge, unwrap, ok: true };
})();
