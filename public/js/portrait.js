// ===========================================================================
//  portrait.js —— 实训评价画像：行为驱动打分 + 雷达图 + 浮动得分提示
//  核心思想：分数来自学生每一步的"真实决策行为"，不是测验。
// ===========================================================================

import { state } from './state.js';
import { DIMS } from './data.js';
import { api } from './api.js';

const $ = (id) => document.getElementById(id);

// 收到一组维度增量，更新分数 + 弹出提示
export function award(dims, reason, warn = false) {
  if (!dims) return;
  for (const k in dims) {
    if (state.scores[k] === undefined) continue;
    state.scores[k] = Math.max(0, Math.min(100, state.scores[k] + Math.round(dims[k] || 0)));
  }
  // 找出本次变化最大的维度，用于提示文案
  const main = Object.entries(dims)
    .filter(([k]) => state.scores[k] !== undefined && dims[k])
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  if (main) {
    const name = DIMS.find((d) => d.k === main[0])?.name || main[0];
    const sign = main[1] > 0 ? '+' : '';
    toast(reason, `${name} ${sign}${Math.round(main[1])}`, warn || main[1] < 0);
  }
  updatePortrait();
}

function toast(reason, change, warn) {
  const area = $('toast-area');
  const t = document.createElement('div');
  t.className = 'toast' + (warn ? ' warn' : '');
  t.innerHTML = `<div class="t-r">${reason || ''}</div><div class="t-b"><span></span><span class="t-d">${change}</span></div>`;
  area.appendChild(t);
  setTimeout(() => t.remove(), 3600);
}

export function updatePortrait() {
  const wrap = $('dims');
  if (wrap) {
    wrap.innerHTML = '';
    DIMS.forEach((d) => {
      const v = state.scores[d.k] || 0;
      const el = document.createElement('div');
      el.className = 'dim';
      el.innerHTML = `<span><i class="dim-dot" style="background:${d.color}"></i>${d.name}</span><span class="v" style="color:${d.color}">${v}</span>`;
      wrap.appendChild(el);
    });
  }
  // 没有 AI 画像时，给一句基于分数的简易建议
  if (!state.aiPortrait) {
    const adv = $('advice');
    const any = DIMS.some((d) => state.scores[d.k] > 0);
    if (adv && any) {
      const sorted = DIMS.map((d) => ({ ...d, v: state.scores[d.k] })).sort((a, b) => a.v - b.v);
      const weak = sorted[0], strong = sorted[sorted.length - 1];
      adv.innerHTML = `基于你在仿真工位中的真实决策行为：<b>${strong.name}</b> 比较突出（${strong.v}），<b>${weak.name}</b> 还可以再加强（${weak.v}）。走完第 6 步会生成完整的岗位能力画像。`;
    }
  }
  drawRadar();
  updatePortraitAction();
}

// 节点 6 完成后，写入 AI 生成的个性化画像
export function setAIPortrait(p) {
  state.aiPortrait = p;
  const adv = $('advice');
  if (!adv) return;
  adv.innerHTML =
    `<p>${p.summary || ''}</p>` +
    (p.strengths?.length ? `<h5>👍 你的优势</h5><ul>${p.strengths.map((s) => `<li>${s}</li>`).join('')}</ul>` : '') +
    (p.weaknesses?.length ? `<h5>🔧 待提升</h5><ul>${p.weaknesses.map((s) => `<li>${s}</li>`).join('')}</ul>` : '') +
    (p.advice ? `<h5>🧭 下一步建议</h5><p>${p.advice}</p>` : '');
}

export function bindPortraitGeneration() {
  const btn = $('generate-portrait');
  if (!btn) return;
  btn.addEventListener('click', generateAIPortrait);
  updatePortraitAction();
}

function updatePortraitAction() {
  const btn = $('generate-portrait');
  const status = $('portrait-status');
  if (!btn) return;
  if (state.aiPortrait) {
    btn.textContent = '重新生成实训评价画像';
    btn.disabled = false;
    if (status) status.textContent = '已根据当前行为记录生成，可在继续实训后重新生成。';
    return;
  }
  btn.textContent = '完成验收 · 生成实训评价画像';
  btn.disabled = false;
  if (status) {
    status.textContent = state.completed.has(6)
      ? '已完成客户验收，可以生成最终画像。'
      : '建议完成第 6 步客户验收后再生成，画像会更完整。';
  }
}

async function generateAIPortrait() {
  const btn = $('generate-portrait');
  const status = $('portrait-status');
  if (!btn) return;
  btn.disabled = true;
  const oldText = btn.textContent;
  btn.textContent = 'AI 正在生成画像...';
  if (status) status.textContent = '正在汇总你的每一步选择、提问、取舍、验收回应...';
  try {
    const data = await api.portrait(state.scores, state.behaviorLog);
    setAIPortrait(data);
    if (status) status.textContent = state.completed.has(6)
      ? '实训评价画像已生成：它基于完整流程和客户验收行为。'
      : '实训评价画像已生成：后续完成第 6 步后可以重新生成更完整版本。';
  } catch (e) {
    if (status) status.textContent = '生成失败：' + e.message;
    btn.textContent = oldText;
  } finally {
    btn.disabled = false;
    if (state.aiPortrait) btn.textContent = '重新生成实训评价画像';
  }
}

export function togglePortrait() {
  const p = $('portrait-panel');
  p.hidden = !p.hidden;
  if (!p.hidden) {
    updatePortrait();
    updatePortraitAction();
  }
}

export function openPortrait() {
  const p = $('portrait-panel');
  p.hidden = false;
  updatePortrait();
  updatePortraitAction();
}

export function closePortrait() {
  const p = $('portrait-panel');
  p.hidden = true;
}

// --- 雷达图（纯 canvas，不依赖外部库）---
function drawRadar() {
  const c = $('radar');
  if (!c) return;
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height, cx = W / 2, cy = H / 2, R = 100;
  ctx.clearRect(0, 0, W, H);
  const N = DIMS.length;

  ctx.strokeStyle = '#e8e5dd';
  ctx.lineWidth = 1;
  for (let r = 1; r <= 4; r++) {
    ctx.beginPath();
    for (let k = 0; k < N; k++) {
      const a = -Math.PI / 2 + (k * Math.PI * 2) / N;
      const x = cx + Math.cos(a) * R * r / 4, y = cy + Math.sin(a) * R * r / 4;
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
  for (let k = 0; k < N; k++) {
    const a = -Math.PI / 2 + (k * Math.PI * 2) / N;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    ctx.stroke();
  }

  ctx.beginPath();
  DIMS.forEach((d, k) => {
    const v = (state.scores[d.k] || 0) / 100;
    const a = -Math.PI / 2 + (k * Math.PI * 2) / N;
    const x = cx + Math.cos(a) * R * v, y = cy + Math.sin(a) * R * v;
    k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(30,77,63,.18)';
  ctx.fill();
  ctx.strokeStyle = '#1e4d3f';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  DIMS.forEach((d, k) => {
    const v = (state.scores[d.k] || 0) / 100;
    const a = -Math.PI / 2 + (k * Math.PI * 2) / N;
    const x = cx + Math.cos(a) * R * v, y = cy + Math.sin(a) * R * v;
    ctx.beginPath();
    ctx.arc(x, y, 3.4, 0, 7);
    ctx.fillStyle = d.color;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  });

  ctx.font = '600 11px -apple-system,"PingFang SC",sans-serif';
  ctx.textAlign = 'center';
  DIMS.forEach((d, k) => {
    const a = -Math.PI / 2 + (k * Math.PI * 2) / N;
    const x = cx + Math.cos(a) * (R + 22), y = cy + Math.sin(a) * (R + 22) + 4;
    ctx.fillStyle = d.color;
    ctx.fillText(d.name, x, y);
  });
}
