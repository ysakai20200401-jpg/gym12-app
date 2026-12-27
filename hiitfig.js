/* Gym12 — HIIT 種目の動作アニメーション（オリジナルの簡易図）
   Excel の動作説明をもとに、複数の姿勢（キーフレーム）を補間して動きを示す。
   姿勢は「腰の位置・胴の角度・手足（角度 または 手先/足先の目標点）」で表し、
   目標点は 2 関節の逆運動学で解くので、床についた手足は滑らない。 */
(function (root) {
  const NS = 'http://www.w3.org/2000/svg';
  const VW = 220, VH = 206, FL = 184;          // FL = 床の y 座標
  const L = { t: 40, ua: 24, fa: 22, th: 31, sh: 30, hr: 8, nk: 5 };
  const SW = 10, HW = 6, X = 110;
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const dir = a => [Math.cos(rad(a)), Math.sin(rad(a))];
  const add = (p, v, k = 1) => [p[0] + v[0] * k, p[1] + v[1] * k];
  const lerp = (a, b, t) => a + (b - a) * t;
  const angLerp = (a, b, t) => { const d = ((b - a) % 360 + 540) % 360 - 180; return a + d * t; };
  const rot = (v, a) => { const c = Math.cos(rad(a)), s = Math.sin(rad(a)); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };

  /* ---------- 骨格の計算 ---------- */
  function ik(o, tg, l1, l2, b) {
    const dx = tg[0] - o[0], dy = tg[1] - o[1];
    let d = Math.hypot(dx, dy); const th = deg(Math.atan2(dy, dx));
    if (d >= l1 + l2 - 0.001) return [th, th];
    d = Math.max(d, Math.abs(l1 - l2) + 0.5);
    const al = deg(Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))));
    const j1 = th - b * al, e = add(o, dir(j1), l1);
    return [j1, deg(Math.atan2(tg[1] - e[1], tg[0] - e[0]))];
  }
  const KNEE_MAX = 28;
  function ikLeg(o, tg, l1, l2, b) {
    const d = Math.min(Math.hypot(tg[0] - o[0], tg[1] - o[1]), l1 + l2);
    const ca = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    if (ca >= Math.cos(rad(KNEE_MAX)) || d < 1) return { j: ik(o, tg, l1, l2, b), l: l1 };
    const c = Math.cos(rad(KNEE_MAX)), s2 = Math.sin(rad(KNEE_MAX));
    const disc = l2 * l2 - d * d * s2 * s2;
    const l = disc > 0 ? Math.max(8, Math.min(l1, d * c - Math.sqrt(disc))) : l1;
    return { j: ik(o, tg, l, l2, b), l };
  }
  function roots(p, view) {
    const hip = [p.hip[0], FL - p.hip[1]], sc = add(hip, dir(p.t), L.t);
    if (view === 'front') {
      const pp = dir(p.t + 90);
      return { hip, sc, shN: add(sc, pp, -SW), shF: add(sc, pp, SW), hpN: add(hip, pp, -HW), hpF: add(hip, pp, HW) };
    }
    return { hip, sc, shN: sc, shF: sc, hpN: hip, hpF: hip };
  }
  const LIMBS = { nl: ['hpN', 'th', 'sh'], fl: ['hpF', 'th', 'sh'], na: ['shN', 'ua', 'fa'], fa: ['shF', 'ua', 'fa'] };
  function solve(spec, o, l1, l2, t) {
    if (spec.a) return spec.a.slice();
    if (spec.p) return ik(o, [spec.p[0], FL - spec.p[1]], l1, l2, spec.b);
    return ik(o, add(o, rot(spec.r, t + 90)), l1, l2, spec.b);   // r は胴の向きに対する相対位置
  }
  function resolve(A, B, t, view) {
    const P = {
      hip: [lerp(A.hip[0], B.hip[0], t), lerp(A.hip[1], B.hip[1], t)], t: angLerp(A.t, B.t, t),
      hd: lerp(A.hd || 0, B.hd || 0, t), flip: t < 0.5 ? (A.flip || 0) : (B.flip || 0), ang: {}, len: {},
    };
    const r = roots(P, view), rA = roots(A, view), rB = roots(B, view);
    for (const k in LIMBS) {
      const [rk, a, b] = LIMBS[k], l1 = L[a], l2 = L[b], sa = A[k], sb = B[k], bb = t < 0.5 ? sa.b : sb.b;
      if (sa.p && sb.p && view === 'front' && a === 'th') {
        const q = ikLeg(r[rk], [lerp(sa.p[0], sb.p[0], t), FL - lerp(sa.p[1], sb.p[1], t)], l1, l2, bb);
        P.ang[k] = q.j; P.len[k] = q.l;
      } else if (sa.p && sb.p) P.ang[k] = ik(r[rk], [lerp(sa.p[0], sb.p[0], t), FL - lerp(sa.p[1], sb.p[1], t)], l1, l2, bb);
      else if (sa.r && sb.r) P.ang[k] = ik(r[rk], add(r[rk], rot([lerp(sa.r[0], sb.r[0], t), lerp(sa.r[1], sb.r[1], t)], P.t + 90)), l1, l2, bb);
      else {
        const ja = solve(sa, rA[rk], l1, l2, A.t), jb = solve(sb, rB[rk], l1, l2, B.t);
        P.ang[k] = [angLerp(ja[0], jb[0], t), angLerp(ja[1], jb[1], t)];
      }
    }
    return P;
  }
  function joints(P, view) {
    const r = roots(P, view), J = { r };
    for (const k in LIMBS) {
      const [rk, a, b] = LIMBS[k], o = r[rk], m = add(o, dir(P.ang[k][0]), P.len[k] || L[a]);
      J[k] = [o, m, add(m, dir(P.ang[k][1]), L[b])];
    }
    J.head = add(r.sc, dir(P.t + P.hd), L.nk + L.hr);
    return J;
  }

  /* ---------- 描画 ---------- */
  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function drawBody(g, P, view) {
    const J = joints(P, view);
    const G = P.flip ? el('g', { transform: `translate(${2 * X} 0) scale(-1 1)` }, g) : g;
    const seg = (a, b, w, cls) => el('line', { x1: a[0].toFixed(1), y1: a[1].toFixed(1), x2: b[0].toFixed(1), y2: b[1].toFixed(1), 'stroke-width': w, class: cls }, G);
    const limb = (k, w1, w2, cls) => { const [o, m, e] = J[k]; seg(o, m, w1, cls); seg(m, e, w2, cls); };
    const foot = (k, cls) => { const e = J[k][2]; seg(e, add(e, dir(P.ang[k][1] - 90), 7), 6, cls); };
    const hand = (k, cls) => { const e = J[k][2]; el('circle', { cx: e[0].toFixed(1), cy: e[1].toFixed(1), r: 4, class: cls }, G); };
    if (view === 'side') {
      limb('fl', 10, 8, 'hx-far'); foot('fl', 'hx-far'); limb('fa', 7, 6, 'hx-farA'); hand('fa', 'hx-farH');
      seg(J.r.hip, J.r.sc, 14, 'hx-torso');
      el('circle', { cx: J.head[0].toFixed(1), cy: J.head[1].toFixed(1), r: L.hr, class: 'hx-head' }, G);
      const eye = add(J.head, dir(P.t + P.hd + 90), 4.5);
      el('circle', { cx: eye[0].toFixed(1), cy: eye[1].toFixed(1), r: 1.8, class: 'hx-eye' }, G);
      limb('nl', 10, 8, 'hx-limb'); foot('nl', 'hx-limb'); limb('na', 7, 6, 'hx-arm'); hand('na', 'hx-hand');
    } else {
      limb('nl', 10, 8, 'hx-limb'); limb('fl', 10, 8, 'hx-limb');
      const r = J.r, P2 = a => a[0].toFixed(1) + ',' + a[1].toFixed(1);
      el('path', { d: `M${P2(r.shN)} L${P2(r.shF)} L${P2(r.hpF)} L${P2(r.hpN)} Z`, class: 'hx-torsof' }, G);
      limb('na', 7, 6, 'hx-arm'); limb('fa', 7, 6, 'hx-arm'); hand('na', 'hx-hand'); hand('fa', 'hx-hand');
      el('circle', { cx: J.head[0].toFixed(1), cy: J.head[1].toFixed(1), r: L.hr, class: 'hx-head' }, G);
    }
  }
  function drawStage(svg, def) {
    el('line', { x1: 6, y1: FL + 5, x2: VW - 6, y2: FL + 5, class: 'hx-floor' }, svg);
    (def.props || []).forEach(pr => {
      if (pr.t === 'mark') el('line', { x1: pr.x, y1: FL + 1, x2: pr.x, y2: FL + 9, class: 'hx-mark' }, svg);
    });
  }

  /* ---------- 姿勢を書くための道具 ---------- */
  const A = (a, b) => ({ a: [a, b] });                 // 角度指定（0=右, 90=下, -90=上）
  const T = (x, h, b = 1) => ({ p: [x, h], b });       // 手先/足先の目標点（h = 床からの高さ）
  const R = (dx, dy, b = -1) => ({ r: [dx, dy], b });  // 肩からの相対位置（胴の向きに追従）
  const K = (p, d, l, h) => Object.assign({}, p, { d: d || 500, l: l || '', h: h || 0 });
  const LK = ['nl', 'fl', 'na', 'fa'];
  // 腰と床基準の目標点をまとめて動かす（dh>0 で空中へ）
  const sh = (p, dx, dh = 0) => {
    const o = Object.assign({}, p, { hip: [p.hip[0] + dx, p.hip[1] + dh] });
    LK.forEach(k => { if (o[k].p) o[k] = { p: [o[k].p[0] + dx, o[k].p[1] + dh], b: o[k].b }; });
    return o;
  };
  const sw = p => Object.assign({}, p, { nl: p.fl, fl: p.nl, na: p.fa, fa: p.na });     // 横向き: 左右の手足を入れ替え
  const mirL = s => s.a ? { a: [180 - s.a[0], 180 - s.a[1]] } : s.p ? { p: [2 * X - s.p[0], s.p[1]], b: -s.b } : { r: [-s.r[0], s.r[1]], b: -s.b };
  const mir = p => Object.assign({}, p, { hip: [2 * X - p.hip[0], p.hip[1]], t: 180 - p.t, hd: -(p.hd || 0), nl: mirL(p.fl), fl: mirL(p.nl), na: mirL(p.fa), fa: mirL(p.na) });
  const lbl = (p, l) => Object.assign({}, p, { l });

  /* 横向き（右向き）の基本姿勢 */
  const DOWN = { na: A(96, 90), fa: A(84, 88) }, FWD = { na: A(-4, -8), fa: A(4, -2) }, UP = { na: A(-96, -92), fa: A(-84, -86) },
    PRIS = { na: R(-7, -15, -1), fa: R(-9, -13, -1) }, SWB = { na: A(128, 118), fa: A(120, 110) },
    RUN1 = { na: A(55, -50), fa: A(125, 80) }, RUN2 = { na: A(125, 80), fa: A(55, -50) }, GUARD = { na: A(75, -70), fa: A(70, -75) };
  const S = o => Object.assign({ hip: [X, 61], t: -90, hd: 0, nl: T(X + 3, 0), fl: T(X - 3, 0) }, DOWN, o);
  const SQ = o => S(Object.assign({ hip: [X - 16, 33], t: -54 }, FWD, o));
  const HALF = o => S(Object.assign({ hip: [X - 8, 48], t: -72 }, GUARD, o));
  const JUMP = (h, o) => sh(S(o), 0, h);
  const LS = o => S(Object.assign({ hip: [X, 34], nl: T(X + 24, 0), fl: T(X - 30, 0) }, o));          // その場のランジ（手前の脚が前）
  const LF = o => S(Object.assign({ hip: [X + 22, 34], nl: T(X + 46, 0), fl: T(X - 6, 0) }, o));      // 前へ踏み出す
  const LB = o => S(Object.assign({ hip: [X - 22, 34], nl: T(X - 52, 0), fl: T(X + 2, 0) }, o));      // 後ろへ引く
  const J1 = S(Object.assign({ hip: [X, 59], nl: T(X + 4, 0), fl: A(115, 160) }, RUN1));               // 小走り
  const J2 = S(Object.assign({ hip: [X, 59], fl: T(X + 4, 0), nl: A(115, 160) }, RUN2));
  const HK = S(Object.assign({ hip: [X, 62], fl: T(X - 2, 0), nl: A(-10, 95) }, RUN2));                // もも上げ
  const BK = S(Object.assign({ hip: [X, 61], fl: T(X - 2, 0), nl: A(100, -100) }, RUN2));              // かかとをお尻へ
  const FF1 = HALF({ nl: T(X + 4, 5), fl: T(X - 8, 0) }), FF2 = HALF({ nl: T(X + 4, 0), fl: T(X - 8, 5) });

  /* 床の姿勢（頭が右） */
  const HX = 130;                                       // 手をつく位置
  const PL = (fx, ph, hx, o) => {
    const c = Math.cos(rad(ph)), s = Math.sin(rad(ph));
    return S(Object.assign({ hip: [fx + 61 * c, 61 * s], t: -ph, nl: T(fx, 0, -1), fl: T(fx, 0, -1), na: T(hx, 0, -1), fa: T(hx, 0, -1) }, o));
  };
  const PT = PL(40, 26, HX), PB = PL(40, 10, HX);         // 腕立ての上と下
  const CR = S({ hip: [96, 20], t: -40, na: T(HX, 0, -1), fa: T(HX, 0, -1) });                         // しゃがんで手をつく
  const BEAR = S({ hip: [90, 39], t: -5, nl: T(61, 0, 1), fl: T(61, 0, 1), na: T(HX, 0, -1), fa: T(HX, 0, -1) });
  const MC1 = Object.assign({}, PT, { nl: T(100, 6, 1) }), MC2 = Object.assign({}, PT, { fl: T(100, 6, 1) });
  const KN = (kx, ph, hx) => {                          // 膝つき
    const c = Math.cos(rad(ph)), s = Math.sin(rad(ph));
    return S({ hip: [kx + 31 * c, 4 + 31 * s], t: -ph, nl: A(180 - ph, -170), fl: A(180 - ph, -170), na: T(hx, 0, -1), fa: T(hx, 0, -1) });
  };
  const EPL = (fx, ph) => {                             // 肘をついたプランク
    const c = Math.cos(rad(ph)), s = Math.sin(rad(ph));
    return S({ hip: [fx + 61 * c, 61 * s], t: -ph, nl: T(fx, 0, -1), fl: T(fx, 0, -1), na: A(90, 0), fa: A(90, 0) });
  };
  const EP = EPL(40, 15.5);
  // ウォークアウト（足は fx に固定し、手で歩いてプランクへ）
  const PIKE = (fx, hx, hh, o) => {
    const hipX = fx + Math.sqrt(Math.max(0, 61 * 61 - hh * hh));
    return S(Object.assign({ hip: [hipX, hh], t: deg(Math.atan2(hh - 44, hx - hipX)), nl: T(fx, 0, -1), fl: T(fx, 0, -1), na: T(hx, 0, -1), fa: T(hx, 0, -1) }, o));
  };
  const WX = -50, WF = X + WX;                         // ウォークアウトは左寄りに立つ
  const WST = sh(S(), WX), WFOLD = sh(S({ hip: [X - 12, 56], t: 42, nl: T(X + 3, 0, 1), fl: T(X - 3, 0, 1), na: T(X + 30, 0, -1), fa: T(X + 30, 0, -1) }), WX);
  const WPIKE = PIKE(WF, 125, 50), WPT = PL(WF, 22, 152);
  const walkOut = (atPlank) => [K(WST, 500, '立つ'), K(WFOLD, 600, '前屈して手をつく'), K(WPIKE, 500, '手で歩く'), K(WPT, 500, 'プランク')]
    .concat(atPlank || [])
    .concat([K(WPIKE, 500, '手で戻る'), K(WFOLD, 500, ''), K(WST, 500, '立ち上がる')]);

  /* 仰向け（頭が左）・うつ伏せ（頭が右） */
  const SUP = o => S(Object.assign({ hip: [118, 6], t: -180, nl: T(150, 0, 1), fl: T(150, 0, 1), na: A(8, 2), fa: A(6, 2) }, o));
  const PR = o => S(Object.assign({ hip: [92, 6], t: 0, nl: A(180, 180), fl: A(180, 180), na: A(176, 178), fa: A(178, 180) }, o));

  /* 正面向きの基本姿勢（n = 画面左、f = 画面右） */
  const FD = { na: A(100, 94), fa: A(80, 86) }, FU = { na: A(-118, -108), fa: A(-62, -72) }, FH = { na: A(180, 180), fa: A(0, 0) },
    FP = { na: R(10, -15, 1), fa: R(-10, -15, -1) }, FC = { na: A(75, -80), fa: A(105, -100) }, FG = { na: A(70, -100), fa: A(110, -80) };
  const FS = o => Object.assign({ hip: [X, 61], t: -90, hd: 0, nl: T(X - 6, 0, -1), fl: T(X + 6, 0, 1) }, FD, o);
  const FW = (h, w, o) => FS(Object.assign({ hip: [X, h], nl: T(X - w, 0, -1), fl: T(X + w, 0, 1) }, o));
  const FJ = (h, o) => sh(FS(o), 0, h);

  // 横向きのサイドプランク（正面図）
  const SPH = FS({ hip: [100, 36], t: -25, fl: T(50, 0, 1), nl: T(53, 6, 1), fa: T(140, 0, 1), na: A(150, 150) });   // 手で支える
  const SPE = FS({ hip: [100, 24], t: -18, fl: T(44, 0, 1), nl: T(46, 6, 1), fa: A(90, 0), na: R(-4, 36, -1) });     // 前腕で支える

  /* ---------- 94 種目 ---------- */
  const SEQ = {};
  const side = (id, f, o) => { SEQ[id] = Object.assign({ v: 'side', f }, o); };
  const front = (id, f, o) => { SEQ[id] = Object.assign({ v: 'front', f }, o); };
  const alt = (fs, label) => fs.concat(fs.map((k, i) => lbl(sw(k), i === 0 ? (label || '反対側も') : k.l)));
  const altF = (fs, label) => fs.concat(fs.map((k, i) => lbl(mir(k), i === 0 ? (label || '反対側も') : k.l)));
  const rep = (fs, n) => { let o = []; for (let i = 0; i < n; i++) o = o.concat(fs); return o; };

  // スクワット系
  side('H001', [K(S(), 700, '立つ'), K(SQ(), 900, '腰を後ろへ引いてしゃがむ')]);
  side('H002', [K(S(PRIS), 700, '立つ'), K(SQ(Object.assign({ t: -62 }, PRIS)), 900, '胸を起こしてしゃがむ')]);
  side('H003', [K(SQ(SWB), 450, 'しゃがむ'), K(JUMP(16, DOWN), 300, '真上に跳ぶ'), K(SQ(), 350, '膝を曲げて着地')]);
  side('H004', [K(SQ(Object.assign({ t: -62 }, PRIS)), 450, 'しゃがむ'), K(JUMP(14, PRIS), 300, '手は頭の後ろのまま跳ぶ'), K(SQ(Object.assign({ t: -62 }, PRIS)), 350, '着地')]);
  side('H005', [K(SQ(), 450, 'しゃがむ'), K(JUMP(16, UP), 350, '跳んで空中で半回転'), K(Object.assign(SQ(), { flip: 1 }), 350, '反対向きに着地'),
    K(Object.assign(JUMP(16, UP), { flip: 0 }), 350, '逆回りに半回転')]);
  front('H006', [K(FW(42, 7, FG), 400, '足幅を狭く腰を落とす'), K(FJ(12, Object.assign({ nl: T(X - 14, 0, -1), fl: T(X + 14, 0, 1) }, FG)), 280, '跳ぶ'),
    K(FW(36, 26, FG), 300, '足幅を広く腰を落とす'), K(FJ(12, Object.assign({ nl: T(X - 14, 0, -1), fl: T(X + 14, 0, 1) }, FG)), 280, '跳ぶ')]);
  front('H007', [K(FW(36, 26, FG), 450, '足を開いてしゃがむ'), K(FJ(14, FU), 320, '跳んで足を閉じる'), K(FS(), 300, '立つ')]);
  {
    const cross = FS(Object.assign({ nl: T(X + 8, 0, -1), fl: T(X - 8, 0, 1) }, FD));
    front('H008', [K(FW(36, 24, FG), 400, '開いてしゃがむ'), K(sh(cross, 0, 10), 260, '跳んで足を交差'), K(cross, 200, ''),
      K(FW(36, 24, FG), 380, '開いてしゃがむ'), K(sh(cross, 0, 10), 260, '前の足を替えて交差'), K(cross, 200, '')]);
  }
  side('H009', alt([K(SQ(GUARD), 550, 'しゃがむ'), K(S(Object.assign({ nl: A(-10, -12), fl: T(X - 3, 0) }, GUARD)), 450, '立って前蹴り')], 'しゃがむ（次は反対の脚）'));
  {
    const reach = FW(34, 24, { t: -55, na: T(X + 22, 8, 1), fa: A(-50, -60) });
    front('H010', altF([K(FS(), 550, '立つ'), K(reach, 650, '片手を反対のつま先へ')], '立つ（次は反対側）'));
  }
  {
    const punch = FS({ nl: T(X - 16, 0, -1), fl: T(X + 16, 0, 1), t: -82, na: A(-38, -38), fa: FG.fa });
    front('H011', altF([K(FW(38, 16, FG), 500, 'しゃがむ'), K(punch, 420, 'ひねって対角にパンチ')], 'しゃがむ（次は反対側）'));
  }
  {
    const step = FS(Object.assign({ hip: [X - 10, 38], nl: T(X - 42, 0, -1), fl: T(X + 8, 0, 1) }, FG));
    front('H012', altF([K(FW(38, 8, FG), 450, '腰を落としたまま'), K(step, 420, '片足を横へ出す')], '戻す（次は反対の足）'));
  }
  side('H013', [K(sh(SQ(SWB), -30), 450, 'しゃがむ'), K(sh(JUMP(16, UP), -5), 320, '前方へ跳ぶ'), K(sh(SQ(), 20), 320, '着地'),
    K(sh(J1, 8), 280, '小走りで後ろに戻る'), K(sh(J2, -8), 280, ''), K(sh(J1, -22), 280, '')]);
  front('H014', [K(FW(38, 8, FG), 380, '腰を低く保つ'), K(sh(FW(38, 17, FG), 0, 6), 200, '跳んで開く'), K(FW(36, 26, FG), 200, ''),
    K(sh(FW(38, 17, FG), 0, 6), 200, '跳んで閉じる')]);
  side('H015', [K(S(), 600, '立つ'), K(SQ(), 800, 'しゃがむ'), K(S(), 700, '立ち上がる'),
    K(S({ hip: [X, 65], nl: T(X + 3, 4), fl: T(X - 3, 4) }), 450, 'かかとを上げる')]);

  // ランジ・片脚
  side('H016', alt([K(S(PRIS), 600, '立つ'), K(LF(PRIS), 800, '踏み出して腰を下ろす')], '戻る（次は反対の脚）'));
  {
    const air = sh(S(Object.assign({ nl: T(X + 6, 0), fl: T(X - 6, 0) }, GUARD)), 0, 12);
    side('H017', [K(LS(GUARD), 400, '前後に開いて沈む'), K(air, 280, '跳んで前後を入れ替える'), K(sw(LS(GUARD)), 300, '沈む'), K(air, 280, '跳んで入れ替える')]);
  }
  side('H018', [K(LS(GUARD), 400, 'ランジ'), K(JUMP(14, GUARD), 280, '跳ぶ'), K(SQ(), 320, 'スクワット'), K(JUMP(14, GUARD), 280, '跳ぶ'),
    K(sw(LS(GUARD)), 320, '逆脚でランジ'), K(JUMP(14, GUARD), 280, '跳ぶ'), K(SQ(), 320, 'スクワット'), K(JUMP(14, GUARD), 280, '跳ぶ')]);
  side('H019', [K(S(), 550, '戻る（途中で脚を替える）'), K(LF(), 700, '前へ踏み出す'), K(S(), 550, '戻る'), K(LB(), 700, '同じ脚を後ろへ')]);
  {
    const dip = S({ hip: [X - 22, 27], nl: T(X - 52, 0), fl: T(X + 2, 0) });
    const one = [K(S(), 550, '立つ'), K(LB(), 600, '片脚を後ろに引く'), K(dip, 260, '小さく1'), K(LB(), 220, ''), K(dip, 260, '2'), K(LB(), 220, ''), K(dip, 260, '3')];
    side('H020', alt(one, '戻る（次は反対の脚）'));
  }
  {
    const lunge = FS(Object.assign({ hip: [X - 20, 40], t: -84, nl: T(X - 44, 0, -1), fl: T(X + 14, 0, 1) }, FG));
    const kick = FS(Object.assign({ nl: A(150, 150), fl: T(X + 6, 0, 1) }, FG));
    front('H021', altF([K(FS(FG), 450, '立つ'), K(lunge, 550, '横に踏み出して腰を引く'), K(kick, 450, '戻りながら蹴り出す')], '立つ（次は反対側）'));
  }
  {
    const open = dx => K(sh(FW(48, 16, FG), dx), 200, dx === -30 ? '横に小刻みに移動' : '');
    const close = dx => K(sh(FW(50, 7, FG), dx, 5), 180, '');
    const lunge = dx => K(sh(FS(Object.assign({ hip: [X, 34], nl: T(X - 16, 0, -1), fl: T(X + 10, 6, 1) }, FG)), dx), 450, '端で片脚を後ろへ引いて沈む');
    front('H022', [open(-30), close(-20), open(-10), close(0), open(10), close(20), open(30), lunge(30), open(30),
      close(20), open(10), close(0), open(-10), close(-20), open(-30), mir(lunge(30))]);
  }
  side('H023', alt([K(LB(GUARD), 600, '脚を後ろに引く'), K(S(Object.assign({ nl: A(-10, -12), fl: T(X + 2, 0) }, GUARD)), 450, '立ち上がりながら前に蹴る')], '後ろに引く（次は反対の脚）'));
  {
    const one = S(Object.assign({ hip: [X, 60], nl: T(X + 1, 0), fl: A(110, 170) }, GUARD));
    const hop = sh(one, 0, 8);
    side('H024', alt(rep([K(one, 220, '片脚で小さく跳ぶ'), K(hop, 200, '')], 3), '支持脚を替える'));
  }
  {
    const land = FS({ hip: [X - 26, 44], t: -94, nl: T(X - 30, 0, -1), fl: T(X - 42, 16, 1), na: A(115, 105), fa: A(125, 118) });
    front('H025', [K(land, 400, '左へ跳び、浮いた脚を後ろに流す'), K(FJ(12, FD), 280, '跳ぶ'), K(mir(land), 280, '右へ'), K(FJ(12, FD), 280, '跳ぶ')]);
  }

  // 有酸素
  front('H026', [K(FS(), 330, '閉じながら下ろす'), K(FW(58, 24, FU), 330, '開きながら上げる')]);
  front('H027', [K(FW(46, 10, FD), 380, '小さくしゃがむ'), K(sh(FW(61, 26, { na: A(-150, -150), fa: A(-30, -30) }), 0, 18), 330, '空中で両手足を大きく開く'), K(FW(46, 10, FD), 330, '着地')]);
  front('H028', [K(FS(FC), 330, '腕を胸の前で閉じる'), K(FW(58, 24, FH), 330, '足と一緒に腕を開く')]);
  {
    const a = arms => S(Object.assign({ hip: [X, 58], nl: T(X + 16, 0), fl: T(X - 16, 0) }, arms));
    const air = arms => sh(S(Object.assign({ nl: T(X + 4, 0), fl: T(X - 4, 0) }, arms)), 0, 8);
    side('H029', [K(a(RUN1), 260, '跳びながら足の前後を入れ替える'), K(air(GUARD), 180, ''), K(sw(a(RUN1)), 180, ''), K(air(GUARD), 180, '')]);
    side('H030', [K(a(PRIS), 260, '手は頭の後ろで前後を入れ替える'), K(air(PRIS), 180, ''), K(sw(a(PRIS)), 180, ''), K(air(PRIS), 180, '')]);
  }
  front('H031', [K(sh(FW(48, 6, { na: A(55, 35), fa: A(45, 25) }), -16), 330, '両足をそろえて左右に跳ぶ'), K(FJ(10, FD), 230, ''),
    K(sh(FW(48, 6, { na: A(135, 155), fa: A(125, 145) }), 16), 230, '膝を曲げて着地'), K(FJ(10, FD), 230, '')]);
  {
    const low = SQ({ hip: [X - 14, 28], t: -40, na: T(X + 6, 1, 1), fa: A(-120, -110) });
    side('H032', [K(low, 450, '腰を落として床に手を伸ばす'), K(JUMP(16, UP), 330, '跳んで反対向きに'), K(Object.assign({}, low, { flip: 1 }), 330, '着地して床に手'),
      K(Object.assign(JUMP(16, UP), { flip: 0 }), 330, '跳んで戻る')]);
  }
  front('H033', [K(sh(FW(52, 6, FG), -14), 280, '線をまたいで左へ'), K(FJ(10, FG), 200, ''), K(sh(FW(52, 6, FG), 14), 200, '右へ'), K(FJ(10, FG), 200, '')], { props: [{ t: 'mark', x: X }] });
  front('H034', [K(FS({ hip: [X, 59], na: A(105, 150), fa: A(75, 30) }), 220, '手首で縄を回す'), K(FJ(7, { na: A(105, 175), fa: A(75, 5) }), 220, '小さく跳ぶ')]);
  side('H035', [K(sh(SQ(SWB), -35), 450, '腕を振って構える'), K(sh(JUMP(18, UP), -5), 360, '両足で前へ大きく跳ぶ'), K(sh(SQ(), 25), 360, '着地'),
    K(sh(J1, 10), 280, '小走りで戻る'), K(sh(J2, -5), 280, ''), K(sh(J1, -20), 280, '')]);
  side('H036', [K(HK, 250, '左右の膝を高く引き上げる'), K(sw(HK), 250, '')]);
  side('H037', [K(sh(HK, -30), 240, '膝を高く上げて前進'), K(sh(sw(HK), -20), 240, ''), K(sh(HK, -10), 240, ''), K(sh(sw(HK), 0), 240, ''), K(sh(HK, 10), 240, ''),
    K(sh(J1, 0), 280, '小走りで後退'), K(sh(J2, -10), 280, ''), K(sh(J1, -20), 280, '')]);
  side('H038', [K(BK, 250, 'かかとを交互にお尻へ'), K(sw(BK), 250, '')]);
  side('H039', [K(FF1, 150, 'その場で素早く踏み替える'), K(FF2, 150, '')]);
  {
    const st = (w1, w2) => FS(Object.assign({ hip: [X, 46], nl: T(X - w1, 0, -1), fl: T(X + w2, 0, 1) }, FG));
    const up = (p, k) => { const o = Object.assign({}, p); o[k] = { p: [o[k].p[0], 6], b: o[k].b }; return o; };
    front('H040', [K(st(8, 8), 200, '外'), K(up(st(22, 8), 'nl'), 120, ''), K(st(22, 8), 120, ''), K(up(st(22, 22), 'fl'), 120, '外'), K(st(22, 22), 120, ''),
      K(up(st(8, 22), 'nl'), 120, '内'), K(st(8, 22), 120, ''), K(up(st(8, 8), 'fl'), 120, '内')]);
  }
  {
    const ke = S({ t: -76, hip: [X, 60], nl: A(-35, 80), fl: T(X - 3, 0), fa: A(55, -95), na: A(125, 95) });
    side('H041', rep([K(FF1, 150, '素早い足踏み（3秒）'), K(FF2, 150, '')], 3).concat([K(S(GUARD), 250, ''), K(ke, 300, '膝と反対の肘を近づける'), K(S(GUARD), 250, ''), K(sw(ke), 300, '左右交互に4回')]));
  }
  {
    const kt = S({ nl: A(-15, 90), fl: T(X - 3, 0), na: T(X + 28, 74, -1), fa: A(110, 80) });
    side('H042', alt([K(S(GUARD), 260, ''), K(kt, 300, '膝を引き上げて手でタッチ')], ''));
    const kf = S({ t: -76, nl: A(-18, -18), fl: T(X - 3, 0), na: T(X + 58, 80, -1), fa: A(115, 80) });
    side('H043', alt([K(S(GUARD), 260, ''), K(kt, 300, '上げた膝に触れる'), K(kf, 300, '足先に触れる')], ''));
  }
  side('H044', [K(S(Object.assign({ hip: [X, 62] }, UP)), 500, '両手を頭上に上げる'), K(SQ({ hip: [X - 14, 40], t: -35, na: T(X + 34, 8, 1), fa: T(X + 34, 8, 1) }), 380, '斜め下へ振り下ろす')]);
  side('H045', [K(SQ(SWB), 420, 'しゃがむ'), K(sh(S(Object.assign({ nl: A(-40, 100), fl: A(-35, 105) }, FWD)), 0, 24), 320, '空中で両膝を胸に'), K(SQ(), 320, '着地')]);

  // 全身連動（バーピー系）
  const JUP = JUMP(14, UP);
  side('H046', [K(S(), 450, '着地'), K(CR, 450, '床に手をつく'), K(PT, 380, '両足を後ろに跳ばす'), K(PB, 450, '胸を下ろす'), K(PT, 450, '押し戻す'), K(CR, 380, '足を引き寄せる'), K(JUP, 350, '跳ぶ')]);
  side('H047', [K(S(), 500, '立ち上がる'), K(CR, 450, '床に手をつく'), K(PT, 380, '両足を後ろへ跳ばす'), K(CR, 380, '引き戻す')]);
  {
    const lift = (p, a) => Object.assign({}, p, { fl: a });
    side('H048', alt([K(lift(S(), A(115, 150)), 500, '片脚を浮かせて立つ'), K(lift(CR, A(165, 175)), 450, '手をつく'), K(lift(PT, A(-168, -168)), 380, '支持脚を後ろへ跳ばす'), K(lift(CR, A(165, 175)), 380, '引き戻す')], '途中で脚を替える'));
  }
  side('H049', [K(S(), 450, '着地'), K(CR, 450, '手をつく'), K(BEAR, 380, '膝を浮かせた四つ這い'), K(CR, 380, '足を手元に戻す'), K(JUP, 350, '跳ぶ')]);
  side('H050', [K(PT, 450, 'プランク'), K(CR, 380, '両足を手元へ跳ばす'), K(S(Object.assign({ hip: [100, 24], t: -72 }, GUARD)), 450, '低いスクワットで胸を起こす'), K(CR, 400, '手をつく')]);
  side('H051', [K(CR, 400, '両手をつく'), K(PT, 340, '左斜め後方へ跳ばす'), K(CR, 340, '戻す'), K(PT, 340, '右斜め後方へ跳ばす')]);
  side('H052', rep([K(BK, 250, 'かかとをお尻へ4歩'), K(sw(BK), 250, '')], 2).concat([K(CR, 420, 'ハーフバーピー'), K(PT, 360, ''), K(CR, 360, ''), K(S(), 420, '')]));
  side('H053', rep([K(FF1, 150, '素早い足踏み'), K(FF2, 150, '')], 3).concat([K(CR, 400, '床に手をつく'), K(PT, 360, 'バーピー'), K(PB, 420, ''), K(PT, 420, ''), K(CR, 360, ''), K(JUP, 340, '跳ぶ'), K(HALF(), 340, '')]));
  side('H054', [K(S(), 450, '立つ'), K(CR, 450, '手をつく'), K(PT, 380, '足を後ろへ'), K(PB, 450, '腕立て1'), K(PT, 450, ''), K(PB, 450, '2'), K(PT, 450, ''), K(CR, 380, '引き戻す')]);
  {
    const air = sh(S(Object.assign({ nl: T(X + 6, 0), fl: T(X - 6, 0) }, GUARD)), 0, 12);
    side('H055', [K(LS(GUARD), 400, 'ジャンピングランジ ×4'), K(air, 260, ''), K(sw(LS(GUARD)), 280, ''), K(air, 260, ''),
      K(S(), 350, 'バーピー ×2'), K(CR, 420, ''), K(PT, 360, ''), K(PB, 420, ''), K(PT, 420, ''), K(CR, 360, ''), K(JUP, 340, '')]);
  }
  side('H056', [K(HK, 250, 'もも上げ4歩'), K(sw(HK), 250, ''), K(HK, 250, ''), K(sw(HK), 250, ''), K(CR, 400, '両手をつく'), K(PT, 360, ''),
    K(MC1, 260, '膝を交互に4回引き寄せる'), K(PT, 220, ''), K(MC2, 260, ''), K(PT, 220, ''), K(CR, 380, ''), K(S(), 420, '')]);
  side('H057', [K(PT, 380, '後ろへ跳ばして体を伸ばす'), K(CR, 380, '両足を手に近づける')]);
  side('H058', walkOut().concat([K(sh(JUMP(14, UP), WX), 350, '跳ぶ')]));
  side('H059', walkOut().concat([K(sh(SQ(SWB), WX), 380, ''), K(sh(sh(S(Object.assign({ nl: A(-40, 100), fl: A(-35, 105) }, FWD)), 0, 24), WX), 320, '跳んで両膝を引き上げる'), K(sh(SQ(), WX), 320, '')]));
  {
    const kx = 152 - 61;
    side('H060', walkOut([K(KN(kx, 30, 152), 450, '膝をつく'), K(KN(kx, 12, 152), 450, '腕立て'), K(KN(kx, 30, 152), 450, ''), K(WPT, 400, '')]));
  }
  side('H061', [K(PT, 380, 'プランクに戻る'), K(S({ hip: [100, 22], t: -45, nl: T(118, 0), fl: T(116, 0), na: T(HX, 0, -1), fa: T(HX, 0, -1) }), 380, '両足を手の外側へ跳ばす')]);

  // 上半身
  side('H062', [K(PT, 600, '床を押す'), K(PB, 800, '胸を下ろす')]);
  {
    const a = p => Object.assign({}, p, { fl: A(-168, -168) });
    side('H063', alt([K(a(PT), 600, '片脚を浮かせて床を押す'), K(a(PB), 800, '胸を下ろす')], '途中で脚を替える'));
  }
  side('H064', walkOut([K(PL(WF, 9, 152), 600, '腕立て1回'), K(WPT, 500, '')]));
  side('H065', [K(PT, 450, '床を押す'), K(PB, 600, '腕立て'), K(PT, 450, ''), K(MC1, 350, '膝を胸へ'), K(PT, 350, ''), K(PB, 600, '腕立て'), K(PT, 450, ''), K(MC2, 350, '反対の膝を胸へ')]);
  {
    const tap = PIKE(38, HX, 56, { na: T(44, 8, 1), fa: T(HX, 0, -1) });
    side('H066', [K(PT, 450, ''), K(PB, 600, '腕立て'), K(PT, 450, ''), K(tap, 500, '腰を上げて反対の足先へタッチ'), K(PT, 450, ''), K(PB, 600, '腕立て'), K(PT, 450, ''), K(sw(tap), 500, '反対側へタッチ')]);
  }
  {
    const kx = 70, child = S({ hip: [kx - 22, 26], t: 2, nl: A(45, 180), fl: A(45, 180), na: T(kx + 61, 0, -1), fa: T(kx + 61, 0, -1) });
    side('H067', [K(KN(kx, 30, kx + 61), 500, '膝つきで床を押す'), K(KN(kx, 12, kx + 61), 600, '胸を下ろす'), K(KN(kx, 30, kx + 61), 500, ''), K(child, 600, 'お尻をかかとへ引く')]);
  }
  {
    const bw1 = Object.assign({}, BEAR, { na: T(HX + 12, 7, -1), fl: T(71, 7, 1) }), bw2 = Object.assign({}, BEAR, { fa: T(HX + 12, 7, -1), nl: T(71, 7, 1) });
    const kx = HX - 61;
    side('H068', [K(BEAR, 400, '膝を浮かせた四つ這い'), K(bw1, 300, '対角の手足で進む'), K(BEAR, 300, ''), K(bw2, 300, ''), K(BEAR, 300, ''),
      K(KN(kx, 30, HX), 450, '膝をつく'), K(KN(kx, 12, HX), 550, '腕立て'), K(KN(kx, 30, HX), 500, '')]);
    side('H071', [K(BEAR, 300, '膝を浮かせる'), K(bw1, 300, '対角の手足を同時に動かして進む'), K(BEAR, 300, ''), K(bw2, 300, '')]);
    const kt = Object.assign({}, BEAR, { na: T(92, 12, 1) });
    side('H072', [K(BEAR, 400, '膝を浮かせた四つ這い'), K(kt, 420, '片手で反対の膝を触る'), K(BEAR, 400, ''), K(sw(kt), 420, '手を替える')]);
    const bdk = S({ hip: [88, 24], t: -62, nl: A(8, 4), fl: T(61, 0, 1), na: T(HX, 0, -1), fa: A(-115, -105) });
    side('H073', [K(BEAR, 450, '四つ這い（膝を浮かせる）'), K(bdk, 450, '片手を浮かせて体を開き、反対脚を蹴り出す'), K(BEAR, 450, ''), K(sw(bdk), 450, '反対側')]);
  }
  side('H069', [K(S({ hip: [96, 57], t: 25, nl: T(74, 0, -1), fl: T(74, 0, -1), na: T(132, 0, -1), fa: T(132, 0, -1) }), 600, '腰を高く上げた逆V字'),
    K(S({ hip: [96, 57], t: 50, nl: T(74, 0, -1), fl: T(74, 0, -1), na: T(132, 0, -1), fa: T(132, 0, -1) }), 800, '頭を床に近づける')]);
  {
    const flat = S({ hip: [99, 6], t: 0, nl: A(180, 180), fl: A(180, 180), na: T(HX, 0, -1), fa: T(HX, 0, -1) });
    side('H070', [K(PT, 500, '押し上げる'), K(flat, 700, '胸を床に下ろす'), K(Object.assign({}, flat, { na: T(HX - 2, 10, -1), fa: T(HX - 2, 10, -1) }), 250, '両手を一瞬浮かせる'), K(flat, 250, '手を戻す')]);
  }

  // プランク・四つ這い
  side('H074', [K(MC1, 220, '左右の膝を素早く胸へ'), K(MC2, 220, '')]);
  side('H075', [K(PT, 600, ''), K(Object.assign({}, MC1, { na: T(HX, 0, -1) }), 800, '片膝を反対側の肘へゆっくり', 200), K(PT, 600, ''), K(MC2, 800, '反対側', 200)]);
  side('H076', [K(EP, 500, '前腕で支える'), K(Object.assign({}, EP, { nl: A(-172, -172) }), 500, '片脚ずつ上げる'), K(EP, 450, ''), K(Object.assign({}, EP, { fl: A(-172, -172) }), 500, '')]);
  front('H077', altF([K(SPH, 600, '横向きに片手と足で支える'), K(Object.assign({}, SPH, { nl: A(-158, -158), na: A(-80, -80) }), 600, '上側の手脚を開いて保つ', 900)], '途中で左右交代'));
  {
    const dip = FS({ hip: [102.6, 12.3], t: -35, fl: T(44, 0, 1), nl: T(46, 6, 1), fa: A(90, 0), na: R(-4, 36, -1) });
    front('H078', altF([K(SPE, 600, '一直線まで引き上げる'), K(dip, 600, '腰を下げる')], '途中で左右交代'));
    front('H090', altF([K(SPE, 600, '横向きで腰を浮かせる'), K(Object.assign({}, SPE, { nl: A(-160, -160) }), 600, '上の脚を上げる')], '途中で左右交代'));
  }
  side('H079', [K(PT, 400, '腰を振らない'), K(Object.assign({}, PT, { na: T(127, 33, 1) }), 400, '片手で反対の肩に触れる'), K(PT, 400, ''), K(Object.assign({}, PT, { fa: T(127, 33, 1) }), 400, '')]);
  side('H080', [K(EP, 260, '前腕で支えたまま両足を開閉'), K(Object.assign({}, EP, { nl: T(40, 5, -1), fl: T(40, 5, -1) }), 200, '（跳ぶ）')]);
  {
    const hp = PL(40, 22, 134);
    const mid = Object.assign({}, PL(40, 19, 136), { na: T(136, 0, -1), fa: A(90, 0) });
    side('H081', alt([K(EP, 500, '前腕で支える'), K(mid, 400, '片腕ずつ手のひらへ'), K(hp, 400, ''), K(Object.assign({}, mid), 400, '片腕ずつ前腕へ')], '先に動かす腕を替える'));
  }
  side('H082', [K(PT, 450, '両手で支える'), K(Object.assign({}, PT, { nl: A(-168, -168) }), 450, '片脚を持ち上げる'), K(PT, 450, ''), K(Object.assign({}, PT, { fl: A(-168, -168) }), 450, '')]);
  side('H083', [K(PT, 500, '足を戻す'), K(MC1, 600, '片膝を胸の下へ引き寄せる'), K(PT, 500, '足を戻す'), K(MC2, 600, '次の脚')]);

  // 腹筋（仰向け・頭が左）
  side('H084', [K(SUP({ nl: A(-90, 0), fl: A(-90, 0) }), 600, '膝を曲げたまま'), K(SUP({ hip: [118, 14], t: -165, nl: A(-122, -30), fl: A(-122, -30) }), 600, '骨盤を丸めてお尻を浮かせる')]);
  {
    const bc = SUP(Object.assign({ t: -150, nl: A(-115, 5), fl: A(-12, -12) }, PRIS));
    side('H085', [K(bc, 350, '曲げた膝に反対の肘を近づける'), K(sw(bc), 350, '')]);
    side('H086', [K(bc, 700, '対角の膝と肘を近づけて止める', 500), K(sw(bc), 700, 'ゆっくり左右を替える', 500)]);
  }
  side('H087', [K(SUP({ t: -160, na: A(10, 12), fa: A(-4, -2) }), 300, '左右のかかとに交互に手を伸ばす'), K(SUP({ t: -160, fa: A(10, 12), na: A(-4, -2) }), 300, '')]);
  side('H088', [K(SUP({ nl: A(-90, -90), fl: A(-90, -90) }), 900, '両脚を上げる'), K(SUP({ nl: A(-8, -8), fl: A(-8, -8) }), 1600, '腰が反らない範囲でゆっくり下ろす')]);
  side('H089', [K(SUP({ nl: A(-16, -16), fl: A(-4, -4) }), 260, '伸ばした脚を交互に小さく上下'), K(SUP({ nl: A(-4, -4), fl: A(-16, -16) }), 260, '')]);
  {
    const tt = SUP({ t: -148, nl: A(-80, -80), fl: A(-2, -2), fa: A(-48, -48), na: A(-170, -170) });
    side('H091', [K(SUP({ nl: A(-2, -2), fl: A(-2, -2), na: A(-170, -170), fa: A(-170, -170) }), 450, ''), K(tt, 450, '上げた脚のつま先へ反対の手'),
      K(SUP({ nl: A(-2, -2), fl: A(-2, -2), na: A(-170, -170), fa: A(-170, -170) }), 450, ''), K(sw(tt), 450, '反対側')]);
  }

  // 背面（うつ伏せ・頭が右）
  side('H092', [K(PR(), 600, '視線は床'), K(PR({ t: -18 }), 700, '胸を少し上げて下ろす')]);
  side('H093', [K(PR({ na: A(0, 0), fa: A(2, 2) }), 600, '両腕を前に伸ばす'), K(PR({ t: -9, na: A(-12, -12), fa: A(-10, -10), nl: A(-172, -172), fl: A(-174, -174) }), 600, '両手足を浮かせて保つ', 1200)]);
  side('H094', [K(PR({ t: -12, na: A(-10, -10), fa: A(-8, -8) }), 600, '胸を浮かせて腕を前へ'), K(PR({ t: -12, na: A(165, -25), fa: A(165, -25) }), 600, '肘を脇へ引く')]);

  /* ---------- アニメーション ---------- */
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function svgBase(container, def, cls) {
    const svg = el('svg', { viewBox: `0 0 ${VW} ${VH}`, class: 'fx-svg ' + (cls || ''), role: 'img', 'aria-label': '動作見本' }, container);
    drawStage(svg, def);
    return svg;
  }
  function mount(container, id, opts) {
    opts = opts || {};
    const def = SEQ[id];
    container.innerHTML = '';
    container.classList.add('fx');
    if (!def) { container.textContent = '動作見本なし'; return { destroy() {} }; }
    const f = def.f, n = f.length;
    const svg = svgBase(container, def);
    const ghost = el('g', { class: 'hx-ghost' }, svg);
    drawBody(ghost, resolve(f[0], f[0], 0, def.v), def.v);
    const body = el('g', {}, svg);
    const label = el('text', { x: VW / 2, y: VH - 4, 'text-anchor': 'middle', class: 'fx-label hx-label' }, svg);
    const segs = f.map((k, i) => ({ from: f[(i - 1 + n) % n], to: k, d: k.d, h: k.h || 0 }));
    // f[0] へ戻る区間を最後に回す
    segs.push(segs.shift());
    const total = segs.reduce((s, x) => s + x.d + x.h, 0);
    let mode = opts.mode || 'anim', raf = 0, t0 = performance.now(), frame = 0, lastSeg = 0;
    function show(A, B, t, text) {
      body.innerHTML = '';
      drawBody(body, resolve(A, B, t, def.v), def.v);
      label.textContent = text;
    }
    function loop(now) {
      let x = (now - t0) % total, i = 0;
      while (x > segs[i].d + segs[i].h) { x -= segs[i].d + segs[i].h; i++; }
      const s = segs[i], t = x >= s.d ? 1 : ease(x / s.d);
      lastSeg = i;
      show(s.from, s.to, t, s.to.l || segs[(i - 1 + segs.length) % segs.length].to.l || '');
      raf = requestAnimationFrame(loop);
    }
    function still(k) { const p = f[k]; show(p, p, 0, `${k + 1}/${n}　${p.l || ''}`); }
    function setMode(m) {
      mode = m; cancelAnimationFrame(raf);
      if (m === 'anim') { t0 = performance.now(); raf = requestAnimationFrame(loop); } else still(frame);
    }
    setMode(mode);
    return {
      play() { setMode('anim'); },
      stop() { frame = (lastSeg + 1) % n; setMode('still'); },
      step() { frame = mode === 'anim' ? (lastSeg + 1) % n : (frame + 1) % n; setMode('still'); },
      get playing() { return mode === 'anim'; },
      destroy() { cancelAnimationFrame(raf); container.innerHTML = ''; },
    };
  }
  // 静止画（キーフレームを順に並べる。最大8コマ）
  function stills(container, id) {
    const def = SEQ[id];
    container.innerHTML = '';
    if (!def) return;
    const f = def.f, step = Math.max(1, Math.ceil(f.length / 8));
    f.forEach((p, i) => {
      if (i % step) return;
      const box = document.createElement('div'); box.className = 'fx-still';
      const svg = svgBase(box, def);
      drawBody(el('g', {}, svg), resolve(p, p, 0, def.v), def.v);
      const cap = document.createElement('div'); cap.className = 'fx-cap'; cap.textContent = `${i + 1}. ${p.l || '…'}`; box.appendChild(cap);
      container.appendChild(box);
    });
  }

  root.GymHiitFig = { mount, stills, has: id => !!SEQ[id], ids: () => Object.keys(SEQ), SEQ };
})(typeof window !== 'undefined' ? window : globalThis);
