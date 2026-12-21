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

test('学習: 最新キツかった・前回楽だった → 3÷5＝0.60で「きつい」', () => {
  const L = E.learn([
    fakeSession(2, [slot('leg_press', 'm8506', { feel: 'hard', ach: 'done' })]),
    fakeSession(1, [slot('leg_press', 'm8506', { feel: 'easy', ach: 'done' })]),
  ]);
  const d = L.diff['leg_press@m8506'];
  assert.strictEqual(d.score.toFixed(2), '0.60'); assert.strictEqual(d.label, 'hard');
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

test('評価: 2×4の全8通りが保存・集計でき、未回答と無理だったを区別する', () => {
  for (const feel of ['hard', 'easy']) for (const ach of ['done', 'little', 'medium', 'impossible']) {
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

console.log(`\n${pass} passed`);
