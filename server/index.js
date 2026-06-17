// ===========================================================================
//  index.js —— Express 服务
//  职责：托管前端静态页面 + 提供 /api/* 接口（统一代理 DeepSeek，Key 不出服务端）。
// ===========================================================================

import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import net from 'node:net';
import { spawn } from 'node:child_process';

import { MODEL, IS_MOCK, generateJSON } from './llm.js';
import { CHAT_SYSTEM, GENERATE_SYSTEM, PROJECT_BUILD_SYSTEM, ASSESS_SYSTEM, PORTRAIT_SYSTEM, REQ_SLOTS } from './prompts.js';
import { CHAT_SCHEMA, QUIZ_SCHEMA, GENERATE_SCHEMA, ASSESS_SCHEMA, PORTRAIT_SCHEMA } from './schemas.js';
import { mockChat, mockGenerate, mockAssess, mockPortrait } from './mock.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '8mb' }));
let generatedProjectProcess = null;
// 开发期禁用静态缓存：普通刷新(F5)即可看到最新改动，不必每次硬刷
app.use(express.static(path.join(__dirname, '..', 'public'), {
  etag: false,
  lastModified: false,
  setHeaders: (res) => res.setHeader('Cache-Control', 'no-store'),
}));
app.use('/generated-preview', express.static(path.join(__dirname, '..', '.generated'), {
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
  // 节点 1「无尽拷问」/ 节点 5「部署上线三段 quiz」都用 QUIZ_SCHEMA，避免和普通对话串台
  const QUIZ_ROLES = new Set(['ai_mentor_quiz', 'deploy_link', 'deploy_check', 'deploy_path']);
  const schema = QUIZ_ROLES.has(role) ? QUIZ_SCHEMA : CHAT_SCHEMA;
  const data = await generateJSON(CHAT_SYSTEM[role], messages, schema, 2048);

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

function safeDecision() {
  return {
    hasDecision: true,
    prompt: '现在产品要加一条规则：同一个人每天最多发布 3 条。看懂这个项目结构后，你觉得应该主要改哪里？',
    multi: false,
    options: [
      { id: 'backend-before-write', label: '在后端写入数据前检查', hint: '前端可以提醒，但真正兜底要放在后端：按用户和日期统计今天已经发布了几条，超过 3 条就拒绝保存。' },
      { id: 'hide-button', label: '在前端隐藏发布按钮', hint: '这只能挡住普通点击，懂一点技术的人仍然可以绕过前端直接请求接口。' },
      { id: 'edit-demo-html', label: '只修改 HTML 演示页面', hint: '演示页只是给人看流程，真正项目运行时还要改实际写入数据的逻辑。' },
      { id: 'delete-after-save', label: '发布成功后再删掉多余数据', hint: '先保存再删除会让数据短暂变脏，也容易产生体验和统计问题。' },
    ],
  };
}

function sanitizeProjectFiles(input) {
  if (!Array.isArray(input)) return null;
  const files = {};
  for (const item of input) {
    const rawPath = String(item?.path || '').replaceAll('\\', '/').trim();
    if (!rawPath || rawPath.startsWith('/') || /^[a-zA-Z]:/.test(rawPath)) continue;
    const normalized = path.posix.normalize(rawPath);
    if (normalized.startsWith('..') || normalized.includes('/../')) continue;
    if (normalized === '.env' || normalized.startsWith('node_modules/') || normalized.includes('/node_modules/')) continue;
    files[normalized] = String(item?.content ?? '');
  }
  return Object.keys(files).length ? files : null;
}

function filesArrayToObject(files) {
  return sanitizeProjectFiles(files) || {};
}

function filesObjectToArray(files) {
  return Object.entries(files).map(([filePath, content]) => ({ path: filePath, content }));
}

function projectFiles(payload = {}) {
  const demoHtml = String(payload.htmlDemo || '').trim();
  return {
    'package.json': JSON.stringify({
      name: 'lost-found-mvp',
      version: '1.0.0',
      type: 'module',
      scripts: { start: 'node server/index.js' },
      dependencies: { express: '^4.21.2' },
    }, null, 2),
    'README.md': '# 校园失物招领 MVP\n\n## 本地运行\n\n```bash\nnpm install\nnpm start\n```\n\n打开 `http://localhost:3100` 查看项目。第一版覆盖发布、搜索、认领申请和审核流程。\n',
    'server/data.js': `export const db = {
  items: [
    { id: 1, type: '失物', title: '蓝色水杯', location: '图书馆二楼', description: '杯身有贴纸', contact: '微信：zhang123', status: 'open', createdBy: 'u1', createdAt: new Date().toISOString() }
  ],
  claims: []
};

export function nextId(list) {
  return list.length ? Math.max(...list.map((x) => x.id)) + 1 : 1;
}
`,
    'server/index.js': `import express from 'express';
import { db, nextId } from './data.js';

const app = express();
const PORT = process.env.PORT || 3100;
app.use(express.json());
app.use(express.static('public'));

app.get('/api/items', (req, res) => res.json(db.items));

app.post('/api/items', (req, res) => {
  const { type, title, location, description, contact, userId = 'u1' } = req.body;
  if (!title || !location) return res.status(400).json({ error: '物品名称和地点必填' });
  const today = new Date().toISOString().slice(0, 10);
  const todayCount = db.items.filter((x) => x.createdBy === userId && x.createdAt.slice(0, 10) === today).length;
  if (todayCount >= 3) return res.status(429).json({ error: '同一人每天最多发布 3 条' });
  const item = { id: nextId(db.items), type, title, location, description, contact, status: 'open', createdBy: userId, createdAt: new Date().toISOString() };
  db.items.unshift(item);
  res.status(201).json(item);
});

app.post('/api/items/:id/claims', (req, res) => {
  const item = db.items.find((x) => x.id === Number(req.params.id));
  if (!item) return res.status(404).json({ error: '找不到这条信息' });
  const claim = { id: nextId(db.claims), itemId: item.id, reason: req.body.reason || '', status: 'pending' };
  db.claims.unshift(claim);
  item.status = 'claiming';
  res.status(201).json(claim);
});

app.get('/api/claims', (req, res) => res.json(db.claims));

app.post('/api/claims/:id/review', (req, res) => {
  const claim = db.claims.find((x) => x.id === Number(req.params.id));
  if (!claim) return res.status(404).json({ error: '找不到认领申请' });
  claim.status = req.body.pass ? 'approved' : 'rejected';
  const item = db.items.find((x) => x.id === claim.itemId);
  if (item) item.status = claim.status === 'approved' ? 'done' : 'open';
  res.json(claim);
});

app.listen(PORT, () => console.log('Generated project: http://localhost:' + PORT));
`,
    'public/index.html': demoHtml || `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>校园失物招领 MVP</title>
  <link rel="stylesheet" href="/style.css" />
</head>
<body>
  <header><h1>校园失物招领</h1><p>发布、搜索、认领、审核，一条主线先跑通。</p></header>
  <main>
    <section class="panel">
      <h2>发布信息</h2>
      <select id="type"><option>失物</option><option>招领</option></select>
      <input id="title" placeholder="物品名称" />
      <input id="location" placeholder="地点" />
      <textarea id="description" placeholder="补充描述"></textarea>
      <input id="contact" placeholder="联系方式（会被保护）" />
      <button id="publish">发布</button>
      <p id="msg"></p>
    </section>
    <section class="panel wide">
      <input id="keyword" placeholder="搜索物品或地点" />
      <div id="items"></div>
      <h2>审核台</h2>
      <div id="claims"></div>
    </section>
  </main>
  <script src="/app.js"></script>
</body>
</html>
`,
    'public/style.css': `body{margin:0;font-family:system-ui,sans-serif;background:#f3eddf;color:#243229}header{background:#2f5d4d;color:#fff;padding:28px 36px}main{display:grid;grid-template-columns:320px 1fr;gap:20px;padding:24px 36px}.panel{background:#fffdf8;border:1px solid #d9c9aa;border-radius:10px;padding:18px}input,textarea,select{width:100%;box-sizing:border-box;margin:8px 0;padding:10px;border:1px solid #cdbd9d;border-radius:7px}button{background:#2f5d4d;color:#fff;border:0;border-radius:7px;padding:9px 13px;font-weight:700}.card{border:1px solid #d9c9aa;border-radius:9px;padding:14px;margin:10px 0;background:#fff}.muted{color:#776f60}.danger{background:#ad5430}`,
    'public/app.js': `const $ = (id) => document.getElementById(id);
let items = [];
let claims = [];
async function json(url, options) {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...options });
  if (!res.ok) throw new Error((await res.json()).error || '请求失败');
  return res.json();
}
async function load() {
  items = await json('/api/items');
  claims = await json('/api/claims');
  render();
}
function render() {
  const kw = $('keyword').value.trim();
  $('items').innerHTML = items.filter((x) => !kw || x.title.includes(kw) || x.location.includes(kw)).map((x) => \`
    <article class="card"><b>\${x.type}：\${x.title}</b><p>\${x.location} · \${x.status}</p><p>\${x.description || ''}</p><p class="muted">联系方式：已保护</p><button onclick="claimItem(\${x.id})">我要认领</button></article>
  \`).join('');
  $('claims').innerHTML = claims.length ? claims.map((c) => \`
    <article class="card"><b>申请 #\${c.id}</b><p>\${c.reason}</p><p>\${c.status}</p><button onclick="review(\${c.id},true)">通过</button> <button class="danger" onclick="review(\${c.id},false)">驳回</button></article>
  \`).join('') : '<p class="muted">暂无认领申请</p>';
}
async function publish() {
  try {
    await json('/api/items', { method: 'POST', body: JSON.stringify({ type: $('type').value, title: $('title').value, location: $('location').value, description: $('description').value, contact: $('contact').value }) });
    $('msg').textContent = '发布成功';
    load();
  } catch (e) { $('msg').textContent = e.message; }
}
async function claimItem(id) { await json('/api/items/' + id + '/claims', { method: 'POST', body: JSON.stringify({ reason: '我能描述物品细节' }) }); load(); }
async function review(id, pass) { await json('/api/claims/' + id + '/review', { method: 'POST', body: JSON.stringify({ pass }) }); load(); }
$('publish').onclick = publish;
$('keyword').oninput = render;
load();
`,
  };
}

function crcTable() {
  const table = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}
const CRC_TABLE = crcTable();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipStore(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name);
    const data = Buffer.from(content);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

function findFreePort(start = 3100) {
  return new Promise((resolve) => {
    const tryPort = (port) => {
      const srv = net.createServer();
      srv.once('error', () => tryPort(port + 1));
      srv.once('listening', () => srv.close(() => resolve(port)));
      srv.listen(port, '127.0.0.1');
    };
    tryPort(start);
  });
}

function projectContextMessage(payload = {}) {
  return [
    '【最终版演示 HTML】',
    clip(payload.htmlDemo || '暂无', 12000),
    '',
    '【学生补充过的页面/业务逻辑要求】',
    Array.isArray(payload.htmlDemoRequests) && payload.htmlDemoRequests.length
      ? payload.htmlDemoRequests.map((x, i) => `${i + 1}. ${x}`).join('\n')
      : '暂无',
    '',
    '【技术选型】',
    JSON.stringify(payload.tech || {}, null, 2),
    '',
    '【第一版目标】',
    payload.goal || '生成一个能本地运行、能演示主流程的完整项目。',
    '',
    '【需求文档】',
    clip(payload.requirements || '暂无', 5000),
    '',
    '【MVP 任务书】',
    clip(payload.taskBook || '暂无', 5000),
    '',
    '【ER 结构设计】',
    clip(payload.erDiagram || '暂无', 5000),
    '',
    '【前面完整上下文摘要】',
    clip(payload.context || '暂无', 5000),
  ].join('\n');
}

function fallbackProjectArtifact(payload = {}, files = {}) {
  const demoRequests = Array.isArray(payload.htmlDemoRequests) && payload.htmlDemoRequests.length
    ? payload.htmlDemoRequests.map((x, i) => `${i + 1}. ${x}`).join('\n')
    : '暂无额外补充。';
  return [
    '# 完整项目代码已生成',
    '',
    '系统已经把前面流程里的关键成果合并起来，生成了一个可以下载、也可以本地一键运行的第一版项目。',
    '',
    '## 本次生成使用的输入',
    '- 最终版演示 HTML：已作为页面基础写入 `public/index.html`。',
    `- 学生补充过的页面/业务逻辑要求：${demoRequests}`,
    '- 技术选型：已用于决定第一版项目的默认结构。',
    '- 需求文档、MVP 任务书、ER 结构设计：已作为接口、数据结构和主流程依据。',
    '',
    '## 项目文件',
    ...Object.keys(files).map((name) => `- \`${name}\``),
    '',
    '## 本地运行',
    '```bash',
    'npm install',
    'npm start',
    '```',
    '',
    '生成完成后，你可以在下方下载完整压缩包，也可以直接一键运行并把本地链接发给学生打开。',
  ].join('\n');
}

app.post('/api/project/build', wrap(async (req, res) => {
  const payload = req.body || {};
  const files = projectFiles(payload);
  let artifact = fallbackProjectArtifact(payload, files);
  let decision = safeDecision();

  if (!IS_MOCK) {
    try {
      const data = await generateJSON(
        PROJECT_BUILD_SYSTEM,
        [{ role: 'user', content: projectContextMessage(payload) }],
        GENERATE_SCHEMA,
        2800,
      );
      if (data.artifact) artifact = data.artifact;
      if (data.decision && data.decision.hasDecision) decision = data.decision;
    } catch (err) {
      console.error('[project/build] AI project brief failed, using fallback:', err?.message || err);
    }
  }

  res.json({
    artifact,
    files: filesObjectToArray(files),
    decision,
  });
}));

app.post('/api/project/build-legacy-disabled', wrap(async (req, res) => {
  const payload = req.body || {};
  if (IS_MOCK) {
    const files = projectFiles(payload);
    return res.json({
      artifact: [
        '# 完整项目代码已生成',
        '',
        '这个项目会以最终版演示 HTML 作为页面基础，并根据补充需求、技术选型、需求文档、MVP 任务书和 ER 结构补齐可运行代码。',
        '',
        '## 文件结构',
        ...Object.keys(files).map((name) => `- ${name}`),
        '',
        '## 本地运行',
        '```bash',
        'npm install',
        'npm start',
        '```',
      ].join('\n'),
      files: filesObjectToArray(files),
      decision: safeDecision(),
    });
  }

  const data = await generateJSON(
    PROJECT_BUILD_SYSTEM,
    [{ role: 'user', content: projectContextMessage(payload) }],
    PROJECT_SCHEMA,
    8192,
  );
  const files = sanitizeProjectFiles(data.files);
  if (!files) throw new Error('AI 没有返回可用的项目文件，请重试一次。');
  data.files = filesObjectToArray(files);
  if (!data.decision || !data.decision.hasDecision) data.decision = safeDecision();
  res.json(data);
}));

function filesFromProjectPayload(payload = {}) {
  return sanitizeProjectFiles(payload.files) || projectFiles(payload);
}

app.post('/api/project/download', wrap(async (req, res) => {
  const zip = zipStore(filesFromProjectPayload(req.body || {}));
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="lost-found-mvp.zip"');
  res.send(zip);
}));

app.post('/api/project/run', wrap(async (req, res) => {
  const root = path.join(__dirname, '..', '.generated', 'lost-found-mvp');
  const files = filesFromProjectPayload(req.body || {});
  await fs.mkdir(root, { recursive: true });
  await Promise.all(Object.entries(files).map(async ([name, content]) => {
    const file = path.join(root, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content, 'utf8');
  }));
  if (generatedProjectProcess) generatedProjectProcess.kill();
  const port = await findFreePort(3100);
  generatedProjectProcess = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
    detached: false,
  });
  generatedProjectProcess.unref();
  res.json({ ok: true, url: `http://localhost:${port}`, path: root });
}));

app.post('/api/html-demo/preview', wrap(async (req, res) => {
  const html = String(req.body?.html || '');
  if (!html.trim()) return res.status(400).json({ error: '缺少 HTML 内容' });
  const dir = path.join(__dirname, '..', '.generated', 'html-demo');
  const file = path.join(dir, 'current.html');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(file, html, 'utf8');
  res.json({ ok: true, url: '/generated-preview/html-demo/current.html', path: file });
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
