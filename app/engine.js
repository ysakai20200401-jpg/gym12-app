/* Gym12 — メニュー生成・難易度学習・タイマー（UIから独立した純粋ロジック） */
(function (root) {
  const IS_NODE = typeof module !== 'undefined' && module.exports;
  const D = IS_NODE ? require('./data.js') : root.GymData;
  const H = IS_NODE ? require('./hiit.js') : root.GymHIIT;
  const CAT_IDS = D.CATS.map(c => c.id);
  const HIIT_CAT_IDS = H.HIIT_CATS.map(c => c.id);
  const HIIT_MACHINE = 'hiit';                      // HIIT種目の器具ID（自重）
  const N_SLOTS = 24;
  const WORK_SEC = 90, REST_SEC = 30, PREP_SEC = 30, ROUNDS = 12;
  const EXCLUDED_REASONS = ['crowd', 'time'];      // 補正も体感集計も対象外
  const HOLD_REASONS = ['pain', 'unclear'];        // 抽選を保留
  const ACH_RANK = { done: 3, little: 2, medium: 1, impossible: 0 };
  const FEEL_VAL = { hard: 1, normal: 0.5, easy: 0 };

  // マシン種目とHIIT種目をまとめた一覧（IDは重ならない）
  const ALL_EX = D.EXERCISES.map(e => Object.assign({ kind: 'machine' }, e))
    .concat(H.HIIT.map(e => Object.assign({ kind: 'hiit', machines: [HIIT_MACHINE] }, e)));
  const EX_BY_ID = Object.fromEntries(ALL_EX.map(e => [e.id, e]));
  const isIntense = e => e.cardio >= 5 || (e.cardio + e.load) >= 9;  // HIITの高強度（未評価時の目安）

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const keyOf = (exId, machineId) => exId + '@' + machineId;
  const roundOf = i => i >> 1;
  const avg = a => a.reduce((s, x) => s + x, 0) / a.length;

  /* ---------- 難易度学習・達成度補正 ---------- */
  // 体感は きつい=1・普通=0.5・楽=0。直近3回を重み3:2:1で平均し、2/3以上=きつい、1/3以下=楽、その間=普通。
  function labelOfScore(score) {
    if (score >= 2 / 3 - 1e-9) return 'hard';
    if (score <= 1 / 3 + 1e-9) return 'easy';
    return 'normal';
  }
  // sessions: 保存済みセッション。履歴から毎回計算し直すので、修正しても二重集計しない。
  function learn(sessions, holds) {
    holds = holds || {};
    const done = sessions.filter(s => s.status === 'done').sort((a, b) => b.startedAt - a.startedAt);
    const feelSeries = {}; // key -> 新しい順の1セッション1件の値
    const achLatest = {};  // key -> 直近の有効回答
    for (const s of done) {
      const feels = {}, achs = {}, holdIn = {};
      for (const sl of s.slots) {
        if (!sl.exId || !sl.eval || sl.status === 'skipped') continue;
        const k = keyOf(sl.exId, sl.machineId), e = sl.eval;
        const excluded = e.reason && EXCLUDED_REASONS.includes(e.reason);
        if (!excluded && e.feel && FEEL_VAL[e.feel] != null) (feels[k] = feels[k] || []).push(FEEL_VAL[e.feel]);
        if (!excluded && e.ach) achs[k] = (achs[k] == null || ACH_RANK[e.ach] < ACH_RANK[achs[k]]) ? e.ach : achs[k];
        if (e.reason && HOLD_REASONS.includes(e.reason)) holdIn[k] = e.reason;
      }
      for (const k in feels) {
        feelSeries[k] = feelSeries[k] || [];
        if (feelSeries[k].length < 3) feelSeries[k].push(avg(feels[k]));
      }
      for (const k of new Set([...Object.keys(achs), ...Object.keys(holdIn)])) {
        if (!achLatest[k]) achLatest[k] = { ach: achs[k] || null, holdReason: holdIn[k] || null, at: s.startedAt };
      }
    }
    const diff = {};
    for (const k in feelSeries) {
      const v = feelSeries[k], w = [3, 2, 1];
      let num = 0, den = 0;
      v.forEach((x, i) => { num += w[i] * x; den += w[i]; });
      const score = num / den;
      diff[k] = { score, label: labelOfScore(score), n: v.length, values: v };
    }
    const ach = {};
    for (const k in achLatest) {
      const a = achLatest[k];
      const holdCause = a.ach === 'impossible' ? 'impossible' : a.holdReason;
      const holdActive = !!holdCause && !(holds[k] && holds[k] >= a.at);
      ach[k] = {
        ach: a.ach, at: a.at, holdCause, holdActive,
        mult: a.ach === 'little' ? 0.8 : a.ach === 'medium' ? 0.5 : 1,
        maxPerDay: a.ach === 'medium' ? 1 : 2,
      };
    }
    return { diff, ach };
  }

  /* ---------- 抽選候補 ---------- */
  function pickMachine(ex, state) {
    const st = state.exercises[ex.id] || {};
    const ok = m => state.machines[m] && state.machines[m].status === 'available';
    if (st.preferredMachine && ex.machines.includes(st.preferredMachine) && ok(st.preferredMachine)) return st.preferredMachine;
    return ex.machines.find(ok) || null;
  }

  function lastDone(state) { return state.sessions.filter(s => s.status === 'done').sort((a, b) => b.startedAt - a.startedAt)[0]; }

  // kind: 'machine'（既定）または 'hiit'。HIITは同じ回に1度だけ（maxPerDay=1）。
  function candidates(state, kind) {
    kind = kind || 'machine';
    const L = learn(state.sessions, state.holds);
    const last = lastDone(state);
    const lastEx = new Set(last ? last.slots.filter(s => s.exId && s.status !== 'skipped').map(s => s.exId) : []);
    const cands = [], held = [], unavailable = [];
    const pool = kind === 'hiit' ? H.HIIT : D.EXERCISES;
    for (const ex of pool) {
      const st = state.exercises[ex.id] || { enabled: ex.enabled };
      if (!st.enabled) { unavailable.push({ ex, why: 'unconfirmed' }); continue; }
      const m = kind === 'hiit' ? HIIT_MACHINE : pickMachine(ex, state);
      if (!m) { unavailable.push({ ex, why: 'machine' }); continue; }
      const k = keyOf(ex.id, m), a = L.ach[k], d = L.diff[k];
      if (a && a.holdActive) { held.push({ ex, machineId: m, key: k, cause: a.holdCause }); continue; }
      cands.push({
        kind, exId: ex.id, machineId: m, key: k, cat: ex.cat, primary: ex.primary, secondary: ex.secondary,
        area: (kind === 'machine' && state.machines[m] && state.machines[m].area) || '',
        label: d ? d.label : 'unrated', score: d ? d.score : null,
        weightMult: a ? a.mult : 1, maxPerDay: kind === 'hiit' ? 1 : (a ? a.maxPerDay : 2), inLast: lastEx.has(ex.id),
        intense: kind === 'hiit' && isIntense(ex), jump: !!ex.jump,
      });
    }
    return { cands, held, unavailable, learn: L, lastSeq: last ? last.slots.map(s => s.exId).join(',') : null };
  }

  /* ---------- 生成の仕様（枠数・分類） ---------- */
  // machine: 6分類。各分類は n/6 回、6枠ごとに各分類1回（固定モード）。
  // hiit: 8分類。常に分類の回数に幅を持たせ、偏らないよう重みで調整する。
  function specFor(kind, n) {
    if (kind === 'hiit') return { kind, n, cats: HIIT_CAT_IDS, quota: null, block: 8, leg: [] };
    return { kind: 'machine', n, cats: CAT_IDS, quota: n / CAT_IDS.length, block: CAT_IDS.length, leg: D.LEG_CATS };
  }
  const MODE_PARTS = { machine: [['machine', 24]], hiit: [['hiit', 24]], mix: [['machine', 12], ['hiit', 12]] };
  function partsOf(mode) {
    let off = 0;
    return (MODE_PARTS[mode] || MODE_PARTS.machine).map(([kind, n]) => { const p = { kind, n, offset: off }; off += n; return p; });
  }
  function partOf(mode, i) { return partsOf(mode).find(p => i >= p.offset && i < p.offset + p.n); }

  /* ---------- 生成（制約付きバックトラック） ---------- */
  function pairBanned(a, b) {
    if (a.primary.some(m => b.primary.includes(m))) return 'primary';
    if (a.label === 'hard' && b.label === 'hard') return 'hardhard';
    return null;
  }
  function dupCount(S, exceptI) {
    const n = {}; let d = 0;
    S.forEach((s, j) => { if (s && j !== exceptI) { n[s.exId] = (n[s.exId] || 0) + 1; if (n[s.exId] > 1) d++; } });
    return d;
  }

  // budget: 同じ回の再登場（2回目以降）の上限。null なら上限なし。
  function makeCtx(S, spec, flexible, bounds, budget) {
    const N = spec.n, LEG = spec.leg || [];
    function catOk(i, cat) {
      if (i > 0 && S[i - 1] && S[i - 1].cat === cat) return false;
      if (i < N - 1 && S[i + 1] && S[i + 1].cat === cat) return false;
      if (!flexible) {
        const b = Math.floor(i / spec.block) * spec.block;
        for (let j = b; j < Math.min(N, b + spec.block); j++) if (j !== i && S[j] && S[j].cat === cat) return false;
      } else {
        let n = 0;
        for (let j = 0; j < N; j++) if (j !== i && S[j] && S[j].cat === cat) n++;
        if (n >= bounds[cat].max) return false;
      }
      return true;
    }
    function exOk(i, c) {
      let n = 0;
      for (let j = 0; j < N; j++) {
        if (j === i || !S[j] || S[j].exId !== c.exId) continue;
        n++;
        if (Math.abs(roundOf(j) - roundOf(i)) < 3) return false;
      }
      if (n >= c.maxPerDay) return false;
      if (n >= 1 && budget != null && dupCount(S, i) >= budget) return false;
      const p = S[i ^ 1];
      if (p && pairBanned(c, p)) return false;
      return true;
    }
    function weight(i, c) {
      let n = 0, catN = 0;
      for (let j = 0; j < N; j++) if (j !== i && S[j]) { if (S[j].exId === c.exId) n++; if (S[j].cat === c.cat) catN++; }
      let w = (n === 0 ? 2 : 1) * c.weightMult * (c.inLast ? 0.5 : 1);
      const p = S[i ^ 1];
      if (p) {
        const pm = new Set([].concat(p.primary, p.secondary));
        if ([].concat(c.primary, c.secondary).some(m => pm.has(m))) w *= 0.5;   // 補助筋の重複
        if (c.area && p.area && c.area !== p.area) w *= 0.6;                     // 移動の長い組
        if ((p.label === 'hard' && c.label === 'easy') || (p.label === 'easy' && c.label === 'hard')) w *= 3;
        else if (p.label === 'easy' && c.label === 'easy') w *= 0.8;
        if (p.intense && c.intense && p.label !== 'easy' && c.label !== 'easy') w *= 0.25; // HIIT高強度同士は避ける
        if (p.jump && c.jump) w *= 0.6;                                          // 跳ぶ種目同士を減らす
      }
      for (const q of [p, S[i - 1], S[i + 1]]) {                                // 隣り合う脚同士
        if (q && q !== c && LEG.includes(q.cat) && LEG.includes(c.cat)) { w *= 0.6; break; }
      }
      if (spec.kind === 'hiit') w /= (1 + catN);                                 // 分類の偏りを抑える
      if (c.label === 'unrated') {                                               // 各ブロックに未評価を1枠
        const b = Math.floor(i / 6) * 6; let has = false;
        for (let j = b; j < Math.min(N, b + 6); j++) if (j !== i && S[j] && S[j].label === 'unrated') has = true;
        if (!has) w *= 1.5;
      }
      return Math.max(w, 1e-6);
    }
    return { catOk, exOk, weight };
  }

  function capacity(cands, cats) {
    const cap = {}; (cats || CAT_IDS).forEach(c => cap[c] = 0);
    cands.forEach(c => { if (c.cat in cap) cap[c.cat] += c.maxPerDay; });
    return cap;
  }
  function flexBounds(spec, cap, lockedCount) {
    const base = spec.n / spec.cats.length, b = {};
    spec.cats.forEach(c => {
      const tot = cap[c] + lockedCount[c];
      b[c] = { min: Math.min(Math.max(0, Math.floor(base) - 1), tot), max: Math.min(Math.ceil(base) + 1, tot) };
    });
    return b;
  }

  function generate(opts) {
    const spec = opts.spec || specFor('machine', N_SLOTS);
    const N = spec.n, cats = spec.cats, cands = opts.cands.filter(c => cats.includes(c.cat));
    const flexible = spec.kind === 'hiit' ? true : !!opts.flexible;
    const locked = (opts.locked || []).slice(0, N);
    const seed = opts.seed != null ? opts.seed : (Date.now() & 0x7fffffff);
    const nodeLimit = opts.nodeLimit || 30000;
    // ロック済みの枠を差し引いた残り容量で不足を判定する
    const lockedCount = {}, used = {}, cap = {}, uniq = {};
    cats.forEach(c => { lockedCount[c] = 0; cap[c] = 0; uniq[c] = 0; });
    locked.forEach(l => { if (l && l.cat in lockedCount) { lockedCount[l.cat]++; used[l.exId] = (used[l.exId] || 0) + 1; } });
    cands.forEach(c => {
      const u = used[c.exId] || 0;
      cap[c.cat] += Math.max(0, c.maxPerDay - u);
      if (u === 0 && c.maxPerDay > 0) uniq[c.cat]++;
    });
    let bounds = null, shortage = [];
    if (!flexible) {
      shortage = cats.map(c => ({ cat: c, need: spec.quota - lockedCount[c] - cap[c] })).filter(x => x.need > 0);
      if (shortage.length) return { ok: false, reason: 'shortage', shortage, cap, kind: spec.kind };
    } else {
      bounds = flexBounds(spec, cap, lockedCount);
      const maxSum = cats.reduce((s, c) => s + bounds[c].max, 0);
      if (maxSum < N) {
        shortage = cats.map(c => ({ cat: c, need: Math.max(0, Math.ceil(N / cats.length) - cap[c] - lockedCount[c]) })).filter(x => x.need > 0);
        return { ok: false, reason: 'shortage-flex', missing: N - maxSum, shortage, cap, bounds, kind: spec.kind };
      }
    }
    // 再登場はできるだけ少なく：下限から順に試す
    const lockedDups = dupCount(locked.map(l => l || null), -1);
    const open = N - locked.filter(Boolean).length;
    const uniqTotal = cats.reduce((s, c) => s + uniq[c], 0);
    const minDup = lockedDups + (flexible ? Math.max(0, open - uniqTotal)
      : cats.reduce((s, c) => s + Math.max(0, spec.quota - lockedCount[c] - uniq[c]), 0));
    const budgets = [...new Set([minDup, minDup + 1, minDup + 2, null])];
    for (const budget of budgets) {
      const tries = budget === minDup ? 12 : 4;
      for (let attempt = 0; attempt < tries; attempt++) {
        const sd = (seed + attempt * 7919) >>> 0;
        const res = tryOnce(spec, cands, locked, flexible, bounds, budget, sd, nodeLimit);
        if (!res) continue;
        const seq = res.map(s => s.exId).join(',');
        if (opts.prevSeq && seq === opts.prevSeq && attempt < tries - 1) continue; // 前回と全枠が同順なら別解
        return { ok: true, slots: res, seed: sd, flexible, dups: dupCount(res, -1), kind: spec.kind };
      }
    }
    return { ok: false, reason: 'nosolution', shortage, cap, kind: spec.kind };
  }

  function tryOnce(spec, cands, locked, flexible, bounds, budget, seed, nodeLimit) {
    const N = spec.n, cats = spec.cats;
    const rng = mulberry32(seed);
    const S = new Array(N).fill(null);
    locked.forEach((l, i) => { if (l) S[i] = Object.assign({}, l, { locked: true }); });
    const ctx = makeCtx(S, spec, flexible, bounds, budget);
    let nodes = 0;

    function feasible(fromIdx) {
      const placed = {}; cats.forEach(c => placed[c] = 0);
      const used = {};
      S.forEach(s => { if (s) { placed[s.cat]++; used[s.exId] = (used[s.exId] || 0) + 1; } });
      let open = 0; for (let j = fromIdx; j < N; j++) if (!S[j]) open++;
      const budgetLeft = budget == null ? Infinity : budget - dupCount(S, -1);
      let needMin = 0, canMax = 0, needRepeat = 0;
      for (const cat of cats) {
        let un = 0, rep = 0;
        cands.forEach(c => {
          if (c.cat !== cat) return;
          const u = used[c.exId] || 0;
          if (u === 0 && c.maxPerDay > 0) un++;
          rep += Math.max(0, c.maxPerDay - Math.max(u, 1));
        });
        const min = flexible ? bounds[cat].min : spec.quota, max = flexible ? bounds[cat].max : spec.quota;
        const needC = Math.max(0, min - placed[cat]);
        if (needC > un + rep) return false;
        needRepeat += Math.max(0, needC - un);
        needMin += needC;
        canMax += Math.min(un + Math.min(rep, budgetLeft), Math.max(0, max - placed[cat]));
      }
      if (needRepeat > budgetLeft) return false;
      return needMin <= open && canMax >= open;
    }

    function dfs(i) {
      if (i === N) return true;
      if (S[i] && S[i].locked) return dfs(i + 1);
      if (++nodes > nodeLimit) return false;
      const opts = [];
      for (const c of cands) {
        if (!ctx.catOk(i, c.cat) || !ctx.exOk(i, c)) continue;
        opts.push({ c, k: Math.pow(rng(), 1 / ctx.weight(i, c)) });
      }
      opts.sort((a, b) => b.k - a.k);
      for (const o of opts) {
        S[i] = o.c;
        if (feasible(i + 1) && dfs(i + 1)) return true;
        S[i] = null;
        if (nodes > nodeLimit) return false;
      }
      return false;
    }
    if (!dfs(0)) return null;
    return S.map(s => ({ kind: spec.kind, exId: s.exId, machineId: s.machineId, cat: s.cat }));
  }

  // 保存済みの枠を、生成で使う候補の形に戻す（固定枠用）
  function toCand(s, cands, L) {
    const c = cands.find(x => x.exId === s.exId);
    if (c) return Object.assign({}, c, { machineId: s.machineId });
    const ex = EX_BY_ID[s.exId] || {}, d = L && L.diff[keyOf(s.exId, s.machineId)];
    return {
      kind: ex.kind || 'machine', exId: s.exId, machineId: s.machineId, cat: s.cat, primary: ex.primary || [], secondary: ex.secondary || [],
      label: d ? d.label : 'unrated', maxPerDay: ex.kind === 'hiit' ? 1 : 2, weightMult: 1, area: '',
      intense: ex.kind === 'hiit' && isIntense(ex), jump: !!ex.jump,
    };
  }

  // モード別にメニュー全体（24枠）を作る。lockedSlots: 固定したい枠（null または {exId, machineId, cat}）
  function generatePlan(o) {
    const mode = o.mode || 'machine', state = o.state;
    const seed = o.seed != null ? o.seed : ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
    const last = lastDone(state);
    const C = { machine: candidates(state, 'machine'), hiit: candidates(state, 'hiit') };
    const slots = [], parts = [];
    for (const p of partsOf(mode)) {
      const Ck = C[p.kind], spec = specFor(p.kind, p.n);
      const locked = (o.lockedSlots || []).slice(p.offset, p.offset + p.n).map(s => (s && s.exId) ? toCand(s, Ck.cands, Ck.learn) : null);
      const prevSeq = (last && (last.mode || 'machine') === mode) ? last.slots.slice(p.offset, p.offset + p.n).map(s => s.exId).join(',') : null;
      const res = generate({ spec, cands: Ck.cands, locked, flexible: o.flexible, seed: (seed + p.offset * 104729) >>> 0, prevSeq, nodeLimit: o.nodeLimit });
      if (!res.ok) return Object.assign({ offset: p.offset, n: p.n }, res);
      res.slots.forEach(s => slots.push(s));
      parts.push({ kind: p.kind, n: p.n, offset: p.offset, dups: res.dups, flexible: res.flexible });
    }
    return { ok: true, slots, parts, seed, mode };
  }

  // 生成済みメニューの枠iに入れられる代替（同分類）。
  function alternatives(slots, i, cands, opts) {
    opts = opts || {};
    const spec = opts.spec || specFor('machine', slots.length);
    const byId = Object.fromEntries(cands.map(c => [c.exId, c]));
    const S = slots.map((s, j) => (j === i || !s) ? null : (byId[s.exId] ? Object.assign({}, byId[s.exId], { machineId: s.machineId }) : toCand(s, [], null)));
    const flexible = spec.kind === 'hiit' ? true : !!opts.flexible;
    const ctx = makeCtx(S, spec, flexible, opts.bounds || allBounds(spec), null);
    const cur = slots[i];
    return cands
      .filter(c => spec.cats.includes(c.cat) && (!opts.sameCat || c.cat === cur.cat) && c.exId !== cur.exId && ctx.catOk(i, c.cat) && ctx.exOk(i, c))
      .map(c => ({ c, w: ctx.weight(i, c) }))
      .sort((a, b) => b.w - a.w).map(x => x.c);
  }
  function allBounds(spec) { const b = {}; spec.cats.forEach(c => b[c] = { min: 0, max: spec.kind === 'hiit' ? spec.n : 5 }); return b; }
  // モード付きメニューの枠iの代替（その枠が属する部分だけで判定）
  function alternativesAt(slots, i, state, mode, opts) {
    const p = partOf(mode || 'machine', i);
    const C = candidates(state, p.kind);
    return alternatives(slots.slice(p.offset, p.offset + p.n), i - p.offset, C.cands, Object.assign({}, opts, { spec: specFor(p.kind, p.n) }));
  }

  // 検証（テスト・確認画面用）
  function validate(slots, labelOf) {
    labelOf = labelOf || (() => 'unrated');
    const catCounts = {}; CAT_IDS.forEach(c => catCounts[c] = 0);
    const exCounts = {}, issues = [];
    const labels = { hard: 0, normal: 0, easy: 0, unrated: 0 };
    slots.forEach((s, i) => {
      if (!s) { issues.push({ type: 'empty', i }); return; }
      catCounts[s.cat] = (catCounts[s.cat] || 0) + 1; exCounts[s.exId] = (exCounts[s.exId] || 0) + 1;
      labels[labelOf(s)]++;
      if (i > 0 && slots[i - 1] && slots[i - 1].cat === s.cat) issues.push({ type: 'adjacentCat', i });
    });
    for (const id in exCounts) {
      const max = (EX_BY_ID[id] && EX_BY_ID[id].kind === 'hiit') ? 1 : 2;
      if (exCounts[id] > max) issues.push({ type: 'dup', exId: id, n: exCounts[id] });
    }
    slots.forEach((s, i) => slots.forEach((t, j) => {
      if (s && t && j > i && s.exId === t.exId && roundOf(j) - roundOf(i) < 3) issues.push({ type: 'spacing', i, j });
    }));
    let hardPairs = 0;
    for (let r = 0; r < slots.length / 2; r++) {
      const a = slots[r * 2], b = slots[r * 2 + 1];
      if (!a || !b) continue;
      const A = Object.assign({ label: labelOf(a) }, EX_BY_ID[a.exId]), B = Object.assign({ label: labelOf(b) }, EX_BY_ID[b.exId]);
      const why = pairBanned(A, B);
      if (why) issues.push({ type: 'pair', round: r, why });
      if (A.label === 'hard' && B.label === 'hard') hardPairs++;
    }
    const repeats = Object.values(exCounts).reduce((s, n) => s + Math.max(0, n - 1), 0);
    return { catCounts, exCounts, labels, hardPairs, repeats, issues };
  }

  /* ---------- タイムライン・時計 ---------- */
  // mode: 'machine' = 各セットの前に準備30秒（インターバルなし）
  //       'hiit'（既定）= セット間にインターバル30秒
  //       'mix' = 前半6セットはマシン、後半6セットはHIIT
  function isMachineSet(mode, r) { return mode === 'machine' || (mode === 'mix' && r < ROUNDS / 2); }
  function buildPhases(mode) {
    const P = [];
    for (let r = 0; r < ROUNDS; r++) {
      const mc = isMachineSet(mode, r);   // マシン: 各種目の前に準備30秒（移動・重量セット）
      if (mc) P.push({ type: 'prep', round: r, ab: 'A', dur: PREP_SEC });
      else if (r > 0) P.push({ type: 'rest', round: r - 1, dur: REST_SEC });
      P.push({ type: 'work', round: r, ab: 'A', slot: r * 2, dur: WORK_SEC });
      if (mc) P.push({ type: 'prep', round: r, ab: 'B', dur: PREP_SEC });
      P.push({ type: 'work', round: r, ab: 'B', slot: r * 2 + 1, dur: WORK_SEC });
    }
    return P;
  }
  const totalSec = phases => phases.reduce((s, p) => s + p.dur, 0);
  const TOTAL_SEC = totalSec(buildPhases('hiit')); // 2490
  const MODES = {
    machine: { id: 'machine', name: 'マシン', total: totalSec(buildPhases('machine')) },
    hiit: { id: 'hiit', name: 'HIIT', total: totalSec(buildPhases('hiit')) },
    mix: { id: 'mix', name: 'ミックス', total: totalSec(buildPhases('mix')) },
  };


  // 時計は経過時間から計算する。t = {idx, end, mode, remaining, lastTick}
  function clockStart(now, phases) { return { idx: 0, end: now + (phases ? phases[0].dur : WORK_SEC) * 1000, mode: 'running', remaining: null, lastTick: now }; }
  function clockTick(t, now, phases) {
    const ev = [];
    if (t.mode !== 'running' || t.idx >= phases.length) { t.lastTick = now; return ev; }
    const unseen = now - (t.lastTick || now) > 3000; // 画面オフ等でtickが止まっていた
    while (t.idx < phases.length && now >= t.end) {
      ev.push({ type: 'phaseEnd', idx: t.idx, unseen });
      t.idx++;
      if (t.idx < phases.length) t.end += phases[t.idx].dur * 1000;
    }
    if (t.idx >= phases.length) ev.push({ type: 'finished' });
    t.lastTick = now;
    return ev;
  }
  function clockRemaining(t, now) {
    if (t.mode === 'running') return Math.max(0, t.end - now);
    return t.remaining != null ? t.remaining : 0;
  }
  function clockPause(t, now, mode) { if (t.mode === 'running') { t.remaining = Math.max(0, t.end - now); } t.mode = mode || 'paused'; }
  function clockResume(t, now) { if (t.mode !== 'running') { t.end = now + (t.remaining || 0); t.remaining = null; t.mode = 'running'; t.lastTick = now; } }
  function clockSkip(t, now, phases) {
    const ev = [{ type: 'phaseEnd', idx: t.idx, skipped: true }];
    t.idx++;
    if (t.idx < phases.length) {
      const d = phases[t.idx].dur * 1000;
      if (t.mode === 'running') t.end = now + d; else t.remaining = d;
    } else ev.push({ type: 'finished' });
    t.lastTick = now;
    return ev;
  }
  // セット内の2種目の順番を入れ替える（位置 round/ab は固定、中身だけ交換）
  const SWAP_FIELDS = ['kind', 'plannedExId', 'exId', 'machineId', 'cat', 'status', 'locked', 'changeReason', 'weight', 'reps', 'memo', 'secs', 'eval'];
  function canSwapPair(slots, r) {
    const a = slots[r * 2], b = slots[r * 2 + 1];
    return !!(a && b && a.status === 'planned' && b.status === 'planned');
  }
  function swapPair(slots, r) {
    if (!canSwapPair(slots, r)) return false;
    const a = slots[r * 2], b = slots[r * 2 + 1];
    for (const f of SWAP_FIELDS) { const v = a[f]; a[f] = b[f]; b[f] = v; }
    return true;
  }
  // 今のフェーズを最初からやり直す（1種目目を入れ替えたとき用）
  function clockRestartPhase(t, now, phases) {
    const d = phases[t.idx].dur * 1000;
    if (t.mode === 'running') t.end = now + d; else t.remaining = d;
  }
  function clockExtend(t, sec) { if (t.mode === 'running') t.end += sec * 1000; else t.remaining = (t.remaining || 0) + sec * 1000; }

  const API = {
    N_SLOTS, WORK_SEC, REST_SEC, PREP_SEC, ROUNDS, TOTAL_SEC, MODES, EXCLUDED_REASONS, HOLD_REASONS, HIIT_MACHINE,
    ALL_EX, EX_BY_ID, HIIT_CATS: H.HIIT_CATS, labelOfScore, specFor, partsOf, partOf, isMachineSet, totalSec, generatePlan, alternativesAt, toCand,
    mulberry32, keyOf, learn, candidates, pickMachine, generate, alternatives, validate, pairBanned, capacity,
    buildPhases, clockStart, clockTick, clockRemaining, clockPause, clockResume, clockSkip, clockExtend,
    canSwapPair, swapPair, clockRestartPhase,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.GymEngine = API;
})(typeof window !== 'undefined' ? window : globalThis);
