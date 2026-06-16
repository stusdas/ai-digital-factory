// ===========================================================================
//  index.js —— Express 服务
//  职责：托管前端静态页面 + 提供 /api/* 接口（统一代理 DeepSeek，Key 不出服务端）。
// ===========================================================================

import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MODEL, IS_MOCK, generateJSON } from './llm.js';
import { CHAT_SYSTEM, GENERATE_SYSTEM, ASSESS_SYSTEM, PORTRAIT_SYSTEM, REQ_SLOTS } from './prompts.js';
import { CHAT_SCHEMA, GENERATE_SCHEMA, ASSESS_SCHEMA, PORTRAIT_SCHEMA } from './schemas.js';
import { mockChat, mockGenerate, mockAssess, mockPortrait } from './mock.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '1mb' }));
// 开发期禁用静态缓存：普通刷新(F5)即可看到最新改动，不必每次硬刷
app.use(express.static(path.join(__dirname, '..', 'public'), {
  etag: false,
  lastModified: false,
  setHeaders: (res) => res.setHeader('Cache-Control', 'no-store'),
}));

// 小工具：把可能很长的上下文裁短，避免浪费 token
const clip = (s, n = 6000) => (typeof s === 'string' && s.length > n ? s.slice(0, n) + '…' : s);

// 节点 1 的兜底：从学生最新一句话里粗略识别他问到了哪个关键点。
// DeepSeek 偶尔不会严格按 prompt 用 "platform/roles/goal/timeline"，
// 而是返回 "user/admin" 之类的近义词甚至空数组，导致前端打不上勾。
// 这里用关键词再扫一遍，取并集，能补回 90% 以上的漏检。
const N1_SLOT_KEYWORDS = {
  platform: ['小程序', 'app', 'APP', '网页', 'web', 'WEB', 'h5', 'H5', 'ios', 'iOS', '安卓', 'android', '移动端', 'pc', 'PC', '载体', '产品形式', '什么平台', '做微信'],
  roles:    ['谁用', '谁管', '谁来管', '谁负责', '用户群', '群体', '管理员', '用的人', '使用者', '受众', '目标用户', '谁维护', '谁管理', '谁来用', '角色', '权限'],
  goal:     ['解决', '痛点', '为什么', '目的', '现状', '什么问题', '为什么做', '为啥', '解决什么', '核心目标', '意义', '为什么需要', '核心痛点'],
  timeline: ['什么时候', '多久', '上线', '截止', '周期', '计划', '月底', 'deadline', 'ddl', 'DDL', '进度', '期限', '什么时间', '日期'],
};
function detectN1Slots(text) {
  const t = String(text || '');
  const hit = [];
  for (const [slot, kws] of Object.entries(N1_SLOT_KEYWORDS)) {
    if (kws.some((kw) => t.includes(kw))) hit.push(slot);
  }
  return hit;
}

// 统一的异步错误处理
const wrap = (fn) => (req, res) =>
  fn(req, res).catch((err) => {
    console.error('[API error]', err?.message || err);
    res.status(500).json({ error: err?.message || '服务端出错了' });
  });

// --- 健康检查：前端用它判断是真 AI 还是演示模式 ---
app.get('/api/health', (req, res) => {
  res.json({ ok: true, model: MODEL, mock: IS_MOCK });
});

// --- 对话型工位（节点 1 客户需求 / 节点 6 客户验收）---
app.post('/api/chat', wrap(async (req, res) => {
  const { role, history } = req.body || {};
  if (!CHAT_SYSTEM[role]) return res.status(400).json({ error: '未知的对话角色：' + role });
  if (!Array.isArray(history) || history.length === 0)
    return res.status(400).json({ error: '缺少对话历史' });

  if (IS_MOCK) return res.json(mockChat(role, history));

  const messages = history.map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: String(m.content || ''),
  }));
  const data = await generateJSON(CHAT_SYSTEM[role], messages, CHAT_SCHEMA, 2048);

  // 节点 1：把 AI 没认出来的关键点用关键词兜底补回，保证前端能正确打勾
  if (role === 'client_requirements') {
    const lastUser = [...history].reverse().find((m) => m.role === 'user')?.content || '';
    const validSlots = new Set(REQ_SLOTS);
    const aiSlots = (Array.isArray(data.newlyCovered) ? data.newlyCovered : [])
      .filter((k) => validSlots.has(k));
    const merged = new Set([...aiSlots, ...detectN1Slots(lastUser)]);
    data.newlyCovered = [...merged];
  }

  res.json(data);
}));

// --- 生成型工位（节点 1 文档 / 节点 2~5 成果物 + 判断题）---
app.post('/api/generate', wrap(async (req, res) => {
  const { task, context } = req.body || {};
  if (!GENERATE_SYSTEM[task]) return res.status(400).json({ error: '未知的生成任务：' + task });

  if (IS_MOCK) return res.json(mockGenerate(task));

  const userMsg = `【供你参考的上下文】\n${clip(context) || '（暂无，请基于案例背景合理生成）'}\n\n请按系统提示完成本工位的成果物与判断题。`;
  const data = await generateJSON(
    GENERATE_SYSTEM[task],
    [{ role: 'user', content: userMsg }],
    GENERATE_SCHEMA,
    6000,
  );
  res.json(data);
}));

// --- 判断题评估（节点 2~5）---
app.post('/api/assess', wrap(async (req, res) => {
  const { task, selectedIds, options, context } = req.body || {};
  if (!ASSESS_SYSTEM[task]) return res.status(400).json({ error: '未知的评估任务：' + task });

  if (IS_MOCK) return res.json(mockAssess(task, selectedIds));

  const userMsg =
    `【这道判断题的全部选项】\n${JSON.stringify(options || [], null, 0)}\n\n` +
    `【学生勾选的选项 id】\n${JSON.stringify(selectedIds || [])}\n\n` +
    `【相关成果物/上下文】\n${clip(context, 4000) || '（略）'}\n\n` +
    `请判断学生选得好不好，给出 verdict、feedback、dims。`;
  const data = await generateJSON(
    ASSESS_SYSTEM[task],
    [{ role: 'user', content: userMsg }],
    ASSESS_SCHEMA,
    2048,
  );
  res.json(data);
}));

// --- 能力画像（节点 6 完成后）---
app.post('/api/portrait', wrap(async (req, res) => {
  const { scores, log } = req.body || {};

  if (IS_MOCK) return res.json(mockPortrait(scores));

  const userMsg =
    `【能力雷达分数（0~100）】\n${JSON.stringify(scores || {})}\n\n` +
    `【学生全流程的关键行为记录】\n${(Array.isArray(log) ? log : []).map((x) => '- ' + x).join('\n') || '（无）'}\n\n` +
    `请基于这些真实行为，生成能力画像。`;
  const data = await generateJSON(
    PORTRAIT_SYSTEM,
    [{ role: 'user', content: userMsg }],
    PORTRAIT_SCHEMA,
    2000,
  );
  res.json(data);
}));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`AI 数字工厂已启动 →  http://localhost:${PORT}`);
});
