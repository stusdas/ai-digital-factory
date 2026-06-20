// ===========================================================================
//  app.js —— 启动与导航
//  健康检查（真 AI / 演示模式）、渲染流水线首页、绑定全局按钮。
// ===========================================================================

import { NODES, cnNum } from './data.js';
import { state } from './state.js';
import { api } from './api.js';
import { openNode, goHome, closeLesson } from './nodes.js';
import { bindPortraitGeneration, closePortrait, openPortrait, updatePortrait } from './portrait.js';

const $ = (id) => document.getElementById(id);

// 初始化代码高亮 / ER 图库（CDN，可能未加载完，做容错）
function initLibs() {
  if (window.mermaid) {
    try {
      window.mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'loose' });
    } catch (_) {}
  }
}

// --- 流水线首页 ---
function renderFlow() {
  const g = $('flow-grid');
  g.innerHTML = '';
  NODES.forEach((n) => {
    const done = state.completed.has(n.id);
    const locked = n.id > 1 && !state.completed.has(n.id - 1) && !done;
    const card = document.createElement('div');
    card.className = 'flow-card' + (locked ? ' locked' : '') + (done ? ' done' : '');
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `工位 ${n.id}：${n.title}${locked ? '（未解锁）' : ''}`);
    card.tabIndex = locked ? -1 : 0;
    if (locked) card.setAttribute('aria-disabled', 'true');
    card.innerHTML = `<div class="num">${cnNum(n.id)}</div>
      <div class="role">${n.role}</div>
      <h3>${n.title}</h3>
      <p class="task">${n.task}</p>`;
    if (!locked) card.addEventListener('click', () => openNode(n.id));
    g.appendChild(card);
  });
}

// --- 健康检查：判断真 AI 还是演示模式 ---
async function checkHealth() {
  const badge = $('mode-badge');
  try {
    const h = await api.health();
    state.mock = !!h.mock;
    if (h.mock) {
      badge.className = 'mode-badge mock';
      badge.textContent = '演示模式（未配 Key）';
    } else {
      badge.className = 'mode-badge live';
      badge.textContent = '已接入 AI · ' + (h.model || '');
    }
  } catch (e) {
    badge.className = 'mode-badge mock';
    badge.textContent = '后端未连接';
  }
}

// --- 绑定全局按钮 ---
function bind() {
  $('start-btn').addEventListener('click', () => openNode(1));
  $('back-btn').addEventListener('click', goHome);
  $('lesson-back').addEventListener('click', () => closeLesson());
  $('dock-toggle').addEventListener('click', openPortrait);
  $('portrait-close').addEventListener('click', closePortrait);

  // 完成某工位 → 更新画像入口提示
  document.addEventListener('factory:completed', () => {
    if (state.completed.size > 0) $('portrait-hint').textContent = '已生成（点开查看）';
    renderFlow();
  });
  // 返回首页 → 重新渲染流水线（解锁状态可能变化）
  document.addEventListener('factory:home', renderFlow);

  // 键盘可达性：用 role="button" 的可点击块（流水线卡片、判断题选项、知识卡）
  // 支持 Enter / 空格触发，等同点击。
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target.closest?.('.flow-card, .opt, .learn');
    if (el && !el.getAttribute('aria-disabled')) {
      e.preventDefault();
      el.click();
    }
  });
}

// --- 启动 ---
initLibs();
bind();
bindPortraitGeneration();
renderFlow();
updatePortrait();
checkHealth();
