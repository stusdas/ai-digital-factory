// ===========================================================================
//  nodes.js —— 6 个工位的交互
//  节点 1：与 AI 客户对话挖需求 → 生成需求文档
//  节点 2~5：AI 生成成果物 + 一道判断题（AI 评估学生的判断）
//  节点 6：AI 客户验收 → 生成能力画像
//  贯穿始终：学生每一步的真实行为 → 喂给能力画像。
// ===========================================================================

import { state, logBehavior, contextSoFar } from './state.js';
import { NODES, REQ_SLOTS, LEARN, SYLLABUS, cnNum } from './data.js';
import { api } from './api.js';
import { renderMarkdown, enhance } from './markdown.js';
import { award, openPortrait, setAIPortrait } from './portrait.js';

const $ = (id) => document.getElementById(id);
const content = () => $('node-content');
const floatingUI = () => $('node-floating-ui');

// 每个工位关联的"主能力维度"（用于学习探究的小额加分）
const NODE_DIM = { 1: 'req', 2: 'design', 3: 'design', 4: 'ai', 5: 'qa', 6: 'deliver' };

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
function syllabusHTML(nodeId) {
  const sy = SYLLABUS[nodeId];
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
  const sy = SYLLABUS[nodeId];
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
      ${n.id < 6 ? `<button class="next-node">进入下一工位 →</button>` : `<button class="next-node">查看能力画像 →</button>`}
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

    <p class="brief-lite">客户张老师想做这个小程序，可他自己说不清到底要啥。<b>这一步，你想怎么开始？</b><span class="brief-mini">（选错也能随时换）</span></p>

    <div class="split-paths" id="acts">
      <button class="path-card path-do" data-m="ask">
        <div class="pc-content">
          <span class="pc-tag">✦ 实操演练</span>
          <span class="pc-title">直接开始做项目</span>
          <span class="pc-desc">进入工作场景，通过与 AI 客户沟通，直接完成需求分析任务。</span>
        </div>
        <div class="pc-action">进入工位 →</div>
      </button>
      <button class="path-card path-learn" data-m="learn">
        <div class="pc-content">
          <span class="pc-tag">理论储备</span>
          <span class="pc-title">系统学习理论</span>
          <span class="pc-desc">我还不太懂，先像看课本一样，系统学习一下《需求分析》的知识体系。</span>
        </div>
        <div class="pc-action">查看目录 →</div>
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

async function genRequirementsDoc() {
  if (!local.phase2Done) {
    const btn = $('gen-doc');
    if (btn) btn.disabled = true;
    const target = $('n1-doc');
    updateNode1Stepper(2);

    target.innerHTML = `
      <div class="decision phase2-card" style="margin-top:20px; border-color:var(--ai-edge); background:var(--ai-soft);">
        <div class="label" style="color:var(--ai);">AI 架构导师 · 灵魂拷问</div>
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

    // 旧版：多选完后会再问「继续拷问 / 直接出文档」。这里直接进入生成文档，去掉中转。
    $('btn-p2-submit').addEventListener('click', () => {
      local.phase2Done = true;
      doGenReqDoc();
    });
    return;
  }
}

async function doGenReqDoc() {
  const btn = $('gen-doc');
  if (btn) btn.disabled = true;
  const target = $('n1-doc');
  updateNode1Stepper(3);

  const transcript = local.history
    .filter((m) => !m.content.startsWith('（'))
    .map((m) => (m.role === 'assistant' ? '客户' : '我') + '：' + m.content)
    .join('\n');

  target.innerHTML = loadingHTML('AI 正在把你的沟通整理成最终需求文档…');
  try {
    const data = await api.generate('requirements', transcript || '（学生未充分沟通，请基于案例背景生成）');
    state.artifacts.requirements = data.artifact;
    target.innerHTML = artifactHTML('需求文档', renderMarkdown(data.artifact));
    await enhance(target);
    logBehavior(`需求阶段：与客户确认宏观目标，并补充了 4 类防坑设计，最终生成需求文档`);
    award({ req: local.gotKeys.size >= 4 ? 6 : 3, deliver: 4 }, '产出需求文档', false);
    finishNode(1);
    showCompletion(NODES[0], target);
    if (state.completed.size === 1) openPortrait();
  } catch (e) {
    target.innerHTML = errHTML(e.message);
    if (btn) btn.disabled = false;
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
}

// ===========================================================================
//  节点 2~5：AI 生成成果物 + 判断题
// ===========================================================================
function renderGenerateNode(n) {
  local = { decided: false };
  content().innerHTML = `
    ${headHTML(n)}
    ${learnZoneHTML(n.id)}
    <div class="complete" id="gen-bar">
      <div class="info">点右边，让 AI 先把这一步的成果物跑出来，你再判断</div>
      <button class="gen-btn" id="gen-btn">▶ 让 AI 生成《${n.title}》成果</button>
    </div>
    <div id="gen-out"></div>`;
  wireLearn(content(), n.id);
  $('gen-btn').addEventListener('click', () => doGenerate(n));
}

async function doGenerate(n) {
  const bar = $('gen-bar');
  const out = $('gen-out');
  $('gen-btn').disabled = true;
  bar.querySelector('.info').textContent = '生成中…';
  out.innerHTML = loadingHTML(`AI 正在生成《${n.title}》的成果物…`);
  try {
    const data = await api.generate(n.gen, contextSoFar());
    state.artifacts[n.gen] = data.artifact;
    logBehavior(`在《${n.title}》工位让 AI 生成了成果物`);

    out.innerHTML = artifactHTML(n.title, renderMarkdown(data.artifact));
    await enhance(out);
    bar.remove();

    if (data.decision && data.decision.hasDecision) {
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
          <span class="pc-tag">✓ 实操演练</span>
          <span class="pc-title">直接开始做项目</span>
          <span class="pc-desc">进入产品规划场景，在 AI 产品经理协助下，把需求文档转成第一版 MVP 任务书。</span>
        </div>
        <div class="pc-action">进入工位 →</div>
      </button>
      <button class="path-card path-learn" data-m="learn">
        <div class="pc-content">
          <span class="pc-tag">理论储备</span>
          <span class="pc-title">系统学习理论</span>
          <span class="pc-desc">我还不太懂，先像看课本一样，系统学习一下《任务拆解》的知识体系。</span>
        </div>
        <div class="pc-action">查看目录 →</div>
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
    const next = document.createElement('div');
    next.className = 'decision-submit';
    next.innerHTML = '<button id="n2-to-phase3">进入第三步：生成开发任务书</button>';
    body.querySelector('.decision').appendChild(next);
    $('n2-to-phase3').addEventListener('click', () => { local.phase = 3; renderNode2Phase(n); });
  });
}

function node2ChoiceSummary() {
  const flow = N2_MAIN_FLOWS.find((o) => o.id === local.mainFlowChoice)?.label || '未选择';
  const grouped = Object.fromEntries(N2_LEVELS.map((l) => [l.id, []]));
  N2_FEATURES.forEach((f) => grouped[local.featureLevels[f.id] || 'no'].push(f.label));
  return `【学生选择的业务主线】\n${flow}\n\n【学生划定的 MVP 范围】\n必须做：${grouped.must.join('、') || '无'}\n以后做：${grouped.later.join('、') || '无'}\n暂不考虑：${grouped.no.join('、') || '无'}`;
}

function renderNode2TaskBook(n) {
  const body = $('n2-body');
  body.innerHTML = `
    <div class="complete" id="n2-gen-bar">
      <div class="info">前两步已经完成。现在让 AI 根据需求文档和你的取舍，生成《第一版 MVP 任务书》。</div>
      <button class="gen-btn" id="n2-gen-book">生成开发任务书</button>
    </div>`;
  $('n2-gen-book').addEventListener('click', () => genNode2TaskBook(n));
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
//  节点 6：客户验收 + 能力画像
// ===========================================================================
function renderNode6(n) {
  local = { history: [], started: false, replied: 0 };
  content().innerHTML = `
    ${headHTML(n)}
    <div class="dialogue">
      <div class="d-head"><span class="live">客户验收中 · 张老师</span><span>认真回应验收意见</span></div>
      <div class="chat-log" id="chat-log"></div>
      <div class="input-row">
        <input id="chat-in" placeholder="回应客户的验收意见，说说你打算怎么改…" autocomplete="off" />
        <button id="chat-send">回应</button>
      </div>
      <div class="hint">站在交付角度想：客户的担忧合理吗？怎么改最稳妥？</div>
    </div>
    ${learnZoneHTML(6)}
    <div class="complete">
      <div class="info">回应客户的验收意见后，可生成你的能力画像</div>
      <button class="gen-btn" id="gen-portrait" disabled>▶ 完成验收 · 生成能力画像</button>
    </div>
    <div id="portrait-out"></div>`;

  wireLearn(content(), 6);
  $('chat-send').addEventListener('click', sendN6);
  $('chat-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendN6(); });
  $('gen-portrait').addEventListener('click', genPortrait);

  kickoffChat('client_acceptance',
    '（软件已经按需求做完了，我来找你验收。请你作为张老师，看着成品给出整体感受和 1~2 条具体的验收意见。）');
}

async function sendN6() {
  const inp = $('chat-in');
  const q = inp.value.trim();
  if (!q || local.busy) return;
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
    if (local.replied >= 1) $('gen-portrait').disabled = false;
  } catch (e) {
    thinking?.remove();
    addMsg('ai', '系统', '出错了：' + e.message);
  } finally {
    local.busy = false;
  }
}

async function genPortrait() {
  const btn = $('gen-portrait');
  btn.disabled = true;
  const out = $('portrait-out');
  out.innerHTML = loadingHTML('AI 正在根据你这一路的真实行为，生成能力画像…');
  try {
    const data = await api.portrait(state.scores, state.behaviorLog);
    setAIPortrait(data);
    out.innerHTML = artifactHTML('能力画像 · 验收报告', renderMarkdown(
      `## 客户验收：通过 ✅\n\n${data.summary}\n\n` +
      `### 👍 你的优势\n${(data.strengths || []).map((s) => '- ' + s).join('\n')}\n\n` +
      `### 🔧 待提升\n${(data.weaknesses || []).map((s) => '- ' + s).join('\n')}\n\n` +
      `### 🧭 下一步建议\n${data.advice || ''}`,
    ));
    await enhance(out);
    logBehavior('完成客户验收，交付全流程走通');
    award({ deliver: 8 }, '完成交付', false);
    finishNode(6);
    showCompletion(NODES[5], out);
    openPortrait();
  } catch (e) {
    out.innerHTML = errHTML(e.message);
    btn.disabled = false;
  }
}
