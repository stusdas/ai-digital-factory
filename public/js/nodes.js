// ===========================================================================
//  nodes.js —— 6 个工位的交互
//  节点 1：与 AI 客户对话挖需求 → 生成需求文档
//  节点 2~5：AI 生成成果物 + 一道判断题（AI 评估学生的判断）
//  节点 6：AI 客户验收 → 实训评价画像
//  贯穿始终：学生每一步的真实行为 → 喂给岗位能力画像。
// ===========================================================================

import { state, logBehavior, contextSoFar } from './state.js';
import { NODES, REQ_SLOTS, LEARN, SYLLABUS, cnNum } from './data.js';
import { api } from './api.js';
import { renderMarkdown, enhance } from './markdown.js';
import { award, openPortrait } from './portrait.js';

const $ = (id) => document.getElementById(id);
const content = () => $('node-content');
const floatingUI = () => $('node-floating-ui');

// 每个工位关联的"主能力维度"（用于学习探究的小额加分）
const NODE_DIM = { 1: 'req', 2: 'design', 3: 'design', 4: 'ai', 5: 'deliver', 6: 'deliver' };

let local = {}; // 当前工位的临时状态，每次进入工位时重置

// ---------------------------------------------------------------------------
//  入口
// ---------------------------------------------------------------------------
export function openNode(id) {
  state.current = id;
  local = {};
  clearFloatingUI();
  $('home').hidden = true;
  $('node-page').hidden = false;
  window.scrollTo(0, 0);
  const n = NODES[id - 1];
  if (n.kind === 'requirements') renderNode1(n);
  else if (n.id === 2) renderNode2(n);
  else if (n.id === 5) renderNode5(n);
  else if (n.kind === 'acceptance') renderNode6(n);
  else renderGenerateNode(n);
  playIntro(n); // 叠一层"砸字"开场动画，内容已在底下就绪
}

// 进入工位时的开场动画：大字砸进页面，一眼看懂"这步把什么变成什么"
function playIntro(n) {
  const old = document.getElementById('node-intro');
  if (old) old.remove();
  const o = document.createElement('div');
  o.id = 'node-intro';
  o.innerHTML = `
    <div class="ni-inner">
      <div class="ni-step">工位 0${n.id} · ${n.role}</div>
      <div class="ni-flow">
        <span class="ni-word ni-from">${n.intro.from}</span>
        <span class="ni-arrow">→</span>
        <span class="ni-word ni-to">${n.intro.to}</span>
      </div>
      <div class="ni-sub">${n.intro.sub}</div>
    </div>`;
  document.body.appendChild(o);
  let gone = false;
  const close = () => { if (gone) return; gone = true; o.classList.add('gone'); setTimeout(() => o.remove(), 420); };
  o.addEventListener('click', close);
  // 动画约 1.8s 走完 → 再稳稳停留约 2s → 自动淡出（点击可随时跳过）
  setTimeout(close, 3800);
}

// ---------------------------------------------------------------------------
//  通用片段
// ---------------------------------------------------------------------------
function headHTML(n) {
  return `<div class="node-head">
    <div class="role-tag">工位 0${n.id} · ${n.role}</div>
    <h1>${n.title}</h1>
    <p class="lead">${n.task}</p>
  </div>`;
}

function learnZoneHTML(nodeId) {
  const syllabus = learningSyllabus(nodeId);
  if (syllabus) return syllabusHTML(nodeId);
  // 有课程目录的工位（如需求分析）：渲染"像课本一样分章节"的目录。
  if (SYLLABUS[nodeId]) return syllabusHTML(nodeId);
  // 其余工位：保留轻量"知识清单"卡片。
  const cards = LEARN[nodeId] || [];
  const disc = NODES[nodeId - 1]?.intro?.from || '知识';
  return `<div class="learn-zone">
    <div class="learn-zone-head">${disc} · 知识清单 —— 想懂哪条，点哪条（可选）</div>
    ${cards.map((c, i) => `
      <div class="learn" data-i="${i}" tabindex="0" role="button" aria-expanded="false">
        <h4><span>${c.title}</span><span class="chev">展开 ▾</span></h4>
        <p class="why">${c.why}</p>
        <div class="body">${c.body}</div>
      </div>`).join('')}
  </div>`;
}

// ---- 课程目录：速通版 / 详细版（像课本一样分章节）----
const GENERATED_SYLLABUS = {};
const SYLLABUS_META = {
  2: { discipline: 'MVP 规划', en: 'MVP Planning' },
  3: { discipline: '架构设计', en: 'Architecture Design' },
  4: { discipline: '编码实现', en: 'Coding Implementation' },
  5: { discipline: '部署上线', en: 'Deployment' },
  6: { discipline: '客户验收', en: 'Acceptance' },
};

function plainText(html) {
  return String(html || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

function learningSyllabus(nodeId) {
  if (SYLLABUS[nodeId]) return SYLLABUS[nodeId];
  const cards = LEARN[nodeId] || [];
  if (!cards.length) return null;
  if (GENERATED_SYLLABUS[nodeId]) return GENERATED_SYLLABUS[nodeId];

  const node = NODES[nodeId - 1];
  const meta = SYLLABUS_META[nodeId] || { discipline: node?.title || '岗位知识', en: 'Role Knowledge' };
  const fastSections = cards.map((c, i) => ({
    id: `n${nodeId}-fast-${i + 1}`,
    title: plainText(c.title),
  }));
  const fullChapters = cards.map((c, i) => ({
    n: i + 1,
    title: plainText(c.title),
    sections: [
      { id: `n${nodeId}-full-${i + 1}-why`, title: '为什么要学' },
      { id: `n${nodeId}-full-${i + 1}-core`, title: '核心概念' },
      { id: `n${nodeId}-full-${i + 1}-practice`, title: `项目中怎么用` },
    ],
  }));

  GENERATED_SYLLABUS[nodeId] = {
    discipline: meta.discipline,
    en: meta.en,
    intro: `${node?.title || '本工位'}的岗位知识可以先速通，也可以按完整体系展开学。你想学多深，自己定。`,
    tracks: {
      fast: {
        key: 'fast',
        label: '速通版',
        meta: `${fastSections.length} 节 · 够你完成本工位`,
        pitch: '先抓住本工位必须用到的判断方法，够你马上回到项目里继续推进。',
        chapters: [
          { n: 1, title: `${meta.discipline}速通`, sections: fastSections },
        ],
      },
      full: {
        key: 'full',
        label: '详细版',
        meta: `${fullChapters.length} 章 · 岗位完整知识体系`,
        pitch: '按岗位能力拆成完整学习路径，适合课后系统补齐方法、概念和项目应用。',
        chapters: fullChapters,
      },
    },
  };
  return GENERATED_SYLLABUS[nodeId];
}

function syllabusHTML(nodeId) {
  const sy = learningSyllabus(nodeId);
  const tracks = [sy.tracks.fast, sy.tracks.full];
  const chaptersFor = (t) => `
    <div class="syl-chapters" data-track="${t.key}"${t.key === 'fast' ? '' : ' hidden'}>
      ${t.chapters.map((ch) => `
        <div class="chapter" data-ch="${ch.n}">
          <button class="chapter-head" aria-expanded="false">
            <span class="ch-no">${cnNum(ch.n)}</span>
            <span class="ch-main"><span class="ch-title">第${cnNum(ch.n)}章 · ${ch.title}</span>
              <span class="ch-meta">${ch.sections.length} 节</span></span>
            <span class="ch-chev" aria-hidden="true">▾</span>
          </button>
          <div class="chapter-body" hidden>
            ${ch.sections.map((s) => `
              <button class="lesson-link" data-sid="${s.id}" data-ch="${ch.n}" data-track="${t.key}">
                <span class="ll-title">${s.title}</span><span class="ll-go" aria-hidden="true">→</span>
              </button>`).join('')}
          </div>
        </div>`).join('')}
    </div>`;

  return `<section class="syllabus" data-node="${nodeId}">
    <div class="syl-head">
      <div class="syl-kicker">${sy.discipline} · ${sy.en} · 课程目录</div>
      <h2 class="syl-h">想学多深，<em>你自己定</em></h2>
      <p class="syl-intro">${sy.intro}</p>
    </div>
    <div class="track-switch" role="tablist" aria-label="学习深度">
      ${tracks.map((t, i) => `
        <button class="track-tab${i === 0 ? ' on' : ''}" role="tab" data-track="${t.key}" aria-selected="${i === 0}">
          <span class="tt-label">${t.label}</span>
          <span class="tt-meta">${t.meta}</span>
          <span class="tt-pitch">${t.pitch}</span>
        </button>`).join('')}
    </div>
    ${tracks.map(chaptersFor).join('')}
  </section>`;
}

function wireSyllabus(root, nodeId) {
  const syl = root.querySelector('.syllabus');
  if (!syl) return;

  // 切换 速通版 / 详细版
  syl.querySelectorAll('.track-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const key = tab.dataset.track;
      syl.querySelectorAll('.track-tab').forEach((t) => {
        const on = t === tab;
        t.classList.toggle('on', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      syl.querySelectorAll('.syl-chapters').forEach((c) => { c.hidden = c.dataset.track !== key; });
      logBehavior(`查看了需求分析「${key === 'fast' ? '速通版' : '详细版'}」课程目录`);
    });
  });

  // 展开/收起章节
  syl.querySelectorAll('.chapter-head').forEach((head) => {
    head.addEventListener('click', () => {
      const open = head.getAttribute('aria-expanded') === 'true';
      head.setAttribute('aria-expanded', open ? 'false' : 'true');
      head.parentElement.classList.toggle('open', !open);
      head.parentElement.querySelector('.chapter-body').hidden = open;
    });
  });

  // 点章节小节 → 跳转独立学习页
  syl.querySelectorAll('.lesson-link').forEach((link) => {
    link.addEventListener('click', () => {
      openLesson(nodeId, link.dataset.track, +link.dataset.ch, link.dataset.sid);
    });
  });
}

function wireLearn(root, nodeId) {
  wireSyllabus(root, nodeId);
  root.querySelectorAll('.learn').forEach((card) => {
    card.addEventListener('click', () => {
      const open = card.classList.toggle('open');
      card.setAttribute('aria-expanded', open ? 'true' : 'false');
      card.querySelector('.chev').textContent = open ? '收起 ▴' : '展开 ▾';
      if (open && !card.dataset.read) {
        card.dataset.read = '1';
        const title = card.querySelector('h4 span').textContent;
        logBehavior(`主动点开学习资料：《${title}》`);
        award({ [NODE_DIM[nodeId]]: 3 }, '主动探究知识', false);
      }
    });
  });
}

// ---- 章节学习页（独立页面，正文暂留空：内容建设中）----
function openLesson(nodeId, trackKey, chN, sid) {
  const sy = learningSyllabus(nodeId);
  const track = sy.tracks[trackKey];
  const chapter = track.chapters.find((c) => c.n === chN);
  const section = chapter?.sections.find((s) => s.id === sid);
  if (!section) return;

  logBehavior(`点开学习章节：${sy.discipline} · 第${cnNum(chN)}章《${section.title}》`);
  award({ [NODE_DIM[nodeId]]: 2 }, '主动探究知识', false);

  $('node-page').hidden = true;
  $('home').hidden = true;
  const lp = $('lesson-page');
  lp.hidden = false;
  window.scrollTo(0, 0);
  $('lesson-content').innerHTML = `
    <div class="lesson">
      <div class="lesson-crumb">${sy.discipline} · ${track.label} · 第${cnNum(chN)}章 ${chapter.title}</div>
      <h1 class="lesson-title">${section.title}</h1>
      <div class="lesson-placeholder">
        <div class="lp-mark">✎</div>
        <p class="lp-lead">本节内容正在建设中</p>
        <p class="lp-sub">这里将放这一节的讲解、示例和动手练习。你可以先回到工位，继续用 AI 把活儿跑通——想深入时再回来。</p>
      </div>
      <button class="lesson-resume" id="lesson-resume">← 回到工位，继续实训</button>
    </div>`;
  $('lesson-resume').addEventListener('click', () => closeLesson(nodeId));
}

function closeLesson() {
  $('lesson-page').hidden = true;
  $('node-page').hidden = false;
  window.scrollTo(0, 0);
}

export { closeLesson };

function loadingHTML(text) {
  return `<div class="loading"><span class="spinner"></span>${text}</div>`;
}

function errHTML(msg) {
  return `<div class="err-box">出错了：${msg}<br>（如果是网络/Key 问题，可检查 .env 里的 DEEPSEEK_API_KEY，或先用演示模式体验。）</div>`;
}

function artifactHTML(tag, mdHtml) {
  return `<div class="artifact">
    <div class="artifact-head"><span>AI 生成的成果物</span><span class="tag">${tag}</span></div>
    <div class="artifact-body"><div class="md">${mdHtml}</div></div>
  </div>`;
}

function showCompletion(n, afterEl) {
  const div = document.createElement('div');
  div.className = 'complete';
  div.innerHTML = `<div class="info">✓ 工位 0${n.id}《${n.title}》完成</div>
    <div>
      <button class="ghost back-flow" style="background:none;border:1px solid var(--line-2);color:var(--ink-2);margin-right:8px;padding:11px 18px;border-radius:2px;cursor:pointer">返回流水线</button>
      ${n.id < 6 ? `<button class="next-node">进入下一工位 →</button>` : `<button class="next-node">查看实训评价画像 →</button>`}
    </div>`;
  afterEl.appendChild(div);
  div.querySelector('.back-flow').addEventListener('click', goHome);
  div.querySelector('.next-node').addEventListener('click', () => {
    if (n.id < 6) openNode(n.id + 1);
    else { goHome(); openPortrait(); }
  });
}

function finishNode(id) {
  state.completed.add(id);
  document.dispatchEvent(new CustomEvent('factory:completed'));
}

export function goHome() {
  clearFloatingUI();
  $('node-page').hidden = true;
  $('home').hidden = false;
  document.dispatchEvent(new CustomEvent('factory:home'));
  window.scrollTo(0, 0);
}

function clearFloatingUI() {
  const ui = floatingUI();
  if (ui) ui.innerHTML = '';
}

function scrollIntoWork(el) {
  if (!el) return;
  setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
}

// ===========================================================================
//  节点 1：客户需求（对话挖需求 → 生成需求文档）
// ===========================================================================
const N1_STEPS = [
  { k: 1, label: '了解用户需求' },
  { k: 2, label: '用 AI 细化需求' },
  { k: 3, label: '产出需求文档' },
];

function node1StepperHTML(phase) {
  return `<div class="n2-stepper" aria-label="客户需求进度">
    ${N1_STEPS.map((s, i) => `
      <div class="n2-step ${phase === s.k ? 'on' : phase > s.k ? 'done' : ''}">
        <span class="n2-dot">${s.k}</span><span>${s.label}</span>
      </div>
      ${i < N1_STEPS.length - 1 ? '<span class="n2-arrow">-></span>' : ''}
    `).join('')}
  </div>`;
}

function setNode1Stepper(phase) {
  const ui = floatingUI();
  if (!ui) return;
  ui.innerHTML = `<div id="n1-stepper-wrap" class="floating-stepper">${node1StepperHTML(phase)}</div>`;
}

function updateNode1Stepper(phase) {
  const wrap = $('n1-stepper-wrap');
  if (wrap) wrap.innerHTML = node1StepperHTML(phase);
}

function renderNode1(n) {
  local = { history: [], gotKeys: new Set(), started: false, mode: null, docDone: false };
  content().innerHTML = `
    ${headHTML(n)}

    <p class="brief-lite">本工位模拟真实客户访谈：张老师想做这个小程序，但他说不清到底要啥。<b>这一步，你想怎么进入仿真？</b><span class="brief-mini">（选错也能随时换）</span></p>

    <div class="split-paths" id="acts">
      <button class="path-card path-do" data-m="ask">
        <div class="pc-content">
          <span class="pc-tag">✦ 仿真实训</span>
          <span class="pc-title">进入仿真工位</span>
          <span class="pc-desc">进入客户访谈场景，通过与 AI 客户沟通，完成需求澄清任务。</span>
        </div>
        <div class="pc-action">进入工位 →</div>
      </button>
      <button class="path-card path-learn" data-m="learn">
        <div class="pc-content">
          <span class="pc-tag">岗位知识补给</span>
          <span class="pc-title">补一补岗位知识</span>
          <span class="pc-desc">我还不太懂，先补一下需求澄清岗位需要用到的知识体系。</span>
        </div>
        <div class="pc-action">查看知识 →</div>
      </button>
    </div>
    <div id="path"></div>`;

  content().querySelectorAll('#acts .path-card').forEach((b) => {
    b.addEventListener('click', () => chooseN1(b.dataset.m));
  });
}

function chooseN1(m) {
  local.mode = m;
  content().querySelectorAll('#acts button').forEach((b) => b.classList.toggle('chosen', b.dataset.m === m));
  if (m === 'ask') pathAsk();
  else if (m === 'fast') pathFast();
  else pathLearn();
}

function pathAsk() {
  setNode1Stepper(1);
  $('path').innerHTML = `
    <div class="dialogue">
      <div class="d-head"><span class="live">客户在线 · 张老师</span><button id="chat-fast" class="btn-fast" title="偷懒通道：让 AI 帮你出初稿">没头绪？让 AI 代劳 ⚡</button></div>
      <div class="chat-log" id="chat-log"></div>
      <div class="input-row">
        <input id="chat-in" placeholder="向客户提问，例如：这个系统主要在手机上用还是电脑上？" autocomplete="off" />
        <button id="chat-send">追问</button>
      </div>
      <div class="hint">例如：这个系统主要在手机上用还是电脑上？大概什么时候需要做好？</div>
    </div>
    <div class="track">
      <div class="track-head"><span>关键信息（挖满 4 个即可完成访谈）</span><span class="score">挖到 <span id="key-score">0</span>/4</span></div>
      <div class="track-list" id="track-list"></div>
    </div>
    <div id="n1-doc"></div>
    <div class="complete">
      <div class="info">挖到 <b id="cb-keys">0</b>/4 个关键信息后，可开始梳理底层需求</div>
      <button class="gen-btn" id="gen-doc" disabled>▶ 结束访谈，整理需求</button>
    </div>`;

  renderTrack();
  $('chat-send').addEventListener('click', sendN1);
  $('chat-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendN1(); });
  $('gen-doc').addEventListener('click', genRequirementsDoc);
  if ($('chat-fast')) $('chat-fast').addEventListener('click', pathFast);

  // 让 AI 客户先开场（kickoff 不计分）
  kickoffChat('client_requirements',
    '（我是来帮你做软件的工程师，先跟你了解需求。请你作为张老师，用比较模糊、口语的话开个场，说说你想做啥，先别一次说太细。）');
  scrollIntoWork($('path'));
}

function addMsg(side, who, text) {
  const log = $('chat-log');
  if (!log) return null;
  const d = document.createElement('div');
  d.className = 'bubble ' + side;
  d.innerHTML = `<span class="who">${who}</span>${escapeHtml(text)}`;
  log.appendChild(d);
  log.scrollTop = log.scrollHeight;
  return d;
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function kickoffChat(role, kickoff) {
  local.history.push({ role: 'user', content: kickoff });
  const thinking = addMsg('ai thinking', '张老师', '正在输入…');
  try {
    const data = await api.chat(role, local.history);
    thinking?.remove();
    addMsg('ai', '张老师', data.reply);
    // 存完整 JSON 而非纯文字 reply：保持对话历史与"JSON 模式"一致，
    // 否则多轮后 DeepSeek 会因前后矛盾而返回空白/纯文字，导致解析失败。
    local.history.push({ role: 'assistant', content: JSON.stringify(data) });
    local.started = true;
  } catch (e) {
    thinking?.remove();
    addMsg('ai', '系统', '连接出错了：' + e.message);
  }
}

async function sendN1() {
  const inp = $('chat-in');
  const q = inp.value.trim();
  if (!q || local.busy) return;
  inp.value = '';
  addMsg('you', '我', q);
  local.history.push({ role: 'user', content: q });
  local.busy = true;
  const thinking = addMsg('ai thinking', '张老师', '正在输入…');
  try {
    const data = await api.chat('client_requirements', local.history);
    thinking?.remove();
    addMsg('ai', '张老师', data.reply);
    // 存完整 JSON 而非纯文字 reply：保持对话历史与"JSON 模式"一致，
    // 否则多轮后 DeepSeek 会因前后矛盾而返回空白/纯文字，导致解析失败。
    local.history.push({ role: 'assistant', content: JSON.stringify(data) });

    // 计分 + 关键信息追踪（基于 AI 的真实评估）
    award(data.dims, data.quality === 'good' ? '问到了关键点' : '提问了，但没问到点上', data.quality !== 'good');
    (data.newlyCovered || []).forEach((k) => {
      if (REQ_SLOTS.some((s) => s.k === k)) local.gotKeys.add(k);
    });
    if (data.quality === 'good') logBehavior(`需求阶段精准追问，问清了：${(data.newlyCovered || []).join('、') || '关键点'}`);
    renderTrack();
    if (local.gotKeys.size >= 4) $('gen-doc').disabled = false;
  } catch (e) {
    thinking?.remove();
    addMsg('ai', '系统', '出错了：' + e.message);
  } finally {
    local.busy = false;
  }
}

function renderTrack() {
  const list = $('track-list');
  if (!list) return;
  list.innerHTML = '';
  REQ_SLOTS.forEach((s) => {
    const got = local.gotKeys.has(s.k);
    const d = document.createElement('div');
    d.className = 'track-item' + (got ? ' got' : '');
    d.innerHTML = `<span class="ic"></span><span>${s.label}</span>`;
    list.appendChild(d);
  });
  const score = local.gotKeys.size;
  if ($('key-score')) $('key-score').textContent = score;
  if ($('cb-keys')) $('cb-keys').textContent = score;
}

function typeWriter(element, text, speed = 30) {
  return new Promise(resolve => {
    let i = 0;
    element.innerHTML = '';
    function type() {
      if (i < text.length) {
        element.innerHTML += text.charAt(i);
        i++;
        setTimeout(type, speed);
      } else {
        resolve();
      }
    }
    type();
  });
}

// 节点 1 阶段 2：用户提交完多选防坑设计后，会进入【无尽拷问】模式；
// 一直提问，直到用户主动点"结束需求分析"才把累计问答喂给 AI 产出文档。
let quizHistory = [];

async function genRequirementsDoc() {
  if (!local.phase2Done) {
    const btn = $('gen-doc');
    if (btn) btn.disabled = true;
    const target = $('n1-doc');
    updateNode1Stepper(2);

    target.innerHTML = `
      <div class="decision phase2-card" style="margin-top:20px; border-color:var(--ai-edge); background:var(--ai-soft);">
        <div class="label" style="color:var(--ai);">用 AI 细化需求 · 多选防坑</div>
        <div class="q" id="p2-q-text" style="min-height: 50px;"></div>
        <div class="opt-list" style="display:none;" id="p2-opts">
          <div class="opt checkbox" data-id="claim_auth" tabindex="0" role="button"><span class="box"></span><div class="o-text"><div class="o-label">【防冒领】认领物品时的身份核实流程设计</div><div class="o-hint">防止贵重物品被假冒失主领走</div></div></div>
          <div class="opt checkbox" data-id="privacy" tabindex="0" role="button"><span class="box"></span><div class="o-text"><div class="o-label">【隐私安全】发布者联系方式的安全隐藏机制</div><div class="o-hint">避免电话被随意抓取</div></div></div>
          <div class="opt checkbox" data-id="anti_spam" tabindex="0" role="button"><span class="box"></span><div class="o-text"><div class="o-label">【异常风控】防止发帖刷屏/微商广告的限制策略</div><div class="o-hint">维护平台内容质量</div></div></div>
          <div class="opt checkbox" data-id="theme" tabindex="0" role="button"><span class="box"></span><div class="o-text"><div class="o-label">【界面细节】列表页按钮用什么颜色、用不用圆角</div><div class="o-hint">UI 视觉美化</div></div></div>
        </div>
        <div class="d-foot" style="display:none;" id="p2-foot"><button id="btn-p2-submit" disabled>提交答案</button></div>
      </div>
    `;

    target.scrollIntoView({ behavior: 'smooth', block: 'start' });

    const text = "大方向摸清楚了，但客户不懂技术，坑全得咱们填。在出正式文档前考考你：如果你是主责工程师，为了避免项目上线后出大事故，下面哪些隐藏的‘防坑设计’是你必须写进需求里的？（多选）";
    await typeWriter($('p2-q-text'), text, 30);

    $('p2-opts').style.display = 'flex';
    $('p2-foot').style.display = 'flex';

    const opts = target.querySelectorAll('.opt.checkbox');
    opts.forEach(opt => {
      opt.addEventListener('click', () => {
        opt.classList.toggle('sel');
        $('btn-p2-submit').disabled = target.querySelectorAll('.opt.sel').length === 0;
      });
      opt.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opt.click(); }
      });
    });

    // 提交多选后，进入【无尽拷问】模式，不再直接生成文档。
    $('btn-p2-submit').addEventListener('click', () => {
      const labels = Array.from(target.querySelectorAll('.opt.checkbox.sel'))
        .map((o) => o.querySelector('.o-label').textContent.trim());
      quizHistory = [{
        role: 'user',
        content: '（学生刚结束节点 1 的客户对话，先做了一轮多选防坑设计。请把这一轮结果当成开场，' +
                 '用一句话简单回应后，立刻抛出下一个完全不同的具体技术防坑问题，不要给反馈。' +
                 '本轮学生勾选的设计：' + labels.join('；') + '）',
      }];
      local.phase2Done = true;
      startPhase3EndlessQuiz();
    });
    return;
  }
}

async function startPhase3EndlessQuiz() {
  const target = $('n1-doc');
  target.innerHTML = `
    <div class="decision phase3-card" style="margin-top:20px; border-color:var(--ai-edge); background:var(--ai-soft);">
      <div class="label" style="color:var(--ai);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <span>用 AI 细化需求 · 无尽拷问</span>
        <button id="btn-p3-end" style="background:var(--brand);color:#fff;border:none;padding:6px 14px;font-size:13px;border-radius:4px;cursor:pointer;font-weight:600;">结束需求分析，生成文档</button>
      </div>
      <div class="q-hint" style="font-size:12.5px;color:var(--muted);margin:6px 0 12px;">AI 架构导师会一直抛出新的防坑问题，直到你主动结束。已答 <b id="p3-count">0</b> 题。</div>
      <div id="p3-content"></div>
    </div>
  `;
  $('btn-p3-end').addEventListener('click', () => {
    $('btn-p3-end').disabled = true;
    $('btn-p3-end').textContent = '正在生成文档…';
    doGenReqDoc();
  });
  await fetchNextQuiz();
}

async function fetchNextQuiz() {
  const container = $('p3-content');
  if (!container) return;
  container.innerHTML = loadingHTML('导师正在思考下一个致命问题…');
  try {
    const data = await api.chat('ai_mentor_quiz', quizHistory);
    quizHistory.push({ role: 'assistant', content: JSON.stringify(data) });

    const fbHTML = data.feedback
      ? `<div style="margin-bottom:14px;color:var(--brand);font-weight:bold;font-size:13.5px;background:var(--surface);padding:10px 12px;border-radius:6px;border-left:4px solid var(--brand);line-height:1.6;">${escapeHtml(data.feedback)}</div>`
      : '';
    const optsHTML = (data.options || []).map((o) => `
      <div class="opt radio" data-id="${escapeHtml(o.id)}" tabindex="0" role="button">
        <span class="box"></span>
        <div class="o-text"><div class="o-label">${escapeHtml(o.label)}</div></div>
      </div>
    `).join('');

    container.innerHTML = `
      ${fbHTML}
      <div class="q" id="p3-q-text"></div>
      <div class="opt-list" id="p3-opts" style="margin-bottom:12px;display:none;">${optsHTML}</div>
      <div id="p3-supply-wrap" style="margin-bottom:14px;display:none;">
        <input type="text" id="p3-supply" placeholder="（可选）补充说明你的想法…" style="width:100%;padding:10px 12px;border-radius:6px;border:1px solid var(--line);background:var(--bg);font-family:inherit;font-size:13.5px;box-sizing:border-box;">
      </div>
      <div class="d-foot" id="p3-foot" style="display:none;"><button id="btn-p3-submit" disabled>提交，继续下一题</button></div>
    `;

    await typeWriter($('p3-q-text'), data.question, 22);
    $('p3-opts').style.display = 'flex';
    $('p3-supply-wrap').style.display = 'block';
    $('p3-foot').style.display = 'flex';

    const opts = container.querySelectorAll('.opt.radio');
    opts.forEach((opt) => {
      opt.addEventListener('click', () => {
        opts.forEach((o) => o.classList.remove('sel'));
        opt.classList.add('sel');
        $('btn-p3-submit').disabled = false;
      });
      opt.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opt.click(); }
      });
    });

    $('btn-p3-submit').addEventListener('click', () => {
      const selected = container.querySelector('.opt.radio.sel');
      const text = selected.querySelector('.o-label').textContent.trim();
      const supply = $('p3-supply').value.trim();
      const answer = supply ? '我选：' + text + '。补充说明：' + supply : '我选：' + text;
      quizHistory.push({ role: 'user', content: answer });
      if (data.dims) award(data.dims, '完成了一道防坑细节拷问', false);
      const counter = $('p3-count');
      if (counter) counter.textContent = String(quizHistory.filter((m) => m.role === 'user' && !m.content.startsWith('（')).length);
      fetchNextQuiz();
    });
  } catch (err) {
    container.innerHTML = errHTML(err.message) +
      '<div style="margin-top:12px;"><button id="btn-p3-retry" class="btn">重试</button></div>';
    const r = $('btn-p3-retry');
    if (r) r.addEventListener('click', fetchNextQuiz);
  }
}

async function doGenReqDoc() {
  const btn = $('gen-doc');
  if (btn) btn.disabled = true;
  const target = $('n1-doc');
  updateNode1Stepper(3);

  // 把多选 + 拷问的全部"非开场白"回答整理成"细节补充"段落
  const detailLines = quizHistory
    .filter((m) => m.role === 'user' && !m.content.startsWith('（'))
    .map((m) => '架构细节补充：' + m.content);
  const detailBlock = detailLines.length ? '\n\n--- 细节补充 ---\n' + detailLines.join('\n') : '';

  const transcript = local.history
    .filter((m) => !m.content.startsWith('（'))
    .map((m) => (m.role === 'assistant' ? '客户' : '我') + '：' + m.content)
    .join('\n') + detailBlock;

  target.innerHTML = loadingHTML('AI 正在把你的沟通和细节补充整理成最终需求文档…');
  try {
    const data = await api.generate('requirements', transcript || '（学生未充分沟通，请基于案例背景生成）');
    state.artifacts.requirements = data.artifact;
    target.innerHTML = artifactHTML('需求文档', renderMarkdown(data.artifact));
    await enhance(target);
    logBehavior(`需求阶段：与客户确认宏观目标，通过多选 + 无尽拷问补全防坑设计，最终生成需求文档`);
    award({ req: local.gotKeys.size >= 4 ? 6 : 3, deliver: 4 }, '产出需求文档', false);
    finishNode(1);
    showCompletion(NODES[0], target);
    if (state.completed.size === 1) openPortrait();
  } catch (e) {
    target.innerHTML = errHTML(e.message);
    if (btn) btn.disabled = false;
    const endBtn = $('btn-p3-end');
    if (endBtn) { endBtn.disabled = false; endBtn.textContent = '结束需求分析，生成文档'; }
  }
}

function pathFast() {
  const target = $('path');
  target.innerHTML = loadingHTML('AI 正在直接生成需求文档初稿…');
  api.generate('requirements', contextSoFar() || '（直接基于案例背景生成初稿）')
    .then(async (data) => {
      state.artifacts.requirements = data.artifact;
      target.innerHTML = artifactHTML('需求文档（AI 初稿）', renderMarkdown(data.artifact)) + `
        <div class="decision">
          <div class="label">关键决策 · AI 协作</div>
          <div class="q">AI 一键给了你这份初稿，你打算怎么处理？</div>
          <div class="opt-list">
            <div class="opt radio" data-v="accept" tabindex="0" role="button"><span class="box"></span><div class="o-text"><div class="o-label">直接采用，省事</div><div class="o-hint">相信 AI，不逐条核对</div></div></div>
            <div class="opt radio" data-v="review" tabindex="0" role="button"><span class="box"></span><div class="o-text"><div class="o-label">我再去追问客户核验一遍</div><div class="o-hint">对照真实需求把关</div></div></div>
          </div>
        </div>
        <div id="n1-doc"></div>`;
      await enhance(target);
      target.querySelectorAll('.opt').forEach((o) => o.addEventListener('click', () => fastDecide(o.dataset.v)));
    })
    .catch((e) => { target.innerHTML = errHTML(e.message); });
}

function fastDecide(v) {
  if (v === 'accept') {
    logBehavior('在需求阶段直接采用了 AI 的初稿，未逐条核验');
    award({ ai: 5, qa: -4 }, '直接采用 AI 产出，未核验', true);
    finishNode(1);
    showCompletion(NODES[0], $('n1-doc'));
    if (state.completed.size === 1) openPortrait();
  } else {
    logBehavior('选择不盲信 AI 初稿，转去追问客户核验需求');
    award({ qa: 10, ai: 4, req: 4 }, '主动核验 AI 产出', false);
    chooseN1('ask');
    setTimeout(() => addMsg('ai', '张老师', '哦？你不直接用 AI 那份？挺好，那你想问我点啥？'), 300);
  }
}

function pathLearn() {
  clearFloatingUI();
  $('path').innerHTML = `${learnZoneHTML(1)}
    <div class="decision">
      <div class="label">看完了？</div>
      <div class="q">接下来怎么做？</div>
      <div class="opt-list">
        <div class="opt radio" data-go="ask" tabindex="0" role="button"><span class="box"></span><div class="o-text"><div class="o-label">开始实操做项目</div><div class="o-hint">自己把需求挖清楚</div></div></div>
      </div>
    </div>`;
  wireLearn($('path'), 1);
  $('path').querySelectorAll('.opt').forEach((o) => o.addEventListener('click', () => chooseN1(o.dataset.go)));
  scrollIntoWork($('path'));
}

// ===========================================================================
//  节点 3~5：AI 生成成果物 + 判断题
// ===========================================================================
const NODE_STEPS = {
  3: [
    { k: 1, label: '读任务书' },
    { k: 2, label: '架构设计' },
    { k: 3, label: '找漏洞' },
  ],
  4: [
    { k: 1, label: '看演示版' },
    { k: 2, label: '定技术栈' },
    { k: 3, label: '编码实现' },
    { k: 4, label: '定位修改' },
  ],
  5: [
    { k: 1, label: '链接能发吗' },
    { k: 2, label: '上线缺什么' },
    { k: 3, label: '怎么交付' },
    { k: 4, label: '出上线报告' },
  ],
  6: [
    { k: 1, label: '客户验收' },
    { k: 2, label: '回应修改' },
    { k: 3, label: '完成验收' },
  ],
};

function stepperHTML(steps, phase, label) {
  return `<div class="n2-stepper" aria-label="${label}">
    ${steps.map((s, i) => `
      <div class="n2-step ${phase === s.k ? 'on' : phase > s.k ? 'done' : ''}">
        <span class="n2-dot">${s.k}</span><span>${s.label}</span>
      </div>
      ${i < steps.length - 1 ? '<span class="n2-arrow">-></span>' : ''}
    `).join('')}
  </div>`;
}

function setNodeStepper(nodeId, phase) {
  const ui = floatingUI();
  const steps = NODE_STEPS[nodeId];
  if (!ui || !steps) return;
  ui.innerHTML = `<div id="node-stepper-wrap" class="floating-stepper">${stepperHTML(steps, phase, `工位 ${nodeId} 进度`)}</div>`;
}

function entryCardsHTML(nodeId, desc, learnName) {
  return `<div class="split-paths" id="node-acts">
    <button class="path-card path-do" data-m="do">
      <div class="pc-content">
        <span class="pc-tag">✓ 仿真实训</span>
        <span class="pc-title">进入仿真工位</span>
        <span class="pc-desc">${desc}</span>
      </div>
      <div class="pc-action">进入工位 →</div>
    </button>
    <button class="path-card path-learn" data-m="learn">
      <div class="pc-content">
        <span class="pc-tag">岗位知识补给</span>
        <span class="pc-title">补一补岗位知识</span>
        <span class="pc-desc">我还不太懂，先补一下《${learnName}》相关岗位知识，再进入仿真。</span>
      </div>
      <div class="pc-action">查看知识 →</div>
    </button>
  </div>
  <div id="node-shell-${nodeId}"></div>`;
}

function renderGenerateNode(n) {
  local = { decided: false, mode: null };
  const desc = {
    3: '进入架构设计场景，让 AI 架构师把任务书转成 ER 图与接口设计，你来检查设计漏洞。',
    4: '进入编码实现场景，让 AI 编码助手产出核心代码，你来判断代码该改在哪里。',
    5: '进入质量验收场景，让 AI 评审和测试代码，你来判断哪些缺陷必须先修。',
  }[n.id] || '进入工作场景，先让 AI 产出成果，再由你做关键判断。';
  content().innerHTML = `
    ${headHTML(n)}
    <p class="brief-lite">这一工位会先让 AI 给出可看的工程成果，再由你做关键判断。<b>你想怎么开始？</b><span class="brief-mini">（选错也能随时换）</span></p>
    ${entryCardsHTML(n.id, desc, n.title)}`;
  content().querySelectorAll('#node-acts .path-card').forEach((b) => {
    b.addEventListener('click', () => chooseGenerateNode(n, b.dataset.m));
  });
}

function chooseGenerateNode(n, mode) {
  local.mode = mode;
  content().querySelectorAll('#node-acts button').forEach((b) => b.classList.toggle('chosen', b.dataset.m === mode));
  const shell = $(`node-shell-${n.id}`);
  if (mode === 'do') {
    setNodeStepper(n.id, 1);
    if (n.id === 3) renderStructurePrep(n, shell);
    else if (n.id === 4) renderCodeDemoPrep(n, shell);
    else renderGenerateAction(n, shell);
  } else {
    clearFloatingUI();
    shell.innerHTML = `${learnZoneHTML(n.id)}
      <div class="decision">
        <div class="label">看完了？</div>
        <div class="q">接下来怎么做？</div>
        <div class="opt-list">
          <div class="opt radio" data-go="do" tabindex="0" role="button"><span class="box"></span><div class="o-text"><div class="o-label">开始实操做项目</div><div class="o-hint">回到本工位，完成 AI 成果生成和判断</div></div></div>
        </div>
      </div>`;
    wireLearn(shell, n.id);
    shell.querySelectorAll('.opt').forEach((o) => o.addEventListener('click', () => chooseGenerateNode(n, o.dataset.go)));
  }
  scrollIntoWork(shell);
}

function renderGenerateAction(n, shell) {
  shell.innerHTML = `
    <div class="complete" id="gen-bar">
      <div class="info">点右边，让 AI 先把这一步的成果物跑出来，你再判断</div>
      <button class="gen-btn" id="gen-btn">▶ 让 AI 生成《${n.title}》成果</button>
    </div>
    <div id="gen-out"></div>`;
  $('gen-btn').addEventListener('click', () => doGenerate(n));
}

const CODE_DEMO_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>校园失物招领演示版</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; background: #f4efe3; color: #223027; }
    header { padding: 24px 32px; background: #2f5d4d; color: white; }
    main { padding: 24px 32px; display: grid; gap: 16px; }
    form, .card { background: white; border: 1px solid #d8c9ad; border-radius: 8px; padding: 16px; }
    input, textarea { width: 100%; box-sizing: border-box; margin-top: 8px; padding: 10px; }
    button { background: #2f5d4d; color: white; border: 0; border-radius: 6px; padding: 10px 16px; }
  </style>
</head>
<body>
  <header>
    <h1>校园失物招领</h1>
    <p>先用一个单文件页面，把发布、搜索、认领的主流程演示出来。</p>
  </header>
  <main>
    <form>
      <h2>发布失物/招领信息</h2>
      <input placeholder="物品名称，例如：蓝色水杯" />
      <input placeholder="地点，例如：图书馆二楼" />
      <textarea placeholder="补充描述"></textarea>
      <button type="button">发布</button>
    </form>
    <section class="card">
      <h2>失物列表</h2>
      <p><b>蓝色水杯</b> · 图书馆二楼 · 等待认领</p>
      <button type="button">我要认领</button>
    </section>
  </main>
</body>
</html>`;

const CODE_TECH_GROUPS = [
  {
    id: 'frontend',
    title: '前端怎么做？',
    options: [
      { id: 'ai', label: '让 AI 定：HTML + CSS + JS', hint: '第一版够轻，学生能直接看懂文件。' },
      { id: 'vue', label: 'Vue', hint: '适合组件化，但学习门槛高一点。' },
      { id: 'react', label: 'React', hint: '生态强，适合后续扩展。' },
    ],
  },
  {
    id: 'backend',
    title: '后端怎么做？',
    options: [
      { id: 'ai', label: '让 AI 定：Node.js + Express', hint: '和当前项目一致，接口写法直观。' },
      { id: 'python', label: 'Python Flask', hint: '语法简单，适合入门。' },
      { id: 'java', label: 'Java Spring Boot', hint: '企业常见，但第一版偏重。' },
    ],
  },
  {
    id: 'data',
    title: '数据先存哪？',
    options: [
      { id: 'ai', label: '让 AI 定：JSON 文件', hint: '先跑通项目，不急着上数据库。' },
      { id: 'sqlite', label: 'SQLite', hint: '像数据库，但部署仍然轻。' },
      { id: 'mysql', label: 'MySQL', hint: '更正式，但环境配置更多。' },
    ],
  },
  {
    id: 'deploy',
    title: '上线准备按什么来？',
    options: [
      { id: 'ai', label: '让 AI 定：先本地跑通，再部署', hint: '先保证能运行，再谈上线。' },
      { id: 'static', label: '只部署 HTML 演示版', hint: '最快能展示，但不是完整项目。' },
      { id: 'full', label: '完整前后端部署', hint: '最接近真实交付，需要更多检查。' },
    ],
  },
];

function renderCodeDemoPrep(n, shell) {
  local.codeTech = {};
  local.htmlDemoRequests = local.htmlDemoRequests || [];
  shell.innerHTML = `
    <div class="decision code-flow" id="html-demo-work">
      <div class="label">第一步：让 AI 生成可视化演示稿</div>
      <div class="q">AI 会汇总前面的需求文档、任务书、结构设计和你的取舍，生成一个单文件 HTML 原型。你可以不断补充需求，让它直接改页面和业务逻辑。</div>
      <p class="code-note">这一版不是最终项目，它的作用是：先把“要做出来的东西”变成可看的页面。确认页面能表达主流程后，再进入技术选型。</p>
      <div class="decision-submit">
        <button id="html-demo-generate">让 AI 生成可视化演示稿</button>
      </div>
      <div id="html-demo-out"></div>
    </div>`;
  $('html-demo-generate').addEventListener('click', () => generateHtmlDemo(n, shell));
}

function extractHtmlFromArtifact(artifact) {
  const text = String(artifact || '');
  const fenced = text.match(/```html\s*([\s\S]*?)```/i) || text.match(/```\s*([\s\S]*?<html[\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const start = text.search(/<!doctype html|<html/i);
  if (start >= 0) return text.slice(start).trim();
  return `<main style="font-family:system-ui;padding:24px"><h1>演示稿</h1><pre>${escapeHtml(text)}</pre></main>`;
}

function htmlDemoContext() {
  const asks = (local.htmlDemoRequests || []).map((x, i) => `${i + 1}. ${x}`).join('\n');
  return `${contextSoFar()}\n\n【当前任务】\n请基于以上所有成果生成单文件 HTML 可视化演示稿。它要用于给学生和客户看，不是最终工程代码。\n\n【学生补充的原型修改需求】\n${asks || '暂无，先生成第一版。'}\n\n【上一版 HTML】\n${local.htmlDemoHTML || '暂无'}`;
}

async function generateHtmlDemo(n, shell) {
  const btn = $('html-demo-generate');
  const out = $('html-demo-out');
  btn.disabled = true;
  btn.textContent = 'AI 正在生成演示稿...';
  out.innerHTML = loadingHTML('AI 正在汇总前面所有信息，生成单文件 HTML 可视化演示稿...');
  try {
    const data = await api.generate('htmlDemo', htmlDemoContext());
    local.htmlDemoArtifact = data.artifact;
    local.htmlDemoHTML = extractHtmlFromArtifact(data.artifact);
    state.artifacts.htmlDemo = data.artifact;
    logBehavior('出代码：让 AI 基于前面成果生成可视化 HTML 演示稿');
    out.innerHTML = renderHtmlDemoResult();
    wireHtmlDemoActions(n, shell);
    await enhance(out);
  } catch (e) {
    out.innerHTML = errHTML(e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = local.htmlDemoHTML ? '重新生成可视化演示稿' : '让 AI 生成可视化演示稿';
  }
}

function renderHtmlDemoResult() {
  return `
    <div class="html-demo-result">
      <div class="code-demo-grid">
        <div class="html-preview-shell">
          <div class="mini-label">完整页面预览</div>
          <div class="html-preview-empty">
            <b>页面内预览可能被浏览器限制</b>
            <p>点击下方按钮，会把当前 HTML 保存成本地预览页，并在新窗口打开。这样能完整测试页面样式、按钮和业务逻辑。</p>
            <div class="decision-submit tb-actions">
              <button id="open-html-demo" type="button">打开完整演示稿</button>
              <button class="ghost" id="download-html-demo" type="button">下载 HTML 文件</button>
              <button class="ghost" id="copy-html-demo-url" type="button" disabled>复制演示链接</button>
            </div>
            <div id="html-demo-link" class="code-note"></div>
          </div>
        </div>
        <div class="code-snippet">
          <div class="mini-label">单文件 HTML 代码</div>
          <pre><code>${escapeHtml(local.htmlDemoHTML || '')}</code></pre>
        </div>
      </div>
      <label class="tb-goal">
        <span>继续补充需求，AI 会直接改 HTML 页面和业务逻辑</span>
        <input id="html-demo-more" placeholder="例如：列表里加搜索框；认领前要填写证明；联系方式审核通过后才显示。" />
      </label>
      <div class="decision-submit tb-actions">
        <button id="html-demo-iterate" type="button">补到页面里，再生成一版</button>
        <button id="code-to-tech" type="button">这个演示稿可以，进入技术选型</button>
      </div>
    </div>`;
}

function wireHtmlDemoActions(n, shell) {
  $('open-html-demo')?.addEventListener('click', async () => {
    const btn = $('open-html-demo');
    const link = $('html-demo-link');
    btn.disabled = true;
    btn.textContent = '正在准备预览...';
    try {
      const data = await api.previewHtmlDemo(local.htmlDemoHTML || '');
      const absoluteUrl = new URL(data.url, window.location.origin).href;
      local.htmlDemoPreviewUrl = absoluteUrl;
      window.open(absoluteUrl, '_blank', 'noopener,noreferrer');
      link.innerHTML = `演示链接：<a href="${escapeHtml(absoluteUrl)}" target="_blank" rel="noreferrer">${escapeHtml(absoluteUrl)}</a>`;
      const copyBtn = $('copy-html-demo-url');
      if (copyBtn) copyBtn.disabled = false;
      logBehavior('出代码：在新窗口打开了 HTML 可视化演示稿');
    } catch (e) {
      link.innerHTML = `<span class="err-inline">预览失败：${escapeHtml(e.message)}</span>`;
    } finally {
      btn.disabled = false;
      btn.textContent = '打开完整演示稿';
    }
  });
  $('download-html-demo')?.addEventListener('click', () => {
    const blob = new Blob([local.htmlDemoHTML || ''], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'html-demo.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    logBehavior('出代码：下载了 HTML 可视化演示稿');
  });
  $('copy-html-demo-url')?.addEventListener('click', async () => {
    if (!local.htmlDemoPreviewUrl) return;
    await navigator.clipboard.writeText(local.htmlDemoPreviewUrl);
    $('copy-html-demo-url').textContent = '已复制';
  });
  $('html-demo-iterate')?.addEventListener('click', () => {
    const more = $('html-demo-more').value.trim();
    if (more) local.htmlDemoRequests.push(more);
    generateHtmlDemo(n, shell);
  });
  $('code-to-tech')?.addEventListener('click', () => {
    setNodeStepper(4, 2);
    logBehavior('出代码：确认 AI 生成的可视化演示稿，进入技术选型');
    award({ ai: 4, design: 3 }, '确认可视化演示稿', false);
    renderCodeTechChoices(n, shell);
    scrollIntoWork(shell);
  });
}

function renderCodeTechChoices(n, shell) {
  shell.innerHTML = `
    <div class="decision code-flow">
      <div class="label">第二步：技术选型不是炫技，是为了跑通第一版</div>
      <div class="q">如果你不确定，就选“让 AI 定”。这一站要学的是：技术选择要服务于 MVP，而不是越复杂越好。</div>
      <div class="tech-grid">
        ${CODE_TECH_GROUPS.map((g) => `
          <div class="tech-group" data-group="${g.id}">
            <h4>${g.title}</h4>
            ${g.options.map((o, idx) => `
              <button class="tech-option ${idx === 0 ? 'on' : ''}" type="button" data-group="${g.id}" data-id="${o.id}">
                <b>${o.label}</b><span>${o.hint}</span>
              </button>`).join('')}
          </div>`).join('')}
      </div>
      <label class="tb-goal">
        <span>你希望第一版项目优先做到什么程度？</span>
        <input id="code-goal" value="先生成一个能本地运行、能演示发布/搜索/认领/审核主流程的完整项目。" />
      </label>
      <div class="decision-submit tb-actions">
        <button class="ghost" id="code-back-demo">返回看演示版</button>
        <button id="code-generate-project">确认技术选型，生成完整项目代码</button>
      </div>
    </div>
    <div id="gen-out"></div>`;
  CODE_TECH_GROUPS.forEach((g) => { local.codeTech[g.id] = 'ai'; });
  shell.querySelectorAll('.tech-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      const group = btn.dataset.group;
      local.codeTech[group] = btn.dataset.id;
      shell.querySelectorAll(`.tech-option[data-group="${group}"]`).forEach((b) => b.classList.remove('on'));
      btn.classList.add('on');
    });
  });
  $('code-back-demo').addEventListener('click', () => {
    setNodeStepper(4, 1);
    renderCodeDemoPrep(n, shell);
  });
  $('code-generate-project').addEventListener('click', () => {
    local.codeGoal = $('code-goal').value.trim();
    doGenerateCodeProject(n, shell);
  });
}

function codeTechSummary() {
  if (!local.codeTech) return '';
  const lines = CODE_TECH_GROUPS.map((g) => {
    const picked = g.options.find((o) => o.id === local.codeTech[g.id]) || g.options[0];
    return `${g.title}${picked.label}`;
  });
  return `\n\n【学生在出代码前的技术选型】\n${lines.join('\n')}\n第一版目标：${local.codeGoal || '先生成一个能本地运行、能演示主流程的完整项目。'}\n请不要只输出某一个接口片段，要输出一个人类能理解、学生能照着搭起来的完整项目骨架。`;
}

function codeProjectContextText() {
  const demoRequests = (local.htmlDemoRequests || []).map((x, i) => `${i + 1}. ${x}`).join('\n') || '暂无';
  return [
    contextSoFar(),
    '',
    '【第三步生成完整项目必须使用的材料】',
    '',
    '【最终版演示 HTML】',
    local.htmlDemoHTML || '暂无',
    '',
    '【学生补充过的页面/业务逻辑要求】',
    demoRequests,
    '',
    '【技术选型】',
    codeTechSummary(),
    '',
    '【需求文档】',
    state.artifacts.requirements || '暂无',
    '',
    '【MVP 任务书】',
    local.finalTaskBook || state.artifacts.userStories || '暂无',
    '',
    '【ER 结构设计】',
    state.artifacts.erDiagram || '暂无',
  ].join('\n');
}

async function doGenerateCodeProject(n, shell) {
  const out = $('gen-out');
  setNodeStepper(4, 3);
  shell.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  out.innerHTML = loadingHTML('AI 正在按你的技术选型生成第一版完整项目代码...');
  try {
    const data = await api.buildProject(projectPayload());
    local.projectFiles = data.files || [];
    state.artifacts.projectFiles = local.projectFiles;
    state.artifacts.projectTech = local.codeTech || {};
    state.artifacts.projectGoal = local.codeGoal || '';
    state.artifacts[n.gen] = data.artifact;
    logBehavior('出代码：完成技术选型后，让 AI 生成第一版完整项目代码');
    out.innerHTML = artifactHTML(n.title, renderMarkdown(data.artifact));
    await enhance(out);
    mountProjectActions(out);
    setNodeStepper(4, 4);
    if (data.decision && data.decision.hasDecision) mountDecision(out, n, data.decision);
    else {
      finishNode(n.id);
      showCompletion(n, out);
    }
  } catch (e) {
    out.innerHTML = errHTML(e.message);
    renderCodeTechChoices(n, shell);
  }
}

function projectPayload() {
  return {
    htmlDemo: local.htmlDemoHTML || '',
    htmlDemoArtifact: local.htmlDemoArtifact || state.artifacts.htmlDemo || '',
    htmlDemoRequests: local.htmlDemoRequests || [],
    tech: local.codeTech || {},
    goal: local.codeGoal || '',
    requirements: state.artifacts.requirements || '',
    taskBook: local.finalTaskBook || state.artifacts.userStories || '',
    erDiagram: state.artifacts.erDiagram || '',
    context: codeProjectContextText(),
    code: state.artifacts.code || '',
    files: currentProjectFiles(),
  };
}

function currentProjectFiles() {
  return local.projectFiles || state.artifacts.projectFiles || [];
}

function mountProjectActions(parent) {
  const wrap = document.createElement('div');
  wrap.className = 'project-actions decision';
  wrap.innerHTML = `
    <div class="label">完整项目交付物</div>
    <div class="q">项目代码已经生成。你可以下载压缩包，也可以直接在本机一键运行，然后把链接发给学生打开。</div>
    <p class="code-note">提示：下载包适合交给学生自己拆开看；一键运行适合课堂演示，系统会在本地启动一个可访问地址。</p>
    <div class="decision-submit tb-actions">
      <button id="download-project" type="button">下载完整项目压缩包</button>
      <button id="run-project" type="button">一键本地运行项目</button>
    </div>
    <div id="project-run-out"></div>`;
  parent.appendChild(wrap);

  $('download-project').addEventListener('click', async () => {
    const btn = $('download-project');
    btn.disabled = true;
    btn.textContent = '正在打包...';
    try {
      const blob = await api.downloadProject(projectPayload());
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'lost-found-mvp.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      logBehavior('出代码：下载了完整项目压缩包');
    } catch (e) {
      $('project-run-out').innerHTML = errHTML(e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '下载完整项目压缩包';
    }
  });

  $('run-project').addEventListener('click', async () => {
    const btn = $('run-project');
    const out = $('project-run-out');
    btn.disabled = true;
    btn.textContent = '正在启动...';
    out.innerHTML = loadingHTML('正在把项目写入本地目录并启动服务...');
    try {
      const data = await api.runProject(projectPayload());
      state.artifacts.projectRunUrl = data.url;
      out.innerHTML = `
        <div class="run-result">
          <b>项目已在本地运行：</b>
          <a href="${escapeHtml(data.url)}" target="_blank" rel="noreferrer">${escapeHtml(data.url)}</a>
          <button id="copy-run-url" type="button">复制链接给学生</button>
          <p class="code-note">学生在同一台电脑打开这个链接即可查看；如果要发给其他电脑，需要部署上线或配置局域网访问。</p>
        </div>`;
      $('copy-run-url').addEventListener('click', async () => {
        await navigator.clipboard.writeText(data.url);
        $('copy-run-url').textContent = '已复制';
      });
      logBehavior(`出代码：一键本地运行项目，地址 ${data.url}`);
    } catch (e) {
      out.innerHTML = errHTML(e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '一键本地运行项目';
    }
  });
}

const STRUCTURE_TERMS = [
  { id: 'user', label: '用户', hint: '谁在系统里发布、认领、审核。' },
  { id: 'item', label: '失物/寻物信息', hint: '系统要长期保存的核心内容。' },
  { id: 'claim', label: '认领申请', hint: '谁想认领哪件物品，以及他说了什么证明。' },
  { id: 'contact', label: '联系方式', hint: '能联系，但要注意隐私。' },
  { id: 'auditStatus', label: '审核状态', hint: '待审核、通过、驳回这些流程位置。' },
  { id: 'points', label: '积分排行榜', hint: '展示增强功能，第一版不一定要存。' },
  { id: 'comments', label: '评论', hint: '互动功能，会带来管理成本。' },
  { id: 'hotRank', label: '校园热榜', hint: '展示型内容，不是找回物品的主线。' },
];

function renderStructurePrep(n, shell) {
  local.structureTerms = new Set();
  local.structureAnswers = {};
  shell.innerHTML = `
    <div class="decision structure-prep">
      <div class="label">第一步：先从任务书里找业务名词</div>
      <div class="q">先别管什么叫 ER 图。你只要找：这个系统里有哪些东西，需要被记录下来、以后还能查到？</div>
      <div class="structure-term-list">
        ${STRUCTURE_TERMS.map((t) => `
          <button class="structure-term" type="button" data-id="${t.id}">
            <b>${t.label}</b><span>${t.hint}</span>
          </button>`).join('')}
      </div>

      <div class="structure-quiz">
        <div class="label">第二步：判断对象之间的关系</div>
        <div class="q">一个用户和“失物/招领信息”是什么关系？</div>
        <div class="opt-list">
          <div class="opt radio" data-q="userPosts" data-id="many" tabindex="0" role="radio" aria-checked="false"><span class="box"></span><div class="o-text"><div class="o-label">一个用户可以发布多条失物/招领信息</div><div class="o-hint">一对多：一个用户对应多条发布记录。</div></div></div>
          <div class="opt radio" data-q="userPosts" data-id="one" tabindex="0" role="radio" aria-checked="false"><span class="box"></span><div class="o-text"><div class="o-label">一个用户只能发布一条信息</div><div class="o-hint">太死了，真实系统里用户可能多次发布。</div></div></div>
          <div class="opt radio" data-q="userPosts" data-id="none" tabindex="0" role="radio" aria-checked="false"><span class="box"></span><div class="o-text"><div class="o-label">发布信息不用记录是谁发的</div><div class="o-hint">这样后续无法联系发布者，也无法做管理。</div></div></div>
        </div>
      </div>

      <div class="structure-quiz">
        <div class="q">如果有人想认领一件物品，这条“认领申请”应该挂在哪里？</div>
        <div class="opt-list">
          <div class="opt radio" data-q="claimBelongs" data-id="item" tabindex="0" role="radio" aria-checked="false"><span class="box"></span><div class="o-text"><div class="o-label">挂在某一条失物信息下面</div><div class="o-hint">ER 图的一对多：一条失物信息可以收到多个认领申请。</div></div></div>
          <div class="opt radio" data-q="claimBelongs" data-id="alone" tabindex="0" role="radio" aria-checked="false"><span class="box"></span><div class="o-text"><div class="o-label">单独放着，和失物信息没关系</div><div class="o-hint">数据会断开，之后查不出申请是冲哪件物品来的。</div></div></div>
          <div class="opt radio" data-q="claimBelongs" data-id="points" tabindex="0" role="radio" aria-checked="false"><span class="box"></span><div class="o-text"><div class="o-label">挂在积分排行榜下面</div><div class="o-hint">排行榜是展示功能，不应该承载核心业务关系。</div></div></div>
        </div>
      </div>

      <div class="structure-quiz">
        <div class="label">第三步：找流程必须要有的字段</div>
        <div class="q">管理员审核认领申请时，“待审核 / 通过 / 驳回”这些状态应该放在哪里？</div>
        <div class="opt-list">
          <div class="opt radio" data-q="auditStatus" data-id="claim" tabindex="0" role="radio" aria-checked="false"><span class="box"></span><div class="o-text"><div class="o-label">放在认领申请里作为状态字段</div><div class="o-hint">状态字段：记录一件事当前走到哪一步。</div></div></div>
          <div class="opt radio" data-q="auditStatus" data-id="user" tabindex="0" role="radio" aria-checked="false"><span class="box"></span><div class="o-text"><div class="o-label">放在用户表里</div><div class="o-hint">用户是人，不适合记录某一次申请的审核结果。</div></div></div>
          <div class="opt radio" data-q="auditStatus" data-id="hotRank" tabindex="0" role="radio" aria-checked="false"><span class="box"></span><div class="o-text"><div class="o-label">放在校园热榜里</div><div class="o-hint">热榜是展示功能，和审核流程无关。</div></div></div>
        </div>
      </div>

      <label class="tb-goal">
        <span>你觉得最容易漏掉的结构细节是什么？</span>
        <input id="structure-note" value="联系方式和审核状态容易漏，因为它们不是页面上最显眼的功能，但会影响隐私和流程闭环。" />
      </label>
      <div class="decision-submit">
        <button id="structure-confirm" disabled>根据我的判断生成结构设计</button>
      </div>
    </div>
    <div id="gen-out"></div>`;

  const confirm = $('structure-confirm');
  const updateReady = () => {
    confirm.disabled = local.structureTerms.size === 0 || !local.structureAnswers.userPosts || !local.structureAnswers.claimBelongs || !local.structureAnswers.auditStatus;
  };
  shell.querySelectorAll('.structure-term').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.classList.toggle('on');
      btn.classList.contains('on') ? local.structureTerms.add(btn.dataset.id) : local.structureTerms.delete(btn.dataset.id);
      updateReady();
    });
  });
  shell.querySelectorAll('.structure-quiz .opt').forEach((opt) => {
    opt.addEventListener('click', () => {
      const q = opt.dataset.q;
      shell.querySelectorAll(`.structure-quiz .opt[data-q="${q}"]`).forEach((o) => {
        o.classList.remove('sel');
        o.setAttribute('aria-checked', 'false');
      });
      opt.classList.add('sel');
      opt.setAttribute('aria-checked', 'true');
      local.structureAnswers[q] = opt.dataset.id;
      updateReady();
    });
  });
  confirm.addEventListener('click', () => {
    local.structureNote = $('structure-note').value.trim();
    logBehavior(`画结构：先圈出业务名词并判断关键关系，准备生成结构图`);
    award({ design: 5, req: 2 }, '结构设计前预判', false);
    renderGenerateAction(n, shell);
    setNodeStepper(n.id, 2);
    scrollIntoWork(shell);
  });
}

function structurePrepSummary() {
  if (!local.structureTerms) return '';
  const names = STRUCTURE_TERMS.filter((t) => local.structureTerms.has(t.id)).map((t) => t.label);
  const relationMap = {
    many: '一个用户可以发布多条失物/招领信息（一对多关系）',
    one: '一个用户只能发布一条信息',
    none: '发布信息不用记录是谁发的',
    item: '认领申请挂在某一条失物信息下面（一对多关系）',
    alone: '认领申请单独放着，和失物信息没关系',
    points: '认领申请挂在积分排行榜下面',
    claim: '审核状态放在认领申请里作为状态字段',
    user: '审核状态放在用户表里',
    hotRank: '审核状态放在校园热榜里',
  };
  return `\n\n【学生在画结构前的预判】\n圈出的业务名词：${names.join('、') || '无'}\n用户与发布信息关系：${relationMap[local.structureAnswers.userPosts] || '未判断'}\n认领申请关系：${relationMap[local.structureAnswers.claimBelongs] || '未判断'}\n审核状态判断：${relationMap[local.structureAnswers.auditStatus] || '未判断'}\n容易漏掉的结构细节：${local.structureNote || '未填写'}`;
}

async function doGenerate(n) {
  const bar = $('gen-bar');
  const out = $('gen-out');
  setNodeStepper(n.id, 2);
  $('gen-btn').disabled = true;
  bar.querySelector('.info').textContent = '生成中…';
  out.innerHTML = loadingHTML(`AI 正在生成《${n.title}》的成果物…`);
  try {
    const extra = n.id === 3 ? structurePrepSummary() : '';
    const data = await api.generate(n.gen, contextSoFar() + extra);
    state.artifacts[n.gen] = data.artifact;
    logBehavior(`在《${n.title}》工位让 AI 生成了成果物`);

    out.innerHTML = artifactHTML(n.title, renderMarkdown(data.artifact));
    await enhance(out);
    bar.remove();

    if (data.decision && data.decision.hasDecision) {
      setNodeStepper(n.id, 3);
      mountDecision(out, n, data.decision);
    } else {
      finishNode(n.id);
      showCompletion(n, out);
    }
  } catch (e) {
    out.innerHTML = errHTML(e.message);
    $('gen-btn').disabled = false;
    bar.querySelector('.info').textContent = '出错了，可重试';
  }
}

function mountDecision(parent, n, decision) {
  const wrap = document.createElement('div');
  wrap.className = 'decision';
  wrap.innerHTML = `
    <div class="label">轮到你判断 · ${decision.multi ? '可多选' : '单选'}</div>
    <div class="q">${escapeHtml(decision.prompt)}</div>
    <div class="opt-list">
      ${decision.options.map((o) => `
        <div class="opt ${decision.multi ? '' : 'radio'}" data-id="${o.id}" tabindex="0" role="${decision.multi ? 'checkbox' : 'radio'}" aria-checked="false">
          <span class="box"></span>
          <div class="o-text"><div class="o-label">${escapeHtml(o.label)}</div>${o.hint ? `<div class="o-hint">${escapeHtml(o.hint)}</div>` : ''}</div>
        </div>`).join('')}
    </div>
    <div class="decision-submit"><button disabled>提交我的判断</button></div>`;
  parent.appendChild(wrap);

  const selected = new Set();
  const submitBtn = wrap.querySelector('.decision-submit button');
  wrap.querySelectorAll('.opt').forEach((opt) => {
    opt.addEventListener('click', () => {
      const id = opt.dataset.id;
      if (decision.multi) {
        opt.classList.toggle('sel');
        opt.classList.contains('sel') ? selected.add(id) : selected.delete(id);
      } else {
        wrap.querySelectorAll('.opt').forEach((o) => { o.classList.remove('sel'); o.setAttribute('aria-checked', 'false'); });
        opt.classList.add('sel');
        selected.clear();
        selected.add(id);
      }
      opt.setAttribute('aria-checked', opt.classList.contains('sel') ? 'true' : 'false');
      submitBtn.disabled = selected.size === 0;
    });
  });

  submitBtn.addEventListener('click', async () => {
    submitBtn.disabled = true;
    submitBtn.textContent = 'AI 正在点评…';
    try {
      const ids = [...selected];
      const data = await api.assess(n.assess, ids, decision.options, contextSoFar());
      const labels = decision.options.filter((o) => ids.includes(o.id)).map((o) => o.label).join('、');
      logBehavior(`在《${n.title}》工位做了判断：${labels}（AI 评价：${data.verdict}）`);
      award(data.dims, '判断题 · ' + n.title, data.verdict === 'off');
      showVerdict(wrap, data);
      finishNode(n.id);
      showCompletion(n, parent);
    } catch (e) {
      submitBtn.disabled = false;
      submitBtn.textContent = '提交我的判断';
      const er = document.createElement('div');
      er.className = 'err-box';
      er.textContent = '评估出错：' + e.message;
      wrap.appendChild(er);
    }
  });
}

function showVerdict(wrap, data) {
  const tagMap = { great: '太棒了 ✓', ok: '基本对，可再想想', off: '再想想 ⚠' };
  const v = document.createElement('div');
  v.className = 'verdict ' + data.verdict;
  v.innerHTML = `<span class="v-tag">${tagMap[data.verdict] || ''}</span>${escapeHtml(data.feedback)}`;
  wrap.appendChild(v);
  wrap.querySelectorAll('.opt').forEach((o) => { o.style.pointerEvents = 'none'; });
}

// ===========================================================================
//  节点 2：任务拆解（三阶段产品规划）
// ===========================================================================
const N2_STEPS = [
  { k: 1, label: '找主线' },
  { k: 2, label: '定范围' },
  { k: 3, label: '出任务书' },
];

const N2_MAIN_FLOWS = [
  {
    id: 'core',
    label: '发布 -> 浏览搜索 -> 认领申请 -> 管理员审核',
    hint: '先跑通失物招领的业务闭环。',
    correct: true,
  },
  {
    id: 'social',
    label: '发布 -> 评论互动 -> 积分排名 -> 校园热榜',
    hint: '热闹，但第一版业务闭环还没闭上。',
    correct: false,
  },
  {
    id: 'ai_auto',
    label: 'AI识别物品 -> 自动推荐失主 -> 自动归还',
    hint: '听起来高级，但技术风险太高。',
    correct: false,
  },
  {
    id: 'dashboard',
    label: '管理后台 -> 数据大屏 -> 用户排行榜',
    hint: '偏展示，不是用户找回物品的主线。',
    correct: false,
  },
];

const N2_FEATURES = [
  { id: 'publish', label: '发布失物/寻物信息', hint: '没有发布，系统没有内容。', answer: 'must' },
  { id: 'search', label: '失物列表与搜索', hint: '用户要能浏览和查找。', answer: 'must' },
  { id: 'claim', label: '认领申请', hint: '找到了以后要能发起认领。', answer: 'must' },
  { id: 'audit', label: '管理员审核', hint: '防止冒领和垃圾信息。', answer: 'must' },
  { id: 'contact', label: '联系方式保护', hint: '能联系，但不直接公开隐私。', answer: 'must' },
  { id: 'points', label: '积分排行榜', hint: '增强参与感，但不影响主流程。', answer: 'later' },
  { id: 'aiRecognize', label: 'AI 自动识别物品', hint: '有价值，但第一版成本偏高。', answer: 'no' },
  { id: 'comments', label: '失物评论区', hint: '容易带来管理成本。', answer: 'no' },
  { id: 'hotRank', label: '校园热榜', hint: '展示型功能，不是核心业务。', answer: 'no' },
];

const N2_LEVELS = [
  { id: 'must', label: '必须做' },
  { id: 'later', label: '以后做' },
  { id: 'no', label: '暂不考虑' },
];

function node2StepperHTML(phase) {
  return `<div class="n2-stepper" aria-label="任务拆解进度">
    ${N2_STEPS.map((s, i) => `
      <div class="n2-step ${phase === s.k ? 'on' : phase > s.k ? 'done' : ''}">
        <span class="n2-dot">${s.k}</span><span>${s.label}</span>
      </div>
      ${i < N2_STEPS.length - 1 ? '<span class="n2-arrow">-></span>' : ''}
    `).join('')}
  </div>`;
}

function setNode2Stepper(phase) {
  const ui = floatingUI();
  if (!ui) return;
  ui.innerHTML = `<div id="n2-stepper-wrap" class="floating-stepper">${node2StepperHTML(phase)}</div>`;
}

function renderNode2(n) {
  local = { phase: 1, mainFlowChoice: null, featureLevels: {}, finalTaskBook: null, mode: null };
  content().innerHTML = `
    ${headHTML(n)}
    <p class="brief-lite">现在你要像产品经理一样思考：不是客户说什么都做，而是先判断哪些功能必须进入第一版。<br><b>本工位会带你完成三件事：</b>找出业务主线、划定 MVP 范围、生成开发任务清单。</p>
    <div class="split-paths" id="n2-acts">
      <button class="path-card path-do" data-m="do">
        <div class="pc-content">
          <span class="pc-tag">✓ 仿真实训</span>
          <span class="pc-title">进入仿真工位</span>
          <span class="pc-desc">进入产品规划场景，在 AI 产品经理协助下，把需求文档转成第一版 MVP 任务书。</span>
        </div>
        <div class="pc-action">进入工位 →</div>
      </button>
      <button class="path-card path-learn" data-m="learn">
        <div class="pc-content">
          <span class="pc-tag">岗位知识补给</span>
          <span class="pc-title">补一补岗位知识</span>
          <span class="pc-desc">我还不太懂，先补一下 MVP 规划岗位需要用到的知识体系。</span>
        </div>
        <div class="pc-action">查看知识 →</div>
      </button>
    </div>
    <div id="n2-shell"></div>`;
  content().querySelectorAll('#n2-acts .path-card').forEach((b) => {
    b.addEventListener('click', () => chooseN2(n, b.dataset.m));
  });
}

function chooseN2(n, mode) {
  local.mode = mode;
  content().querySelectorAll('#n2-acts button').forEach((b) => b.classList.toggle('chosen', b.dataset.m === mode));
  if (mode === 'do') {
    renderNode2Phase(n);
  } else {
    clearFloatingUI();
    const shell = $('n2-shell');
    shell.innerHTML = `${learnZoneHTML(2)}
      <div class="decision">
        <div class="label">看完了？</div>
        <div class="q">接下来怎么做？</div>
        <div class="opt-list">
          <div class="opt radio" data-go="do" tabindex="0" role="button"><span class="box"></span><div class="o-text"><div class="o-label">开始实操做项目</div><div class="o-hint">把需求文档拆成第一版 MVP 任务书</div></div></div>
        </div>
      </div>`;
    wireLearn(shell, 2);
    shell.querySelectorAll('.opt').forEach((o) => o.addEventListener('click', () => chooseN2(n, o.dataset.go)));
  }
  scrollIntoWork($('n2-shell'));
}

function renderNode2Phase(n) {
  setNode2Stepper(local.phase);
  const shell = $('n2-shell');
  shell.innerHTML = `<div id="n2-body"></div><div id="n2-out"></div>`;
  if (local.phase === 1) renderNode2MainFlow(n);
  else if (local.phase === 2) renderNode2FeatureLevels(n);
  else renderNode2TaskBook(n);
}

function renderNode2MainFlow(n) {
  const body = $('n2-body');
  body.innerHTML = `
    <div class="decision">
      <div class="label">第一步：先找出业务主线</div>
      <div class="q">你认为第一版必须先跑通哪条主线？</div>
      <div class="n2-flow-preview">
        <span>学生发布失物/寻物信息</span>
        <span>其他用户浏览或搜索</span>
        <span>认领人提交申请</span>
        <span>管理员审核认领</span>
        <span>双方完成联系与归还</span>
      </div>
      <div class="opt-list">
        ${N2_MAIN_FLOWS.map((o) => `
          <div class="opt radio" data-id="${o.id}" tabindex="0" role="radio" aria-checked="false">
            <span class="box"></span>
            <div class="o-text"><div class="o-label">${o.label}</div><div class="o-hint">${o.hint}</div></div>
          </div>`).join('')}
      </div>
      <div class="decision-submit"><button id="n2-main-submit" disabled>让 AI 产品经理点评主线</button></div>
    </div>`;

  const selected = new Set();
  const btn = $('n2-main-submit');
  body.querySelectorAll('.opt').forEach((opt) => {
    opt.addEventListener('click', () => {
      body.querySelectorAll('.opt').forEach((o) => { o.classList.remove('sel'); o.setAttribute('aria-checked', 'false'); });
      opt.classList.add('sel');
      opt.setAttribute('aria-checked', 'true');
      selected.clear();
      selected.add(opt.dataset.id);
      btn.disabled = false;
    });
  });

  btn.addEventListener('click', () => {
    const id = [...selected][0];
    local.mainFlowChoice = id;
    const picked = N2_MAIN_FLOWS.find((o) => o.id === id);
    const right = picked?.correct;
    logBehavior(`任务拆解：选择业务主线 ${picked?.label || id}`);
    award({ design: right ? 10 : 3, req: right ? 4 : 1 }, '判断业务主线', !right);
    showVerdict(body.querySelector('.decision'), {
      verdict: right ? 'great' : 'ok',
      feedback: right
        ? '这条主线抓得很准：发布、查找、认领、审核能组成完整闭环。第一版先让真实业务跑起来，其他花样才有意义。'
        : '方向里有一部分价值，但还没有先闭合“找回物品”这件事。第一版最稳的是发布、浏览搜索、认领申请、管理员审核这条主线。',
    });
    btn.remove();
    const next = document.createElement('div');
    next.className = 'decision-submit';
    next.innerHTML = '<button id="n2-to-phase2">进入第二步：划定 MVP 范围</button>';
    body.querySelector('.decision').appendChild(next);
    $('n2-to-phase2').addEventListener('click', () => { local.phase = 2; renderNode2Phase(n); });
  });
}

function renderNode2FeatureLevels(n) {
  const body = $('n2-body');
  body.innerHTML = `
    <div class="decision">
      <div class="label">第二步：把功能分成三层</div>
      <div class="q">现在不是问“这个功能好不好”，而是问：没有它，第一版还能不能上线？</div>
      <div class="n2-feature-list">
        ${N2_FEATURES.map((f) => `
          <div class="n2-feature" data-id="${f.id}">
            <div class="n2-feature-copy"><b>${f.label}</b><span>${f.hint}</span></div>
            <div class="n2-levels">
              ${N2_LEVELS.map((l) => `<button type="button" data-level="${l.id}">${l.label}</button>`).join('')}
            </div>
          </div>`).join('')}
      </div>
      <div class="decision-submit"><button id="n2-level-submit" disabled>让 AI 产品经理评估我的取舍</button></div>
    </div>`;

  const btn = $('n2-level-submit');
  body.querySelectorAll('.n2-levels button').forEach((b) => {
    b.addEventListener('click', () => {
      const card = b.closest('.n2-feature');
      card.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      local.featureLevels[card.dataset.id] = b.dataset.level;
      btn.disabled = Object.keys(local.featureLevels).length < N2_FEATURES.length;
    });
  });

  btn.addEventListener('click', () => {
    const total = N2_FEATURES.length;
    const correct = N2_FEATURES.filter((f) => local.featureLevels[f.id] === f.answer).length;
    const verdict = correct === total ? 'great' : correct >= total - 2 ? 'ok' : 'off';
    const feedback = verdict === 'great'
      ? '取舍很像真正的 MVP 规划：先保住发布、搜索、认领、审核和隐私保护，把增强体验的功能放到以后。'
      : verdict === 'ok'
      ? '大方向不错，但还要再盯住一句话：没有它，第一版还能不能完成找回物品？能的话就别急着放进必须做。'
      : '这里有点把“好看/高级”和“第一版必须”混在一起了。MVP 先保业务闭环，排行榜、AI 识别、热榜这类功能可以往后排。';
    logBehavior(`任务拆解：完成 MVP 功能分层，命中 ${correct}/${total}`);
    award({ design: verdict === 'great' ? 14 : verdict === 'ok' ? 8 : 2, ai: 3 }, 'MVP 功能分层取舍', verdict === 'off');
    showVerdict(body.querySelector('.decision'), { verdict, feedback });
    btn.remove();
    local.scopeQuestions = buildScopeQuestions();
    local.scopeQuestionIndex = 0;
    local.scopeClarifications = [];
    mountScopeQuestion(n, body.querySelector('.decision'));
  });
}

function buildScopeQuestions() {
  const levels = local.featureLevels || {};
  const must = N2_FEATURES.filter((f) => levels[f.id] === 'must').map((f) => f.label);
  const later = N2_FEATURES.filter((f) => levels[f.id] === 'later').map((f) => f.label);
  const no = N2_FEATURES.filter((f) => levels[f.id] === 'no').map((f) => f.label);
  const questions = [];
  if (must.includes('联系方式保护')) {
    questions.push('你把“联系方式保护”放进第一版了。那第一版里，联系方式应该在什么时机、对谁显示？');
  }
  if (must.includes('管理员审核')) {
    questions.push('你保留了“管理员审核”。第一版审核时，管理员至少要能看到哪些信息，才能判断是否通过认领？');
  }
  if (must.includes('认领申请')) {
    questions.push('你把“认领申请”列为必须做。认领人提交申请时，至少要填写什么证明，才能降低冒领风险？');
  }
  if (later.length) {
    questions.push(`你把“${later[0]}”放到以后做。什么情况下你会把它提前到第一版？`);
  }
  if (no.length) {
    questions.push(`你暂不考虑“${no[0]}”。如果客户坚持要做，你会怎么解释“为什么第一版先不做”？`);
  }
  questions.push('如果第一版只能交付 5 个任务，你会用哪一句话提醒开发同学“别把范围做大”？');
  return questions;
}

function mountScopeQuestion(n, parent) {
  const wrap = document.createElement('div');
  wrap.className = 'scope-mentor';
  parent.appendChild(wrap);
  renderScopeQuestion(n, wrap);
}

function renderScopeQuestion(n, wrap) {
  const questions = local.scopeQuestions || buildScopeQuestions();
  const index = local.scopeQuestionIndex || 0;
  const q = questions[index % questions.length];
  wrap.innerHTML = `
    <div class="label">AI 产品经理追问</div>
    <div class="q">${escapeHtml(q)}</div>
    <p class="scope-note">这一步不是改答案，而是把“范围”说细一点。你可以继续让 AI 追问，也可以结束追问进入任务书确认。</p>
    <textarea id="scope-answer" rows="3" placeholder="用一两句话回答，例如：联系方式只在认领审核通过后给双方显示，普通浏览列表时隐藏。"></textarea>
    <div class="decision-submit tb-actions">
      <button id="scope-more" type="button">继续追问</button>
      <button class="ghost" id="scope-finish" type="button">结束追问，进入下一步</button>
    </div>`;
  const saveAnswer = () => {
    const answer = $('scope-answer')?.value.trim();
    if (answer) {
      local.scopeClarifications.push({ question: q, answer });
      logBehavior(`任务拆解：回答范围追问「${q}」：${answer}`);
      award({ design: 2, req: 1 }, '细化 MVP 范围', false);
    }
  };
  $('scope-more').addEventListener('click', () => {
    saveAnswer();
    local.scopeQuestionIndex = index + 1;
    renderScopeQuestion(n, wrap);
  });
  $('scope-finish').addEventListener('click', () => {
    saveAnswer();
    local.phase = 3;
    renderNode2Phase(n);
  });
}

function node2ChoiceSummary() {
  const flow = N2_MAIN_FLOWS.find((o) => o.id === local.mainFlowChoice)?.label || '未选择';
  const grouped = Object.fromEntries(N2_LEVELS.map((l) => [l.id, []]));
  N2_FEATURES.forEach((f) => grouped[local.featureLevels[f.id] || 'no'].push(f.label));
  const goal = local.taskBookGoal || '先让发布、查找、认领、审核这条主线跑通。';
  const clarifications = (local.scopeClarifications || [])
    .map((x, i) => `${i + 1}. 问：${x.question}\n   答：${x.answer}`)
    .join('\n');
  return `【学生选择的业务主线】\n${flow}\n\n【学生确认的第一版目标】\n${goal}\n\n【学生划定的 MVP 范围】\n必须做：${grouped.must.join('、') || '无'}\n以后做：${grouped.later.join('、') || '无'}\n暂不考虑：${grouped.no.join('、') || '无'}\n\n【范围追问记录】\n${clarifications || '学生未补充范围细节'}`;
}

function node2PlanGroups() {
  const flow = N2_MAIN_FLOWS.find((o) => o.id === local.mainFlowChoice)?.label || '未选择';
  const grouped = Object.fromEntries(N2_LEVELS.map((l) => [l.id, []]));
  N2_FEATURES.forEach((f) => grouped[local.featureLevels[f.id] || 'no'].push(f.label));
  return { flow, grouped };
}

function listPills(items) {
  return (items && items.length)
    ? items.map((x) => `<span>${escapeHtml(x)}</span>`).join('')
    : '<em>暂无</em>';
}

function renderNode2TaskBook(n) {
  const body = $('n2-body');
  const { flow, grouped } = node2PlanGroups();
  body.innerHTML = `
    <div class="decision taskbook-confirm" id="n2-gen-bar">
      <div class="label">生成前确认</div>
      <div class="q">先确认一下：你要把哪版产品交给程序员？</div>
      <p class="tb-intro">任务书不是让 AI 重新想功能，而是把你刚才做出的产品取舍，翻译成开发同学能开工的任务清单。AI 会根据下面这些范围生成。</p>
      <div class="tb-summary">
        <div class="tb-row">
          <b>业务主线</b>
          <p>${escapeHtml(flow)}</p>
        </div>
        <div class="tb-row">
          <b>第一版必须做</b>
          <div class="tb-pills">${listPills(grouped.must)}</div>
        </div>
        <div class="tb-row">
          <b>以后做</b>
          <div class="tb-pills">${listPills(grouped.later)}</div>
        </div>
        <div class="tb-row">
          <b>暂不考虑</b>
          <div class="tb-pills">${listPills(grouped.no)}</div>
        </div>
      </div>
      <label class="tb-goal">
        <span>用一句话确认第一版目标</span>
        <input id="n2-goal" value="先让发布、查找、认领、审核这条主线跑通。" />
      </label>
      <div class="decision-submit tb-actions">
        <button class="ghost" id="n2-back-scope" type="button">返回调整范围</button>
        <button id="n2-gen-book" type="button">确认，按这个范围生成任务书</button>
      </div>
    </div>`;
  $('n2-back-scope').addEventListener('click', () => { local.phase = 2; renderNode2Phase(n); });
  $('n2-gen-book').addEventListener('click', () => {
    local.taskBookGoal = $('n2-goal').value.trim() || '先让发布、查找、认领、审核这条主线跑通。';
    logBehavior(`任务拆解：生成任务书前确认第一版目标：${local.taskBookGoal}`);
    genNode2TaskBook(n);
  });
}

async function genNode2TaskBook(n) {
  const bar = $('n2-gen-bar');
  const out = $('n2-out');
  $('n2-gen-book').disabled = true;
  out.innerHTML = loadingHTML('AI 正在生成第一版 MVP 任务书...');
  try {
    const context = `${contextSoFar()}\n\n${node2ChoiceSummary()}`;
    const data = await api.generate('taskBook', context);
    state.artifacts.userStories = data.artifact;
    local.finalTaskBook = data.artifact;
    out.innerHTML = artifactHTML('第一版 MVP 任务书', renderMarkdown(data.artifact));
    await enhance(out);
    bar.remove();
    logBehavior('任务拆解：根据业务主线和 MVP 取舍生成了第一版 MVP 任务书');
    award({ design: 6, deliver: 4, ai: 4 }, '生成 MVP 任务书', false);
    finishNode(n.id);
    showCompletion(n, out);
  } catch (e) {
    out.innerHTML = errHTML(e.message);
    $('n2-gen-book').disabled = false;
  }
}

// ===========================================================================
//  节点 5：部署上线（4 子阶段：链接能发吗 → 上线缺什么 → 怎么交付 → 出上线报告）
//  设计原则：固定训练目标，不固定题目内容。AI 按上下文动态出题。
//  跟节点 1 一样用 /api/chat（角色：deploy_link / deploy_check / deploy_path）取题，
//  最后一步用 /api/generate 任务：deployReport 出 7 段交付报告。
// ===========================================================================

function setDeployStepper(phase) {
  setNodeStepper(5, phase);
}

// 拼接"项目上下文"：给阶段 1 / 2 / 3 的 AI 出题用
// 这里要带上：项目名、目标用户、技术栈、第 4 步生成的本地地址、需求/任务书/ER 摘要
function deployContext() {
  const tech = local.codeTech || state.artifacts.projectTech || {};
  const techLines = Object.keys(tech).length
    ? Object.entries(tech).map(([k, v]) => `- ${k}: ${v}`).join('\n')
    : '（学生没明确选技术栈，按"AI 定"默认：Node + Express + 静态前端）';
  const runInfo = detectRunInfo();
  const projectFiles = currentProjectFiles();
  return [
    contextSoFar() || '（暂无前置工位成果摘要）',
    '',
    '【项目本地运行信息（从第 4 步实际产物推断，不写死）】',
    `项目名：${(NODES[0] && NODES[0].title) || '当前项目'}`,
    `技术栈：\n${techLines}`,
    `第 4 步已生成的产物：${projectFiles.length ? projectFiles.length + ' 个项目文件（含 ' + runInfo.fileTypes.join(' / ') + '）' : '暂无'}`,
    `推断出的本地启动方式：${runInfo.startCmd}`,
    `推断出的本地访问地址：${runInfo.url}`,
    `推断依据：${runInfo.evidence}`,
    '',
    '【学生说明（可选）】',
    local.deployNote || '（暂无）',
  ].join('\n');
}

// 从 local.projectFiles 推断"启动命令 + 访问地址 + 端口"
// 规则：看 package.json scripts.start、html 文件相对路径、app.listen(端口)、python -m http.server
function detectRunInfo() {
  const files = currentProjectFiles();
  const fileTypes = [...new Set(files.map((f) => (f.path || '').split('/').pop()).filter(Boolean))];
  if (!files.length) {
    return {
      startCmd: '（学生还没在第 4 步生成项目文件）',
      url: '（未启动）',
      evidence: 'projectFiles 为空',
      fileTypes: [],
    };
  }
  const pkg = files.find((f) => /(^|\/)package\.json$/.test(f.path || ''));
  let startCmd = '（未识别到启动命令）';
  let url = '（未识别到访问地址）';
  let port = null;
  let evidence = [];

  // 1) Node/Express 项目
  if (pkg) {
    try {
      const pkgJson = JSON.parse(pkg.content || '{}');
      const scripts = pkgJson.scripts || {};
      const candidates = ['dev', 'start', 'serve', 'preview'];
      for (const k of candidates) {
        if (scripts[k]) { startCmd = `npm run ${k}（或 npm ${k === 'dev' ? 'run dev' : k}）`; evidence.push(`package.json scripts.${k}`); break; }
      }
    } catch (e) { /* ignore parse error */ }
  }
  // 2) 从代码里找 app.listen(端口)
  const allCode = files
    .filter((f) => /\.(js|ts|mjs|cjs)$/.test(f.path || ''))
    .map((f) => f.content || '')
    .join('\n');
  const portMatch = allCode.match(/listen\s*\(\s*(?:process\.env\.PORT\s*\|\|\s*)?(\d{2,5})/);
  if (portMatch) { port = Number(portMatch[1]); evidence.push(`app.listen(${port})`); }
  // 3) 从环境变量/配置里找 PORT=
  const envPort = allCode.match(/PORT\s*[=:]\s*(\d{2,5})/);
  if (!port && envPort) { port = Number(envPort[1]); evidence.push(`PORT=${envPort[1]}`); }
  // 4) 纯 HTML demo
  const htmls = files.filter((f) => /\.html?$/i.test(f.path || ''));
  if (!startCmd || startCmd.startsWith('（')) {
    if (htmls.length) {
      const hasBackend = files.some((f) => /(server|api|app)\.(js|ts|mjs|cjs)$/i.test(f.path || ''));
      if (hasBackend) {
        startCmd = 'npm start（后端启动后会托管 HTML）';
        evidence.push('存在后端 js + html 静态文件');
      } else {
        startCmd = '用浏览器直接打开 HTML，或起一个静态服务（如 python -m http.server / npx serve）';
        evidence.push('只有 HTML 静态文件');
      }
    }
  }
  // 5) Python 项目
  const py = files.find((f) => /\.py$/.test(f.path || ''));
  if (py && (!startCmd || startCmd.startsWith('（'))) {
    startCmd = 'python app.py（或 flask run / uvicorn main:app）';
    evidence.push('存在 .py 文件');
    if (!port) {
      const flaskPort = (py.content || '').match(/port\s*=\s*(\d{2,5})/);
      if (flaskPort) { port = Number(flaskPort[1]); evidence.push(`port=${flaskPort[1]}`); }
    }
  }
  // 6) url
  if (port) url = `http://localhost:${port}`;
  else if (htmls.length) {
    const entry = htmls[0].path;
    url = `file://.../${entry}（或起一个静态服务后用 http://localhost:端口/${entry}）`;
  } else if (startCmd && !startCmd.startsWith('（')) {
    url = '（启动后看终端输出）';
  }
  if (state.artifacts.projectRunUrl) {
    url = state.artifacts.projectRunUrl;
    evidence.push('第 4 步一键本地运行返回的真实地址');
  }
  return {
    startCmd,
    url,
    evidence: evidence.length ? evidence.join(' + ') : '未找到明确依据',
    fileTypes,
  };
}

function renderNode5(n) {
  local.deploy = local.deploy || {
    phase: 1,
    linkHistory: [],
    checkHistory: [],
    pathHistory: [],
    linkQuestion: null,
    linkOptions: null,
    linkAnswer: null,
    linkFeedback: null,
    checkQuestion: null,
    checkOptions: null,
    checkAnswers: null,
    checkFeedback: null,
    pathQuestion: null,
    pathOptions: null,
    pathAnswer: null,
    pathNote: null,
    pathFeedback: null,
    report: null,
  };
  content().innerHTML = `
    ${headHTML(n)}
    <p class="brief-lite">本工位会带你完成 4 件事：<b>① 链接能发吗 → ② 上线缺什么 → ③ 怎么交付 → ④ 出上线报告</b>。
    AI 部署导师会按你前面 1-4 步的<b>真实项目、真实技术栈</b>动态出题。</p>
    <div id="n5-shell"></div>`;
  renderNode5Phase(n);
}

function renderNode5Phase(n) {
  setDeployStepper(local.deploy.phase);
  const shell = $('n5-shell');
  shell.innerHTML = `<div id="n5-body"></div><div id="n5-out"></div>`;
  const phase = local.deploy.phase;
  if (phase === 1) renderNode5Link(n);
  else if (phase === 2) renderNode5Check(n);
  else if (phase === 3) renderNode5Path(n);
  else if (phase === 4) renderNode5Report(n);
  scrollIntoWork(shell);
}

// ─────────────────────────────────────────────────────────
// 阶段 1：链接能发吗（单选，AI 出一道题）
// ─────────────────────────────────────────────────────────
function renderNode5Link(n) {
  const body = $('n5-body');
  const runInfo = detectRunInfo();
  body.innerHTML = `
    <div class="decision deploy-card">
      <div class="label">第 1 步 · 链接能发吗？</div>
      <p class="q">第 4 步你已经把项目跑起来了，启动方式：<code>${escapeHtml(runInfo.startCmd)}</code>，本地访问地址是 <code>${escapeHtml(runInfo.url)}</code>。<b>现在问题是：把这个地址发给目标用户/老师/同学，他能在自己电脑上打开吗？</b></p>
      <p class="deploy-hint">AI 部署导师会按你前面 1-4 步的<b>真实项目、目标用户、技术栈</b>出题。不是写死的失物招领题目。</p>
      <div id="deploy-link-area">${loadingHTML('AI 部署导师正在按你前面的项目出题…')}</div>
    </div>`;
  fetchDeployQuiz(n, 'deploy_link', [
    { role: 'user', content: `【项目上下文】\n${deployContext()}\n\n请基于这个项目出一道「链接能不能发给别人」的单选题。` },
  ]).then((q) => {
    local.deploy.linkQuestion = q.question;
    local.deploy.linkOptions = q.options;
    local.deploy.linkHistory.push({ role: 'assistant', content: JSON.stringify(q) });
    renderDeployLinkQuiz(n, body);
  }).catch((e) => { $('deploy-link-area').innerHTML = errHTML(e.message); });
}

function renderDeployLinkQuiz(n, body) {
  const area = $('deploy-link-area');
  const opts = local.deploy.linkOptions || [];
  area.innerHTML = `
    <div class="q">${escapeHtml(local.deploy.linkQuestion)}</div>
    <div class="opt-list">
      ${opts.map((o) => `
        <div class="opt radio" data-id="${escapeHtml(o.id)}" tabindex="0" role="radio" aria-checked="false">
          <span class="box"></span>
          <div class="o-text"><div class="o-label">${escapeHtml(o.label)}</div></div>
        </div>`).join('')}
    </div>
    <div class="decision-submit">
      <button id="n5-link-submit" disabled>让 AI 部署导师点评</button>
    </div>
    <div id="n5-link-fb"></div>
  `;
  const btn = $('n5-link-submit');
  area.querySelectorAll('.opt').forEach((opt) => {
    opt.addEventListener('click', () => {
      area.querySelectorAll('.opt').forEach((o) => { o.classList.remove('sel'); o.setAttribute('aria-checked', 'false'); });
      opt.classList.add('sel');
      opt.setAttribute('aria-checked', 'true');
      btn.disabled = false;
    });
  });
  btn.addEventListener('click', async () => {
    const sel = area.querySelector('.opt.sel');
    if (!sel) return;
    const id = sel.dataset.id;
    const label = sel.querySelector('.o-label').textContent.trim();
    btn.disabled = true;
    area.querySelectorAll('.opt').forEach((o) => o.classList.add('locked'));
    $('n5-link-fb').innerHTML = loadingHTML('AI 部署导师正在点评…');
    // 把学生选择作为 user turn 推回 AI
    const followHistory = [
      ...local.deploy.linkHistory,
      { role: 'user', content: `我选了 ${id}：${label}。请给一句大白话点评（讲清 localhost / 局域网 / 公网区别），不要再抛新题。` },
    ];
    try {
      const fb = await api.chat('deploy_link', followHistory);
      local.deploy.linkAnswer = { id, label };
      local.deploy.linkFeedback = fb.feedback || '';
      // 把这次反馈也保存到 history（保留可追溯）
      local.deploy.linkHistory.push({ role: 'user', content: `我选了 ${id}：${label}` });
      local.deploy.linkHistory.push({ role: 'assistant', content: JSON.stringify(fb) });
      logBehavior(`部署上线 · 第1步「链接能发吗」选了 ${id}：${label}`);
      award(local.deploy.linkHistory[0] && JSON.parse(local.deploy.linkHistory[0].content || '{}').dims || { deliver: 6 }, '判断链接访问边界', false);
      renderDeployLinkFeedback(n);
    } catch (e) {
      $('n5-link-fb').innerHTML = errHTML(e.message);
      btn.disabled = false;
      area.querySelectorAll('.opt').forEach((o) => o.classList.remove('locked'));
    }
  });
}

function renderDeployLinkFeedback(n) {
  const fb = $('n5-link-fb');
  fb.innerHTML = `
    <div class="verdict">
      <div class="v-label">AI 部署导师点评</div>
      <div class="v-body">${escapeHtml(local.deploy.linkFeedback || '（无反馈）')}</div>
      <div class="v-hint">小贴士：localhost（127.0.0.1）只代表本机；局域网 IP（192.168.x.x）只能在同一 Wi-Fi/网段访问；只有公网 IP 或域名才能让互联网上任何用户打开。</div>
      <div class="decision-submit">
        <button id="n5-link-next">进入第 2 步：上线缺什么 →</button>
      </div>
    </div>`;
  $('n5-link-next').addEventListener('click', () => {
    local.deploy.phase = 2;
    renderNode5Phase(n);
  });
}

// ─────────────────────────────────────────────────────────
// 阶段 2：上线缺什么（多选，AI 出题，学生全选后一次提交）
// ─────────────────────────────────────────────────────────
function renderNode5Check(n) {
  const body = $('n5-body');
  body.innerHTML = `
    <div class="decision deploy-card">
      <div class="label">第 2 步 · 上线缺什么？</div>
      <p class="q">这份项目从「本机能跑」走向「别人能访问」，<b>上线前最需要检查的工程项</b>是哪些？<span class="deploy-tag">多选</span></p>
      <p class="deploy-hint">AI 部署导师会按你的<b>项目类型（Node 后端 / 纯 HTML / 带数据库）</b>动态出关键项，并混入几个干扰项（按钮颜色、标题字大小、代码缩进…）。</p>
      <div id="deploy-check-area">${loadingHTML('AI 部署导师正在按项目类型生成上线检查项…')}</div>
    </div>`;
  // 把阶段 1 的结果也带进上下文
  const ctxHistory = [
    { role: 'user', content: `【项目上下文】\n${deployContext()}\n\n【学生第 1 步选择】\n我选了 ${local.deploy.linkAnswer?.id}：${local.deploy.linkAnswer?.label}\n` },
  ];
  fetchDeployQuiz(n, 'deploy_check', ctxHistory).then((q) => {
    local.deploy.checkQuestion = q.question;
    local.deploy.checkOptions = q.options;
    local.deploy.checkHistory.push({ role: 'assistant', content: JSON.stringify(q) });
    renderDeployCheckQuiz(n, body);
  }).catch((e) => { $('deploy-check-area').innerHTML = errHTML(e.message); });
}

function renderDeployCheckQuiz(n, body) {
  const area = $('deploy-check-area');
  const opts = local.deploy.checkOptions || [];
  area.innerHTML = `
    <div class="q">${escapeHtml(local.deploy.checkQuestion)}</div>
    <div class="opt-list">
      ${opts.map((o) => `
        <div class="opt checkbox" data-id="${escapeHtml(o.id)}" tabindex="0" role="checkbox" aria-checked="false">
          <span class="box"></span>
          <div class="o-text"><div class="o-label">${escapeHtml(o.label)}</div></div>
        </div>`).join('')}
    </div>
    <div class="decision-submit">
      <button id="n5-check-submit" disabled>让 AI 部署导师评估我的取舍</button>
    </div>
    <div id="n5-check-fb"></div>`;
  const btn = $('n5-check-submit');
  area.querySelectorAll('.opt').forEach((opt) => {
    opt.addEventListener('click', () => {
      opt.classList.toggle('sel');
      opt.setAttribute('aria-checked', opt.classList.contains('sel') ? 'true' : 'false');
      btn.disabled = area.querySelectorAll('.opt.sel').length === 0;
    });
  });
  btn.addEventListener('click', async () => {
    const sels = Array.from(area.querySelectorAll('.opt.sel'));
    if (sels.length === 0) return;
    const ids = sels.map((s) => s.dataset.id);
    const labels = sels.map((s) => s.querySelector('.o-label').textContent.trim());
    btn.disabled = true;
    area.querySelectorAll('.opt').forEach((o) => o.classList.add('locked'));
    $('n5-check-fb').innerHTML = loadingHTML('AI 部署导师正在评估…');
    const followHistory = [
      ...local.deploy.checkHistory,
      { role: 'user', content: `我勾选了：${ids.join('、')} —— ${labels.join('；')}。请点评哪些是上线关键项、哪些只是界面/风格/无关项。` },
    ];
    try {
      const fb = await api.chat('deploy_check', followHistory);
      local.deploy.checkAnswers = ids;
      local.deploy.checkFeedback = fb.feedback || '';
      local.deploy.checkHistory.push({ role: 'user', content: `我勾选了：${ids.join('、')}` });
      local.deploy.checkHistory.push({ role: 'assistant', content: JSON.stringify(fb) });
      logBehavior(`部署上线 · 第2步「上线缺什么」勾了 ${ids.length} 项：${ids.join('、')}`);
      award({ design: 4, qa: 4, deliver: 6 }, '上线检查项取舍', false);
      renderDeployCheckFeedback(n);
    } catch (e) {
      $('n5-check-fb').innerHTML = errHTML(e.message);
      btn.disabled = false;
      area.querySelectorAll('.opt').forEach((o) => o.classList.remove('locked'));
    }
  });
}

function renderDeployCheckFeedback(n) {
  const fb = $('n5-check-fb');
  fb.innerHTML = `
    <div class="verdict">
      <div class="v-label">AI 部署导师评估</div>
      <div class="v-body">${escapeHtml(local.deploy.checkFeedback || '（无反馈）')}</div>
      <div class="v-hint">小贴士：上线检查属于工程交付能力 —— 按钮颜色、标题字大小、代码缩进都和"能不能上线"无关；启动命令、端口配置、环境变量、API 地址、数据持久化才是真关键。</div>
      <div class="decision-submit">
        <button id="n5-check-next">进入第 3 步：怎么交付 →</button>
      </div>
    </div>`;
  $('n5-check-next').addEventListener('click', () => {
    local.deploy.phase = 3;
    renderNode5Phase(n);
  });
}

// ─────────────────────────────────────────────────────────
// 阶段 3：怎么交付（单选 + 学生补充一句"我希望别人怎么访问"）
// ─────────────────────────────────────────────────────────
function renderNode5Path(n) {
  const body = $('n5-body');
  const runInfo = detectRunInfo();
  const techStr = (local.codeTech && Object.keys(local.codeTech).length)
    ? Object.values(local.codeTech).filter(Boolean).join(' + ')
    : '（未选技术栈）';
  body.innerHTML = `
    <div class="decision deploy-card">
      <div class="label">第 3 步 · 怎么交付？</div>
      <p class="q">根据这份项目现在的状态（已能本机运行，技术栈是 <b>${escapeHtml(techStr)}</b>，启动方式：<code>${escapeHtml(runInfo.startCmd)}</code>，本地地址：<code>${escapeHtml(runInfo.url)}</code>），<b>最合适的交付/部署方式</b>是什么？<span class="deploy-tag">单选 + 补充</span></p>
      <p class="deploy-hint">学生选完选项后，请用一句话补充："我希望别人怎么访问这个项目？"</p>
      <div id="deploy-path-area">${loadingHTML('AI 部署导师正在出 4 种交付方式…')}</div>
    </div>`;
  const ctxHistory = [
    { role: 'user', content: `【项目上下文】\n${deployContext()}\n\n【学生第 1 步】选了 ${local.deploy.linkAnswer?.id}：${local.deploy.linkAnswer?.label}\n\n【学生第 2 步】上线检查项勾了：${(local.deploy.checkAnswers || []).join('、')}\n` },
  ];
  fetchDeployQuiz(n, 'deploy_path', ctxHistory).then((q) => {
    local.deploy.pathQuestion = q.question;
    local.deploy.pathOptions = q.options;
    local.deploy.pathHistory.push({ role: 'assistant', content: JSON.stringify(q) });
    renderDeployPathQuiz(n, body);
  }).catch((e) => { $('deploy-path-area').innerHTML = errHTML(e.message); });
}

function renderDeployPathQuiz(n, body) {
  const area = $('deploy-path-area');
  const opts = local.deploy.pathOptions || [];
  area.innerHTML = `
    <div class="q">${escapeHtml(local.deploy.pathQuestion)}</div>
    <div class="opt-list">
      ${opts.map((o) => `
        <div class="opt radio" data-id="${escapeHtml(o.id)}" tabindex="0" role="radio" aria-checked="false">
          <span class="box"></span>
          <div class="o-text"><div class="o-label">${escapeHtml(o.label)}</div></div>
        </div>`).join('')}
    </div>
    <label class="deploy-note-label" style="display:block;margin-top:14px;font-weight:600">补充一句话（必填）：<b>我希望别人怎么访问这个项目？</b></label>
    <textarea id="n5-path-note" rows="2" placeholder="例如：先把项目发到 Vercel，让同学能直接在浏览器打开；或者先在课堂上让大家本地跑一遍。" style="width:100%;box-sizing:border-box;border:1px solid var(--line-2);border-radius:6px;padding:10px;font-family:inherit"></textarea>
    <div class="decision-submit">
      <button id="n5-path-submit" disabled>让 AI 部署导师点评 + 生成报告</button>
    </div>
    <div id="n5-path-fb"></div>`;
  const btn = $('n5-path-submit');
  const noteEl = $('n5-path-note');
  area.querySelectorAll('.opt').forEach((opt) => {
    opt.addEventListener('click', () => {
      area.querySelectorAll('.opt').forEach((o) => { o.classList.remove('sel'); o.setAttribute('aria-checked', 'false'); });
      opt.classList.add('sel');
      opt.setAttribute('aria-checked', 'true');
      btn.disabled = !noteEl.value.trim();
    });
  });
  noteEl.addEventListener('input', () => {
    const sel = area.querySelector('.opt.sel');
    btn.disabled = !(sel && noteEl.value.trim());
  });
  btn.addEventListener('click', async () => {
    const sel = area.querySelector('.opt.sel');
    if (!sel) return;
    const id = sel.dataset.id;
    const label = sel.querySelector('.o-label').textContent.trim();
    const note = noteEl.value.trim();
    if (!note) return;
    btn.disabled = true;
    area.querySelectorAll('.opt').forEach((o) => o.classList.add('locked'));
    $('n5-path-fb').innerHTML = loadingHTML('AI 部署导师正在点评 + 准备生成上线报告…');
    const followHistory = [
      ...local.deploy.pathHistory,
      { role: 'user', content: `我选了 ${id}：${label}。补充说明："${note}"。请点评这种交付方式是否匹配当前项目状态、说明优缺点、指出如果要升级到公网还缺什么条件。` },
    ];
    try {
      const fb = await api.chat('deploy_path', followHistory);
      local.deploy.pathAnswer = { id, label };
      local.deploy.pathNote = note;
      local.deploy.pathFeedback = fb.feedback || '';
      local.deploy.pathHistory.push({ role: 'user', content: `我选了 ${id}：${label}。补充："${note}"` });
      local.deploy.pathHistory.push({ role: 'assistant', content: JSON.stringify(fb) });
      logBehavior(`部署上线 · 第3步「怎么交付」选了 ${id}：${label}，补充：${note}`);
      award({ deliver: 8, design: 4 }, '选择交付方式', false);
      renderDeployPathFeedback(n);
    } catch (e) {
      $('n5-path-fb').innerHTML = errHTML(e.message);
      btn.disabled = false;
      area.querySelectorAll('.opt').forEach((o) => o.classList.remove('locked'));
    }
  });
}

function renderDeployPathFeedback(n) {
  const fb = $('n5-path-fb');
  fb.innerHTML = `
    <div class="verdict">
      <div class="v-label">AI 部署导师点评</div>
      <div class="v-body">${escapeHtml(local.deploy.pathFeedback || '（无反馈）')}</div>
      <div class="v-hint">小贴士：只发 localhost 链接、只发截图/录屏，都不算"真正交付"。课堂作业 → 压缩包 + README 够用；真实用户 → 必须公网部署。</div>
      <div class="decision-submit">
        <button id="n5-path-next">进入第 4 步：生成上线报告 →</button>
      </div>
    </div>`;
  $('n5-path-next').addEventListener('click', () => {
    local.deploy.phase = 4;
    renderNode5Phase(n);
  });
}

// ─────────────────────────────────────────────────────────
// 阶段 4：出上线报告（AI 整合前 3 步 + 项目上下文，生成 7 段交付报告）
// ─────────────────────────────────────────────────────────
function renderNode5Report(n) {
  const body = $('n5-body');
  const out = $('n5-out');
  body.innerHTML = `
    <div class="decision deploy-card">
      <div class="label">第 4 步 · 出上线报告</div>
      <p class="q">AI 部署导师会把你前 3 步的判断 + 整个项目上下文，整理成一份<b>7 段上线检查报告 / 交付说明</b>。</p>
      <p class="deploy-hint">包含：当前项目状态、访问边界说明、上线前检查项、推荐交付方式、给老师/同学看的打开说明、目前限制、下一步上线建议。</p>
      <div class="decision-submit">
        <button id="n5-gen-report">让 AI 生成上线检查报告</button>
      </div>
    </div>`;
  $('n5-gen-report').addEventListener('click', async () => {
    const btn = $('n5-gen-report');
    btn.disabled = true;
    btn.textContent = 'AI 正在整合 3 步判断 + 项目上下文，生成报告…';
    out.innerHTML = loadingHTML('AI 正在按 7 段结构生成上线检查报告…');
    try {
      const ctx = deployReportContext();
      const data = await api.generate('deployReport', ctx);
      local.deploy.report = data.artifact;
      state.artifacts.deployReport = data.artifact;
      logBehavior('部署上线 · 第4步 生成上线检查报告');
      award({ deliver: 10, design: 4, qa: 4 }, '生成上线报告', false);
      finishNode(n.id);
      out.innerHTML = artifactHTML('上线检查报告', renderMarkdown(data.artifact));
      await enhance(out);
      showCompletion(n, out);
    } catch (e) {
      out.innerHTML = errHTML(e.message);
      btn.disabled = false;
      btn.textContent = '让 AI 生成上线检查报告';
    }
  });
}

// 整合前 3 步的问答 + 项目上下文，给 AI 出报告用
function deployReportContext() {
  const d = local.deploy;
  return [
    deployContext(),
    '',
    '【学生 3 步判断汇总】',
    '',
    '第 1 步 · 链接能发吗：',
    `问题：${d.linkQuestion || ''}`,
    `学生选择：${d.linkAnswer?.id || ''}：${d.linkAnswer?.label || ''}`,
    `AI 点评：${d.linkFeedback || ''}`,
    '',
    '第 2 步 · 上线缺什么：',
    `问题：${d.checkQuestion || ''}`,
    `学生勾选的上线检查项：${(d.checkAnswers || []).join('、')}`,
    `AI 评估：${d.checkFeedback || ''}`,
    '',
    '第 3 步 · 怎么交付：',
    `问题：${d.pathQuestion || ''}`,
    `学生选择的交付方式：${d.pathAnswer?.id || ''}：${d.pathAnswer?.label || ''}`,
    `学生补充："${d.pathNote || ''}"`,
    `AI 点评：${d.pathFeedback || ''}`,
  ].join('\n');
}

// 取题/取反馈的通用包装：处理 mock 模式和真实 API 的统一入口
async function fetchDeployQuiz(n, role, extraHistory) {
  // mock 模式或非 mock 都走 api.chat；后端会自动 mock 演示数据
  const history = [...extraHistory];
  return await api.chat(role, history);
}

// ===========================================================================
//  节点 6：客户验收
// ===========================================================================
function renderNode6(n) {
  local = { history: [], started: false, replied: 0, mode: null };
  content().innerHTML = `
    ${headHTML(n)}
    <p class="brief-lite">本工位模拟客户验收场景。最后一步不是“写完就算”，而是要让客户验收、认真回应修改意见。实训评价画像统一在底部入口生成。<b>你想怎么开始？</b><span class="brief-mini">（选错也能随时换）</span></p>
    ${entryCardsHTML(6, '进入客户验收场景，听取客户意见、给出修改回应，完成交付闭环。', '交付验收')}`;

  content().querySelectorAll('#node-acts .path-card').forEach((b) => {
    b.addEventListener('click', () => chooseN6(n, b.dataset.m));
  });
}

function chooseN6(n, mode) {
  local.mode = mode;
  content().querySelectorAll('#node-acts button').forEach((b) => b.classList.toggle('chosen', b.dataset.m === mode));
  const shell = $('node-shell-6');
  if (mode === 'do') {
    renderNode6Work(n, shell);
  } else {
    clearFloatingUI();
    shell.innerHTML = `${learnZoneHTML(6)}
      <div class="decision">
        <div class="label">看完了？</div>
        <div class="q">接下来怎么做？</div>
        <div class="opt-list">
          <div class="opt radio" data-go="do" tabindex="0" role="button"><span class="box"></span><div class="o-text"><div class="o-label">开始实操做项目</div><div class="o-hint">进入客户验收，完成交付闭环</div></div></div>
        </div>
      </div>`;
    wireLearn(shell, 6);
    shell.querySelectorAll('.opt').forEach((o) => o.addEventListener('click', () => chooseN6(n, o.dataset.go)));
  }
  scrollIntoWork(shell);
}

function renderNode6Work(n, shell) {
  local.history = [];
  local.started = false;
  local.replied = 0;
  setNodeStepper(6, 1);
  shell.innerHTML = `
    <div class="dialogue">
      <div class="d-head"><span class="live">客户验收中 · 张老师</span><span>认真回应验收意见</span></div>
      <div class="chat-log" id="chat-log"></div>
      <div class="input-row">
        <input id="chat-in" placeholder="回应客户的验收意见，说说你打算怎么改…" autocomplete="off" />
        <button id="chat-send">回应</button>
      </div>
      <div class="hint">站在交付角度想：客户的担忧合理吗？怎么改最稳妥？</div>
    </div>
    <div class="complete">
      <div class="info">回应客户的验收意见后，本工位完成；实训评价画像请从底部入口生成</div>
      <button class="gen-btn" id="open-portrait-after-acceptance" disabled>查看实训评价画像入口</button>
    </div>
    <div id="acceptance-out"></div>`;

  $('chat-send').addEventListener('click', sendN6);
  $('chat-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendN6(); });
  $('open-portrait-after-acceptance').addEventListener('click', openPortrait);

  kickoffChat('client_acceptance',
    '（软件已经按需求做完了，我来找你验收。请你作为张老师，看着成品给出整体感受和 1~2 条具体的验收意见。）');
}

async function sendN6() {
  const inp = $('chat-in');
  const q = inp.value.trim();
  if (!q || local.busy) return;
  setNodeStepper(6, 2);
  inp.value = '';
  addMsg('you', '我', q);
  local.history.push({ role: 'user', content: q });
  local.busy = true;
  const thinking = addMsg('ai thinking', '张老师', '正在看…');
  try {
    const data = await api.chat('client_acceptance', local.history);
    thinking?.remove();
    addMsg('ai', '张老师', data.reply);
    // 存完整 JSON 而非纯文字 reply：保持对话历史与"JSON 模式"一致，
    // 否则多轮后 DeepSeek 会因前后矛盾而返回空白/纯文字，导致解析失败。
    local.history.push({ role: 'assistant', content: JSON.stringify(data) });
    award(data.dims, data.quality === 'good' ? '认真回应验收意见' : '回应了验收意见', data.quality === 'offtopic');
    if (data.quality === 'good') logBehavior('验收阶段，针对客户意见给出了靠谱的修改方案');
    local.replied++;
    if (local.replied >= 1) completeN6Acceptance();
  } catch (e) {
    thinking?.remove();
    addMsg('ai', '系统', '出错了：' + e.message);
  } finally {
    local.busy = false;
  }
}

function completeN6Acceptance() {
  const btn = $('open-portrait-after-acceptance');
  if (local.acceptanceCompleted) {
    if (btn) btn.disabled = false;
    return;
  }
  setNodeStepper(6, 3);
  local.acceptanceCompleted = true;
  state.artifacts.acceptanceReady = true;
  logBehavior('完成客户验收，交付全流程走通');
  award({ deliver: 8 }, '完成交付', false);
  finishNode(6);
  if (btn) btn.disabled = false;
  const out = $('acceptance-out');
  if (out) showCompletion(NODES[5], out);
}
