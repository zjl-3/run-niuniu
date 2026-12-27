/* ============================================================
   《原子之间 · 牧场》离线可解性验证脚本（Node，无第三方依赖）
   ------------------------------------------------------------
   验证内容：
   1) 参考解回放：每关配置里的 solution 操作序列，在手机竖屏 390x844
      与桌面 1280x800 两种尺寸、固定种子下逐步施加真实物理，必须通关。
   2) 保底锚点：把所有狼按住（不咬人），从初始位置只靠「每头牛 →
      最近牧场木桩，r0=R0_MIN」也必须能把全部牛拉进牧场（验证
      “不依赖狼存活的外力”永远存在，物理上不会无解）。
   3) 第 5 关专项：狼全部清空（晕在狼窝）+ 六头牛被放在上半区时，
      仅靠锚点弹簧仍能把所有存活牛拉进牧场。

   用法：node verify_levels.js            （全部验证，失败退出码 1）
        node verify_levels.js 4          （只验证第 5 关，0 基下标）
        node verify_levels.js 4 --trace  （打印操作过程）
        SEED=123 node verify_levels.js   （换随机种子）
       仓库内版本：在 run-niuniu/ 下执行 node tools/verify_levels.js
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');

const HTML_PATH = [
  process.env.GAME_HTML,
  path.join(__dirname, '原子之间_牧场_全牛入圈.html'),
  path.join(__dirname, 'index.html'),
  path.join(__dirname, '..', 'index.html'),
].filter(Boolean).find(p => fs.existsSync(p));
if (!HTML_PATH) throw new Error('找不到游戏 HTML（可用环境变量 GAME_HTML 指定路径）');
const SEED = process.env.SEED || '20261227';   // 可用 SEED=123 node verify_levels.js 换随机种子

/* ---------- 最小 DOM / Canvas 桩 ---------- */
function buildStub(){
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = new Proxy({}, {
    get(t, k){
      if (k in t) return t[k];
      if (k === 'measureText') return (s) => ({ width: String(s).length * 6.5 });
      if (String(k).startsWith('create')) return () => grad;
      return noop;
    },
    set(t, k, v){ t[k] = v; return true; },
  });
  const els = {};
  const makeCL = () => {
    const s = new Set();
    return {
      add(...c){ c.forEach(x => s.add(x)); },
      remove(...c){ c.forEach(x => s.delete(x)); },
      toggle(c, f){ if (f === undefined) s.has(c) ? s.delete(c) : s.add(c); else if (f) s.add(c); else s.delete(c); },
      contains(c){ return s.has(c); },
      _set: s,
    };
  };
  const el = (id) => {
    if (!els[id]) els[id] = {
      id, textContent: '', innerHTML: '', className: '', style: {}, offsetWidth: 0, offsetHeight: 0,
      width: 0, height: 0, value: 0, min: 0, max: 0, _h: {}, classList: makeCL(),
      addEventListener(ev, fn){ (this._h[ev] = this._h[ev] || []).push(fn); },
      click(){ (this._h.click || []).forEach(fn => fn()); },
      getBoundingClientRect(){ return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
      getContext(){ return ctx; }, setPointerCapture: noop,
    };
    return els[id];
  };
  const store = {};
  globalThis.window = globalThis;
  globalThis.innerWidth = 390; globalThis.innerHeight = 844; globalThis.devicePixelRatio = 1;
  globalThis.addEventListener = noop; globalThis.requestAnimationFrame = noop;
  globalThis.__now = 1000;
  globalThis.performance = { now: () => globalThis.__now };
  globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  globalThis.document = { getElementById: id => el(id) };
  globalThis.location = { search: '?seed=' + SEED };
  globalThis.__els = els; globalThis.__el = el;
  return { el, els };
}

/* ---------- 加载游戏脚本（与页面内完全相同的逻辑，仅暴露内部函数） ---------- */
function loadGame(){
  buildStub();
  const html = fs.readFileSync(HTML_PATH, 'utf8').replace(/\r\n/g, '\n');
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('未找到 <script>');
  const EXPOSE = 'window.__t={state,CFG,LEVELS,loadLevel,resize,step,render,getEntity,isAnchor,isCowSafe,calcStars,coverageCount,checkEnd,driveOffWolf,refreshWolves,checkDeadlock,sliderToR0,r0ToSlider,bondKind};';
  const tail = 'loadLevel(0);\nrequestAnimationFrame(loop);';
  if (!m[1].includes(tail)) throw new Error('未找到脚本入口标记');
  const testable = m[1].replace(tail, EXPOSE + '\n' + tail);
  const tmp = path.join(__dirname, '_verify_app.js');
  fs.writeFileSync(tmp, testable, 'utf8');
  try {
    delete require.cache[require.resolve(tmp)];
    require(tmp);
  } finally {
    try { fs.unlinkSync(tmp); } catch (e){}
  }
  return globalThis.__t;
}

/* ---------- 工具 ---------- */
const T = loadGame();
const S = T.state, F = T.CFG;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  cond ? pass++ : fail++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (extra ? '  ' + extra : ''));
};
const setViewport = (w, h) => { globalThis.innerWidth = w; globalThis.innerHeight = h; T.resize(); };
const runFor = (sec) => {
  const n = Math.round(sec / F.FIXED_DT);
  for (let i = 0; i < n && !S.done && !S.failed; i++) T.step(F.FIXED_DT);
};
const two = (v) => (Math.round(v * 100) / 100);
const fmtPos = (e) => `(${(e.x / globalThis.innerWidth).toFixed(2)},${(e.y / globalThis.innerHeight).toFixed(2)})`;

/* 把 solution 里的选择器（cow0 / post1 / rock0 / hut0 / den0）解析成实际 id */
function resolveSel(L, sel){
  const m = /^([a-z]+)(\d+)$/.exec(sel);
  if (!m) throw new Error('无法解析选择器 ' + sel);
  const kind = m[1], idx = parseInt(m[2], 10);
  if (kind === 'cow'){
    const cows = S.entities.filter(e => e.type === 'cow');
    if (!cows[idx]) throw new Error('没有 cow' + idx);
    return cows[idx].id;
  }
  const map = { post: 'post', rock: 'rock', hut: 'hut', den: 'den' };
  if (!(kind in map)) throw new Error('未知选择器类型 ' + kind);
  const list = S.anchors.filter(a => a.kind === map[kind]);
  if (!list[idx]) throw new Error(`没有 ${kind}${idx}（关卡里该类型锚点只有 ${list.length} 个）`);
  return list[idx].id;
}

let uidSeq = 0;
function addBond(aId, bId, r0){
  const A = T.getEntity(aId), B = T.getEntity(bId);
  if (!A || !B) throw new Error('连接端点不存在');
  const dist = Math.hypot(B.x - A.x, B.y - A.y);
  const val = (r0 === 'min' || r0 == null) ? F.R0_MIN : (typeof r0 === 'number' ? r0 : dist);
  const nb = { a: aId, b: bId, r0: Math.max(F.R0_MIN, Math.min(F.R0_MAX, val)), uid: ++uidSeq };
  S.bonds.push(nb);
  return nb;
}

/* 参考解回放：逐步施加连接并运行真实物理 */
function replaySolution(lv, trace){
  const L = T.LEVELS[lv];
  T.loadLevel(lv);
  if (trace) console.log(`    [${L.name}] 开始回放参考解`);
  for (let i = 0; i < (L.solution || []).length; i++){
    const op = L.solution[i];
    const aId = resolveSel(L, op.a), bId = resolveSel(L, op.b);
    const nb = addBond(aId, bId, op.r0);
    runFor(op.wait || 2.2);
    if (trace){
      const cows = S.entities.filter(e => e.type === 'cow');
      console.log(`      #${i + 1} ${op.a}-${op.b} r0=${two(nb.r0)} wait=${op.wait}s → ` +
        cows.map((c, k) => `c${k}${c.alive ? fmtPos(c) : '✝'}${T.isCowSafe(c) ? '✓' : ''}`).join(' ') +
        ` | done=${S.done} failed=${S.failed} kills=${S.kills} coins=${S.coinsGot}/${S.levelCoinValue}`);
    }
    if (S.done || S.failed) break;
  }
  return { done: S.done, failed: S.failed, stars: S.stars, coins: S.coinsGot, coinMax: S.levelCoinValue,
           kills: S.kills, reason: S.failReason };
}

/* 保底锚点：把狼按住（不咬人），每头牛连到最近的牧场木桩、r0 = R0_MIN，计run 若干秒 */
function fallbackAnchorRun(lv, seconds){
  T.loadLevel(lv);
  for (const e of S.entities){
    if (e.type === 'wolf'){ e.stunned = true; e.stunT = 1e9; e.vx = 0; e.vy = 0; e.targetId = 0; }
  }
  const posts = S.anchors.filter(a => a.kind === 'post');
  const cows = S.entities.filter(e => e.type === 'cow');
  for (const c of cows){
    let best = null, bd = Infinity;
    for (const p of posts){
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < bd){ bd = d; best = p; }
    }
    addBond(c.id, best.id, F.R0_MIN);
  }
  runFor(seconds);
  const alive = cows.filter(c => c.alive);
  return {
    allAlive: alive.length === cows.length,
    aliveN: alive.length, total: cows.length,
    allSafe: alive.length > 0 && alive.every(c => T.isCowSafe(c)),
    unsafe: alive.filter(c => !T.isCowSafe(c)).length,
    done: S.done, stars: S.stars, coins: S.coinsGot, kills: S.kills,
  };
}

/* ============================================================
   主流程
   ============================================================ */
const args = process.argv.slice(2);
const onlyLv = args.find(a => /^\d+$/.test(a));
const trace = args.includes('--trace');
const VIEWPORTS = [[390, 844], [1280, 800]];

console.log('== 1) 参考解回放（solution）==');
for (let lv = 0; lv < T.LEVELS.length; lv++){
  if (onlyLv !== undefined && +onlyLv !== lv) continue;
  for (const [W, H] of VIEWPORTS){
    setViewport(W, H);
    const r = replaySolution(lv, trace);
    ok(`[${W}x${H}] L${lv + 1} ${T.LEVELS[lv].name}: 参考解通关`, r.done && !r.failed,
      `done=${r.done} stars=${r.stars} coins=${r.coins}/${r.coinMax} kills=${r.kills}` + (r.failed ? ' reason=' + r.reason : ''));
    if (r.done){
      ok(`[${W}x${H}] L${lv + 1}: 参考解拿满 5 星 + 全部金币`, r.stars === 5 && r.coins === r.coinMax,
        `stars=${r.stars} coins=${r.coins}/${r.coinMax}`);
    }
  }
}

console.log('\n== 2) 保底锚点：狼不咬人时，仅靠「牛 → 最近牧场木桩 (r0=min)」==');
for (let lv = 0; lv < T.LEVELS.length; lv++){
  if (onlyLv !== undefined && +onlyLv !== lv) continue;
  for (const [W, H] of VIEWPORTS){
    setViewport(W, H);
    const r = fallbackAnchorRun(lv, 12);
    const needDone = !T.LEVELS[lv].minKills;   // 08 猎狼令还要求赶走 1 只狼，这里狼被按住，只检查全部牛安全
    ok(`[${W}x${H}] L${lv + 1}: 全部牛靠锚点进入牧场` + (needDone ? '并通关' : '（猎狼目标不参与此检查）'),
      r.aliveN === r.total && r.allSafe && (!needDone || r.done),
      `alive=${r.aliveN}/${r.total} unsafe=${r.unsafe} done=${r.done} stars=${r.stars} coins=${r.coins}`);
  }
}

if (onlyLv === undefined || +onlyLv === 4){
  console.log('\n== 3) 第 5 关专项：狼全被清空（晕在狼窝）+ 六牛在上半区，仅靠锚点弹簧仍可全进牧场 ==');
  for (const [W, H] of VIEWPORTS){
    setViewport(W, H);
    T.loadLevel(4);
    const cows = S.entities.filter(e => e.type === 'cow');
    const wolves = S.entities.filter(e => e.type === 'wolf');
    // 模拟“猎人把两狼都赶走”：两只狼都晕在狼窝
    for (const w of wolves){
      w.stunned = true; w.stunT = 1e9; w.x = w.homeX; w.y = w.homeY; w.vx = 0; w.vy = 0; w.targetId = 0;
    }
    // 六头牛全部放到上半区（y ≤ 0.46），分散开
    const upper = [
      { x: .12, y: .24 }, { x: .34, y: .20 }, { x: .56, y: .26 },
      { x: .78, y: .20 }, { x: .30, y: .42 }, { x: .70, y: .44 },
    ];
    cows.forEach((c, i) => { c.x = upper[i].x * W; c.y = upper[i].y * H; c.vx = 0; c.vy = 0; });
    const posts = S.anchors.filter(a => a.kind === 'post');
    cows.forEach((c) => {
      let best = null, bd = Infinity;
      for (const p of posts){ const d = Math.hypot(c.x - p.x, c.y - p.y); if (d < bd){ bd = d; best = p; } }
      addBond(c.id, best.id, F.R0_MIN);
    });
    runFor(12);
    const alive = cows.filter(c => c.alive);
    const trulyStunned = wolves.every(w => w.stunned);
    const safe = alive.every(c => T.isCowSafe(c));
    ok(`[${W}x${H}] L5 专项：无狼可用 + 全在上半区 → 锚点拉入牧场通关`,
      alive.length === 6 && safe && S.done && trulyStunned,
      `alive=${alive.length}/6 safe=${safe} done=${S.done} stars=${S.stars} coins=${S.coinsGot}`);
    // 小屋、中央障碍柱作为锚点也应当真实有效：连上后能把牛拉向锚点、移动牛群重心
    const testAnchorPull = (kind, cowIdx) => {
      T.loadLevel(4);
      for (const e of S.entities) if (e.type === 'wolf'){ e.stunned = true; e.stunT = 1e9; e.vx = 0; e.vy = 0; }
      const anchor = S.anchors.find(a => a.kind === kind);
      const cows = S.entities.filter(e => e.type === 'cow');
      const com = () => {
        let x = 0, y = 0;
        for (const c of cows){ x += c.x; y += c.y; }
        return { x: x / cows.length, y: y / cows.length };
      };
      const c0 = com();
      const cow = cows[cowIdx];
      const d0 = Math.hypot(cow.x - anchor.x, cow.y - anchor.y);
      addBond(cow.id, anchor.id, F.R0_MIN);
      runFor(3.5);
      const c1 = com();
      const d1 = Math.hypot(cow.x - anchor.x, cow.y - anchor.y);
      return { anchor, moved: Math.hypot(c1.x - c0.x, c1.y - c0.y), close: d0 - d1, d0 };
    };
    const rHut = testAnchorPull('hut', 4);    // 下方牛被拉向小屋
    const rRock = testAnchorPull('rock', 0);  // 左上牛被拉向中央障碍柱
    ok(`[${W}x${H}] L5 专项：小屋可作锚点把牛拉过去并移动重心`,
      rHut.anchor && rHut.close > rHut.d0 * 0.5 && rHut.moved > 8,
      `牛靠近 ${two(rHut.close)}px · 重心移动 ${two(rHut.moved)}px`);
    ok(`[${W}x${H}] L5 专项：中央障碍柱可作锚点把牛拉过去并移动重心`,
      rRock.anchor && rRock.close > rRock.d0 * 0.5 && rRock.moved > 8,
      `牛靠近 ${two(rRock.close)}px · 重心移动 ${two(rRock.moved)}px`);
  }
}

console.log(`\n==== 合计：${pass} 通过，${fail} 失败 ====`);
process.exit(fail ? 1 : 0);
