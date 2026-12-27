/* Gym12 — UI */
(function () {
  const D = window.GymData, E = window.GymEngine, F = window.GymFigure, HD = window.GymHIIT;
  const LS_KEY = 'gym12.v1';
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const exById = E.EX_BY_ID; // マシン種目＋HIIT種目
  const mById = Object.fromEntries(D.MACHINES.map(m => [m.id, m]));
  mById[E.HIIT_MACHINE] = { id: E.HIIT_MACHINE, name: '自重（HIIT）', photos: [] };
  const catById = Object.fromEntries(D.CATS.concat(HD.HIIT_CATS).map(c => [c.id, c]));
  const img = id => `img/${id}.jpg`;
  const pad2 = n => String(n).padStart(2, '0');
  const mmss = sec => `${Math.floor(sec / 60)}:${pad2(Math.floor(sec % 60))}`;
  // セッションのモードごとのタイムライン（モードのない旧データはセット間インターバル）
  const phasesCache = {};
  function PH(se) { const k = (se && se.mode) || 'legacy'; return phasesCache[k] || (phasesCache[k] = E.buildPhases(k === 'legacy' ? 'hiit' : k)); }
  const cur_ = () => active() || sess();
  const totalOf = se => E.totalSec(PH(se));
  const contentMode = se => (se && se.mode) || 'machine';
  const MODE_JA = {
    machine: { name: 'マシン', desc: 'マシン12セット ｜ 各種目の前に準備30秒' },
    hiit: { name: 'HIIT', desc: '自重12セット ｜ セット間インターバル30秒' },
    mix: { name: 'ミックス', desc: '前半6セット マシン → 後半6セット HIIT' },
  };
  const isHiitEx = id => !!(exById[id] && exById[id].kind === 'hiit');
  const halfSwitch = id => isHiitEx(id) ? exById[id].side === 'half' : !!(S.exercises[id] && S.exercises[id].unilateral);
  const mach = id => S.machines[id] || {};
  const LABEL_JA = { hard: 'きつい', normal: '普通', easy: '楽', unrated: '未評価' };
  const STATUS_JA = { unconfirmed: '未確認', available: '利用可', todayoff: '今日は使えない', excluded: '常時除外' };
  const feelJa = id => (D.FEEL.find(x => x.id === id) || {}).label;
  const achJa = id => (D.ACH.find(x => x.id === id) || {}).label;
  const reasonJa = id => (D.REASONS.find(x => x.id === id) || {}).label;
  const fmtDate = ts => { const d = new Date(ts); return `${d.getMonth() + 1}/${d.getDate()}（${'日月火水木金土'[d.getDay()]}）${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };

  /* ---------- 保存 ---------- */
  function defaultState() {
    const machines = {}, exercises = {};
    D.MACHINES.forEach(m => machines[m.id] = { status: m.defaultStatus, seat: '', area: '' });
    D.EXERCISES.forEach(e => exercises[e.id] = { enabled: e.enabled, preferredMachine: null, unilateral: !!e.unilateral });
    HD.HIIT.forEach(e => exercises[e.id] = { enabled: e.enabled });
    return { version: 1, machines, exercises, holds: {}, sessions: [], activeId: null, settings: { sound: true, vibrate: true, lastMode: 'machine' } };
  }
  function load() {
    const def = defaultState();
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return def;
      const s = JSON.parse(raw);
      s.machines = Object.assign({}, def.machines, s.machines || {});
      s.exercises = Object.assign({}, def.exercises, s.exercises || {});
      s.settings = Object.assign({}, def.settings, s.settings || {});
      s.holds = s.holds || {}; s.sessions = s.sessions || [];
      return s;
    } catch (e) { return def; }
  }
  let S = load();
  const ui = { view: 'home', sid: null, sheet: null, lightbox: null, saveError: false, split: {}, open: {}, histTab: 'date', showOff: false, menuMsg: null };

  function save() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(S));
      if (ui.saveError) { ui.saveError = false; renderBanner(); }
      return true;
    } catch (e) {
      ui.saveError = true; renderBanner();
      return false;
    }
  }
  function renderBanner() {
    const b = $('#savebanner');
    b.hidden = !ui.saveError;
    b.innerHTML = ui.saveError ? '未保存です（保存に失敗しました） <button data-act="retrySave">再試行</button>' : '';
  }

  const sess = id => S.sessions.find(s => s.id === (id || ui.sid));
  const active = () => S.activeId && S.sessions.find(s => s.id === S.activeId);

  function lastRecord(exId, machineId, beforeTs) {
    const list = S.sessions.filter(s => s.status === 'done' && (!beforeTs || s.startedAt < beforeTs)).sort((a, b) => b.startedAt - a.startedAt);
    for (const s of list) for (const sl of s.slots) {
      if (sl.exId === exId && sl.machineId === machineId && (sl.weight || sl.reps || sl.memo)) return sl;
    }
    return null;
  }

  /* ---------- メニュー生成 ---------- */
  function emptySlots() {
    return Array.from({ length: 24 }, (_, i) => ({ round: i >> 1, ab: i % 2 ? 'B' : 'A', kind: null, plannedExId: null, exId: null, machineId: null, cat: null, status: 'planned', locked: false, changeReason: null, weight: '', reps: '', memo: '', secs: 0, eval: null }));
  }
  function buildMenu(se, keepLocked) {
    const lockedSlots = keepLocked ? se.slots.map(s => (s.locked && s.exId) ? s : null) : null;
    const res = E.generatePlan({ mode: contentMode(se), state: S, lockedSlots, flexible: se.flexible });
    se.genError = null;
    if (!res.ok) { se.genError = res; return false; }
    se.seed = res.seed; se.parts = res.parts;
    res.slots.forEach((r, i) => {
      const s = se.slots[i];
      Object.assign(s, { kind: r.kind, exId: r.exId, plannedExId: r.exId, machineId: r.machineId, cat: r.cat, locked: !!(keepLocked && s.locked) });
    });
    se.conditions = { todayOff: Object.keys(S.machines).filter(k => S.machines[k].status === 'todayoff'), flexible: !!se.flexible };
    return true;
  }
  function labelOf(exId, machineId, L) {
    L = L || E.learn(S.sessions, S.holds);
    const d = L.diff[E.keyOf(exId, machineId)];
    return d ? d.label : 'unrated';
  }

  /* ---------- 音・振動・画面点灯 ---------- */
  let actx = null, wakeLock = null;
  function audioUnlock() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { } }
  function beep(freq, ms, times) {
    if (!S.settings.sound || !actx) return;
    for (let i = 0; i < (times || 1); i++) {
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * (ms / 1000 + 0.08);
      o.frequency.value = freq; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + ms / 1000 + 0.02);
    }
  }
  function buzz(p) { if (S.settings.vibrate && navigator.vibrate) navigator.vibrate(p); }
  async function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
      if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) { }
  }

  /* ---------- 共通部品 ---------- */
  const catChip = (cat, small) => `<span class="chip ${small ? 'sm' : ''}" style="--c:${catById[cat].color}">${esc(catById[cat].name)}</span>`;
  const lblTag = l => `<span class="lbl lbl-${l}">${LABEL_JA[l]}</span>`;
  const back = (to, title) => `<header class="bar"><button class="iconbtn" data-act="go" data-to="${to}" aria-label="戻る">‹</button><h1>${esc(title)}</h1><span></span></header>`;

  // 種目のサムネイル：マシンは器具写真、HIITは分類色のタイル
  function thumb(s, big) {
    const m = mById[s.machineId];
    if (m && m.photos.length) return `<img src="${img(m.photos[0])}" data-act="lightbox" data-p="${m.photos[0]}" alt="器具写真">`;
    const c = catById[s.cat] || { color: '#888', name: '' };
    return `<div class="hthumb ${big ? 'big' : ''}" style="--c:${c.color}"><b>HIIT</b><span>${esc(c.name)}</span></div>`;
  }
  const dots = n => '●'.repeat(n) + '<i>' + '●'.repeat(5 - n) + '</i>';
  const SIDE_JA = { none: '', alt: '左右交互', half: '半分で左右交代' };
  function hiitMeta(e) {
    const tags = [e.jump ? 'ジャンプあり' : 'ジャンプなし', e.posture, e.space, SIDE_JA[e.side]].filter(Boolean);
    return `<div class="hmeta"><span>心肺 <b>${dots(e.cardio)}</b></span><span>筋負荷 <b>${dots(e.load)}</b></span><span>難度 <b>${dots(e.diff)}</b></span></div>
      <div class="htags">${tags.map(t => `<span>${esc(t)}</span>`).join('')}<span>主: ${esc(e.primary.join('・'))}</span></div>`;
  }
  function hiitVideos(e) {
    if (!e.videos.length) return '<p class="fine">参考動画の位置情報はありません。</p>';
    const n = e.videos.length > 1;
    return `<div class="hvid">${e.videos.map((u, i) => `<button class="btn sm" data-act="vidPlay" data-u="${esc(u)}">▶ 参考動画${n ? ' ' + (i + 1) : ''}をここで再生</button><a class="btn ghost sm" href="${esc(u)}" target="_blank" rel="noopener">YouTubeで開く</a>`).join('')}</div>
      <div class="hvbox"></div>
      <p class="fine">動画は該当位置（概算）から再生します。上のアニメーションは動作説明をもとにしたオリジナルの簡易図です。${e.check === '推定' ? '動作は推定で、動画では未確認です。' : ''}</p>`;
  }
  // 運動中の動き方表示：マシンは動作図、HIITは説明と負荷の目安
  function howBlock(e) {
    if (e.kind === 'hiit') return `<div class="wk-fig fig" data-fig="${e.id}" id="wkfig"></div><div class="hiit-how"><p>${esc(e.desc)}</p>${hiitMeta(e)}${hiitVideos(e)}</div>`;
    return `<div class="wk-fig fig" data-fig="${e.pose}" id="wkfig"></div>`;
  }

  function guideHtml(ex) {
    const g = ex.guide;
    const rows = [['器具の見分け方', g.identify], ['座席・パッドの調整', g.adjust], ['開始姿勢', g.start], ['動かす方向', g.move], ['戻し方', g.back], ['避けたい動き', g.avoid]];
    return `<dl class="guide">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  }
  function figureBlock(ex, id) {
    return `<div class="figwrap">
      <div class="fig" data-fig="${ex.pose}" id="${id}"></div>
      <div class="figctl">
        <button data-act="figToggle" data-fid="${id}">一時停止</button>
        <button data-act="figStep" data-fid="${id}">コマ送り</button>
        <button data-act="figStills" data-fid="${id}" data-pose="${ex.pose}">静止画</button>
      </div>
      <p class="fine">オリジナルの簡易図です。再生速度は運動のペース指定ではありません。</p>
    </div>`;
  }

  /* ---------- 画面: ホーム ---------- */
  function vHome() {
    const a = active();
    const done = S.sessions.filter(s => s.status === 'done').sort((x, y) => y.startedAt - x.startedAt);
    const last = done[0];
    const L = E.learn(S.sessions, S.holds);
    const C = E.candidates(S);
    let resume = '';
    if (a && a.status === 'prep') resume = `<button class="card cta-sub" data-act="openMenu">作成済みのメニューを開く <span>›</span></button>`;
    if (a && a.status === 'active') resume = `<button class="card cta-sub warn" data-act="resumePrompt">中断中のセッションがあります（SET ${pad2(curRound(a) + 1)}） <span>›</span></button>`;
    if (a && a.status === 'evaluating') resume = `<button class="card cta-sub warn" data-act="go" data-to="evaluate" data-sid="${a.id}">終了後の評価が未入力です <span>›</span></button>`;
    const cnt = l => Object.values(L.diff).filter(d => d.label === l).length;
    const hard = cnt('hard'), normal = cnt('normal'), easy = cnt('easy');
    const CH = E.candidates(S, 'hiit');
    return `
    <div class="home">
      <div class="hero">
        <div class="eyebrow">GYM / 12 SETS</div>
        <h1>今日の12セット</h1>
        <p>12セット（1セット＝2種目 × 各1分30秒）<br>モードを選んでメニューを作ります</p>
      </div>
      ${resume}
      ${(!a || a.status === 'done') ? `<div class="modes">${['machine', 'hiit', 'mix'].map(m => `<button class="mode-btn ${S.settings.lastMode === m ? 'last' : ''}" data-act="newMenu" data-mode="${m}">
          <b>${MODE_JA[m].name}</b><span>${MODE_JA[m].desc}</span><small>合計 ${mmss(E.MODES[m].total)}</small></button>`).join('')}</div>` : ''}
      <div class="grid2">
        <div class="card stat"><div class="k">前回</div><div class="v">${last ? fmtDate(last.startedAt) : '—'}</div><div class="s">${last ? `実施 ${last.slots.filter(s => s.status === 'done').length}/24 種目` : 'まだ記録がありません'}</div></div>
        <div class="card stat"><div class="k">学習状況</div><div class="v">${lblTag('hard')} ${hard} ${lblTag('normal')} ${normal} ${lblTag('easy')} ${easy}</div><div class="s">抽選候補 マシン${C.cands.length}・HIIT${CH.cands.length}${C.held.length + CH.held.length ? `・保留 ${C.held.length + CH.held.length}` : ''}</div></div>
      </div>
      <nav class="menu">
        <button data-act="go" data-to="equipment"><b>器具管理</b><span>写真・利用可否・座席メモ</span></button>
        <button data-act="go" data-to="hiit"><b>HIIT種目</b><span>${HD.HIIT.length}種目・抽選の対象を選ぶ</span></button>
        <button data-act="go" data-to="history"><b>履歴</b><span>日付別・種目別・修正</span></button>
        <button data-act="go" data-to="settings"><b>設定</b><span>音・振動・書き出し/復元</span></button>
      </nav>
      <button class="link pain" data-act="pain">痛みが出たら</button>
    </div>`;
  }

  /* ---------- 画面: メニュー（準備） ---------- */
  function vMenu() {
    const se = sess();
    if (!se) return back('home', 'メニュー') + '<p class="pad">メニューがありません。</p>';
    const L = E.learn(S.sessions, S.holds);
    const mode = contentMode(se), hasMachine = mode !== 'hiit';
    const offable = D.MACHINES.filter(m => ['available', 'todayoff'].includes(S.machines[m.id].status));
    const offCount = offable.filter(m => S.machines[m.id].status === 'todayoff').length;
    let err = '';
    if (se.genError) {
      const g = se.genError;
      const alts = (g.shortage || []).map(x => {
        const opts = E.ALL_EX.filter(e => e.cat === x.cat && !((S.exercises[e.id] || {}).enabled && (e.kind === 'hiit' || E.pickMachine(e, S))));
        return `<li><b>${esc(catById[x.cat].name)}が${x.need}枠不足</b>${opts.length ? `<br><span class="fine">登録済みの代替: ${opts.map(e => esc(e.name)).join('、')}（器具管理で有効化できます）</span>` : ''}</li>`;
      }).join('');
      err = `<div class="card alert">
        <h3>${g.reason === 'nosolution' ? '条件を満たす組み合わせが見つかりません' : '候補が足りません'}</h3>
        ${alts ? `<ul>${alts}</ul>` : ''}
        ${g.reason === 'shortage-flex' ? `<p>分類の回数に幅を持たせても ${g.missing} 枠不足します。${g.kind === 'hiit' ? 'HIIT種目' : '器具管理'}で種目を有効化してください。</p>` : ''}
        ${!se.flexible && g.reason === 'shortage' ? `<button class="btn" data-act="flex">許可して分類の回数に幅を持たせて再計算</button>` : ''}
        <button class="btn ghost" data-act="go" data-to="${g.kind === 'hiit' ? 'hiit' : 'equipment'}">${g.kind === 'hiit' ? 'HIIT種目を開く' : '器具管理を開く'}</button>
      </div>`;
    }
    const ok = se.slots.every(s => s.exId) && !se.genError;
    let summary = '', rounds = '';
    if (ok) {
      const v = E.validate(se.slots, s => labelOf(s.exId, s.machineId, L));
      const dups = Object.entries(v.exCounts).filter(([, n]) => n > 1).map(([id]) => exById[id].name);
      const dist = cats => `<div class="dist">${cats.map(c => `<div style="--c:${c.color}"><b>${v.catCounts[c.id] || 0}</b><span>${esc(c.name)}</span></div>`).join('')}</div>`;
      summary = `<div class="card summary">
        <p class="modehead">${MODE_JA[mode].name}モード ｜ 合計 ${mmss(totalOf(se))}</p>
        ${hasMachine ? dist(D.CATS) : ''}${mode !== 'machine' ? dist(HD.HIIT_CATS) : ''}
        <p>全24枠　${lblTag('hard')} ${v.labels.hard}　${lblTag('normal')} ${v.labels.normal}　${lblTag('easy')} ${v.labels.easy}　${lblTag('unrated')} ${v.labels.unrated}　きつい同士のペア <b>${v.hardPairs}</b>組</p>
        ${dups.length ? `<p class="fine">種目数が足りないため2回登場（3セット以上あけています）: ${dups.map(esc).join('、')}</p>` : '<p class="fine">同じ種目の被りはありません。</p>'}
        ${se.flexible && hasMachine ? '<p class="fine">マシンは分類の回数に幅を持たせて作成しています。</p>' : ''}
        ${v.issues.length ? `<p class="warn">制約違反 ${v.issues.length}件（固定枠の組み合わせを見直してください）</p>` : ''}
      </div>`;
      const P = PH(se), setStart = {};
      let acc = 0; P.forEach(ph => { if (ph.type === 'work' && ph.ab === 'A') setStart[ph.round] = acc; acc += ph.dur; });
      for (let r = 0; r < 12; r++) {
        if (mode === 'mix' && (r === 0 || r === 6)) rounds += `<div class="parthead">${r === 0 ? 'マシン（SET 1〜6・各種目の前に準備30秒）' : 'HIIT（SET 7〜12・セット間インターバル30秒）'}</div>`;
        const cell = i => {
          const s = se.slots[i], ex = exById[s.exId], l = labelOf(s.exId, s.machineId, L);
          return `<button class="cell" data-act="slot" data-i="${i}" style="--c:${catById[s.cat].color}">
            <span class="ab">${s.ab === 'A' ? 1 : 2}</span>
            <span class="nm">${esc(ex.name)}${s.locked ? ' <i class="lock">固定</i>' : ''}</span>
            <span class="meta">${esc(catById[s.cat].name)} · ${lblTag(l)}</span>
          </button>`;
        };
        rounds += `<div class="round"><div class="rno"><small>SET</small><b>${pad2(r + 1)}</b><span>${mmss(setStart[r])}</span></div>${cell(r * 2)}${cell(r * 2 + 1)}</div>`;
      }
    }
    return `${back('home', `今日のメニュー（${MODE_JA[mode].name}）`)}
    <div class="pad">
      ${hasMachine ? `<div class="card">
        <button class="rowbtn" data-act="toggleOff"><span>今日は使えない器具 <b>${offCount}</b></span><span>${ui.showOff ? '閉じる' : '選ぶ'}</span></button>
        ${ui.showOff ? `<div class="offlist">${offable.map(m => `<button class="offchip ${S.machines[m.id].status === 'todayoff' ? 'on' : ''}" data-act="todayOff" data-m="${m.id}"><img src="${img(m.photos[0])}" alt="">${esc(m.name)}</button>`).join('')}</div><p class="fine">セッション終了で自動的に解除されます。兼用機を外すとその機械の全種目が外れます。</p>` : ''}
      </div>` : ''}
      ${ui.menuMsg ? `<p class="toast-inline">${esc(ui.menuMsg)}</p>` : ''}
      ${err}${summary}
      <div class="rounds">${rounds}</div>
      ${ok ? `<div class="card warm"><b>準備（24枠の外・任意）</b>${D.PREP.map(p => `<div class="warmrow"><img src="${img(p.id)}" data-act="lightbox" data-p="${p.id}" alt=""><span>${esc(p.name)}<br><small>${esc(p.note)}</small></span></div>`).join('')}</div>` : ''}
    </div>
    <footer class="foot">
      <button class="btn ghost" data-act="reroll">再抽選${se.slots.some(s => s.locked) ? '（固定は残す）' : ''}</button>
      <button class="btn primary" data-act="start" ${ok ? '' : 'disabled'}>開始</button>
    </footer>`;
  }

  /* ---------- 画面: 運動中 ---------- */
  let tickTimer = null, lastIdx = -1, cueFlags = {};
  function curRound(se) { const P = PH(se), p = P[Math.min(se.timer ? se.timer.idx : 0, P.length - 1)]; return p.type === 'rest' ? p.round + 1 : p.round; }
  function elapsedPlanned(se, now) {
    const t = se.timer, P = PH(se); let sec = 0;
    for (let i = 0; i < Math.min(t.idx, P.length); i++) sec += P[i].dur;
    if (t.idx < P.length) sec += Math.max(0, P[t.idx].dur - E.clockRemaining(t, now) / 1000);
    return Math.min(sec, totalOf(se));
  }
  function nextWorkSlot(idx, se) { const P = PH(se || cur_()); for (let i = idx + 1; i < P.length; i++) if (P[i].type === 'work') return P[i].slot; return null; }

  function vWorkout() {
    const se = sess(), t = se.timer, PHASES = PH(se), ph = PHASES[t.idx];
    if (!ph) return '';
    const now = Date.now();
    const isRest = ph.type !== 'work';           // 準備（マシン）またはインターバル（HIIT）
    const gapName = ph.type === 'prep' ? '準備' : 'インターバル';
    const curIdx = isRest ? null : ph.slot;
    const nextIdx = nextWorkSlot(t.idx, se);
    const cur = curIdx != null ? se.slots[curIdx] : null, nx = nextIdx != null ? se.slots[nextIdx] : null;
    const ex = cur && exById[cur.exId], nex = nx && exById[nx.exId];
    const machineInfo = (s) => {
      const rec = lastRecord(s.exId, s.machineId), seat = mach(s.machineId).seat;
      const bits = [];
      if (rec) bits.push(`前回 ${esc(rec.weight || '—')}${rec.reps ? ' × ' + esc(rec.reps) : ''}`);
      if (seat) bits.push(`座席 ${esc(seat)}`);
      if (s.weight || s.reps) bits.push(`今回 ${esc(s.weight || '—')}${s.reps ? ' × ' + esc(s.reps) : ''}`);
      return bits.join('　') || '前回の記録なし';
    };
    const paused = t.mode !== 'running';
    const rem = E.clockRemaining(t, now) / 1000;
    const head = `<header class="wk-top">
        <div class="wk-round">SET <b>${pad2(ph.round + 1)}</b> / 12</div>
        <div class="wk-ab ${isRest ? 'rest' : ''}">${isRest ? gapName : (ph.ab === 'A' ? '1種目目' : '2種目目')}</div>
        <div class="wk-icons">
          <button class="iconbtn sm ${S.settings.sound ? '' : 'off'}" data-act="toggleSet" data-k="sound" aria-label="音">${S.settings.sound ? '音' : '消音'}</button>
          <button class="iconbtn sm ${S.settings.vibrate ? '' : 'off'}" data-act="toggleSet" data-k="vibrate" aria-label="振動">振動</button>
          <button class="iconbtn sm pain" data-act="pain" aria-label="痛みが出たら">痛み</button>
        </div>
      </header>`;
    const timer = `<div class="wk-timer">
        <div id="wk-time" class="wk-time">${mmss(Math.ceil(rem))}</div>
        <div class="wk-bar"><i id="wk-bar" style="width:${100 - rem / ph.dur * 100}%"></i></div>
        <div id="wk-cue" class="wk-cue"></div>
      </div>`;
    // セット内の2種目を並べて表示するカード
    const pairCard = (i, role) => {
      const s = se.slots[i], e = exById[s.exId], m = mById[s.machineId];
      const uni = halfSwitch(s.exId);
      const st = { now: '実施中', next: 'このあと', first: '1種目目', second: '2種目目', done: s.status === 'done' ? '完了' : s.status === 'skipped' ? 'スキップ' : '済' }[role];
      return `<div class="pair-card ${role}" style="--c:${catById[s.cat].color}">
        <div class="pc-top"><span class="pc-st">${st}</span>${s.changeReason ? '<span class="chip sm alt">変更</span>' : ''}</div>
        ${thumb(s)}
        <div>${catChip(s.cat, true)}${uni ? ' <span class="chip sm alt">左右45秒</span>' : ''}</div>
        <b class="pc-nm">${esc(e.name)}</b>
        <small>${e.kind === 'hiit' ? `心肺${e.cardio}・筋負荷${e.load}・難度${e.diff}` : esc(m.name)}</small>
        <div class="pc-rec" data-act="record" data-i="${i}">${machineInfo(s)}</div>
      </div>`;
    };
    let body;
    if (!isRest) {
      const r = ph.round, other = curIdx ^ 1, first = ph.ab === 'A';
      const canSwap = first && E.canSwapPair(se.slots, r);
      body = `
      ${timer}
      <section class="pair">
        ${pairCard(curIdx, 'now')}
        ${pairCard(other, first ? 'next' : 'done')}
      </section>
      ${canSwap ? `<button class="btn ghost wide sm" data-act="orderSwap">「${esc(exById[se.slots[other].exId].name)}」から始める（1:30から）</button>` : ''}
      ${howBlock(ex)}
      ${first && PHASES[t.idx + 1] && PHASES[t.idx + 1].type === 'prep' ? `<section class="wk-next">
        ${thumb(se.slots[other])}
        <div><div class="k">このあと 準備30秒 → 2種目目</div><div class="v"><b>${esc(exById[se.slots[other].exId].name)}</b></div></div>
      </section>` : ''}
      ${!first ? (nx ? `<section class="wk-next">
        ${thumb(nx)}
        <div><div class="k">このあと ${PHASES[t.idx + 1] && PHASES[t.idx + 1].type === 'prep' ? '準備30秒' : 'インターバル30秒'} → SET ${pad2(nx.round + 1)}</div><div class="v"><b>${esc(nex.name)}</b> ／ ${esc(exById[se.slots[nextIdx ^ 1].exId].name)}</div></div>
      </section>` : '<section class="wk-next"><div class="k">次</div><div class="v">最後の種目です。終わったら評価へ。</div></section>') : ''}`;
    } else if (ph.type === 'prep' && ph.ab === 'B') {
      const r = ph.round, b = r * 2 + 1;
      body = `${timer}
      <section class="wk-restnext">
        <div class="k">準備 — 次は SET ${pad2(r + 1)} の2種目目（移動・重量をセット）</div>
        <div class="pair">${pairCard(b, 'next')}${pairCard(b - 1, 'done')}</div>
        ${howBlock(exById[se.slots[b].exId])}
      </section>
      <button class="btn ghost wide" data-act="extend">準備 ＋30秒</button>`;
    } else {
      const r = nx.round, a = r * 2;
      body = `${timer}
      <section class="wk-restnext">
        <div class="k">${gapName} — 次は SET ${pad2(r + 1)}（${ph.type === 'prep' ? 'マシンの調整を。' : ''}どちらから始めてもOK）</div>
        <div class="pair">${pairCard(a, 'first')}${pairCard(a + 1, 'second')}</div>
        ${E.canSwapPair(se.slots, r) ? '<button class="btn ghost wide sm" data-act="orderSwap">順番を入れ替える</button>' : ''}
        ${howBlock(exById[se.slots[a].exId])}
      </section>
      <button class="btn ghost wide" data-act="extend">${gapName} ＋30秒</button>`;
    }
    const overlay = paused ? `<div class="wk-paused">
        <p>${t.mode === 'waiting' ? '準備待ち — 準備ができたら再開' : '一時停止中'}</p>
        <button class="btn primary big" data-act="resume">再開</button></div>` : '';
    return `<div class="wk ${isRest ? 'is-rest' : ''}">
      ${head}${body}${overlay}
      <div class="wk-total" id="wk-total">経過 ${mmss(elapsedPlanned(se, now))} / ${mmss(totalOf(se))}${se.extendSec ? `（延長 +${se.extendSec}秒）` : ''}</div>
      <nav class="wk-ctrl">
        <button data-act="${paused ? 'resume' : 'pause'}">${paused ? '再開' : '一時停止'}</button>
        <button data-act="wait">準備待ち</button>
        <button data-act="swap">交換</button>
        <button data-act="skip">スキップ</button>
        <button data-act="endAsk">終了</button>
      </nav>
    </div>`;
  }

  function startWorkout(se) {
    audioUnlock();
    se.status = 'active'; se.startedAt = Date.now();
    se.slots.forEach(s => { s.plannedExId = s.exId; s.locked = true; });
    se.timer = E.clockStart(Date.now(), PH(se)); se.extendSec = 0;
    S.activeId = se.id; ui.sid = se.id;
    save(); go('workout');
  }
  function snapshot(se) { se.savedAt = Date.now(); save(); }

  function handleEvents(se, ev) {
    let changed = false;
    for (const e of ev) {
      if (e.type === 'phaseEnd') {
        const ph = PH(se)[e.idx];
        if (ph.type === 'work') {
          const sl = se.slots[ph.slot];
          if (sl.status === 'planned') {
            sl.status = e.skipped ? 'skipped' : (e.unseen ? 'unconfirmed' : 'done');
            sl.secs = e.skipped ? (e.elapsed || 0) : ph.dur;
          }
        }
        if (!e.unseen && !e.skipped) { beep(880, 450); buzz([200, 80, 200]); }
        changed = true;
      }
      if (e.type === 'finished') { finishWorkout(se, false); return; }
    }
    if (changed) { cueFlags = {}; snapshot(se); }
  }

  function tick() {
    const se = active();
    if (!se || se.status !== 'active' || ui.view !== 'workout') return;
    const now = Date.now(), t = se.timer, PHASES = PH(se);
    const ev = E.clockTick(t, now, PHASES);
    if (ev.length) handleEvents(se, ev);
    if (se.status !== 'active') return;
    // 事前にスキップ指定された枠は自動で飛ばす
    const ph = PHASES[t.idx];
    if (ph && ph.type === 'work' && se.slots[ph.slot].status === 'skipped') { handleEvents(se, E.clockSkip(t, now, PHASES)); }
    if (t.idx !== lastIdx) { lastIdx = t.idx; render(); return; }
    const rem = E.clockRemaining(t, now) / 1000;
    const p = PHASES[t.idx];
    const tEl = $('#wk-time'); if (tEl) tEl.textContent = mmss(Math.ceil(rem));
    const bar = $('#wk-bar'); if (bar) bar.style.width = (100 - rem / p.dur * 100) + '%';
    const tot = $('#wk-total'); if (tot) tot.textContent = `経過 ${mmss(elapsedPlanned(se, now))} / ${mmss(totalOf(se))}${se.extendSec ? `（延長 +${se.extendSec}秒）` : ''}`;
    const cue = $('#wk-cue');
    if (t.mode === 'running') {
      if (rem <= 5 && rem > 0 && !cueFlags.c5) { cueFlags.c5 = true; beep(660, 160, 2); buzz(120); }
      if (p.type === 'work' && halfSwitch(se.slots[p.slot].exId) && rem <= 45 && rem > 44 && !cueFlags.side) { cueFlags.side = true; beep(520, 200, 3); buzz([100, 60, 100, 60, 100]); }
      if (cue) {
        const side = cueFlags.side && rem > 40 && p.type === 'work';
        cue.textContent = rem <= 5 ? (p.type !== 'work' ? 'まもなく開始' : 'まもなく切替') : side ? '反対側へ' : '';
        cue.className = 'wk-cue' + (rem <= 5 || side ? ' on' : '');
      }
    }
    if (Math.floor(now / 5000) !== Math.floor((now - 260) / 5000)) snapshot(se);
  }
  function ensureTicker() { if (!tickTimer) tickTimer = setInterval(tick, 250); }

  function finishWorkout(se, aborted) {
    const now = Date.now();
    if (se.timer && se.timer.idx < PH(se).length) {
      const ph = PH(se)[se.timer.idx];
      if (ph.type === 'work' && se.slots[ph.slot].status === 'planned') {
        const done = ph.dur - E.clockRemaining(se.timer, now) / 1000;
        if (done >= 20) { se.slots[ph.slot].status = 'done'; se.slots[ph.slot].secs = Math.round(done); }
      }
    }
    se.slots.forEach(s => { if (s.status === 'planned') s.status = 'notdone'; });
    se.status = 'evaluating'; se.endedAt = now; se.aborted = !!aborted;
    keepAwake(false);
    save(); go('evaluate', { sid: se.id });
  }

  function replanAfterExclusion(se, fromIdx, machineId) {
    const mode = contentMode(se);
    const keep = se.slots.map((s, i) => (i < fromIdx || s.status !== 'planned' || s.machineId !== machineId) ? s : null);
    const prefix = se.slots.map((s, i) => (i < fromIdx || s.status !== 'planned' || s.kind === 'hiit') ? s : null);
    let res = E.generatePlan({ mode, state: S, lockedSlots: keep, flexible: true });
    if (!res.ok) res = E.generatePlan({ mode, state: S, lockedSlots: prefix, flexible: true });
    if (res.ok) {
      res.slots.forEach((r, i) => {
        const s = se.slots[i];
        if (i >= fromIdx && s.status === 'planned' && s.exId !== r.exId) Object.assign(s, { kind: r.kind, exId: r.exId, machineId: r.machineId, cat: r.cat, changeReason: 'machine' });
      });
      return true;
    }
    se.slots.forEach((s, i) => { if (i >= fromIdx && s.status === 'planned' && s.machineId === machineId) { s.status = 'skipped'; s.changeReason = 'crowd'; } });
    return false;
  }

  /* ---------- 画面: 評価 ---------- */
  function evalGroups(se) {
    const groups = [], map = {};
    se.slots.forEach((s, i) => {
      if (!['done', 'unconfirmed'].includes(s.status)) return;
      const k = E.keyOf(s.exId, s.machineId);
      if (s.status === 'unconfirmed' || ui.split[se.id + k]) { groups.push({ key: k + '#' + i, base: k, idx: [i], unconfirmed: s.status === 'unconfirmed' }); return; }
      if (!map[k]) { map[k] = { key: k, base: k, idx: [] }; groups.push(map[k]); }
      map[k].idx.push(i);
    });
    return groups;
  }
  function evalCard(se, g, editing) {
    const s0 = se.slots[g.idx[0]], ex = exById[s0.exId], m = mById[s0.machineId];
    const e = s0.eval || {};
    const answered = e.feel && e.ach;
    const open = editing || ui.open[se.id + g.key] || !answered;
    const where = g.idx.map(i => `S${pad2(se.slots[i].round + 1)}-${se.slots[i].ab === 'A' ? 1 : 2}`).join('・');
    const btns = (field, list) => list.map(o => `<button class="opt ${e[field] === o.id ? 'on' : ''}" data-act="ans" data-g="${g.idx.join(',')}" data-f="${field}" data-v="${o.id}">${o.label}</button>`).join('');
    return `<div class="card ev ${answered && !open ? 'collapsed' : ''}" style="--c:${catById[s0.cat].color}">
      <div class="evhead" data-act="evToggle" data-k="${esc(se.id + g.key)}">
        ${thumb(s0)}
        <div><b>${esc(ex.name)}</b><small>${where}${s0.changeReason ? '（変更後）' : ''}</small>
          ${answered ? `<small class="ok">✓ ${feelJa(e.feel)}・${achJa(e.ach)}${e.reason ? '・' + reasonJa(e.reason) : ''}</small>` : ''}</div>
      </div>
      ${g.unconfirmed ? `<p class="warn">画面が止まっている間に時間が過ぎた枠です。実施したか確認してください。<button class="link" data-act="notDone" data-i="${g.idx[0]}">実施していない</button></p>` : ''}
      ${open ? `
      <div class="q"><div class="qt">体感は？</div><div class="opts three">${btns('feel', D.FEEL)}</div></div>
      <div class="q"><div class="qt">どこまでできた？</div><div class="opts four">${btns('ach', D.ACH)}</div></div>
      <div class="q"><div class="qt">理由は？（任意）</div><div class="opts six">${btns('reason', D.REASONS)}</div></div>
      ${g.idx.length > 1 ? `<button class="link" data-act="split" data-k="${esc(se.id + g.base)}">回別に分けて答える</button>` : ''}` : ''}
    </div>`;
  }
  function vEvaluate() {
    const se = sess();
    if (!se) return back('home', '評価');
    const groups = evalGroups(se);
    const skipped = se.slots.map((s, i) => [s, i]).filter(([s]) => ['skipped', 'notdone'].includes(s.status));
    const nDone = se.slots.filter(s => s.status === 'done').length;
    const answered = groups.filter(g => { const e = se.slots[g.idx[0]].eval; return e && e.feel && e.ach; }).length;
    return `<header class="bar"><span></span><h1>終了後の評価</h1><span></span></header>
    <div class="pad">
      <div class="card hero2"><b>おつかれさまでした</b><p>実施 ${nDone}/24 種目${se.aborted ? '（途中終了・実施分を保存）' : ''}。種目ごとに2問タップで答えてください。未回答はそのまま「未評価」として残ります。</p>
        <div class="progress"><i style="width:${groups.length ? answered / groups.length * 100 : 100}%"></i></div><small>${answered}/${groups.length} 回答済み</small></div>
      ${groups.map(g => evalCard(se, g)).join('') || '<p class="fine">評価する種目はありません。</p>'}
      ${skipped.length ? `<div class="card"><b>実施しなかった枠</b><p class="fine">混雑や待ち時間によるスキップで「きつい」とは判定しません。</p>
        ${skipped.map(([s, i]) => `<div class="skiprow"><span>S${pad2(s.round + 1)}-${s.ab === 'A' ? 1 : 2}　${esc(exById[s.exId].name)}</span><span class="fine">${s.changeReason === 'crowd' ? '混雑' : s.status === 'notdone' ? '未実施' : 'スキップ'}</span></div>`).join('')}</div>` : ''}
    </div>
    <footer class="foot"><button class="btn primary wide" data-act="saveEval">保存して次回の調整を見る</button></footer>`;
  }

  /* ---------- 画面: 次回の調整 ---------- */
  function vAdjust() {
    const se = sess();
    const before = E.learn(S.sessions.filter(s => s.id !== se.id), S.holds), after = E.learn(S.sessions, S.holds);
    const keys = [...new Set(se.slots.filter(s => s.eval && (s.eval.feel || s.eval.ach || s.eval.reason)).map(s => E.keyOf(s.exId, s.machineId)))];
    const rows = keys.map(k => {
      const [exId, mId] = k.split('@'), b = before.diff[k], a = after.diff[k], ac = after.ach[k];
      const lab = a ? a.label : 'unrated';
      const notes = [];
      if (a) notes.push(`スコア ${a.score.toFixed(2)}（直近${a.n}回）`);
      if (ac) {
        if (ac.holdActive) notes.push(ac.holdCause === 'impossible' ? '再確認まで抽選を保留' : `${reasonJa(ac.holdCause)}のため抽選を保留`);
        else if (ac.ach === 'little') notes.push('抽選重み0.8倍・前回の設定を表示');
        else if (ac.ach === 'medium') notes.push('抽選重み0.5倍・同日最大1回。回数や重量の見直しを');
      }
      if (lab === 'hard') notes.push('次回は楽な種目とペア');
      return `<div class="adjrow"><div><b>${esc(exById[exId].name)}</b><small>${esc(mById[mId].name)}</small><small>${notes.join('／') || '変更なし'}</small></div>
        <div class="arrow">${lblTag(b ? b.label : 'unrated')}<span>→</span>${lblTag(lab)}</div></div>`;
    }).join('');
    return `<header class="bar"><span></span><h1>次回の調整</h1><span></span></header>
    <div class="pad">
      <div class="card">${rows || '<p class="fine">評価の回答がないため、調整はありません。</p>'}</div>
      <p class="fine pad0">重量や回数は自動で増やしません。「今日は使えない」に設定した器具は解除しました。</p>
    </div>
    <footer class="foot"><button class="btn primary wide" data-act="go" data-to="home">ホームへ</button></footer>`;
  }

  /* ---------- 画面: 履歴 ---------- */
  function vHistory() {
    const list = S.sessions.filter(s => s.status === 'done').sort((a, b) => b.startedAt - a.startedAt);
    const L = E.learn(S.sessions, S.holds);
    let body = '';
    if (ui.histTab === 'date') {
      body = list.map(s => {
        const n = s.slots.filter(x => x.status === 'done').length;
        const fc = f => s.slots.filter(x => x.eval && x.eval.feel === f).length;
        const h = fc('hard'), nm = fc('normal'), e = fc('easy');
        return `<button class="card histrow" data-act="go" data-to="historyDetail" data-sid="${s.id}"><div><b>${fmtDate(s.startedAt)}</b><small>${s.mode ? MODE_JA[s.mode].name + '・' : ''}実施 ${n}/24 種目${s.aborted ? '・途中終了' : ''}</small></div><div>${lblTag('hard')}${h} ${lblTag('normal')}${nm} ${lblTag('easy')}${e} ›</div></button>`;
      }).join('') || '<p class="fine">まだ履歴がありません。</p>';
    } else {
      const per = {};
      list.forEach(s => s.slots.forEach(sl => {
        if (!sl.eval || sl.status === 'skipped') return;
        (per[sl.exId] = per[sl.exId] || []).push({ s, sl });
      }));
      body = E.ALL_EX.filter(e => per[e.id]).map(e => {
        const ks = Object.keys(L.diff).filter(k => k.startsWith(e.id + '@'));
        const d = ks.length ? L.diff[ks[0]] : null;
        const open = ui.open['ex' + e.id];
        return `<div class="card"><button class="rowbtn" data-act="evToggle" data-k="ex${e.id}"><span><b>${esc(e.name)}</b>　${lblTag(d ? d.label : 'unrated')}${d ? ` <small>${d.score.toFixed(2)}</small>` : ''}</span><span>${per[e.id].length}件 ${open ? '▲' : '▼'}</span></button>
          ${open ? per[e.id].map(({ s, sl }) => `<div class="skiprow"><span>${fmtDate(s.startedAt)} S${pad2(sl.round + 1)}-${sl.ab === 'A' ? 1 : 2}</span><span class="fine">${[feelJa(sl.eval.feel), achJa(sl.eval.ach), reasonJa(sl.eval.reason)].filter(Boolean).join('・') || '未回答'}</span></div>`).join('') : ''}</div>`;
      }).join('') || '<p class="fine">まだ評価がありません。</p>';
    }
    return `${back('home', '履歴')}
    <div class="pad">
      <div class="tabs"><button class="${ui.histTab === 'date' ? 'on' : ''}" data-act="histTab" data-t="date">日付別</button><button class="${ui.histTab === 'ex' ? 'on' : ''}" data-act="histTab" data-t="ex">種目別</button></div>
      ${body}
    </div>`;
  }
  function vHistoryDetail() {
    const se = sess();
    if (!se) return back('history', '履歴');
    const groups = se.slots.map((s, i) => [s, i]).filter(([s]) => ['done', 'unconfirmed'].includes(s.status)).map(([s, i]) => ({ key: 'h' + i, base: 'h' + i, idx: [i] }));
    return `${back('history', fmtDate(se.startedAt))}
    <div class="pad">
      <p class="fine pad0">回答を修正すると、次回の難易度は履歴から計算し直されます（二重集計しません）。</p>
      ${groups.map(g => evalCard(se, g)).join('')}
      <div class="card">${se.slots.filter(s => !['done', 'unconfirmed'].includes(s.status)).map(s => `<div class="skiprow"><span>S${pad2(s.round + 1)}-${s.ab === 'A' ? 1 : 2}　${esc(exById[s.exId].name)}</span><span class="fine">実施なし</span></div>`).join('') || '<p class="fine">全枠を実施しました。</p>'}</div>
      <button class="btn danger wide" data-act="delAsk">この記録を削除</button>
    </div>`;
  }

  /* ---------- 画面: 器具管理 ---------- */
  function vEquipment() {
    const L = E.learn(S.sessions, S.holds);
    const cards = D.MACHINES.map(m => {
      const st = S.machines[m.id];
      const exs = D.EXERCISES.filter(e => e.machines.includes(m.id));
      const exRows = exs.map(e => {
        const k = E.keyOf(e.id, m.id), a = L.ach[k], rec = lastRecord(e.id, m.id);
        const hold = a && a.holdActive;
        return `<div class="exrow">
          <label class="sw"><input type="checkbox" data-field="exEnabled" data-ex="${e.id}" ${S.exercises[e.id].enabled ? 'checked' : ''}><span></span></label>
          <div class="exinfo" data-act="exInfo" data-ex="${e.id}" data-m="${m.id}"><b>${esc(e.name)}</b> ${catChip(e.cat, true)}
            <small>${S.exercises[e.id].enabled ? '使い方確認済み・抽選に使う' : '未確認（抽選に使わない）'}${rec ? `・前回 ${esc(rec.weight || '—')}${rec.reps ? '×' + esc(rec.reps) : ''}` : ''}</small>
            ${hold ? `<small class="warn">保留中: ${a.holdCause === 'impossible' ? '無理だった' : reasonJa(a.holdCause)}</small>` : ''}</div>
          ${hold ? `<button class="btn sm" data-act="unhold" data-k="${k}">再確認して再開</button>` : ''}
        </div>`;
      }).join('');
      return `<div class="card eq" id="eq-${m.id}">
        <div class="eqtop">
          <div class="photos">${m.photos.map(p => `<img src="${img(p)}" data-act="lightbox" data-p="${p}" alt="${p}">`).join('')}</div>
          <div><b>${esc(m.name)}</b><small>写真 ${m.photos.join('・')}</small></div>
        </div>
        <div class="seg">${['unconfirmed', 'available', 'todayoff', 'excluded'].map(s => `<button class="${st.status === s ? 'on s-' + s : ''}" data-act="mStatus" data-m="${m.id}" data-s="${s}">${STATUS_JA[s]}</button>`).join('')}</div>
        ${exRows}
        <div class="inputs">
          <label>座席・パッド設定<input data-field="seat" data-m="${m.id}" value="${esc(st.seat)}" placeholder="例: 座面4・背もたれ2"></label>
          <label>エリア<input data-field="area" data-m="${m.id}" value="${esc(st.area)}" placeholder="例: 2F奥"></label>
        </div>
      </div>`;
    }).join('');
    return `${back('home', '器具管理')}
    <div class="pad">
      <p class="fine pad0">プレート式・チン/ディップ・ダンベル・ケーブルは、使い方を確認してから「利用可」と種目のスイッチをオンにしてください。写真だけで重量を機種間で引き継ぎません。</p>
      ${cards}
      <h3 class="sec">準備用（24枠の外）</h3>
      <div class="refgrid">${D.PREP.map(p => `<figure data-act="lightbox" data-p="${p.id}"><img src="${img(p.id)}" alt=""><figcaption>${p.id} ${esc(p.name)}</figcaption></figure>`).join('')}</div>
      <h3 class="sec">参照写真（要確認・自動抽選に使わない）</h3>
      <div class="refgrid">${D.REF_PHOTOS.map(p => `<figure data-act="lightbox" data-p="${p.id}"><img src="${img(p.id)}" alt=""><figcaption>${p.id} ${esc(p.name)}</figcaption></figure>`).join('')}</div>
    </div>`;
  }

  /* ---------- 画面: HIIT種目 ---------- */
  function vHiit() {
    const L = E.learn(S.sessions, S.holds);
    const list = HD.HIIT.filter(e => !ui.hiitCat || e.cat === ui.hiitCat);
    const on = HD.HIIT.filter(e => (S.exercises[e.id] || {}).enabled).length;
    const rows = HD.HIIT_CATS.filter(c => !ui.hiitCat || c.id === ui.hiitCat).map(c => {
      const items = list.filter(e => e.cat === c.id);
      return `<h3 class="sec" style="--c:${c.color}">${esc(c.name)} <small>${items.filter(e => (S.exercises[e.id] || {}).enabled).length}/${items.length}</small></h3>
        <div class="card">${items.map(e => {
          const k = E.keyOf(e.id, E.HIIT_MACHINE), a = L.ach[k], d = L.diff[k], hold = a && a.holdActive;
          return `<div class="exrow">
            <label class="sw"><input type="checkbox" data-field="exEnabled" data-ex="${e.id}" ${(S.exercises[e.id] || {}).enabled ? 'checked' : ''}><span></span></label>
            <div class="exinfo" data-act="exInfo" data-ex="${e.id}" data-m="${E.HIIT_MACHINE}"><b>${esc(e.name)}</b> ${d ? lblTag(d.label) : ''}
              <small>心肺${e.cardio}・筋負荷${e.load}・難度${e.diff}${e.jump ? '・ジャンプ' : ''}${SIDE_JA[e.side] ? '・' + SIDE_JA[e.side] : ''}・${esc(e.space)}</small>
              ${hold ? `<small class="warn">保留中: ${a.holdCause === 'impossible' ? '無理だった' : reasonJa(a.holdCause)}</small>` : ''}</div>
            ${hold ? `<button class="btn sm" data-act="unhold" data-k="${k}">再確認して再開</button>` : ''}
          </div>`;
        }).join('')}</div>`;
    }).join('');
    return `${back('home', 'HIIT種目')}
    <div class="pad">
      <p class="fine pad0">全${HD.HIIT.length}種目・抽選の対象 ${on}種目。初期設定はExcelの「抽選」列（対象/除外）に合わせています。種目名をタップすると説明と参考動画を確認できます。</p>
      <div class="catfilter"><button class="${!ui.hiitCat ? 'on' : ''}" data-act="hiitCat" data-c="">すべて</button>${HD.HIIT_CATS.map(c => `<button class="${ui.hiitCat === c.id ? 'on' : ''}" style="--c:${c.color}" data-act="hiitCat" data-c="${c.id}">${esc(c.name)}</button>`).join('')}</div>
      <div class="sheetbtns"><button class="btn ghost sm" data-act="hiitAll" data-on="1">表示中をすべて対象にする</button><button class="btn ghost sm" data-act="hiitAll" data-on="0">表示中をすべて外す</button></div>
      ${rows}
    </div>`;
  }

  /* ---------- 画面: 設定 ---------- */
  function vSettings() {
    return `${back('home', '設定')}
    <div class="pad">
      <div class="card">
        <label class="setrow">切替の音<span class="sw"><input type="checkbox" data-field="set" data-k="sound" ${S.settings.sound ? 'checked' : ''}><span></span></span></label>
        <label class="setrow">切替の振動<span class="sw"><input type="checkbox" data-field="set" data-k="vibrate" ${S.settings.vibrate ? 'checked' : ''}><span></span></span></label>
        <button class="btn ghost wide" data-act="testCue">音と振動を試す</button>
      </div>
      <div class="card">
        <b>機種変更・バックアップ</b>
        <p class="fine">履歴・器具設定を1つのファイルに書き出し、別の端末で復元できます。データはこの端末内だけに保存されています。</p>
        <button class="btn wide" data-act="export">書き出す（JSON）</button>
        <label class="btn ghost wide filebtn">復元する<input type="file" accept="application/json,.json" data-field="import"></label>
      </div>
      <div class="card">
        <b>このアプリについて</b>
        <p class="fine">Gym12 v1.2 ／ 12セット×2種目（マシン・HIIT・ミックス）。HIIT種目の参考動画は外部のYouTubeを開きます。重量・回数の自動処方、消費カロリー推定、カメラによるフォーム判定、共有は行いません。動作図はオリジナルの簡易図です。実機の説明板と合わせて確認してください。</p>
        <button class="btn danger wide" data-act="resetAsk">すべてのデータを消去</button>
      </div>
    </div>`;
  }

  /* ---------- シート（下から出るパネル） ---------- */
  function sheetHtml() {
    const sh = ui.sheet;
    if (!sh) return '';
    let inner = '';
    if (sh.type === 'slot' || sh.type === 'exinfo') {
      const se = sh.type === 'slot' ? sess() : null;
      const s = se ? se.slots[sh.i] : null;
      const ex = exById[s ? s.exId : sh.ex], mId = s ? s.machineId : sh.m, m = mById[mId];
      const rec = lastRecord(ex.id, mId);
      const machinesOk = ex.machines.filter(x => mach(x).status === 'available');
      let alts = '';
      if (s && sh.showAlts) {
        const list = E.alternativesAt(se.slots, sh.i, S, contentMode(se), { sameCat: true, flexible: se.flexible });
        alts = `<div class="alts"><b>交換できる種目（同じ分類・制約を満たすもの）</b>${list.map(c => `<button class="altbtn" data-act="pickAlt" data-ex="${c.exId}" data-m="${c.machineId}">${esc(exById[c.exId].name)} ${lblTag(c.label)}</button>`).join('') || '<p class="fine">条件を満たす代替がありません。</p>'}</div>`;
      }
      const slotBtns = s ? `<div class="sheetbtns">
          <button class="btn ghost" data-act="lockSlot">${s.locked ? '固定を解除' : 'この枠を固定'}</button>
          <button class="btn" data-act="showAlts">交換する</button></div>${alts}` : '';
      if (ex.kind === 'hiit') {
        const st = S.exercises[ex.id] || {};
        inner = `<div class="sheethead">${catChip(ex.cat)}<h2>${esc(ex.name)}</h2></div>
          <p class="fine">${ex.id} ｜ ${st.enabled ? '抽選の対象' : '抽選の対象外'}${rec && (rec.reps || rec.memo) ? `　前回: ${esc([rec.reps, rec.memo].filter(Boolean).join(' '))}` : ''}</p>
          ${figureBlock({ pose: ex.id }, 'sheetfig')}
          <div class="hiit-how light"><p>${esc(ex.desc)}</p>${hiitMeta(ex)}${hiitVideos(ex)}</div>
          ${slotBtns}`;
      } else inner = `<div class="sheethead">${catChip(ex.cat)}<h2>${esc(ex.name)}</h2></div>
        <div class="photos big">${m.photos.map(p => `<img src="${img(p)}" data-act="lightbox" data-p="${p}" alt="">`).join('')}</div>
        ${machinesOk.length > 1 && s ? `<label class="selrow">機種<select data-field="slotMachine" data-i="${sh.i}">${machinesOk.map(x => `<option value="${x}" ${x === mId ? 'selected' : ''}>${esc(mById[x].name)}</option>`).join('')}</select></label>` : `<p class="fine">${esc(m.name)}</p>`}
        <p class="prev">前回: ${rec ? `${esc(rec.weight || '—')}${rec.reps ? ' × ' + esc(rec.reps) : ''}${rec.memo ? '　' + esc(rec.memo) : ''}` : '記録なし'}　座席: ${esc(mach(mId).seat || '未登録')}</p>
        ${figureBlock(ex, 'sheetfig')}
        ${guideHtml(ex)}
        ${slotBtns}`;
    } else if (sh.type === 'crowd') {
      const se = active(), s = se.slots[sh.i], ex = exById[s.exId], hiit = ex.kind === 'hiit';
      const list = E.alternativesAt(se.slots, sh.i, S, contentMode(se), { sameCat: true, flexible: se.flexible }).slice(0, 4);
      inner = `<div class="sheethead"><h2>${esc(ex.name)}${hiit ? 'を変えたい？' : 'が使えない？'}</h2></div>
        <p class="fine">時計を止めています。変更後の種目に評価を付けます。混雑によるスキップで「きつい」とは判定しません。</p>
        ${list.map(c => `<button class="altbtn big" data-act="crowdChange" data-ex="${c.exId}" data-m="${c.machineId}">${esc(exById[c.exId].name)}に変更 ${lblTag(c.label)}</button>`).join('') || '<p class="fine">同じ分類で条件を満たす代替がありません。</p>'}
        <button class="altbtn big" data-act="crowdWait">空くまで待つ</button>
        <button class="altbtn big" data-act="crowdSkip">この枠を飛ばす</button>
        ${hiit ? '' : `<button class="altbtn" data-act="crowdOff">${esc(mById[s.machineId].name)}を今日は使えないにして残りを再計算</button>`}
        <button class="btn ghost wide" data-act="crowdCancel">キャンセルして再開</button>`;
    } else if (sh.type === 'record') {
      const se = sess(), s = se.slots[sh.i], ex = exById[s.exId];
      inner = `<div class="sheethead"><h2>${esc(ex.name)} の記録</h2></div>
        <div class="inputs">
          ${ex.kind === 'hiit' ? '' : `<label>重量<input data-field="slotRec" data-k="weight" data-i="${sh.i}" value="${esc(s.weight)}" placeholder="例: 25kg"></label>`}
          <label>回数<input data-field="slotRec" data-k="reps" data-i="${sh.i}" value="${esc(s.reps)}" placeholder="例: 12回"></label>
          <label>メモ<input data-field="slotRec" data-k="memo" data-i="${sh.i}" value="${esc(s.memo)}" placeholder="例: 最後2回きつい"></label>
          ${ex.kind === 'hiit' ? '' : `<label>座席・パッド設定（器具に保存）<input data-field="seat" data-m="${s.machineId}" value="${esc(mach(s.machineId).seat)}"></label>`}
        </div>
        <p class="fine">入力は任意です。運動中は時計を止めません。</p>
        <button class="btn primary wide" data-act="closeSheet">閉じる</button>`;
    } else if (sh.type === 'confirm') {
      inner = `<div class="sheethead"><h2>${esc(sh.title)}</h2></div><p>${esc(sh.body || '')}</p>
        <div class="sheetbtns col">${sh.buttons.map(b => `<button class="btn ${b.cls || ''}" data-act="${b.act}">${esc(b.label)}</button>`).join('')}</div>`;
    } else if (sh.type === 'pain') {
      inner = `<div class="sheethead"><h2>痛みが出たら</h2></div>
        <ul class="painlist">
          <li><b>すぐに運動を止めてください。</b>鋭い痛み・関節の痛み・しびれ・めまいがあるときは続けません。</li>
          <li>「交換」または「スキップ」で今の枠を外し、必要なら「終了」で中断できます（実施分は保存されます）。</li>
          <li>痛みが続く・強い場合はジムのスタッフや医療機関に相談してください。</li>
          <li>評価の理由で「痛み」を選ぶと、その種目は再確認するまで抽選しません。</li>
        </ul>
        <p class="fine">参考: Mayo Clinic, Weight training: Do's and don'ts of proper technique</p>
        <button class="btn primary wide" data-act="closeSheet">閉じる</button>`;
    } else if (sh.type === 'stills') {
      inner = `<div class="sheethead"><h2>${window.GymHiitFig && window.GymHiitFig.has(sh.pose) ? '動きの流れ（コマ）' : '開始姿勢と終了姿勢'}</h2></div><div class="stills" id="stillsbox"></div><button class="btn primary wide" data-act="closeSheet">閉じる</button>`;
    }
    return `<div class="sheet-bg" data-act="sheetBg"></div><div class="sheet" role="dialog">${inner}</div>`;
  }

  /* ---------- 描画 ---------- */
  const figs = {};
  function mountFigures() {
    Object.keys(figs).forEach(k => { figs[k].destroy(); delete figs[k]; });
    document.querySelectorAll('[data-fig]').forEach(elm => { figs[elm.id || Math.random()] = F.mount(elm, elm.dataset.fig); });
    const sb = $('#stillsbox'); if (sb && ui.sheet && ui.sheet.pose) F.stills(sb, ui.sheet.pose);
  }
  const VIEWS = { home: vHome, menu: vMenu, workout: vWorkout, evaluate: vEvaluate, adjust: vAdjust, history: vHistory, historyDetail: vHistoryDetail, equipment: vEquipment, hiit: vHiit, settings: vSettings };
  function render(keepScroll) {
    const y = window.scrollY;
    $('#app').innerHTML = VIEWS[ui.view]();
    $('#app').className = 'view-' + ui.view;
    $('#sheet').innerHTML = sheetHtml();
    $('#lightbox').innerHTML = ui.lightbox ? `<img src="${img(ui.lightbox)}" alt=""><span>IMG_${ui.lightbox}　タップで閉じる</span>` : '';
    $('#lightbox').hidden = !ui.lightbox;
    document.body.classList.toggle('noscroll', !!ui.sheet || !!ui.lightbox);
    mountFigures();
    if (keepScroll) window.scrollTo(0, y);
  }
  function renderSheet() {
    $('#sheet').innerHTML = sheetHtml();
    document.body.classList.toggle('noscroll', !!ui.sheet || !!ui.lightbox);
    mountFigures();
  }
  function go(view, params) {
    ui.view = view; ui.sheet = null;
    if (params && params.sid) ui.sid = params.sid;
    if (view !== 'menu') ui.menuMsg = null;
    if (view === 'workout') { lastIdx = -1; ensureTicker(); keepAwake(true); }
    render(); window.scrollTo(0, 0);
  }

  /* ---------- 操作 ---------- */
  function setEval(se, idxs, field, v) {
    idxs.forEach(i => {
      const s = se.slots[i];
      s.eval = Object.assign({ feel: null, ach: null, reason: null }, s.eval || {});
      s.eval[field] = s.eval[field] === v && field === 'reason' ? null : v;
      s.eval.updatedAt = Date.now();
      if (s.status === 'unconfirmed') s.status = 'done';
    });
  }
  function pauseFor(se, mode) { E.clockPause(se.timer, Date.now(), mode); snapshot(se); }

  const A = {
    go(d) { go(d.to, { sid: d.sid }); },
    retrySave() { save(); },
    newMenu(d) {
      const mode = (d && E.MODES[d.mode]) ? d.mode : 'machine';
      S.settings.lastMode = mode;
      const se = { id: 's' + Date.now(), createdAt: Date.now(), startedAt: null, status: 'prep', mode, flexible: false, slots: emptySlots(), timer: null };
      S.sessions.push(se); S.activeId = se.id; ui.sid = se.id;
      buildMenu(se, false); save(); go('menu');
    },
    openMenu() { ui.sid = S.activeId; go('menu'); },
    reroll() { const se = sess(); buildMenu(se, true); ui.menuMsg = se.genError ? null : '再抽選しました'; save(); render(true); },
    flex() { const se = sess(); se.flexible = true; buildMenu(se, false); save(); render(true); },
    toggleOff() { ui.showOff = !ui.showOff; render(true); },
    todayOff(d) {
      const m = S.machines[d.m]; m.status = m.status === 'todayoff' ? 'available' : 'todayoff';
      const se = sess();
      // 外した器具を使う枠は固定を外す（他の固定は残す）
      se.slots.forEach(s => { if (s.machineId && s.kind !== 'hiit' && mach(s.machineId).status !== 'available') s.locked = false; });
      buildMenu(se, true);
      ui.menuMsg = se.genError ? null : '器具の変更を反映して作り直しました';
      save(); render(true);
    },
    slot(d) { ui.sheet = { type: 'slot', i: +d.i }; renderSheet(); },
    exInfo(d) { ui.sheet = { type: 'exinfo', ex: d.ex, m: d.m }; renderSheet(); },
    showAlts() { ui.sheet.showAlts = !ui.sheet.showAlts; renderSheet(); },
    lockSlot() { const s = sess().slots[ui.sheet.i]; s.locked = !s.locked; save(); ui.sheet = null; render(true); },
    pickAlt(d) {
      const s = sess().slots[ui.sheet.i];
      Object.assign(s, { kind: exById[d.ex].kind, exId: d.ex, plannedExId: d.ex, machineId: d.m, cat: exById[d.ex].cat, locked: true });
      save(); ui.sheet = null; ui.menuMsg = `${exById[d.ex].name}に交換して固定しました`; render(true);
    },
    start() { startWorkout(sess()); },
    sheetBg() { if (ui.sheet && ui.sheet.type === 'crowd') return A.crowdCancel(); ui.sheet = null; renderSheet(); },
    closeSheet() { ui.sheet = null; if (ui.view === 'workout') render(); else renderSheet(); },
    lightbox(d) { ui.lightbox = d.p; render(true); },
    figToggle(d, btn) { const f = figs[d.fid]; if (!f) return; if (f.playing) { f.stop(); btn.textContent = '再生'; } else { f.play(); btn.textContent = '一時停止'; } },
    figStep(d) { const f = figs[d.fid]; if (f) { f.step(); const b = document.querySelector(`[data-act="figToggle"][data-fid="${d.fid}"]`); if (b) b.textContent = '再生'; } },
    vidPlay(d, btn) {
      const m = /(?:youtu\.be\/|v=)([\w-]{11})/.exec(d.u), t = /[?&]t=(\d+)/.exec(d.u);
      const box = btn.closest('.hiit-how').querySelector('.hvbox');
      if (!m || !box) return;
      box.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${m[1]}?start=${t ? t[1] : 0}&autoplay=1&playsinline=1&rel=0" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen title="参考動画"></iframe>`;
    },
    figStills(d) { ui.sheet = Object.assign({}, ui.sheet || {}, { type: 'stills', pose: d.pose, prev: ui.sheet }); renderSheet(); },
    pain() { ui.sheet = { type: 'pain' }; renderSheet(); },
    toggleSet(d) { S.settings[d.k] = !S.settings[d.k]; save(); render(); },
    // 運動中
    pause() { pauseFor(active(), 'paused'); render(); },
    wait() { pauseFor(active(), 'waiting'); render(); },
    resume() { audioUnlock(); const se = active(); E.clockResume(se.timer, Date.now()); snapshot(se); keepAwake(true); render(); },
    extend() { const se = active(); E.clockExtend(se.timer, 30); se.extendSec = (se.extendSec || 0) + 30; snapshot(se); render(); },
    skip() {
      const se = active(), t = se.timer, PHASES = PH(se), ph = PHASES[t.idx], now = Date.now();
      const elapsed = Math.round(ph.dur - E.clockRemaining(t, now) / 1000);
      const ev = E.clockSkip(t, now, PHASES);
      ev[0].elapsed = elapsed;
      handleEvents(se, ev); if (se.status === 'active') render();
    },
    orderSwap() {
      const se = active(), t = se.timer, PHASES = PH(se), ph = PHASES[t.idx], now = Date.now();
      const r = ph.type === 'work' ? ph.round : PHASES[t.idx + 1].round;
      if (ph.type === 'work' && ph.ab !== 'A') return;
      if (!E.swapPair(se.slots, r)) return;
      if (ph.type === 'work') { E.clockRestartPhase(t, now, PHASES); cueFlags = {}; toast('順番を入れ替えました（1:30から）'); }
      else toast('順番を入れ替えました');
      snapshot(se); render();
    },
    swap() {
      const se = active(), t = se.timer, ph = PH(se)[t.idx];
      const i = ph.type === 'work' ? ph.slot : nextWorkSlot(t.idx, se);
      if (i == null) return;
      ui.sheet = { type: 'crowd', i, wasRunning: t.mode === 'running' };
      pauseFor(se, 'paused'); render();
    },
    crowdChange(d) {
      const se = active(), s = se.slots[ui.sheet.i];
      Object.assign(s, { kind: exById[d.ex].kind, exId: d.ex, machineId: d.m, cat: exById[d.ex].cat, changeReason: 'crowd' });
      const was = ui.sheet.wasRunning; ui.sheet = null;
      if (was) E.clockResume(se.timer, Date.now());
      snapshot(se); render();
    },
    crowdWait() { const se = active(); se.timer.mode = 'waiting'; ui.sheet = null; snapshot(se); render(); },
    crowdSkip() {
      const se = active(), i = ui.sheet.i, PHASES = PH(se), ph = PHASES[se.timer.idx], was = ui.sheet.wasRunning;
      se.slots[i].changeReason = 'crowd';
      ui.sheet = null;
      if (ph.type === 'work' && ph.slot === i) {
        if (was) E.clockResume(se.timer, Date.now());
        handleEvents(se, E.clockSkip(se.timer, Date.now(), PHASES));
      } else {
        se.slots[i].status = 'skipped';
        if (was) E.clockResume(se.timer, Date.now());
      }
      snapshot(se); if (se.status === 'active') render();
    },
    crowdOff() {
      const se = active(), i = ui.sheet.i, mId = se.slots[i].machineId, was = ui.sheet.wasRunning;
      S.machines[mId].status = 'todayoff';
      const ok = replanAfterExclusion(se, i, mId);
      ui.sheet = null;
      if (was) E.clockResume(se.timer, Date.now());
      snapshot(se); render();
      if (!ok) toast('代替が見つからない枠はスキップにしました');
      else toast(`${mById[mId].name}を外して残りを再計算しました`);
    },
    crowdCancel() { const se = active(), was = ui.sheet && ui.sheet.wasRunning; ui.sheet = null; if (was) E.clockResume(se.timer, Date.now()); snapshot(se); render(); },
    record(d) { ui.sheet = { type: 'record', i: +d.i }; renderSheet(); },
    endAsk() {
      ui.sheet = { type: 'confirm', title: 'セッションを終了しますか？', body: 'ここまでの実施分を保存して評価へ進みます。', buttons: [{ label: '終了して評価へ', act: 'endNow', cls: 'primary' }, { label: '続ける', act: 'closeSheet', cls: 'ghost' }] };
      renderSheet();
    },
    endNow() { ui.sheet = null; finishWorkout(active(), true); },
    resumePrompt() {
      const se = active();
      ui.sheet = { type: 'confirm', title: '中断したセッションがあります', body: `SET ${pad2(curRound(se) + 1)} の途中で止まっています。中断位置から再開するか、ここまでの分で終了するかを選んでください。`, buttons: [{ label: '中断位置から再開', act: 'resumeSession', cls: 'primary' }, { label: '終了して評価へ', act: 'endNow', cls: 'ghost' }, { label: 'あとで', act: 'closeSheet', cls: 'ghost' }] };
      renderSheet();
    },
    resumeSession() { ui.sid = S.activeId; go('workout'); },
    // 評価
    ans(d) {
      const se = sess(), idxs = d.g.split(',').map(Number);
      setEval(se, idxs, d.f, d.v);
      const e = se.slots[idxs[0]].eval;
      if (e.feel && e.ach && d.f !== 'reason') {
        evalGroups(se).forEach(g => { if (g.idx.join(',') === d.g) delete ui.open[se.id + g.key]; });
      }
      save(); render(true);
    },
    evToggle(d) { ui.open[d.k] = !ui.open[d.k]; render(true); },
    split(d) { ui.split[d.k] = true; render(true); },
    notDone(d) { const se = sess(); se.slots[+d.i].status = 'notdone'; se.slots[+d.i].eval = null; save(); render(true); },
    saveEval(d, btn) {
      if (btn.disabled) return; btn.disabled = true; // 二重保存防止
      const se = sess();
      se.status = 'done'; se.evaluatedAt = Date.now();
      Object.values(S.machines).forEach(m => { if (m.status === 'todayoff') m.status = 'available'; });
      if (S.activeId === se.id) S.activeId = null;
      if (save()) go('adjust', { sid: se.id }); else btn.disabled = false;
    },
    // 履歴
    histTab(d) { ui.histTab = d.t; render(); },
    hiitCat(d) { ui.hiitCat = ui.hiitCat === d.c ? null : d.c; render(true); },
    hiitAll(d) { HD.HIIT.filter(e => !ui.hiitCat || e.cat === ui.hiitCat).forEach(e => { S.exercises[e.id] = Object.assign({}, S.exercises[e.id], { enabled: d.on === '1' ? true : d.on === '0' ? false : e.enabled }); }); save(); render(true); },
    delAsk() { ui.sheet = { type: 'confirm', title: 'この記録を削除しますか？', body: '削除すると次回の難易度計算からも外れます。元に戻せません。', buttons: [{ label: '削除する', act: 'delNow', cls: 'danger' }, { label: 'やめる', act: 'closeSheet', cls: 'ghost' }] }; renderSheet(); },
    delNow() { S.sessions = S.sessions.filter(s => s.id !== ui.sid); save(); go('history'); },
    // 器具
    mStatus(d) { S.machines[d.m].status = d.s; save(); render(true); },
    unhold(d) { S.holds[d.k] = Date.now(); save(); render(true); toast('抽選に戻しました'); },
    // 設定
    testCue() { audioUnlock(); beep(660, 160, 2); setTimeout(() => beep(880, 450), 600); buzz([200, 80, 200]); },
    export() {
      const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      const d = new Date(); a.download = `gym12-backup-${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}.json`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    },
    resetAsk() { ui.sheet = { type: 'confirm', title: 'すべてのデータを消去しますか？', body: '履歴・器具設定・評価がこの端末から消えます。先に書き出しをおすすめします。', buttons: [{ label: '消去する', act: 'resetNow', cls: 'danger' }, { label: 'やめる', act: 'closeSheet', cls: 'ghost' }] }; renderSheet(); },
    resetNow() { S = defaultState(); save(); go('home'); },
    importNow() { S = ui.pendingImport; ui.pendingImport = null; save(); go('home'); toast('復元しました'); },
  };

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 2600);
  }

  document.addEventListener('click', e => {
    if (e.target.closest('#lightbox')) { ui.lightbox = null; render(true); return; }
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const fn = A[t.dataset.act];
    if (fn) { if (t.tagName !== 'LABEL') e.preventDefault(); fn(t.dataset, t); }
  });
  document.addEventListener('change', e => {
    const t = e.target, d = t.dataset;
    if (!d.field) return;
    if (d.field === 'exEnabled') { S.exercises[d.ex] = Object.assign({}, S.exercises[d.ex], { enabled: t.checked }); save(); render(true); }
    else if (d.field === 'set') { S.settings[d.k] = t.checked; save(); }
    else if (d.field === 'slotMachine') { const s = sess().slots[+d.i]; s.machineId = t.value; S.exercises[s.exId].preferredMachine = t.value; save(); renderSheet(); }
    else if (d.field === 'import') {
      const f = t.files[0]; if (!f) return;
      f.text().then(txt => {
        try {
          const data = JSON.parse(txt);
          if (!data || !Array.isArray(data.sessions) || !data.machines) throw new Error('形式が違います');
          ui.pendingImport = Object.assign(defaultState(), data);
          ui.sheet = { type: 'confirm', title: 'バックアップから復元しますか？', body: `記録 ${data.sessions.filter(s => s.status === 'done').length} 件。今の端末のデータは置き換えられます。`, buttons: [{ label: '復元する', act: 'importNow', cls: 'primary' }, { label: 'やめる', act: 'closeSheet', cls: 'ghost' }] };
          renderSheet();
        } catch (err) { toast('読み込めませんでした: ' + err.message); }
      });
    }
  });
  document.addEventListener('input', e => {
    const t = e.target, d = t.dataset;
    if (d.field === 'seat') { S.machines[d.m].seat = t.value; save(); }
    else if (d.field === 'area') { S.machines[d.m].area = t.value; save(); }
    else if (d.field === 'slotRec') { const se = sess(); se.slots[+d.i][d.k] = t.value; save(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { if (ui.view === 'workout') { keepAwake(true); tick(); } }
    else { const se = active(); if (se && se.status === 'active') snapshot(se); }
  });

  /* ---------- 起動 ---------- */
  function boot() {
    const a = active();
    if (a && a.status === 'active') {
      // 中断位置（最後に保存した時点）で一時停止状態に戻す
      const t = a.timer;
      if (t.mode === 'running') { t.remaining = Math.max(0, t.end - (a.savedAt || Date.now())); t.mode = 'paused'; }
      ui.sid = a.id;
      render();
      A.resumePrompt();
    } else if (a && a.status === 'evaluating') { ui.sid = a.id; render(); }
    else render();
    renderBanner();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { });
  }
  window.__gym = { get S() { return S; }, ui, E, render, go };
  boot();
})();
