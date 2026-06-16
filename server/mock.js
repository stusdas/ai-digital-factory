// ===========================================================================
//  mock.js —— 演示模式的假数据
//  没有 API Key 时，让 6 个工位都能点通、看到效果（只是内容是预设的）。
// ===========================================================================

const clientReplies = [
  '哎呀这个我没仔细想过，你是专业的，你帮我拿个主意呗！',
  '对对对，差不多就那个意思，简单点就行，能用就好。',
  '你这么一问我才想起来，确实得考虑一下，你说该怎么弄好？',
];
let chatTurn = 0;

export function mockChat(role, history) {
  const lastUser = [...history].reverse().find((m) => m.role === 'user')?.content || '';
  const text = String(lastUser);

  if (role === 'client_acceptance') {
    return {
      reply: '整体我挺满意的！就一点——认领的时候能不能再确认一下身份，别让人随便冒领。你打算怎么改？',
      newlyCovered: text.length > 6 ? ['deliver'] : [],
      quality: text.length > 6 ? 'good' : 'vague',
      dims: { req: 0, design: 0, ai: 0, qa: 5, deliver: text.length > 6 ? 12 : 3 },
    };
  }

  // 节点 1：根据关键词粗略判断学生问到了哪个点（仅演示用）
  const map = [
    ['user', ['谁', '用户', '老师', '学生']],
    ['post', ['发布', '怎么发', '照片', '描述', '上传']],
    ['claim', ['认领', '审核', '冒认', '确认']],
    ['admin', ['管理员', '权限', '删除', '封']],
    ['data', ['数据', '保留', '多久', '隐私', '联系方式']],
    ['edge', ['重复', '虚假', '恶意', '举报', '限制', '频次']],
  ];
  const covered = [];
  for (const [key, kws] of map) {
    if (kws.some((k) => text.includes(k))) covered.push(key);
  }
  const good = covered.length > 0;
  const reply = good
    ? '问得好！这个确实得说清楚——' +
      ({
        user: '主要是全校学生和老师都能用，管理员是我们学生处几个老师，普通人不能删别人的。',
        post: '就填个物品描述、在哪捡的、什么时候，最好能拍张照片，再留个联系方式。',
        claim: '认领得审核一下，让认领人提点证明，失主或管理员确认，免得有人冒认。',
        admin: '管理员要能审核认领、删垃圾帖、对乱发的人封号，还想看点统计。',
        data: '超过三个月没人认领的就自动归档吧；联系方式别公开，只在认领时给看。',
        edge: '同一个人一天最多发 3 条防刷屏；虚假信息能举报，我们来处理。',
      })[covered[0]]
    : clientReplies[chatTurn++ % clientReplies.length];

  return {
    reply,
    newlyCovered: covered,
    quality: good ? 'good' : 'vague',
    dims: { req: good ? 12 : 0, design: 0, ai: good ? 3 : 2, qa: 0, deliver: 0 },
  };
}

export function mockGenerate(task) {
  const A = {
    requirements: {
      artifact:
        '# 需求文档：校园失物招领小程序\n\n> （演示数据）配置真实 API Key 后，这份文档会根据你和客户的真实对话生成。\n\n**一句话背景**：方便全校师生发布、认领失物，由学生处老师审核管理。\n\n## 目标用户\n- 全校学生、老师（发布/认领）\n- 学生处管理员（审核/管理）\n\n## 功能列表\n- 发布失物（描述、地点、时间、照片、联系方式）\n- 失物列表与搜索\n- 认领申请（需审核，防冒认）\n- 管理员审核、删除、封号、统计\n\n## 关键规则\n- 超 3 个月无人认领自动归档\n- 联系方式仅认领环节展示\n- 同一人每天最多发 3 条\n\n## 第一版暂不做\n- 积分排行榜、AI 自动识别、社交评论',
      decision: { hasDecision: false, prompt: '', multi: false, options: [] },
    },
    userStories: {
      artifact:
        '# 用户故事 + 功能清单（演示数据）\n\n**"用户故事"是啥**：用一句话说清"谁、想干啥、为了啥"，让大家不跑偏。\n\n- 作为**学生**，我想发布捡到的失物，以便失主能找到我。\n- 作为**失主**，我想搜索失物列表，以便快速找回东西。\n- 作为**认领人**，我想提交认领申请，以便证明东西是我的。\n- 作为**管理员**，我想审核认领，以便防止冒领。\n\n| 功能 | 说明 |\n|---|---|\n| 发布失物 | 核心 |\n| 失物列表 | 核心 |\n| 认领审核 | 核心 |\n| 管理后台 | 核心 |',
      decision: {
        hasDecision: true,
        prompt: '第一版（MVP）应该先做哪些功能？砍掉可以以后再说的"伪需求"。',
        multi: true,
        options: [
          { id: 'f1', label: '发布失物', hint: '让用户填写并提交失物信息' },
          { id: 'f2', label: '失物列表与搜索', hint: '浏览、查找已发布的失物' },
          { id: 'f3', label: '认领申请与审核', hint: '认领需管理员或失主确认' },
          { id: 'f4', label: '管理员后台', hint: '审核、删帖、封号' },
          { id: 'f5', label: '积分排行榜', hint: '给活跃用户排名加积分' },
          { id: 'f6', label: 'AI 自动识别物品', hint: '上传照片自动识别是什么东西' },
          { id: 'f7', label: '失物社交评论区', hint: '大家在帖子下面评论互动' },
        ],
      },
    },
    taskBook: {
      artifact:
        '# 校园失物招领小程序 · 第一版 MVP 任务书（演示数据）\n\n## 1. 业务主线\n发布失物/寻物 -> 浏览搜索 -> 认领申请 -> 管理员审核 -> 联系归还\n\n## 2. 第一版功能范围\n1. 发布失物/寻物信息：没有发布，系统没有内容。\n2. 失物列表与搜索：用户要能找到信息。\n3. 认领申请：找到了以后要能发起认领。\n4. 管理员审核：防止冒领和垃圾信息。\n5. 联系方式保护：能完成联系，但不直接公开隐私。\n\n## 3. 暂缓功能\n1. 积分排行榜：增强体验，但不影响主流程。\n2. AI 自动识别物品：技术成本高，第一版先不做。\n3. 失物评论区：容易增加管理成本。\n4. 校园热榜：展示型功能，不是核心业务。\n\n## 4. 开发任务清单\n| 编号 | 任务 | 说明 | 验收标准 |\n|---|---|---|---|\n| T1 | 发布失物/寻物信息 | 用户填写物品名称、地点、时间、描述、联系方式 | 提交后能在列表中看到 |\n| T2 | 失物列表与搜索 | 用户查看全部信息，并按关键词搜索 | 输入关键词能筛选结果 |\n| T3 | 认领申请 | 用户对某条信息发起认领并填写说明 | 系统记录认领人和说明 |\n| T4 | 管理员审核 | 管理员通过或驳回认领申请 | 审核后状态发生变化 |\n| T5 | 联系方式保护 | 普通浏览时隐藏完整联系方式 | 只有必要环节才显示联系方式 |\n\n## 5. 下一步交给“方案生成”工位\n下一工位需要根据这份任务书，生成第一版可运行的软件方案。',
      decision: { hasDecision: false, prompt: '', multi: false, options: [] },
    },
    erDiagram: {
      artifact:
        '# 数据结构设计（演示数据）\n\n**"ER 图"是啥**：把要存的数据画成几张表、理清关系，免得写代码反复返工。\n\n```mermaid\nerDiagram\n    USER ||--o{ ITEM : posts\n    ITEM ||--o{ CLAIM : has\n    USER ||--o{ CLAIM : submits\n    USER {\n      int id\n      string name\n      string role\n    }\n    ITEM {\n      int id\n      string title\n      string location\n      datetime found_at\n      string photo\n    }\n    CLAIM {\n      int id\n      int item_id\n      string proof\n    }\n```\n\n## 接口设计\n\n| 方法 | 路径 | 说明 |\n|---|---|---|\n| POST | /items | 发布失物 |\n| GET | /items | 失物列表 |\n| POST | /claims | 提交认领 |\n| POST | /claims/:id/review | 审核认领 |',
      decision: {
        hasDecision: true,
        prompt: '下面这些说法里，哪些是这版设计**真正存在的问题**？',
        multi: true,
        options: [
          { id: 'p1', label: 'ITEM 表没有存联系方式字段', hint: '需求里要留联系方式' },
          { id: 'p2', label: 'CLAIM 表没有"状态"字段', hint: '审核中/通过/拒绝无法记录' },
          { id: 'p3', label: '缺少发布时间，无法做每天限发 3 条', hint: '防刷规则要用到' },
          { id: 'p4', label: '应该把所有表合成一张大表', hint: '（干扰项）' },
          { id: 'p5', label: '字段名用了英文', hint: '（干扰项）' },
        ],
      },
    },
    code: {
      artifact:
        '# 发布失物的后端接口（演示数据）\n\n这段代码实现"发布失物"：接收前端提交的数据，做基本校验，存进数据库。\n\n```javascript\n// POST /items —— 发布一条失物信息\napp.post(\'/items\', async (req, res) => {\n  const { title, location, foundAt, photo, contact } = req.body;\n  // 基本校验：标题和地点必填\n  if (!title || !location) {\n    return res.status(400).json({ error: \'标题和地点不能为空\' });\n  }\n  // 写入数据库\n  const item = await db.items.create({\n    title, location, foundAt, photo, contact,\n    createdAt: new Date(),\n  });\n  res.json({ ok: true, id: item.id });\n});\n```\n\n**这段代码在干啥**：先从请求里取出字段，标题/地点为空就报错，否则存库并返回新 id。',
      decision: {
        hasDecision: true,
        prompt: '要加"同一人每天最多发 3 条"，这条限制应该加在哪一步？',
        multi: false,
        options: [
          { id: 'c1', label: '写入数据库之前，先查该用户今天已发布条数', hint: '在校验通过后、create 之前' },
          { id: 'c2', label: '在前端页面把发布按钮藏起来', hint: '前端控制' },
          { id: 'c3', label: '在返回结果之后再判断', hint: '已经存完了' },
          { id: 'c4', label: '不用加，数据库会自己拦', hint: '靠数据库默认行为' },
        ],
      },
    },
    tests: {
      artifact:
        '# 测试用例 + Code Review（演示数据）\n\n**为什么要测试**：写完不代表对，测一遍才知道边界情况会不会出岔子。\n\n| 用例 | 输入 | 期望结果 |\n|---|---|---|\n| 正常发布 | 完整字段 | 成功，返回 id |\n| 缺标题 | 无 title | 返回 400 报错 |\n| 超频次 | 当天第 4 条 | 被拒绝 |\n\n## Code Review 报告\n- 🔴 未校验 contact 格式，可能存入脏数据\n- 🔴 联系方式直接返回，存在隐私泄露风险\n- 🟡 没有处理数据库写入失败的情况\n- ⚪ 变量命名可以更统一\n- ⚪ 缺少日志',
      decision: {
        hasDecision: true,
        prompt: '交付前时间有限，下面哪些缺陷**必须先修**？',
        multi: true,
        options: [
          { id: 'd1', label: '联系方式直接返回，隐私泄露', hint: '需求要求不公开联系方式' },
          { id: 'd2', label: '数据库写入失败没处理，可能崩溃', hint: '影响稳定' },
          { id: 'd3', label: '未校验 contact 格式', hint: '脏数据' },
          { id: 'd4', label: '变量命名不统一', hint: '风格问题' },
          { id: 'd5', label: '缺少日志', hint: '可以以后补' },
        ],
      },
    },
  };
  return A[task] || A.requirements;
}

export function mockAssess(task, selectedIds = []) {
  const truth = {
    userStories: ['f1', 'f2', 'f3', 'f4'],
    erDiagram: ['p1', 'p2', 'p3'],
    code: ['c1'],
    tests: ['d1', 'd2', 'd3'],
  }[task] || [];

  const hit = selectedIds.filter((id) => truth.includes(id)).length;
  const wrong = selectedIds.filter((id) => !truth.includes(id)).length;
  const verdict = hit >= truth.length && wrong === 0 ? 'great' : hit > 0 ? 'ok' : 'off';
  const main = { userStories: 'design', erDiagram: 'design', code: 'ai', tests: 'qa' }[task] || 'design';
  const base = verdict === 'great' ? 13 : verdict === 'ok' ? 8 : 2;
  const dims = { req: 0, design: 0, ai: 0, qa: 0, deliver: 0 };
  dims[main] = base;

  const feedback =
    (verdict === 'great'
      ? '很到位！你准确抓住了关键、没被干扰项带偏。'
      : verdict === 'ok'
      ? '方向对，但还有可以再斟酌的地方——对照正确答案再想想。'
      : '再想想：有些关键的没选到。') + '（演示数据，配置 API Key 后这里是 AI 的真实点评。）';

  return { verdict, feedback, dims };
}

export function mockPortrait(scores = {}) {
  return {
    summary: '（演示数据）你是一名"敢上手、会借力 AI"的实战型选手，把一个软件从需求做到了交付。',
    strengths: ['需求阶段主动追问，需求澄清能力不错', '愿意核验 AI 的产出，而不是照单全收'],
    weaknesses: ['质量验证还可以更细，多关注边界与缺陷分级'],
    advice: '下一步：挑一个真实小项目，重点练"找毛病"——写测试、做 Code Review。配置 API Key 后，这里会根据你的真实行为生成专属建议。',
  };
}
