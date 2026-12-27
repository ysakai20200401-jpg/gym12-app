// 受け入れテスト（要件定義書 07）: node tests/engine.test.js
const assert = require('assert');
const D = require('../data.js');
const E = require('../engine.js');

let pass = 0;
function test(name, fn) { try { fn(); pass++; console.log('✓', name); } catch (e) { console.log('✗', name, '\n ', e.message); process.exitCode = 1; } }

function baseState(enableAll) {
  const machines = {}, exercises = {};
  D.MACHINES.forEach(m => machines[m.id] = { status: enableAll ? 'available' : m.defaultStatus, seat: '', area: '' });
  D.EXERCISES.forEach(e => exercises[e.id] = { enabled: enableAll ? true : e.enabled });
  return { machines, exercises, holds: {}, sessions: [] };
}
function fakeSession(t, slots) { return { id: 's' + t, status: 'done', startedAt: t, slots }; }
function slot(exId, machineId, ev, status) { const ex = D.EXERCISES.find(e => e.id === exId); return { exId, machineId, cat: ex.cat, status: status || 'done', eval: ev }; }

test('時間: 停止なしで90秒×24枠＋休憩30秒×11回＝2,490秒で終了', () => {
  const P = E.buildPhases();
  assert.strictEqual(P.filter(p => p.type === 'work').length, 24);
  assert.strictEqual(P.filter(p => p.type === 'rest').length, 11);
  let now = 1_000_000; const t = E.clockStart(now); let finishedAt = null;
  while (finishedAt == null && now < 1_000_000 + 3_000_000) {
    now += 250;
    const ev = E.clockTick(t, now, P);
    if (ev.some(e => e.type === 'finished')) finishedAt = now;
  }
  assert.strictEqual((finishedAt - 1_000_000) / 1000, 2490);
  assert.strictEqual(E.TOTAL_SEC, 2490);
});

test('時間: 一時停止中は進まず、画面オフ中に過ぎた枠は unseen になる', () => {
  const P = E.buildPhases(); let now = 0; const t = E.clockStart(now);
  E.clockPause(t, 10_000); now = 500_000; E.clockTick(t, now, P);
  assert.strictEqual(t.idx, 0); assert.strictEqual(E.clockRemaining(t, now), 80_000);
  E.clockResume(t, now);
  const ev = E.clockTick(t, now + 200_000, P); // 200秒tickなし
  assert.ok(ev.length >= 2 && ev.every(e => e.type !== 'phaseEnd' || e.unseen));
});

for (const [label, enableAll] of [['初期登録の器具', false], ['全器具を有効化', true]]) {
  test(`抽選(${label}): 100シードで各分類4枠・同種目2回以下・再登場3R以上・禁止ペア0件・同分類の連続なし`, () => {
    const st = baseState(enableAll);
    const { cands } = E.candidates(st);
    for (let seed = 1; seed <= 100; seed++) {
      const r = E.generate({ cands, seed });
      assert.ok(r.ok, `seed ${seed}: ${r.reason}`);
      const v = E.validate(r.slots);
      Object.values(v.catCounts).forEach(n => assert.strictEqual(n, 4, `seed ${seed} cat ${JSON.stringify(v.catCounts)}`));
      assert.deepStrictEqual(v.issues, [], `seed ${seed}: ${JSON.stringify(v.issues)}`);
      for (let b = 0; b < 4; b++) {
        const cats = new Set(r.slots.slice(b * 6, b * 6 + 6).map(s => s.cat));
        assert.strictEqual(cats.size, 6, `seed ${seed} block ${b}`);
      }
    }
  });
}

test('抽選: 複数解があれば前回と全24枠が一致しない', () => {
  const st = baseState(true); const { cands } = E.candidates(st);
  const a = E.generate({ cands, seed: 42 });
  const prevSeq = a.slots.map(s => s.exId).join(',');
  for (let i = 0; i < 20; i++) {
    const b = E.generate({ cands, seed: 42, prevSeq });
    assert.notStrictEqual(b.slots.map(s => s.exId).join(','), prevSeq);
  }
});

test('抽選: 固定した枠を残して再抽選できる', () => {
  const st = baseState(true); const { cands } = E.candidates(st);
  const a = E.generate({ cands, seed: 7 });
  const locked = a.slots.map((s, i) => (i < 6 || i === 13) ? Object.assign({}, cands.find(c => c.exId === s.exId), s) : null);
  for (let seed = 100; seed < 130; seed++) {
    const b = E.generate({ cands, seed, locked });
    assert.ok(b.ok);
    for (let i = 0; i < 24; i++) if (locked[i]) assert.strictEqual(b.slots[i].exId, a.slots[i].exId);
    assert.deepStrictEqual(E.validate(b.slots).issues, []);
  }
});

test('候補不足: 「体幹が2枠不足」を検出し、許可時は各分類3〜5枠で再計算', () => {
  const st = baseState(false); st.machines.m8508.status = 'todayoff';
  const { cands } = E.candidates(st);
  const r = E.generate({ cands, seed: 1 });
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.shortage, [{ cat: 'core', need: 2 }]);
  const f = E.generate({ cands, seed: 1, flexible: true });
  assert.ok(f.ok, f.reason);
  const v = E.validate(f.slots);
  Object.values(v.catCounts).forEach(n => assert.ok(n >= 2 && n <= 5));
  assert.strictEqual(v.catCounts.core, 2);
  assert.deepStrictEqual(v.issues, []);
});

test('兼用機を除外すると、その機械を使う全種目が外れる', () => {
  const st = baseState(false); st.machines.m8481.status = 'todayoff';
  const ids = E.candidates(st).cands.map(c => c.exId);
  assert.ok(!ids.includes('fly') && !ids.includes('rear_delt'));
});

test('学習: 最新キツかった・前回楽だった → 3÷5＝0.60で「普通」（3段階: 2/3以上きつい・1/3以下楽）', () => {
  const L = E.learn([
    fakeSession(2, [slot('leg_press', 'm8506', { feel: 'hard', ach: 'done' })]),
    fakeSession(1, [slot('leg_press', 'm8506', { feel: 'easy', ach: 'done' })]),
  ]);
  const d = L.diff['leg_press@m8506'];
  assert.strictEqual(d.score.toFixed(2), '0.60'); assert.strictEqual(d.label, 'normal');
});

test('学習: 普通=0.5点。普通だけなら「普通」、きつい2回なら「きつい」、境界2/3は「きつい」', () => {
  const one = feel => E.learn([fakeSession(1, [slot('fly', 'm8481', { feel, ach: 'done' })])]).diff['fly@m8481'];
  assert.strictEqual(one('normal').score, 0.5); assert.strictEqual(one('normal').label, 'normal');
  const L = E.learn([
    fakeSession(3, [slot('fly', 'm8481', { feel: 'hard', ach: 'done' })]),
    fakeSession(2, [slot('fly', 'm8481', { feel: 'normal', ach: 'done' })]),
    fakeSession(1, [slot('fly', 'm8481', { feel: 'easy', ach: 'done' })]),
  ]).diff['fly@m8481'];
  assert.strictEqual(L.score, 4 / 6); assert.strictEqual(L.label, 'hard');
  assert.strictEqual(E.labelOfScore(1 / 3), 'easy'); assert.strictEqual(E.labelOfScore(0.5), 'normal');
});

test('学習: 同日複数回は平均1件、直近3セッションのみ、混雑・時間不足は集計外', () => {
  const L = E.learn([
    fakeSession(5, [slot('leg_ext', 'm8503', { feel: 'hard', ach: 'done', reason: 'crowd' })]),
    fakeSession(4, [slot('leg_ext', 'm8503', { feel: 'hard', ach: 'done' }), slot('leg_ext', 'm8503', { feel: 'easy', ach: 'done' })]),
    fakeSession(3, [slot('leg_ext', 'm8503', { feel: 'easy', ach: 'done' })]),
    fakeSession(2, [slot('leg_ext', 'm8503', { feel: 'easy', ach: 'done' })]),
    fakeSession(1, [slot('leg_ext', 'm8503', { feel: 'hard', ach: 'done' })]),
  ]);
  const d = L.diff['leg_ext@m8503'];
  assert.deepStrictEqual(d.values, [0.5, 0, 0]);
  assert.strictEqual(d.score, 1.5 / 6); assert.strictEqual(d.label, 'easy');
});

test('評価: 3×4の全12通りが保存・集計でき、未回答と無理だったを区別する', () => {
  for (const feel of ['hard', 'normal', 'easy']) for (const ach of ['done', 'little', 'medium', 'impossible']) {
    const L = E.learn([fakeSession(1, [slot('fly', 'm8481', { feel, ach })])]);
    assert.strictEqual(L.diff['fly@m8481'].label, feel);
    assert.strictEqual(L.ach['fly@m8481'].ach, ach);
    assert.strictEqual(L.ach['fly@m8481'].holdActive, ach === 'impossible');
  }
  const L2 = E.learn([fakeSession(1, [slot('fly', 'm8481', null)])]);
  assert.strictEqual(L2.diff['fly@m8481'], undefined); assert.strictEqual(L2.ach['fly@m8481'], undefined);
});

test('達成度補正: 少し0.8倍・まあまあ0.5倍&同日1回・無理/痛みは保留→再確認で再開、同日は最も低い達成度', () => {
  const st = baseState(false);
  st.sessions = [fakeSession(10, [
    slot('fly', 'm8481', { feel: 'easy', ach: 'little' }),
    slot('lat_pull', 'm8484', { feel: 'easy', ach: 'done' }), slot('lat_pull', 'm8484', { feel: 'easy', ach: 'medium' }),
    slot('leg_ext', 'm8503', { feel: 'hard', ach: 'impossible' }),
    slot('hip_add', 'm8507', { feel: 'easy', ach: 'done', reason: 'pain' }),
  ])];
  let c = E.candidates(st);
  const by = Object.fromEntries(c.cands.map(x => [x.exId, x]));
  assert.strictEqual(by.fly.weightMult, 0.8);
  assert.strictEqual(by.lat_pull.weightMult, 0.5); assert.strictEqual(by.lat_pull.maxPerDay, 1);
  assert.ok(!by.leg_ext && !by.hip_add);
  st.holds['leg_ext@m8503'] = 11;
  c = E.candidates(st);
  assert.ok(c.cands.some(x => x.exId === 'leg_ext'));
});

test('混雑: 混雑理由の評価は難易度を上げない', () => {
  const L = E.learn([fakeSession(1, [slot('lat_pull', 'm8484', { feel: 'hard', ach: 'impossible', reason: 'crowd' })])]);
  assert.strictEqual(L.diff['lat_pull@m8484'], undefined);
  assert.strictEqual(L.ach['lat_pull@m8484'], undefined);
});

test('ペア: 履歴でキツい種目が増えても、きつい同士のペアは0組', () => {
  const st = baseState(true);
  const hard = ['leg_press', 'shoulder_press', 'seated_row', 'leg_curl', 'ab_crunch', 'biceps_curl'];
  st.sessions = [fakeSession(1, hard.map(id => { const ex = D.EXERCISES.find(e => e.id === id); return slot(id, ex.machines[0], { feel: 'hard', ach: 'done' }); }))];
  const { cands } = E.candidates(st);
  const lab = Object.fromEntries(cands.map(c => [c.exId, c.label]));
  for (let seed = 1; seed <= 50; seed++) {
    const r = E.generate({ cands, seed });
    assert.ok(r.ok);
    const v = E.validate(r.slots, s => lab[s.exId]);
    assert.strictEqual(v.hardPairs, 0); assert.deepStrictEqual(v.issues, []);
  }
});

test('交換: 同分類の代替は制約を満たし、完了枠は変えない', () => {
  const st = baseState(true); const { cands } = E.candidates(st);
  const r = E.generate({ cands, seed: 3 });
  const alts = E.alternatives(r.slots, 10, cands, { sameCat: true });
  assert.ok(alts.length > 0);
  alts.forEach(a => {
    const s = r.slots.slice(); s[10] = { exId: a.exId, machineId: a.machineId, cat: a.cat };
    assert.deepStrictEqual(E.validate(s).issues, []);
  });
});

test('表示: 掲載種目すべてに動作ガイド6項目と見本ポーズがある', () => {
  D.EXERCISES.forEach(e => {
    ['identify', 'adjust', 'start', 'move', 'back', 'avoid'].forEach(k => assert.ok(e.guide[k], e.id + ' ' + k));
    assert.ok(e.pose, e.id);
  });
});

test('構成: 12セット、各セット=2種目×90秒、セット間インターバル30秒×11回', () => {
  const P = E.buildPhases();
  const sets = new Set(P.filter(p => p.type === 'work').map(p => p.round));
  assert.strictEqual(sets.size, 12);
  for (let r = 0; r < 12; r++) {
    const w = P.filter(p => p.type === 'work' && p.round === r);
    assert.strictEqual(w.length, 2); w.forEach(p => assert.strictEqual(p.dur, 90));
  }
  const rests = P.filter(p => p.type === 'rest');
  assert.strictEqual(rests.length, 11); rests.forEach(p => assert.strictEqual(p.dur, 30));
  // 休憩は必ずセットの2種目目のあと（セット内には挟まない）
  P.forEach((p, i) => { if (p.type === 'rest') { assert.strictEqual(P[i - 1].ab, 'B'); assert.strictEqual(P[i + 1].ab, 'A'); } });
});

test('順番入れ替え: セット内の2種目を交換でき、実施済みのセットは交換しない', () => {
  const st = baseState(true); const { cands } = E.candidates(st);
  const r = E.generate({ cands, seed: 5 });
  const slots = r.slots.map((s, i) => Object.assign({ round: i >> 1, ab: i % 2 ? 'B' : 'A', status: 'planned', weight: '', reps: '' }, s));
  const a = slots[4].exId, b = slots[5].exId;
  assert.ok(E.swapPair(slots, 2));
  assert.strictEqual(slots[4].exId, b); assert.strictEqual(slots[5].exId, a);
  assert.strictEqual(slots[4].ab, 'A'); assert.strictEqual(slots[4].round, 2);
  slots[6].status = 'done';
  assert.strictEqual(E.swapPair(slots, 3), false);
  // 1種目目の途中で入れ替えたらタイマーは1:30からやり直し
  const P = E.buildPhases(); const t = E.clockStart(0);
  E.clockRestartPhase(t, 40000, P);
  assert.strictEqual(E.clockRemaining(t, 40000), 90000);
});

/* ---------- モード（マシン／HIIT／ミックス） ---------- */
const H = require('../hiit.js');
function modeState(enableAll) {
  const st = baseState(enableAll);
  H.HIIT.forEach(e => st.exercises[e.id] = { enabled: e.enabled });
  return st;
}
const kinds = slots => slots.map(s => s.kind).join('');

test('HIIT: Excelの94種目を収録し、抽選対象74・除外20、全種目に分類・動作例・負荷の目安がある', () => {
  assert.strictEqual(H.HIIT.length, 94);
  assert.strictEqual(H.HIIT.filter(e => e.enabled).length, 74);
  const cats = new Set(H.HIIT_CATS.map(c => c.id));
  H.HIIT.forEach(e => {
    assert.ok(cats.has(e.cat), e.id); assert.ok(e.desc, e.id);
    ['cardio', 'load', 'diff'].forEach(k => assert.ok(e[k] >= 1 && e[k] <= 5, e.id + k));
    assert.ok(['none', 'alt', 'half'].includes(e.side), e.id);
  });
  assert.strictEqual(new Set(E.ALL_EX.map(e => e.id)).size, E.ALL_EX.length); // マシンとHIITでIDが重ならない
});

test('時間: マシン=各種目の前に準備30秒・インターバルなし（48:00）／HIIT=セット間30秒（41:30）／ミックス=前半は各種目前に準備・後半インターバル（45:00）', () => {
  const work = P => P.filter(p => p.type === 'work');
  const M = E.buildPhases('machine');
  assert.strictEqual(M.filter(p => p.type === 'rest').length, 0);
  assert.strictEqual(M.filter(p => p.type === 'prep').length, 24);
  M.forEach((p, i) => { if (p.type === 'work') { assert.strictEqual(M[i - 1].type, 'prep'); assert.strictEqual(M[i - 1].dur, 30); assert.strictEqual(M[i - 1].ab, p.ab); } });
  assert.strictEqual(work(M).length, 24);
  assert.strictEqual(E.totalSec(M), 2880);
  const HP = E.buildPhases('hiit');
  assert.strictEqual(HP.filter(p => p.type === 'prep').length, 0);
  assert.strictEqual(HP.filter(p => p.type === 'rest').length, 11);
  assert.strictEqual(E.totalSec(HP), 2490); assert.strictEqual(E.TOTAL_SEC, 2490);
  // HIIT はセット内に準備や休憩を挟まない
  HP.forEach((p, i) => { if (p.ab === 'A') assert.strictEqual(HP[i + 1].slot, p.slot + 1); });
  const X = E.buildPhases('mix');
  X.forEach((p, i) => {
    if (p.type !== 'work') return;
    if (p.round < 6) assert.strictEqual(X[i - 1].type, 'prep');
    else if (p.ab === 'A') assert.strictEqual(X[i - 1].type, 'rest');
    else assert.strictEqual(X[i - 1].type, 'work');
  });
  assert.strictEqual(work(X).length, 24);
  assert.strictEqual(E.totalSec(X), 2700);
  // スロット順は 0..23 のまま
  [M, HP, X].forEach(P => assert.deepStrictEqual(work(P).map(p => p.slot), Array.from({ length: 24 }, (_, i) => i)));
});

test('被りなし: HIITモードは24枠すべて別種目、分類の連続なし・同じ主部位のペアなし（100通り）', () => {
  const st = modeState(false);
  for (let seed = 1; seed <= 100; seed++) {
    const r = E.generatePlan({ mode: 'hiit', state: st, seed });
    assert.ok(r.ok, 'seed ' + seed + ' ' + r.reason);
    assert.strictEqual(kinds(r.slots), 'hiit'.repeat(24));
    assert.strictEqual(new Set(r.slots.map(s => s.exId)).size, 24);
    const v = E.validate(r.slots);
    assert.deepStrictEqual(v.issues, [], 'seed ' + seed);
    r.slots.forEach(s => assert.ok(st.exercises[s.exId].enabled));
  }
});

test('被りなし: ミックスは前半12枠マシン・後半12枠HIITで、全24枠が別種目（100通り）', () => {
  const st = modeState(false);
  for (let seed = 1; seed <= 100; seed++) {
    const r = E.generatePlan({ mode: 'mix', state: st, seed });
    assert.ok(r.ok, 'seed ' + seed + ' ' + r.reason);
    assert.strictEqual(kinds(r.slots), 'machine'.repeat(12) + 'hiit'.repeat(12));
    assert.strictEqual(new Set(r.slots.map(s => s.exId)).size, 24);
    const v = E.validate(r.slots);
    assert.deepStrictEqual(v.issues, [], 'seed ' + seed);
    const mc = {}; r.slots.slice(0, 12).forEach(s => mc[s.cat] = (mc[s.cat] || 0) + 1);
    D.CATS.forEach(c => assert.strictEqual(mc[c.id], 2)); // マシン6分類×2回
  }
});

test('被り最小: マシンモードは種目が足りない分だけ再登場（初期14種目→再登場10回）、3セット以上離す', () => {
  const st = modeState(false);
  const en = D.EXERCISES.filter(e => e.enabled);
  const need = D.CATS.reduce((s, c) => s + Math.max(0, 4 - en.filter(e => e.cat === c.id).length), 0);
  for (let seed = 1; seed <= 50; seed++) {
    const r = E.generatePlan({ mode: 'machine', state: st, seed });
    assert.ok(r.ok, 'seed ' + seed + ' ' + r.reason);
    const v = E.validate(r.slots);
    assert.deepStrictEqual(v.issues, []);
    assert.strictEqual(v.repeats, need, 'seed ' + seed);
  }
  // 全種目を有効にしても、分類ごとの不足分だけが再登場
  const all = modeState(true);
  const r2 = E.generatePlan({ mode: 'machine', state: all, seed: 3 });
  assert.ok(r2.ok); assert.strictEqual(E.validate(r2.slots).repeats, D.CATS.reduce((s, c) => s + Math.max(0, 4 - D.EXERCISES.filter(e => e.cat === c.id).length), 0));
});

test('HIIT: 学習キーは 種目@hiit、高強度同士・きつい同士は組まない／代替もHIITから選ぶ', () => {
  const st = modeState(false);
  const r = E.generatePlan({ mode: 'mix', state: st, seed: 9 });
  const alts = E.alternativesAt(r.slots, 15, st, 'mix', { sameCat: true });
  assert.ok(alts.length > 0);
  alts.forEach(a => { assert.strictEqual(a.kind, 'hiit'); assert.strictEqual(a.machineId, 'hiit'); assert.strictEqual(a.cat, r.slots[15].cat); assert.ok(!r.slots.some(s => s.exId === a.exId)); });
  const m = E.alternativesAt(r.slots, 3, st, 'mix', { sameCat: true });
  m.forEach(a => assert.strictEqual(a.kind, 'machine'));
  // きついHIIT同士はペアにしない
  const h1 = H.HIIT.filter(e => e.enabled);
  const sess = fakeSession(1, h1.slice(0, 40).map(e => ({ exId: e.id, machineId: 'hiit', cat: e.cat, status: 'done', eval: { feel: 'hard', ach: 'done' } })));
  const st2 = Object.assign({}, st, { sessions: [sess] });
  for (let seed = 1; seed <= 20; seed++) {
    const p = E.generatePlan({ mode: 'hiit', state: st2, seed });
    assert.ok(p.ok);
    const L = E.learn(st2.sessions);
    const lab = s => (L.diff[s.exId + '@hiit'] || {}).label || 'unrated';
    assert.strictEqual(E.validate(p.slots, lab).hardPairs, 0);
  }
});

test('固定: ミックスで後半を固定して再生成すると、固定枠はそのまま・前半だけ作り直す', () => {
  const st = modeState(false);
  const r = E.generatePlan({ mode: 'mix', state: st, seed: 4 });
  const locked = r.slots.map((s, i) => i >= 12 ? s : null);
  const r2 = E.generatePlan({ mode: 'mix', state: st, seed: 77, lockedSlots: locked });
  assert.ok(r2.ok);
  for (let i = 12; i < 24; i++) assert.strictEqual(r2.slots[i].exId, r.slots[i].exId);
  assert.strictEqual(new Set(r2.slots.map(s => s.exId)).size, 24);
});

test('HIIT動作アニメ: 94種目すべてに定義があり、各姿勢の数値が有限', () => {
  globalThis.window = globalThis.window || globalThis;
  require('../hiitfig.js');
  const F = globalThis.window.GymHiitFig;
  H.HIIT.forEach(e => {
    assert.ok(F.has(e.id), e.id + ' のアニメがない');
    const seq = F.SEQ[e.id];
    assert.ok(seq.f.length >= 2, e.id + ' はキーフレームが2つ以上');
    seq.f.forEach((k, i) => {
      const nums = [k.hip[0], k.hip[1], k.t, k.d].concat(...['nl', 'fl', 'na', 'fa'].map(l => k[l].a || k[l].p || k[l].r));
      assert.ok(nums.every(Number.isFinite), `${e.id} の${i + 1}コマ目に数値でない値`);
    });
  });
});

console.log(`\n${pass} passed`);
