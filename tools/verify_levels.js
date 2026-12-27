/* ============================================================
   《原子之间 · 牧场》离线可解性验证脚本（Node，无第三方依赖）
   ------------------------------------------------------------
   规则：牧场内不设任何锚点。可连接的静态锚点只来自场地物体：
        障碍柱 / 猎人小屋 / 狼窝（关卡可选 posts 固定桩，也必须放在牧场外）。
   验证内容：
   1) 参考解回放：每关配置里的 solution 操作序列，在手机竖屏 390x844
      与桌面 1280x800 两种尺寸、固定种子下逐步施加真实物理，必须通关，
      且拿满 5 星 + 全部金币。
   2) 锚点位置不变量：任何锚点都不能落在牧场内 / 压到牧场圈；
      01、02 两关没有锚点（纯牛↔牛内力关），03~08 关的场地锚点齐全。
   3) 不依赖狼的保底路径：把所有狼按住（不咬人）后，仍能按 solution
      把全部牛送进牧场（说明不靠狼的外力/推动也有解）。
   4) 锚点真实有效：03~08 关里每种锚点（障碍柱 / 小屋 / 狼窝）都能被牛
      连接，并把牛拉过去、移动牛群重心。
   5) 第 5 关专项：狼全晕、被吃 1 头牛后，剩余存活牛仍能靠牛↔牛全部进牧场。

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
const SEED = process.env.SEED || '20261227';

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
  const EXPOSE = 'window.__t={state,CFG,LEVELS,loadLevel,resize,step,render,getEntity,isAnchor,isCowSafe,calcStars,coverageCount,checkEnd,driveOffWolf,dropEntity,refreshWolves,checkDeadlock,sliderToR0,r0ToSlider,bondKind};';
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
const cows = () => S.entities.filter(e => e.type === 'cow');
const stunAllWolves = () => {
  for (const e of S.entities){
    if (e.type === 'wolf'){ e.stunned = true; e.stunT = 1e9; e.vx = 0; e.vy = 0; e.targetId = 0; e.x = e.homeX; e.y = e.homeY; }
  }
};

/* 把选择器（cow0 / rock0 / hut0 / den0 / post0）解析成实际 id */
function resolveSel(L, sel){
  const m = /^([a-z]+)(\d+)$/.exec(sel);
  if (!m) throw new Error('无法解析选择器 ' + sel);
  const kind = m[1], idx = parseInt(m[2], 10);
  if (kind === 'cow'){
    const list = S.entities.filter(e => e.type === 'cow');
    if (!list[idx]) throw new Error('没有 cow' + idx);
    return list[idx].id;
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
function applyOp(L, op){
  return addBond(resolveSel(L, op.a), resolveSel(L, op.b), op.r0);
}

/* 参考解回放：逐步施加连接并运行真实物理 */
function replaySolution(lv, trace, opts){
  const L = T.LEVELS[lv];
  T.loadLevel(lv);
  if (opts && opts.stunWolves) stunAllWolves();
  if (trace) console.log(`    [${L.name}] 开始回放 ${opts && opts.stunWolves ? '（狼全晕）' : ''}参考解`);
  for (let i = 0; i < (L.solution || []).length; i++){
    const op = L.solution[i];
    const nb = applyOp(L, op);
    runFor(op.wait || 2.2);
    if (trace){
      console.log(`      #${i + 1} ${op.a}-${op.b} r0=${two(nb.r0)} wait=${op.wait}s → ` +
        cows().map((c, k) => `c${k}${c.alive ? fmtPos(c) : '✝'}${T.isCowSafe(c) ? '✓' : ''}`).join(' ') +
        ` | done=${S.done} failed=${S.failed} kills=${S.kills} coins=${S.coinsGot}/${S.levelCoinValue}`);
    }
    if (S.done || S.failed) break;
  }
  const alive = cows().filter(c => c.alive);
  return {
    done: S.done, failed: S.failed, stars: S.stars, coins: S.coinsGot, coinMax: S.levelCoinValue,
    kills: S.kills, reason: S.failReason, aliveN: alive.length, total: cows().length,
    allSafe: alive.length > 0 && alive.every(c => T.isCowSafe(c)),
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

console.log('\n== 2) 锚点位置不变量：牧场内 / 牧场圈上没有任何锚点 ==');
{
  let noOverlap = true, detail = '';
  for (let lv = 0; lv < T.LEVELS.length; lv++){
    if (onlyLv !== undefined && +onlyLv !== lv) continue;
    for (const [W, H] of VIEWPORTS){
      setViewport(W, H);
      T.loadLevel(lv);
      for (const a of S.anchors){
        for (const p of S.pastures){
          if (Math.hypot(a.x - p.x, a.y - p.y) < p.r + a.r){
            noOverlap = false; detail += ` L${lv + 1}:${a.kind}@${W}`;
          }
        }
      }
      const kinds = new Set(S.anchors.map(a => a.kind));
      const expectAnchor = lv >= 2;   // 01、02 为纯牛↔牛内力关
      ok(`[${W}x${H}] L${lv + 1}: ${expectAnchor ? '场地锚点齐全且都在牧场外' : '没有锚点（纯内力关）'}`,
        expectAnchor ? (kinds.size > 0 && !kinds.has('post')) : S.anchors.length === 0,
        expectAnchor ? '锚点=' + [...kinds].join(',') : '锚点数=' + S.anchors.length);
    }
  }
  ok('所有关卡、两种尺寸下：没有任何锚点落在牧场圈内或压到牧场圈', noOverlap, detail.trim());

  // 出生点检查：没有牛一开始就在牧场里；没有金币/钻石在出生瞬间就被拾取
  let spawnOk = true, spawnDetail = '';
  for (let lv = 0; lv < T.LEVELS.length; lv++){
    if (onlyLv !== undefined && +onlyLv !== lv) continue;
    for (const [W, H] of VIEWPORTS){
      setViewport(W, H);
      T.loadLevel(lv);
      for (const c of cows()){
        if (T.isCowSafe(c)){ spawnOk = false; spawnDetail += ` L${lv + 1}:cowInPasture@${W}`; }
        for (const item of S.coins){
          const reach = c.r + item.r * 0.8;
          if (Math.hypot(c.x - item.x, c.y - item.y) <= reach + 2){
            spawnOk = false; spawnDetail += ` L${lv + 1}:${item.type}@${W}`;
          }
        }
      }
    }
  }
  ok('出生时不白拿：所有关卡两种尺寸下，没有牛出生在牧场内，也没有奖励落在出生拾取半径内', spawnOk, spawnDetail.trim());

  // 空转 1.5 秒（不建任何连接）：牛不能自己漂进牧场、不能白拿奖励，也不能自动通关
  let idleOk = true, idleDetail = '';
  for (let lv = 0; lv < T.LEVELS.length; lv++){
    if (onlyLv !== undefined && +onlyLv !== lv) continue;
    for (const [W, H] of VIEWPORTS){
      setViewport(W, H);
      T.loadLevel(lv);
      runFor(1.5);
      if (S.done || S.failed || S.coinsGot > 0 || cows().some(c => T.isCowSafe(c))){
        idleOk = false;
        idleDetail += ` L${lv + 1}@${W}(safe=${cows().filter(c => T.isCowSafe(c)).length},coins=${S.coinsGot},done=${S.done})`;
      }
    }
  }
  ok('空转 1.5 秒不会自动进牧场 / 白拿奖励 / 自动通关', idleOk, idleDetail.trim());
}

console.log('\n== 3) 不依赖狼的保底路径：把所有狼按住后，仍能按 solution 把牛全部送进牧场 ==');
for (let lv = 0; lv < T.LEVELS.length; lv++){
  if (onlyLv !== undefined && +onlyLv !== lv) continue;
  for (const [W, H] of VIEWPORTS){
    setViewport(W, H);
    const r = replaySolution(lv, trace, { stunWolves: true });
    const needDone = !T.LEVELS[lv].minKills;   // 08 猎狼令还要求赶走 1 只狼，这里狼被按住，只检查全部牛安全
    ok(`[${W}x${H}] L${lv + 1}: 无狼可用时仍能全部进入牧场` + (needDone ? '并通关' : '（猎狼目标不参与此检查）'),
      r.aliveN === r.total && r.allSafe && (!needDone || r.done),
      `alive=${r.aliveN}/${r.total} safe=${r.allSafe} done=${r.done} stars=${r.stars} coins=${r.coins}/${r.coinMax}`);
    if (needDone){
      ok(`[${W}x${H}] L${lv + 1}: 无狼可用时也是 5 星 + 全部金币`, r.stars === 5 && r.coins === r.coinMax,
        `stars=${r.stars} coins=${r.coins}/${r.coinMax}`);
    }
  }
}

console.log('\n== 4) 锚点真实有效：每种场地锚点都能被牛连接并把牛拉过去、移动重心 ==');
for (let lv = 0; lv < T.LEVELS.length; lv++){
  if (onlyLv !== undefined && +onlyLv !== lv) continue;
  for (const [W, H] of VIEWPORTS){
    setViewport(W, H);
    T.loadLevel(lv);
    const kinds = [...new Set(S.anchors.map(a => a.kind))];
    for (const kind of kinds){
      T.loadLevel(lv);
      stunAllWolves();
      const anchor = S.anchors.find(a => a.kind === kind);
      const list = cows();
      let cow = list[0], bd = Infinity;
      for (const c of list){ const d = Math.hypot(c.x - anchor.x, c.y - anchor.y); if (d < bd){ bd = d; cow = c; } }
      const com = () => {
        let x = 0, y = 0;
        for (const c of list){ x += c.x; y += c.y; }
        return { x: x / list.length, y: y / list.length };
      };
      const c0 = com();
      const d0 = Math.hypot(cow.x - anchor.x, cow.y - anchor.y);
      addBond(cow.id, anchor.id, F.R0_MIN);
      runFor(3.5);
      const c1 = com();
      const d1 = Math.hypot(cow.x - anchor.x, cow.y - anchor.y);
      const moved = Math.hypot(c1.x - c0.x, c1.y - c0.y);
      const closed = d0 - d1;
      const label = { rock: '障碍柱', hut: '小屋', den: '狼窝', post: '固定桩' }[kind] || kind;
      ok(`[${W}x${H}] L${lv + 1}: ${label}可作锚点，把牛拉过去并移动重心`,
        closed > d0 * 0.4 && moved > 5,
        `牛靠近 ${two(closed)}px（原距 ${two(d0)}）· 重心移动 ${two(moved)}px`);
    }
  }
}

if (onlyLv === undefined || +onlyLv === 4){
  console.log('\n== 5) 第 5 关专项：狼全晕 + 被吃 1 头牛 → 完整的两对仍能进牧场；落单牛无法进圈时给出「缺少外力」提示与重试/刷新入口 ==');
  for (const [W, H] of VIEWPORTS){
    setViewport(W, H);
    T.loadLevel(4);
    stunAllWolves();
    const list = cows();
    // 模拟右对里的 cow5 被狼吃了：剩下 cow4 落单，左对 / 中对仍完整
    const lost = list[5];
    lost.alive = false;
    T.dropEntity(lost);
    const L = T.LEVELS[4];
    applyOp(L, { a: 'cow0', b: 'cow1', r0: 'min' }); runFor(2.4);
    applyOp(L, { a: 'cow2', b: 'cow3', r0: 'min' }); runFor(2.4);
    const intactSafe = [list[0], list[1], list[2], list[3]].every(c => c.alive && T.isCowSafe(c));
    const loneOutside = list[4].alive && !T.isCowSafe(list[4]);
    ok(`[${W}x${H}] L5 专项：损失 1 头牛后，两对完整的牛仍能进入各自牧场`,
      intactSafe && loneOutside,
      list.map((c, k) => `c${k}${c.alive ? fmtPos(c) + (T.isCowSafe(c) ? '✓' : '✗') : '✝'}`).join(' '));
    // 落单牛留在场外、没有外力连接、狼全晕、质心不再推进 → 应弹出「缺少外力」提示条
    runFor(9);
    const dlShown = globalThis.__els.deadlock && globalThis.__els.deadlock.classList.contains('show');
    ok(`[${W}x${H}] L5 专项：落单牛无法进圈时不静默卡住 → 弹出缺少外力提示条（含刷新狼群 / 重试本关）`,
      !!dlShown && !globalThis.__els.dlWolf.classList.contains('hide') && /缺少外力/.test(globalThis.__els.dlText.innerHTML),
      'shown=' + !!dlShown);
    globalThis.__el('dlRetry').click();
    ok(`[${W}x${H}] L5 专项：点「重试本关」→ 立即恢复初始状态、提示收起`,
      S.bonds.length === 0 && !S.done && !S.failed && !globalThis.__els.deadlock.classList.contains('show'));
  }
}

console.log(`\n==== 合计：${pass} 通过，${fail} 失败 ====`);
process.exit(fail ? 1 : 0);
