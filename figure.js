/* Gym12 — 動作見本（オリジナルの簡易図）。2姿勢を同じ画角で補間し、手足の動く方向に矢印を付ける。 */
(function (root) {
  const NS = 'http://www.w3.org/2000/svg';
  const L = { torso: 50, uArm: 29, fArm: 27, thigh: 38, shin: 37, head: 10, neck: 6 };
  const rad = d => d * Math.PI / 180;
  const pt = (o, ang, len) => [o[0] + Math.cos(rad(ang)) * len, o[1] + Math.sin(rad(ang)) * len];
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpObj = (a, b, t) => {
    const o = {};
    for (const k in a) o[k] = Array.isArray(a[k]) ? a[k].map((v, i) => lerp(v, b[k][i], t)) : (typeof a[k] === 'number' ? lerp(a[k], b[k], t) : a[k]);
    return o;
  };

  // 横向き（右向き）。角度: 0=右, 90=下, -90=上
  const seat = (x, y, w = 46) => ({ t: 'rect', x: x - w / 2, y, w, h: 7 });
  const back = (x, y, ang, len = 58) => ({ t: 'line', a: [x, y], b: pt([x, y], ang, len), w: 7 });
  const POSES = {
    shoulderPress: { view: 'side', eff: 'hand', grip: true,
      props: [seat(88, 133), back(70, 133, -95)],
      a: { hip: [88, 130], torso: -95, uArm: 75, fArm: -88, thigh: 0, shin: 92 },
      b: { hip: [88, 130], torso: -95, uArm: -82, fArm: -86, thigh: 0, shin: 92 } },
    inclinePress: { view: 'side', eff: 'hand', grip: true,
      props: [seat(90, 136), back(74, 136, -118, 62)],
      a: { hip: [90, 133], torso: -118, uArm: 150, fArm: -55, thigh: 5, shin: 95 },
      b: { hip: [90, 133], torso: -118, uArm: -38, fArm: -38, thigh: 5, shin: 95 } },
    dip: { view: 'side', eff: 'hip', grip: false,
      props: [{ t: 'line', a: [60, 112], b: [120, 112], w: 5 }, { t: 'rect', x: 92, y: 158, w: 34, h: 7 }],
      a: { hip: [96, 120], torso: -88, uArm: 82, fArm: 96, thigh: 92, shin: 120 },
      b: { hip: [96, 140], torso: -80, uArm: 150, fArm: 62, thigh: 92, shin: 120 } },
    seatedRow: { view: 'side', eff: 'hand', grip: true,
      props: [seat(80, 138), { t: 'rect', x: 118, y: 78, w: 8, h: 46, r: 3 }],
      a: { hip: [80, 135], torso: -88, uArm: 0, fArm: 0, thigh: 5, shin: 70 },
      b: { hip: [80, 135], torso: -92, uArm: 128, fArm: -8, thigh: 5, shin: 70 } },
    dyRow: { view: 'side', eff: 'hand', grip: true,
      props: [seat(78, 140), { t: 'line', a: [112, 92], b: [124, 132], w: 8 }],
      a: { hip: [78, 137], torso: -62, uArm: 60, fArm: 62, thigh: 0, shin: 88 },
      b: { hip: [78, 137], torso: -62, uArm: 168, fArm: 40, thigh: 0, shin: 88 } },
    latPull: { view: 'side', eff: 'hand', grip: true,
      props: [seat(92, 140), { t: 'rect', x: 104, y: 112, w: 26, h: 7, r: 3 }],
      a: { hip: [92, 137], torso: -98, uArm: -78, fArm: -82, thigh: 0, shin: 92 },
      b: { hip: [92, 137], torso: -104, uArm: 112, fArm: -70, thigh: 0, shin: 92 } },
    chin: { view: 'side', eff: 'hip', grip: false,
      props: [{ t: 'line', a: [70, 28], b: [130, 28], w: 5 }, { t: 'rect', x: 80, y: 168, w: 40, h: 7 }],
      a: { hip: [100, 140], torso: -90, uArm: -86, fArm: -86, thigh: 60, shin: 140 },
      b: { hip: [100, 112], torso: -90, uArm: 120, fArm: -70, thigh: 60, shin: 140 } },
    legExt: { view: 'side', eff: 'foot', grip: true, gripPart: 'foot',
      props: [seat(86, 133), back(68, 133, -100)],
      a: { hip: [86, 130], torso: -100, uArm: 95, fArm: 40, thigh: 0, shin: 100 },
      b: { hip: [86, 130], torso: -100, uArm: 95, fArm: 40, thigh: -4, shin: -4 } },
    legPress: { view: 'side', eff: 'foot', grip: false,
      props: [seat(70, 140, 40), back(56, 140, -135, 56), { t: 'plate' }],
      a: { hip: [70, 137], torso: -140, uArm: 60, fArm: 20, thigh: -48, shin: 38 },
      b: { hip: [70, 137], torso: -140, uArm: 60, fArm: 20, thigh: -12, shin: -10 } },
    hackSquat: { view: 'side', eff: 'hip', grip: false,
      props: [{ t: 'line', a: [52, 175], b: [92, 30], w: 6 }, { t: 'rect', x: 100, y: 175, w: 40, h: 6 }],
      a: { hip: [80, 96], torso: -100, uArm: 60, fArm: -40, thigh: 82, shin: 96 },
      b: { hip: [86, 130], torso: -106, uArm: 60, fArm: -40, thigh: 6, shin: 116 } },
    legCurl: { view: 'side', eff: 'foot', grip: true, gripPart: 'foot', arc: true,
      props: [seat(84, 133), back(66, 133, -100), { t: 'rect', x: 92, y: 118, w: 34, h: 6, r: 3 }],
      a: { hip: [84, 130], torso: -100, uArm: 90, fArm: 30, thigh: 0, shin: 8 },
      b: { hip: [84, 130], torso: -100, uArm: 90, fArm: 30, thigh: 0, shin: 112 } },
    abCrunch: { view: 'side', eff: 'shoulder', grip: false,
      props: [seat(84, 133), back(66, 133, -95, 40)],
      a: { hip: [84, 130], torso: -95, uArm: -50, fArm: 150, thigh: 0, shin: 92 },
      b: { hip: [84, 130], torso: -42, uArm: 20, fArm: -120, thigh: 0, shin: 92 } },
    bicepsCurl: { view: 'side', eff: 'hand', grip: true, arc: true,
      props: [seat(76, 140), { t: 'line', a: [92, 98], b: [128, 120], w: 9 }],
      a: { hip: [76, 137], torso: -80, uArm: 32, fArm: 28, thigh: 0, shin: 92 },
      b: { hip: [76, 137], torso: -80, uArm: 32, fArm: -105, thigh: 0, shin: 92 } },
    tricepsPress: { view: 'side', eff: 'hand', grip: true,
      props: [seat(86, 136), back(70, 136, -95)],
      a: { hip: [86, 133], torso: -92, uArm: 100, fArm: -30, thigh: 0, shin: 92 },
      b: { hip: [86, 133], torso: -92, uArm: 92, fArm: 88, thigh: 0, shin: 92 } },
    dbCurl: { view: 'side', eff: 'hand', grip: true, arc: true, dumbbell: true,
      props: [],
      a: { hip: [96, 100], torso: -90, uArm: 88, fArm: 75, thigh: 90, shin: 90 },
      b: { hip: [96, 100], torso: -90, uArm: 88, fArm: -55, thigh: 90, shin: 90 } },
    pushdown: { view: 'side', eff: 'hand', grip: true,
      props: [{ t: 'line', a: [140, 18], b: [140, 175], w: 6 }, { t: 'cable' }],
      a: { hip: [92, 100], torso: -86, uArm: 96, fArm: -22, thigh: 90, shin: 90 },
      b: { hip: [92, 100], torso: -86, uArm: 92, fArm: 88, thigh: 90, shin: 90 } },
    // 正面図
    fly: { view: 'front', eff: 'hands',
      a: { arm: 0, armS: 1, fore: -90, foreS: 1, spread: 8, twist: 0 },
      b: { arm: 172, armS: 0.62, fore: -90, foreS: 1, spread: 8, twist: 0 } },
    rearDelt: { view: 'front', eff: 'hands',
      a: { arm: 178, armS: 0.55, fore: 178, foreS: 0.3, spread: 8, twist: 0 },
      b: { arm: 2, armS: 1, fore: 2, foreS: 1, spread: 8, twist: 0 } },
    hipAbd: { view: 'front', eff: 'knees', pads: 'out',
      a: { arm: 100, armS: 0.9, fore: 80, foreS: 0.8, spread: 4, twist: 0 },
      b: { arm: 100, armS: 0.9, fore: 80, foreS: 0.8, spread: 34, twist: 0 } },
    hipAdd: { view: 'front', eff: 'knees', pads: 'in',
      a: { arm: 100, armS: 0.9, fore: 80, foreS: 0.8, spread: 34, twist: 0 },
      b: { arm: 100, armS: 0.9, fore: 80, foreS: 0.8, spread: 4, twist: 0 } },
    rotaryTorso: { view: 'front', eff: 'twist',
      a: { arm: 130, armS: 0.6, fore: 180, foreS: 0.55, spread: 10, twist: 0 },
      b: { arm: 130, armS: 0.6, fore: 180, foreS: 0.55, spread: 10, twist: 55 } },
  };

  function sideJoints(p) {
    const hip = p.hip;
    const sh = pt(hip, p.torso, L.torso);
    const head = pt(sh, p.torso, L.neck + L.head);
    const el = pt(sh, p.uArm, L.uArm), hand = pt(el, p.fArm, L.fArm);
    const knee = pt(hip, p.thigh, L.thigh), foot = pt(knee, p.shin, L.shin);
    return { hip, sh, head, el, hand, knee, foot };
  }
  function frontJoints(p) {
    const cx = 100, hipY = 118, shY = 64, sw = 22 * Math.cos(rad(p.twist)), shift = 10 * Math.sin(rad(p.twist));
    const shR = [cx + sw + shift * 0.3, shY], shL = [cx - sw + shift * 0.3, shY];
    const head = [cx + shift, shY - L.neck - L.head];
    const elR = pt(shR, p.arm, L.uArm * p.armS), handR = pt(elR, p.fore, L.fArm * p.foreS);
    const mir = a => 180 - a;
    const elL = pt(shL, mir(p.arm), L.uArm * p.armS), handL = pt(elL, mir(p.fore), L.fArm * p.foreS);
    const hipR = [cx + 10, hipY], hipL = [cx - 10, hipY];
    const kneeR = pt(hipR, 90 - p.spread, 24), kneeL = pt(hipL, 90 + p.spread, 24);
    const footR = [kneeR[0] + 2, kneeR[1] + 34], footL = [kneeL[0] - 2, kneeL[1] + 34];
    return { shR, shL, head, elR, handR, elL, handL, hipR, hipL, kneeR, kneeL, footR, footL, cx, shift };
  }

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  const P = a => a.map(v => v.toFixed(1)).join(',');

  function drawProps(g, def, j) {
    (def.props || []).forEach(pr => {
      if (pr.t === 'rect') el('rect', { x: pr.x, y: pr.y, width: pr.w, height: pr.h, rx: pr.r || 2, class: 'fx-prop' }, g);
      else if (pr.t === 'line') el('line', { x1: pr.a[0], y1: pr.a[1], x2: pr.b[0], y2: pr.b[1], 'stroke-width': pr.w, class: 'fx-propl' }, g);
      else if (pr.t === 'plate') {
        const f = j.foot, ang = -40;
        const a = pt(f, ang - 90, 20), b = pt(f, ang + 90, 20);
        el('line', { x1: a[0] + 4, y1: a[1] + 3, x2: b[0] + 4, y2: b[1] + 3, 'stroke-width': 7, class: 'fx-propl' }, g);
      } else if (pr.t === 'cable') {
        el('line', { x1: 140, y1: 22, x2: j.hand[0], y2: j.hand[1], class: 'fx-cable' }, g);
      }
    });
  }

  function drawSide(g, def, p) {
    const j = sideJoints(p);
    drawProps(g, def, j);
    const limb = (a, b, w, cls) => el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], 'stroke-width': w, class: cls || 'fx-limb' }, g);
    limb(j.hip, j.knee, 11); limb(j.knee, j.foot, 9);
    limb(j.hip, j.sh, 14, 'fx-torso');
    el('circle', { cx: j.head[0], cy: j.head[1], r: L.head, class: 'fx-head' }, g);
    limb(j.sh, j.el, 8, 'fx-arm'); limb(j.el, j.hand, 7, 'fx-arm');
    if (def.grip) {
      const at = def.gripPart === 'foot' ? j.foot : j.hand;
      if (def.dumbbell) el('rect', { x: at[0] - 9, y: at[1] - 4, width: 18, height: 8, rx: 3, class: 'fx-grip' }, g);
      else el('circle', { cx: at[0], cy: at[1], r: 5, class: 'fx-grip' }, g);
    }
    return j;
  }

  function drawFront(g, def, p) {
    const j = frontJoints(p);
    el('rect', { x: 72, y: 114, width: 56, height: 10, rx: 3, class: 'fx-prop' }, g);
    const limb = (a, b, w, cls) => el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], 'stroke-width': w, class: cls || 'fx-limb' }, g);
    limb(j.hipR, j.kneeR, 11); limb(j.kneeR, j.footR, 9);
    limb(j.hipL, j.kneeL, 11); limb(j.kneeL, j.footL, 9);
    el('path', { d: `M${P(j.shL)} L${P(j.shR)} L${P(j.hipR)} L${P(j.hipL)} Z`, class: 'fx-torsof' }, g);
    limb(j.shR, j.elR, 8, 'fx-arm'); limb(j.elR, j.handR, 7, 'fx-arm');
    limb(j.shL, j.elL, 8, 'fx-arm'); limb(j.elL, j.handL, 7, 'fx-arm');
    el('circle', { cx: j.head[0], cy: j.head[1], r: L.head, class: 'fx-head' }, g);
    if (def.pads) {
      const off = def.pads === 'out' ? 7 : -7;
      el('rect', { x: j.kneeR[0] + off - 3, y: j.kneeR[1] - 12, width: 6, height: 20, rx: 3, class: 'fx-grip' }, g);
      el('rect', { x: j.kneeL[0] - off - 3, y: j.kneeL[1] - 12, width: 6, height: 20, rx: 3, class: 'fx-grip' }, g);
    }
    if (def.eff === 'hands') { el('circle', { cx: j.handR[0], cy: j.handR[1], r: 5, class: 'fx-grip' }, g); el('circle', { cx: j.handL[0], cy: j.handL[1], r: 5, class: 'fx-grip' }, g); }
    return j;
  }

  function effectorPaths(def) {
    const sample = t => {
      const p = lerpObj(def.a, def.b, t);
      if (def.view === 'side') {
        const j = sideJoints(p);
        return [{ hand: j.hand, foot: j.foot, hip: j.hip, shoulder: j.sh }[def.eff]];
      }
      const j = frontJoints(p);
      if (def.eff === 'hands') return [j.handR, j.handL];
      if (def.eff === 'knees') return [j.kneeR, j.kneeL];
      return [j.shR];
    };
    const n = 12, tracks = [];
    for (let i = 0; i <= n; i++) sample(i / n).forEach((q, k) => { (tracks[k] = tracks[k] || []).push(q); });
    return tracks;
  }

  function drawArrows(g, def) {
    if (def.eff === 'twist') {
      el('path', { d: 'M76,30 A30,12 0 0 0 124,30', class: 'fx-arrow', 'marker-end': 'url(#fxhead)' }, g);
      return;
    }
    effectorPaths(def).forEach(tr => {
      const a = tr[0], z = tr[tr.length - 1];
      if (Math.hypot(z[0] - a[0], z[1] - a[1]) < 6) return;
      // 体から少し離して描く
      const d = 'M' + tr.slice(1, -1).map(P).join(' L');
      el('path', { d, class: 'fx-arrow', 'marker-end': 'url(#fxhead)' }, g);
    });
  }

  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  // mount(container, poseName, {mode:'anim'|'still', compact}) -> controller
  function mount(container, poseName, opts) {
    opts = opts || {};
    const def = POSES[poseName];
    container.innerHTML = '';
    container.classList.add('fx');
    if (!def && root.GymHiitFig && root.GymHiitFig.has(poseName)) return root.GymHiitFig.mount(container, poseName, opts);
    if (!def) { container.textContent = '動作見本なし'; return { destroy() {} }; }
    const svg = el('svg', { viewBox: '0 0 200 190', class: 'fx-svg', role: 'img', 'aria-label': '動作見本' }, container);
    const defs = el('defs', {}, svg);
    const mk = el('marker', { id: 'fxhead', viewBox: '0 0 10 10', refX: 6, refY: 5, markerWidth: 4, markerHeight: 4, orient: 'auto-start-reverse' }, defs);
    el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'fx-arrowhead' }, mk);
    const arrows = el('g', { class: 'fx-arrows' }, svg);
    drawArrows(arrows, def);
    const ghost = el('g', { class: 'fx-ghost' }, svg);
    (def.view === 'side' ? drawSide : drawFront)(ghost, def, def.a);
    const body = el('g', { class: 'fx-body' }, svg);
    const label = el('text', { x: 100, y: 186, 'text-anchor': 'middle', class: 'fx-label' }, svg);

    let mode = opts.mode || 'anim', frame = 0, raf = 0, t0 = performance.now(), phaseT = 0;
    function render(t) {
      body.innerHTML = '';
      (def.view === 'side' ? drawSide : drawFront)(body, def, lerpObj(def.a, def.b, t));
      phaseT = t;
    }
    function loop(now) {
      const period = 4000, x = ((now - t0) % period) / period;
      let t;
      if (x < 0.4) t = ease(x / 0.4); else if (x < 0.5) t = 1; else if (x < 0.9) t = 1 - ease((x - 0.5) / 0.4); else t = 0;
      render(t);
      label.textContent = x < 0.5 ? (x < 0.4 ? '動かす' : '終了姿勢') : (x < 0.9 ? '戻す' : '開始姿勢');
      raf = requestAnimationFrame(loop);
    }
    function setMode(m) {
      mode = m; cancelAnimationFrame(raf);
      if (m === 'anim') { t0 = performance.now() - phaseT * 1600; raf = requestAnimationFrame(loop); }
      else { const ts = [0, 0.5, 1]; render(ts[frame % 3]); label.textContent = ['開始姿勢', '途中', '終了姿勢'][frame % 3]; }
    }
    setMode(mode);
    return {
      play() { setMode('anim'); }, stop() { frame = phaseT >= 0.75 ? 2 : phaseT >= 0.25 ? 1 : 0; setMode('still'); },
      step() { frame = (frame + 1) % 3; setMode('still'); },
      get playing() { return mode === 'anim'; },
      destroy() { cancelAnimationFrame(raf); container.innerHTML = ''; },
    };
  }

  // 静止画（2姿勢を並べる）
  function stills(container, poseName) {
    const def = POSES[poseName];
    container.innerHTML = '';
    if (!def && root.GymHiitFig && root.GymHiitFig.has(poseName)) return root.GymHiitFig.stills(container, poseName);
    if (!def) return;
    [['a', '開始姿勢'], ['b', '終了姿勢']].forEach(([k, name]) => {
      const box = document.createElement('div'); box.className = 'fx-still';
      const svg = el('svg', { viewBox: '0 0 200 190', class: 'fx-svg' }, box);
      const defs = el('defs', {}, svg);
      const mk = el('marker', { id: 'fxhead2' + k, viewBox: '0 0 10 10', refX: 6, refY: 5, markerWidth: 4, markerHeight: 4, orient: 'auto-start-reverse' }, defs);
      el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'fx-arrowhead' }, mk);
      if (k === 'a') { const g = el('g', {}, svg); drawArrows(g, def); g.querySelectorAll('path').forEach(p => p.setAttribute('marker-end', `url(#fxhead2${k})`)); }
      (def.view === 'side' ? drawSide : drawFront)(el('g', { class: 'fx-body' }, svg), def, def[k]);
      const cap = document.createElement('div'); cap.className = 'fx-cap'; cap.textContent = name; box.appendChild(cap);
      container.appendChild(box);
    });
  }

  root.GymFigure = { mount, stills, POSES };
})(window);
