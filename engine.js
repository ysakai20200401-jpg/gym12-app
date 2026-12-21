/* Gym12 — メニュー生成・難易度学習・タイマー（UIから独立した純粋ロジック） */
(function (root) {
  const D = (typeof module !== 'undefined' && module.exports) ? require('./data.js') : root.GymData;
  const CAT_IDS = D.CATS.map(c => c.id);
  const N_SLOTS = 24;
  const WORK_SEC = 90, REST_SEC = 30, ROUNDS = 12;
  const EXCLUDED_REASONS = ['crowd', 'time'];      // 補正も体感集計も対象外
  const HOLD_REASONS = ['pain', 'unclear'];        // 抽選を保留
  const ACH_RANK = { done: 3, little: 2, medium: 1, impossible: 0 };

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
        if (!excluded && e.feel) (feels[k] = feels[k] || []).push(e.feel === 'hard' ? 1 : 0);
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
      diff[k] = { score, label: score >= 0.5 ? 'hard' : 'easy', n: v.length, values: v };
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

  function candidates(state) {
    const L = learn(state.sessions, state.holds);
    const last = state.sessions.filter(s => s.status === 'done').sort((a, b) => b.startedAt - a.startedAt)[0];
    const lastEx = new Set(last ? last.slots.filter(s => s.exId && s.status !== 'skipped').map(s => s.exId) : []);
    const cands = [], held = [], unavailable = [];
    for (const ex of D.EXERCISES) {
      const st = state.exercises[ex.id] || {};
      if (!st.enabled) { unavailable.push({ ex, why: 'unconfirmed' }); continue; }
      const m = pickMachine(ex, state);
      if (!m) { unavailable.push({ ex, why: 'machine' }); continue; }
      const k = keyOf(ex.id, m), a = L.ach[k], d = L.diff[k];
      if (a && a.holdActive) { held.push({ ex, machineId: m, key: k, cause: a.holdCause }); continue; }
      cands.push({
        exId: ex.id, machineId: m, key: k, cat: ex.cat, primary: ex.primary, secondary: ex.secondary,
        area: (state.machines[m] && state.machines[m].area) || '',
        label: d ? d.label : 'unrated', score: d ? d.score : null,
        weightMult: a ? a.mult : 1, maxPerDay: a ? a.maxPerDay : 2, inLast: lastEx.has(ex.id),
      });
    }
    return { cands, held, unavailable, learn: L, lastSeq: last ? last.slots.map(s => s.exId).join(',') : null };
  }

  /* ---------- 生成（制約付きバックトラック） ---------- */
  function pairBanned(a, b) {
    if (a.primary.some(m => b.primary.includes(m))) return 'primary';
    if (a.label === 'hard' && b.label === 'hard') return 'hardhard';
    return null;
  }

  function makeCtx(S, flexible, bounds) {
    const LEG = D.LEG_CATS;
    function catOk(i, cat) {
      if (i > 0 && S[i - 1] && S[i - 1].cat === cat) return false;
      if (i < N_SLOTS - 1 && S[i + 1] && S[i + 1].cat === cat) return false;
      if (!flexible) {
        const b = Math.floor(i / 6) * 6;
        for (let j = b; j < b + 6; j++) if (j !== i && S[j] && S[j].cat === cat) return false;
      } else {
        let n = 0;
        for (let j = 0; j < N_SLOTS; j++) if (j !== i && S[j] && S[j].cat === cat) n++;
        if (n >= bounds[cat].max) return false;
      }
      return true;
    }
    function exOk(i, c) {
      let n = 0;
      for (let j = 0; j < N_SLOTS; j++) {
        if (j === i || !S[j] || S[j].exId !== c.exId) continue;
        n++;
        if (Math.abs(roundOf(j) - roundOf(i)) < 3) return false;
      }
      if (n >= c.maxPerDay) return false;
      const p = S[i ^ 1];
      if (p && pairBanned(c, p)) return false;
      return true;
    }
    function weight(i, c) {
      let n = 0;
      for (let j = 0; j < N_SLOTS; j++) if (j !== i && S[j] && S[j].exId === c.exId) n++;
      let w = (n === 0 ? 2 : 1) * c.weightMult * (c.inLast ? 0.5 : 1);
      const p = S[i ^ 1];
      if (p) {
        const pm = new Set([].concat(p.primary, p.secondary));
        if ([].concat(c.primary, c.secondary).some(m => pm.has(m))) w *= 0.5;   // 補助筋の重複
        if (c.area && p.area && c.area !== p.area) w *= 0.6;                     // 移動の長い組
        if ((p.label === 'hard' && c.label === 'easy') || (p.label === 'easy' && c.label === 'hard')) w *= 3;
        else if (p.label === 'easy' && c.label === 'easy') w *= 0.8;
      }
      for (const q of [p, S[i - 1], S[i + 1]]) {                                // 隣り合う脚同士
        if (q && q !== c && LEG.includes(q.cat) && LEG.includes(c.cat)) { w *= 0.6; break; }
      }
      if (c.label === 'unrated') {                                               // 各ブロックに未評価を1枠
        const b = Math.floor(i / 6) * 6; let has = false;
        for (let j = b; j < b + 6; j++) if (j !== i && S[j] && S[j].label === 'unrated') has = true;
        if (!has) w *= 1.5;
      }
      return Math.max(w, 1e-6);
    }
    return { catOk, exOk, weight };
  }

  function capacity(cands) {
    const cap = {}; CAT_IDS.forEach(c => cap[c] = 0);
    cands.forEach(c => cap[c.cat] += c.maxPerDay);
    return cap;
  }

  function generate(opts) {
    const cands = opts.cands, flexible = !!opts.flexible;
    const locked = opts.locked || [];
    const seed = opts.seed != null ? opts.seed : (Date.now() & 0x7fffffff);
    const nodeLimit = opts.nodeLimit || 30000;
    // ロック済みの枠を差し引いた残り容量で不足を判定する
    const lockedCount = {}, used = {}, cap = {};
    CAT_IDS.forEach(c => { lockedCount[c] = 0; cap[c] = 0; });
    locked.forEach(l => { if (l) { lockedCount[l.cat]++; used[l.exId] = (used[l.exId] || 0) + 1; } });
    cands.forEach(c => { cap[c.cat] += Math.max(0, c.maxPerDay - (used[c.exId] || 0)); });
    const shortage = CAT_IDS.map(c => ({ cat: c, need: 4 - lockedCount[c] - cap[c] })).filter(x => x.need > 0);
    let bounds = null;
    if (!flexible) {
      if (shortage.length) return { ok: false, reason: 'shortage', shortage, cap };
    } else {
      bounds = {};
      CAT_IDS.forEach(c => { const tot = cap[c] + lockedCount[c]; bounds[c] = { min: Math.min(3, tot), max: Math.min(5, tot) }; });
      const maxSum = CAT_IDS.reduce((s, c) => s + bounds[c].max, 0);
      if (maxSum < N_SLOTS) return { ok: false, reason: 'shortage-flex', missing: N_SLOTS - maxSum, shortage, cap, bounds };
    }
    for (let attempt = 0; attempt < 12; attempt++) {
      const res = tryOnce(cands, locked, flexible, bounds, (seed + attempt * 7919) >>> 0, nodeLimit);
      if (!res) continue;
      const seq = res.map(s => s.exId).join(',');
      if (opts.prevSeq && seq === opts.prevSeq && attempt < 11) continue; // 前回と全24枠が同順なら別解
      return { ok: true, slots: res, seed: (seed + attempt * 7919) >>> 0, flexible };
    }
    return { ok: false, reason: 'nosolution', shortage, cap };
  }

  function tryOnce(cands, locked, flexible, bounds, seed, nodeLimit) {
    const rng = mulberry32(seed);
    const S = new Array(N_SLOTS).fill(null);
    locked.forEach((l, i) => { if (l) S[i] = Object.assign({}, l, { locked: true }); });
    const ctx = makeCtx(S, flexible, bounds);
    let nodes = 0;

    function feasible(fromIdx) {
      const placed = {}; CAT_IDS.forEach(c => placed[c] = 0);
      const used = {};
      S.forEach(s => { if (s) { placed[s.cat]++; used[s.exId] = (used[s.exId] || 0) + 1; } });
      let open = 0; for (let j = fromIdx; j < N_SLOTS; j++) if (!S[j]) open++;
      let needMin = 0, canMax = 0;
      for (const cat of CAT_IDS) {
        let rem = 0;
        cands.forEach(c => { if (c.cat === cat) rem += Math.max(0, c.maxPerDay - (used[c.exId] || 0)); });
        const min = flexible ? bounds[cat].min : 4, max = flexible ? bounds[cat].max : 4;
        const needC = Math.max(0, min - placed[cat]);
        if (needC > rem) return false;
        needMin += needC;
        canMax += Math.min(rem, Math.max(0, max - placed[cat]));
      }
      return needMin <= open && canMax >= open;
    }

    function dfs(i) {
      if (i === N_SLOTS) return true;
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
    return S.map(s => ({ exId: s.exId, machineId: s.machineId, cat: s.cat }));
  }

  // 生成済みメニューの枠iに入れられる代替（同分類）。
  function alternatives(slots, i, cands, opts) {
    opts = opts || {};
    const byId = Object.fromEntries(cands.map(c => [c.exId, c]));
    const S = slots.map((s, j) => (j === i || !s) ? null : (byId[s.exId] ? Object.assign({}, byId[s.exId], { machineId: s.machineId }) : decorate(s)));
    const ctx = makeCtx(S, !!opts.flexible, opts.bounds || allBounds());
    const cur = slots[i];
    return cands
      .filter(c => (!opts.sameCat || c.cat === cur.cat) && c.exId !== cur.exId && ctx.catOk(i, c.cat) && ctx.exOk(i, c))
      .map(c => ({ c, w: ctx.weight(i, c) }))
      .sort((a, b) => b.w - a.w).map(x => x.c);
  }
  function allBounds() { const b = {}; CAT_IDS.forEach(c => b[c] = { min: 0, max: 5 }); return b; }
  function decorate(s) {
    const ex = D.EXERCISES.find(e => e.id === s.exId);
    return { exId: s.exId, machineId: s.machineId, cat: s.cat, primary: ex ? ex.primary : [], secondary: ex ? ex.secondary : [], label: s.label || 'unrated', maxPerDay: 2, weightMult: 1 };
  }

  // 検証（テスト・確認画面用）
  function validate(slots, labelOf) {
    labelOf = labelOf || (() => 'unrated');
    const exById = Object.fromEntries(D.EXERCISES.map(e => [e.id, e]));
    const catCounts = {}; CAT_IDS.forEach(c => catCounts[c] = 0);
    const exCounts = {}, issues = [];
    const labels = { hard: 0, easy: 0, unrated: 0 };
    slots.forEach((s, i) => {
      if (!s) { issues.push({ type: 'empty', i }); return; }
      catCounts[s.cat]++; exCounts[s.exId] = (exCounts[s.exId] || 0) + 1;
      labels[labelOf(s)]++;
      if (i > 0 && slots[i - 1] && slots[i - 1].cat === s.cat) issues.push({ type: 'adjacentCat', i });
    });
    for (const id in exCounts) if (exCounts[id] > 2) issues.push({ type: 'dup', exId: id, n: exCounts[id] });
    slots.forEach((s, i) => slots.forEach((t, j) => {
      if (s && t && j > i && s.exId === t.exId && roundOf(j) - roundOf(i) < 3) issues.push({ type: 'spacing', i, j });
    }));
    let hardPairs = 0;
    for (let r = 0; r < ROUNDS; r++) {
      const a = slots[r * 2], b = slots[r * 2 + 1];
      if (!a || !b) continue;
      const A = Object.assign({ label: labelOf(a) }, exById[a.exId]), B = Object.assign({ label: labelOf(b) }, exById[b.exId]);
      const why = pairBanned(A, B);
      if (why) issues.push({ type: 'pair', round: r, why });
      if (A.label === 'hard' && B.label === 'hard') hardPairs++;
    }
    return { catCounts, exCounts, labels, hardPairs, issues };
  }

  /* ---------- タイムライン・時計 ---------- */
  function buildPhases() {
    const P = [];
    for (let r = 0; r < ROUNDS; r++) {
      P.push({ type: 'work', round: r, ab: 'A', slot: r * 2, dur: WORK_SEC });
      P.push({ type: 'work', round: r, ab: 'B', slot: r * 2 + 1, dur: WORK_SEC });
      if (r < ROUNDS - 1) P.push({ type: 'rest', round: r, dur: REST_SEC });
    }
    return P;
  }
  const TOTAL_SEC = ROUNDS * 2 * WORK_SEC + (ROUNDS - 1) * REST_SEC; // 2490

  // 時計は経過時間から計算する。t = {idx, end, mode, remaining, lastTick}
  function clockStart(now) { return { idx: 0, end: now + WORK_SEC * 1000, mode: 'running', remaining: null, lastTick: now }; }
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
  const SWAP_FIELDS = ['plannedExId', 'exId', 'machineId', 'cat', 'status', 'locked', 'changeReason', 'weight', 'reps', 'memo', 'secs', 'eval'];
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
    N_SLOTS, WORK_SEC, REST_SEC, ROUNDS, TOTAL_SEC, EXCLUDED_REASONS, HOLD_REASONS,
    mulberry32, keyOf, learn, candidates, pickMachine, generate, alternatives, validate, pairBanned, capacity,
    buildPhases, clockStart, clockTick, clockRemaining, clockPause, clockResume, clockSkip, clockExtend,
    canSwapPair, swapPair, clockRestartPhase,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.GymEngine = API;
})(typeof window !== 'undefined' ? window : globalThis);
