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

  // 部署上线 mock 通用工具：从历史第一条 user 消息里识别项目类型 / 项目名 / 启动命令 / 端口
  // 让学生切到不同项目（Node/HTML/Python）看到不同的演示题，不写死
  function inferProjectFromCtx(userText) {
    const t = String(userText || '');
    // 项目名：抓 "项目名：xxx" 或 "项目名:xxx"
    const nameMatch = t.match(/项目名[：:]\s*([^\n]+)/);
    const name = (nameMatch && nameMatch[1].trim()) || '当前项目';
    // 目标用户：抓 "目标用户：xxx"
    const audMatch = t.match(/目标用户[：:]\s*([^\n]+)/);
    const audienceRaw = (audMatch && audMatch[1].trim()) || '老师或同学';
    const audience = audienceRaw.replace(/[+、，,]/g, '或');
    const audienceImmediate = audience.split('或')[0].trim() || audience;
    // 启动方式：抓 "推断出的本地启动方式：xxx"
    const startMatch = t.match(/推断出的本地启动方式[：:]\s*([^\n]+)/);
    let startCmd = (startMatch && startMatch[1].trim()) || 'npm start';
    if (startCmd.startsWith('（')) startCmd = 'npm start';
    // 访问地址：抓 "推断出的本地访问地址：xxx"
    const urlMatch = t.match(/推断出的本地访问地址[：:]\s*([^\n]+)/);
    let url = (urlMatch && urlMatch[1].trim()) || 'http://localhost:3000';
    if (url.startsWith('（')) url = 'http://localhost:3000';
    // 项目类型推断
    let type = 'node';
    const tlc = t.toLowerCase();
    if (/\.py\b|flask|fastapi|django|uvicorn|python/.test(tlc)) type = 'python';
    else if (/纯\s*html|纯\s*静态|静态页|html\s*演示|file:\/\//.test(tlc) || /\.html\b/.test(tlc) && !/server|express|node/.test(tlc)) type = 'html';
    return { type, name, audience, audienceImmediate, startCmd, url };
  }

  // 节点 1【无尽拷问】演示模式：固定一组防坑细节问题，按已问次数循环
  if (role === 'ai_mentor_quiz') {
    const asked = history.filter((m) => m.role === 'assistant').length;
    const bank = [
      {
        feedback: '不错，认领流程有审核就稳了。',
        question: '【历史归档】一条失物信息发布 30 天后还是没人认领，系统应该怎么处理？',
        options: [
          { id: 'A', label: '一直放在首页，占位置' },
          { id: 'B', label: '超过 30 天自动归档，仍可在历史中检索' },
          { id: 'C', label: '直接物理删除，节省空间' },
        ],
        dims: { req: 2, design: 3, ai: 0, qa: 0, deliver: 0 },
      },
      {
        feedback: '归档而不是删除是对的，保留了追溯。',
        question: '【异常发布】如果有人一天发几十条无关信息刷屏，系统应该怎么办？',
        options: [
          { id: 'A', label: '不限制，方便大家' },
          { id: 'B', label: '限制每天发布数量 + 举报 + 管理员处理' },
          { id: 'C', label: '所有用户都不能发，只能管理员发' },
        ],
        dims: { req: 0, design: 2, ai: 0, qa: 3, deliver: 0 },
      },
      {
        feedback: '防刷+举报+人工，这是平台治理的标准组合。',
        question: '【消息触达】认领审核通过后，怎么让失主和认领人顺利联系上？',
        options: [
          { id: 'A', label: '在平台内做站内信，所有沟通都在小程序里走' },
          { id: 'B', label: '直接展示双方手机号，方便打电话' },
          { id: 'C', label: '什么都不通知，让用户自己回来刷新看' },
        ],
        dims: { req: 0, design: 3, ai: 0, qa: 0, deliver: 2 },
      },
      {
        feedback: '站内信是相对平衡的方案。',
        question: '【数据备份】后台数据库如果挂了，学生处想找回一周内的失物信息，应该？',
        options: [
          { id: 'A', label: '靠运气，没做备份' },
          { id: 'B', label: '每天自动备份，保留近 30 天' },
          { id: 'C', label: '只备份到本地 U 盘' },
        ],
        dims: { req: 0, design: 4, ai: 0, qa: 0, deliver: 0 },
      },
      {
        feedback: '云端自动备份是最稳的。',
        question: '【图片存储】用户上传的失物照片越来越多，存储成本压力大，怎么办？',
        options: [
          { id: 'A', label: '压缩后存对象存储，加 CDN 加速' },
          { id: 'B', label: '全部存到数据库 BLOB 字段里' },
          { id: 'C', label: '限制只能传 1 张图，且小于 100KB' },
        ],
        dims: { req: 0, design: 3, ai: 0, qa: 0, deliver: 0 },
      },
    ];
    return bank[asked % bank.length];
  }

  // ─────────────────────────────────────────────────────────
  // 节点 5 部署上线：3 段 quiz 演示数据
  // 真实项目下，AI 会按上下文动态生成；这里是 mock 模式下的固定演示
  // ─────────────────────────────────────────────────────────

  // 阶段 1：链接能发吗（单选，4 选项）
  // mock 模式也要按上下文动态出题：从 history 第一条 user 消息里识别项目类型
  if (role === 'deploy_link') {
    const asked = history.filter((m) => m.role === 'assistant').length;
    const firstUser = (history.find((m) => m.role === 'user') || {}).content || '';
    const ctx = inferProjectFromCtx(firstUser);
    // 三套模板：Node + 端口 / 纯 HTML / Python Flask
    const banks = {
      node: [
        {
          feedback: '',
          question: `你刚把这个项目（${ctx.name}）跑起来了，访问地址是 ${ctx.url}。如果把这个链接直接发给${ctx.audience}，他能在自己电脑上打开吗？`,
          options: [
            { id: 'A', label: `能，${ctx.audience}和我用一样浏览器就能打开` },
            { id: 'B', label: '能，因为项目已经在运行' },
            { id: 'C', label: '不能，localhost / 127.0.0.1 只代表本机，换台电脑就找不到这个服务' },
            { id: 'D', label: '我把项目压缩包发给对方，他解压就能用同样的地址访问' },
          ],
          dims: { deliver: 8, design: 2 },
        },
        {
          feedback: '对，localhost / 127.0.0.1 只代表本机，换台电脑就找不到这个服务。',
          question: `那${ctx.audienceImmediate}想看你的项目，有没有办法让他在自己电脑上也打开？`,
          options: [
            { id: 'A', label: '没救，只能在他电脑再装一遍' },
            { id: 'B', label: '把服务监听改成 0.0.0.0，告诉他你电脑在局域网的 IP' },
            { id: 'C', label: '直接把这个地址发给他就行' },
            { id: 'D', label: '装个手机模拟器就能访问' },
          ],
          dims: { deliver: 6, design: 2 },
        },
      ],
      html: [
        {
          feedback: '',
          question: `你刚把这份纯 HTML 演示稿（${ctx.name}）在本地打开了，文件路径是 ${ctx.url}。如果把这个 file:// 链接直接发给${ctx.audience}，他能在自己电脑上打开吗？`,
          options: [
            { id: 'A', label: `能，HTML 是通用文件，谁都能打开` },
            { id: 'B', label: '能，因为我电脑已经存好了这个文件' },
            { id: 'C', label: '不一定，file:// 路径只在我电脑上，换台电脑就找不到这个文件；要让他能打开，得起一个 HTTP 服务或部署到公网' },
            { id: 'D', label: '把 HTML 文件内容截图发给他就行' },
          ],
          dims: { deliver: 8, design: 2 },
        },
        {
          feedback: '对，file:// 路径只在你电脑上有效。要让对方能看，最简单是部署到静态托管（GitHub Pages / Vercel / Netlify）。',
          question: '想让别人在浏览器里能直接打开你这个 HTML 演示稿，最省事的方式是？',
          options: [
            { id: 'A', label: '把 file:// 链接发给他，告诉他"按这个路径打开"' },
            { id: 'B', label: '起一个本地 HTTP 服务（python -m http.server），告诉对方你的局域网 IP' },
            { id: 'C', label: '把 HTML 上传到 Vercel / Netlify / GitHub Pages，得到一个 https://... 链接' },
            { id: 'D', label: '录个视频发给他看' },
          ],
          dims: { deliver: 6, design: 4 },
        },
      ],
      python: [
        {
          feedback: '',
          question: `你刚把这份 Python 项目（${ctx.name}）跑起来了，访问地址是 ${ctx.url}。如果把这个链接直接发给${ctx.audience}，他能在自己电脑上打开吗？`,
          options: [
            { id: 'A', label: '能，浏览器都一样' },
            { id: 'B', label: '能，项目已经在运行' },
            { id: 'C', label: '不能，localhost / 127.0.0.1 只代表本机，对方电脑上没这个服务' },
            { id: 'D', label: '我把 .py 文件发给他，他双击就能跑' },
          ],
          dims: { deliver: 8, design: 2 },
        },
        {
          feedback: '对，Python 起的本地服务（Flask / FastAPI）默认也是绑 127.0.0.1，对方电脑上没有这个服务，连不上。',
          question: '想让对方能访问你这个 Python 项目，最稳的方式是？',
          options: [
            { id: 'A', label: '让对方也装 Python、pip install、python app.py' },
            { id: 'B', label: '改 host=0.0.0.0，告诉他你电脑在局域网的 IP' },
            { id: 'C', label: '部署到云平台（Railway / Render / 阿里云），生成公网链接' },
            { id: 'D', label: '把代码打包成 exe 发给他' },
          ],
          dims: { deliver: 6, design: 2 },
        },
      ],
    };
    return (banks[ctx.type] || banks.node)[asked % (banks[ctx.type] || banks.node).length];
  }

  // 阶段 2：上线缺什么（多选，混核心项 + 干扰项）
  if (role === 'deploy_check') {
    const asked = history.filter((m) => m.role === 'assistant').length;
    const firstUser = (history.find((m) => m.role === 'user') || {}).content || '';
    const ctx = inferProjectFromCtx(firstUser);
    const bank = {
      node: {
        feedback: '没问题，访问边界这事说清楚了。',
        question: `这份项目（${ctx.name}）从本机能跑走向别人能访问，**上线前最需要检查的工程项**是哪些？`,
        options: [
          { id: 'c1', label: `启动命令（${ctx.startCmd}）` },
          { id: 'c2', label: `端口配置（当前 ${ctx.url}，生产环境是否要改 80/443）` },
          { id: 'c3', label: '环境变量（数据库密码、密钥、API Key）是否抽离到 .env' },
          { id: 'c4', label: '前端接口地址是否写死 localhost' },
          { id: 'c5', label: '数据是否持久化（重启/换机器会不会丢）' },
          { id: 'c6', label: 'README 写没写清楚怎么跑、怎么部署' },
          { id: 'c7', label: '按钮颜色是不是好看' },
          { id: 'c8', label: '代码缩进是不是 2 空格' },
        ],
        dims: { design: 4, qa: 4, deliver: 6 },
      },
      html: {
        feedback: '没问题，访问边界这事说清楚了。',
        question: `这份纯 HTML 演示稿（${ctx.name}）要让别人也能在浏览器打开，**上线前最需要检查**的是哪些？`,
        options: [
          { id: 'c1', label: 'HTML 里的图片/JS/CSS 路径是不是相对路径（不能是 file:// 开头的绝对路径）' },
          { id: 'c2', label: '是不是依赖了本机才有的文件（如用户头像、配置）' },
          { id: 'c3', label: '是不是纯静态、无后端、无数据库' },
          { id: 'c4', label: '上传到静态托管平台（Vercel / Netlify / GitHub Pages）能不能跑' },
          { id: 'c5', label: '是否有用户输入但没法保存（演示 ≠ 能用）' },
          { id: 'c6', label: 'README 写没写"打开方式 + 部署到哪"' },
          { id: 'c7', label: '字体是不是够艺术' },
          { id: 'c8', label: '动画是不是够流畅' },
        ],
        dims: { design: 4, qa: 4, deliver: 6 },
      },
      python: {
        feedback: '没问题，访问边界这事说清楚了。',
        question: `这份 Python 项目（${ctx.name}）要让别人也能用，**上线前最需要检查**的是哪些？`,
        options: [
          { id: 'c1', label: 'requirements.txt / pyproject.toml 写没写清楚依赖' },
          { id: 'c2', label: '服务监听地址（127.0.0.1 vs 0.0.0.0）' },
          { id: 'c3', label: '环境变量（数据库连接串、密钥）是否抽离' },
          { id: 'c4', label: '数据库是否能在他人的环境初始化（schema 脚本）' },
          { id: 'c5', label: '数据是否持久化（重启进程会丢吗）' },
          { id: 'c6', label: 'README 写没写"如何 pip install + 启动"' },
          { id: 'c7', label: '函数名是不是驼峰' },
          { id: 'c8', label: 'print 调试日志是不是删干净' },
        ],
        dims: { design: 4, qa: 4, deliver: 6 },
      },
    };
    const item = (bank[ctx.type] || bank.node);
    return asked === 0 ? item : { feedback: item.feedback, question: '（mock 数据只演示一轮）', options: [], dims: { deliver: 0 } };
  }

  // 阶段 3：怎么交付（单选 + 4 个标准选项）
  if (role === 'deploy_path') {
    const asked = history.filter((m) => m.role === 'assistant').length;
    const firstUser = (history.find((m) => m.role === 'user') || {}).content || '';
    const ctx = inferProjectFromCtx(firstUser);
    const bank = {
      node: {
        feedback: '',
        question: `这份项目（${ctx.name}）现在还只是本机能跑的状态，${ctx.audience}想自己体验完整流程。**最合适的交付/部署方式**是什么？`,
        options: [
          { id: 'A', label: `把 ${ctx.url} 这个链接直接发给对方` },
          { id: 'B', label: `发项目压缩包 + README，让对方自己 ${ctx.startCmd} 跑起来` },
          { id: 'C', label: '部署到公网（Vercel / Railway / 阿里云），发一个能直接打开的网址' },
          { id: 'D', label: '发截图 + 录屏演示稿' },
        ],
        dims: { deliver: 8, design: 4 },
      },
      html: {
        feedback: '',
        question: `这份纯 HTML 演示稿（${ctx.name}）现在还只是 file:// 路径在你自己电脑上能打开。${ctx.audience}想自己在浏览器看，**最合适的交付方式**是什么？`,
        options: [
          { id: 'A', label: '把 file:// 路径发给他' },
          { id: 'B', label: '把 HTML 文件压缩包发给他，让他双击打开' },
          { id: 'C', label: '部署到静态托管（Vercel / Netlify / GitHub Pages），发一个 https:// 链接' },
          { id: 'D', label: '发截图 / 录屏演示稿' },
        ],
        dims: { deliver: 8, design: 4 },
      },
      python: {
        feedback: '',
        question: `这份 Python 项目（${ctx.name}）现在还只是本机能跑，${ctx.audience}想自己体验。**最合适的交付方式**是什么？`,
        options: [
          { id: 'A', label: `把 ${ctx.url} 这个链接发给他` },
          { id: 'B', label: '把代码 + requirements.txt 发给他，让他自己 pip install + python app.py' },
          { id: 'C', label: '部署到云平台（Railway / Render / 阿里云），发公网链接' },
          { id: 'D', label: '发截图 + 录屏演示稿' },
        ],
        dims: { deliver: 8, design: 4 },
      },
    };
    return (bank[ctx.type] || bank.node)[asked % (bank[ctx.type] || bank.node).length];
  }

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
    htmlDemo: {
      artifact:
        '# 可视化 HTML 演示稿（演示数据）\n\n这版演示稿覆盖了发布、搜索、认领申请、管理员审核和联系方式保护。\n\n```html\n<!doctype html>\n<html lang="zh-CN">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>校园失物招领演示稿</title>\n  <style>\n    body{margin:0;font-family:system-ui,-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;background:#f3eddf;color:#243229}\n    header{background:#2f5d4d;color:white;padding:28px 36px} header h1{margin:0 0 8px;font-size:30px}.wrap{padding:24px 36px;display:grid;grid-template-columns:320px 1fr;gap:20px}.panel{background:#fffdf8;border:1px solid #d9c9aa;border-radius:10px;padding:18px;box-shadow:0 8px 20px rgba(51,42,25,.08)}label{display:block;margin:10px 0 6px;font-weight:700}input,textarea,select{width:100%;box-sizing:border-box;border:1px solid #cdbd9d;border-radius:7px;padding:10px;background:white}button{border:0;border-radius:7px;background:#2f5d4d;color:white;font-weight:700;padding:10px 14px;cursor:pointer}.toolbar{display:flex;gap:10px;margin-bottom:14px}.cards{display:grid;gap:12px}.item{border:1px solid #d9c9aa;border-radius:9px;padding:14px;background:#fff}.status{display:inline-block;padding:3px 8px;border-radius:99px;background:#eaf1ed;color:#2f5d4d;font-size:12px}.muted{color:#776f60}.audit{margin-top:20px}.claim{background:#f8efe8;border-color:#e4b99a}.danger{background:#ad5430}.ghost{background:#eee4d2;color:#493f31}\n  </style>\n</head>\n<body>\n  <header><h1>校园失物招领</h1><p>第一版先跑通：发布信息 -> 搜索查看 -> 发起认领 -> 管理员审核 -> 保护联系方式。</p></header>\n  <main class=\"wrap\">\n    <section class=\"panel\">\n      <h2>发布失物/招领信息</h2>\n      <label>类型</label><select id=\"type\"><option>失物</option><option>招领</option></select>\n      <label>物品名称</label><input id=\"name\" value=\"蓝色水杯\" />\n      <label>地点</label><input id=\"place\" value=\"图书馆二楼\" />\n      <label>补充描述</label><textarea id=\"desc\">杯身有贴纸，下午三点左右丢失。</textarea>\n      <label>联系方式（列表中会隐藏）</label><input id=\"contact\" value=\"微信：zhang123\" />\n      <p class=\"muted\">隐私规则：普通浏览只显示“已留联系方式”，审核通过后才给双方看完整联系方式。</p>\n      <button onclick=\"publish()\">发布到列表</button>\n    </section>\n    <section class=\"panel\">\n      <div class=\"toolbar\"><input id=\"kw\" placeholder=\"搜索物品或地点\" oninput=\"render()\" /><button class=\"ghost\" onclick=\"kw.value=\'\';render()\">清空</button></div>\n      <div class=\"cards\" id=\"list\"></div>\n      <section class=\"audit\"><h2>管理员审核台</h2><div id=\"claims\" class=\"cards\"></div></section>\n    </section>\n  </main>\n  <script>\n    const items=[{id:1,type:\"失物\",name:\"蓝色水杯\",place:\"图书馆二楼\",desc:\"杯身有贴纸\",contact:\"微信：zhang123\",status:\"待认领\"}];\n    const claims=[];\n    function publish(){items.unshift({id:Date.now(),type:type.value,name:name.value,place:place.value,desc:desc.value,contact:contact.value,status:\"待认领\"});render();}\n    function applyClaim(id){const item=items.find(x=>x.id===id);claims.push({id:Date.now(),itemId:id,item:item.name,reason:\"我能说出物品细节\",status:\"待审核\"});item.status=\"认领审核中\";render();}\n    function review(id,pass){const c=claims.find(x=>x.id===id);c.status=pass?\"已通过，显示联系方式\":\"已驳回，继续等待认领\";render();}\n    function render(){const q=kw.value.trim();list.innerHTML=items.filter(x=>!q||x.name.includes(q)||x.place.includes(q)).map(x=>`<article class=\"item\"><span class=\"status\">${x.type} · ${x.status}</span><h3>${x.name}</h3><p>${x.place}</p><p>${x.desc}</p><p class=\"muted\">联系方式：已保护</p><button onclick=\"applyClaim(${x.id})\">我要认领</button></article>`).join(\"\");claims.innerHTML=claims.length?claims.map(c=>`<article class=\"item claim\"><b>${c.item}</b><p>申请理由：${c.reason}</p><p>状态：${c.status}</p><button onclick=\"review(${c.id},true)\">通过</button> <button class=\"danger\" onclick=\"review(${c.id},false)\">驳回</button></article>`).join(\"\"):\"<p class=muted>还没有认领申请。</p>\";}\n    render();\n  </script>\n</body>\n</html>\n```',
      decision: { hasDecision: false, prompt: '', multi: false, options: [] },
    },
    erDiagram: {
      artifact:
        '# 失物招领系统 · ER 结构设计（演示数据）\n\n## 1. 大白话：ER 图是干嘛的\n\nER 图不是代码，它是在写代码前先想清楚：这个系统里有哪些东西要长期保存？它们之间谁和谁有关？比如用户、失物/招领信息、认领申请这些，如果关系没画清楚，后面写列表、认领、审核时就会乱。\n\n## 2. 从需求里圈出的业务对象\n\n| 业务对象 | 为什么要存它 |\n|---|---|\n| 用户 | 记录谁发布了信息、谁提交了认领、谁是管理员。 |\n| 失物/招领信息 | 这是系统的核心内容，别人要靠它浏览和搜索。 |\n| 认领申请 | 记录谁想认领哪条信息，以及他说了什么证明。 |\n| 审核记录/审核状态 | 管理员要判断认领是否通过，流程必须有状态。 |\n| 联系方式 | 能帮助双方联系，但不能在列表里直接公开完整隐私。 |\n\n## 3. 关系说明\n\n- 用户 1 —— 多 失物/招领信息（一对多：一个用户可以发布多条信息）\n- 失物/招领信息 1 —— 多 认领申请（一对多：一条信息可能收到多个认领申请）\n- 用户 1 —— 多 认领申请（一对多：一个用户可能提交多次认领）\n- 管理员 1 —— 多 审核记录（一对多：一个管理员可以审核多条申请）\n\n## 4. 字段表\n\n### 用户 User\n\n| 字段 | 用途 |\n|---|---|\n| 用户ID userId | 区分不同用户。 |\n| 昵称 nickname | 页面显示谁发布/认领。 |\n| 角色 role | 区分普通用户和管理员。 |\n| 联系方式 contact | 可存，但展示时要保护隐私。 |\n\n### 失物/招领信息 Post\n\n| 字段 | 用途 |\n|---|---|\n| 信息ID postId | 区分每条信息。 |\n| 发布人ID publisherId | 知道这条信息是谁发布的。 |\n| 类型 type | 失物 / 招领。 |\n| 物品名称 itemName | 用于展示和搜索。 |\n| 地点 location | 帮用户判断是否相关。 |\n| 描述 description | 补充细节。 |\n| 状态 status | 待认领 / 认领中 / 已完成。 |\n| 发布时间 createdAt | 用于排序，也能支持每天限发。 |\n\n### 认领申请 Claim\n\n| 字段 | 用途 |\n|---|---|\n| 申请ID claimId | 区分每次认领申请。 |\n| 对应信息ID postId | 说明这次认领是冲哪条失物/招领信息来的。 |\n| 申请人ID claimantId | 记录谁来认领。 |\n| 认领说明 proof | 让管理员判断是否靠谱。 |\n| 审核状态 status | 待审核 / 通过 / 驳回。 |\n| 审核人ID reviewerId | 记录哪个管理员处理。 |\n| 申请时间 createdAt | 方便追踪流程。 |\n\n## 5. 接口草图\n\n| 动作 | 接口 | 用到的结构 |\n|---|---|---|\n| 发布信息 | POST /api/posts | 写入失物/招领信息。 |\n| 搜索列表 | GET /api/posts | 读取失物/招领信息。 |\n| 提交认领 | POST /api/claims | 写入认领申请，并关联具体信息。 |\n| 审核认领 | POST /api/claims/:id/review | 修改认领申请的审核状态。 |\n\n## 6. 技术附录：Mermaid 源码\n\n下面这段是给工程师或 AI 复制用的，不是学生首先要读的内容。\n\n```mermaid\nerDiagram\n    USER ||--o{ POST : publishes\n    POST ||--o{ CLAIM : receives\n    USER ||--o{ CLAIM : submits\n    USER ||--o{ REVIEW : reviews\n    CLAIM ||--o{ REVIEW : has\n    USER {\n      string userId\n      string nickname\n      string role\n      string contact\n    }\n    POST {\n      string postId\n      string publisherId\n      string type\n      string itemName\n      string location\n      string description\n      string status\n      datetime createdAt\n    }\n    CLAIM {\n      string claimId\n      string postId\n      string claimantId\n      string proof\n      string status\n      string reviewerId\n      datetime createdAt\n    }\n    REVIEW {\n      string reviewId\n      string claimId\n      string reviewerId\n      string result\n      string note\n      datetime reviewedAt\n    }\n```',
      decision: {
        hasDecision: true,
        prompt: '如果把这份结构设计直接交给程序员，下面哪些是**真正会影响业务跑通的结构漏洞**？',
        multi: true,
        options: [
          { id: 'p1', label: '认领申请如果没有状态字段，就分不清“待审核 / 已通过 / 已驳回”', hint: '这是流程状态，少了会直接影响审核闭环。' },
          { id: 'p2', label: '失物/招领信息如果没有发布时间，就不好排序，也很难做每天限发', hint: '时间字段既影响列表，也影响防刷规则。' },
          { id: 'p3', label: '认领申请如果没有关联到具体失物/招领信息，就不知道它是认领哪一条', hint: '这是关系断开，属于典型 ER 漏洞。' },
          { id: 'p4', label: '字段名用了英文，所以 ER 图一定是错的', hint: '字段名中英文不是核心，关系和字段含义才关键。' },
          { id: 'p5', label: '应该把用户、信息、认领申请全部合成一张大表', hint: '这会让数据重复和混乱，不是好设计。' },
          { id: 'p6', label: '按钮颜色没有设计，所以 ER 图不能用', hint: '按钮颜色是界面问题，不是数据结构问题。' },
        ],
      },
    },
    code: {
      artifact:
        '# 第一版可运行项目代码（演示数据）\n\n这不是某一个接口片段，而是一套能本地跑起来的“校园失物招领”第一版项目骨架。它先覆盖发布、列表、认领申请、管理员审核这条主线。\n\n## 1. 项目结构\n\n```text\nlost-found-mvp/\n  package.json\n  README.md\n  public/\n    index.html\n    style.css\n    app.js\n  server/\n    index.js\n    data.js\n```\n\n## 2. package.json\n\n```json\n{\n  \"scripts\": { \"start\": \"node server/index.js\" },\n  \"dependencies\": { \"express\": \"^4.18.2\" }\n}\n```\n\n## 3. server/data.js\n\n```javascript\nexport const db = {\n  items: [\n    { id: 1, title: \"蓝色水杯\", location: \"图书馆二楼\", status: \"open\", contact: \"张同学\" }\n  ],\n  claims: []\n};\n\nexport function nextId(list) {\n  return list.length ? Math.max(...list.map((x) => x.id)) + 1 : 1;\n}\n```\n\n## 4. server/index.js\n\n```javascript\nimport express from \"express\";\nimport { db, nextId } from \"./data.js\";\n\nconst app = express();\napp.use(express.json());\napp.use(express.static(\"public\"));\n\napp.get(\"/api/items\", (req, res) => {\n  res.json(db.items);\n});\n\napp.post(\"/api/items\", (req, res) => {\n  const { title, location, contact } = req.body;\n  if (!title || !location) return res.status(400).json({ error: \"物品名称和地点必填\" });\n\n  const item = { id: nextId(db.items), title, location, contact, status: \"open\" };\n  db.items.push(item);\n  res.status(201).json(item);\n});\n\napp.post(\"/api/items/:id/claims\", (req, res) => {\n  const item = db.items.find((x) => x.id === Number(req.params.id));\n  if (!item) return res.status(404).json({ error: \"找不到这条信息\" });\n\n  const claim = { id: nextId(db.claims), itemId: item.id, reason: req.body.reason || \"\", status: \"pending\" };\n  db.claims.push(claim);\n  res.status(201).json(claim);\n});\n\napp.post(\"/api/claims/:id/review\", (req, res) => {\n  const claim = db.claims.find((x) => x.id === Number(req.params.id));\n  if (!claim) return res.status(404).json({ error: \"找不到认领申请\" });\n  claim.status = req.body.pass ? \"approved\" : \"rejected\";\n  res.json(claim);\n});\n\napp.listen(3000, () => console.log(\"http://localhost:3000\"));\n```\n\n## 5. public/app.js\n\n```javascript\nasync function loadItems() {\n  const res = await fetch(\"/api/items\");\n  const items = await res.json();\n  document.querySelector(\"#list\").innerHTML = items.map((item) => `\n    <article class=\"card\">\n      <b>${item.title}</b>\n      <p>${item.location} · ${item.status}</p>\n      <button onclick=\"claimItem(${item.id})\">我要认领</button>\n    </article>\n  `).join(\"\");\n}\n\nasync function publishItem() {\n  await fetch(\"/api/items\", {\n    method: \"POST\",\n    headers: { \"Content-Type\": \"application/json\" },\n    body: JSON.stringify({\n      title: document.querySelector(\"#title\").value,\n      location: document.querySelector(\"#location\").value,\n      contact: document.querySelector(\"#contact\").value\n    })\n  });\n  loadItems();\n}\n\nasync function claimItem(id) {\n  await fetch(`/api/items/${id}/claims`, {\n    method: \"POST\",\n    headers: { \"Content-Type\": \"application/json\" },\n    body: JSON.stringify({ reason: \"我能描述这个物品的细节\" })\n  });\n  alert(\"认领申请已提交，等待审核\");\n}\n\nloadItems();\n```\n\n## 6. 怎么运行\n\n```bash\nnpm install\nnpm start\n```\n\n打开 `http://localhost:3000`，先确认发布、查看、认领、审核这条主线能跑通。\n\n## 大白话讲解\n\n前端负责让人看见页面、点按钮、填表单；后端负责接收请求、判断能不能做、保存数据；`data.js` 先临时代替数据库。第一版先别追求“大而全”，先让主流程真的能走完。',
      decision: {
        hasDecision: true,
        prompt: '现在产品要加一条规则：同一个人每天最多发 3 条。看懂这个项目结构后，你觉得应该主要改哪里？',
        multi: false,
        options: [
          { id: 'c1', label: '后端发布接口：写入数据前先统计当天发布数', hint: '真正的业务限制要后端兜底，前端提示可以有，但不能只靠前端' },
          { id: 'c2', label: '只改 public/index.html，把发布按钮藏起来', hint: '用户可能绕过页面直接请求接口，所以挡不住' },
          { id: 'c3', label: '写入成功后，如果超过 3 条再删除', hint: '已经产生脏操作，体验和数据都容易乱' },
          { id: 'c4', label: '不用写逻辑，数据库会自动知道每天 3 条', hint: '数据库不会凭空理解业务规则，规则需要你明确写出来' },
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
    // ─────────────────────────────────────────────────────────
    // 节点 5 收尾：上线检查报告（演示数据）
    // ─────────────────────────────────────────────────────────
    deployReport: {
      artifact:
        '# 上线检查报告（演示数据）\n\n> 下面是按 7 段标准结构生成的"上线检查报告"。配置真实 API Key 后，AI 会根据你前 4 步的**真实项目、真实技术栈、真实回答**动态生成每一段。\n\n## 1. 当前项目状态\n- 项目已生成（演示数据：第 4 工位"出代码"产物）\n- 已能在本机运行，地址形如 `http://localhost:3000`\n- 当前访问地址属于 **本机（localhost）** 类型，只对你这台电脑有效\n\n## 2. 访问边界说明\n- **localhost / 127.0.0.1**：只对当前电脑有效，换台电脑就连不上。\n- **局域网访问**：需要 Node 服务监听 `0.0.0.0`，并确保防火墙放行端口；对方要在同一个 Wi-Fi/网段，用你电脑的局域网 IP 访问。\n- **公网访问**：需要部署到云服务器 / 平台（如 Vercel、Railway、阿里云、腾讯云），配域名 + HTTPS，或用内网穿透（如 ngrok、frp）。\n\n## 3. 上线前检查项（按 Node + 静态前端项目）\n- 启动命令 `npm install / npm start` 是否在干净环境跑得通\n- 端口是否写死 3000（生产环境通常要改成 80/443）\n- 环境变量 / 密钥 / 数据库密码是否抽离到 `.env` 而不写死在代码里\n- 前端 API 地址是否写死 `localhost`，要改成可配置或同源\n- 数据是否持久化（当前是 `server/data.js` 内存/文件，重启/换机器会丢）\n- README 写没写清楚：依赖、启动命令、目录结构、环境要求\n- 安全/隐私：是否还有明文联系方式 / 弱口令 / 跨域配置\n\n> 阶段 2 学生如果**没勾到上面某项关键检查项**，AI 会在真实报告里用 ⚠️ 标出"学生未勾到但建议补上"。\n\n## 4. 推荐交付方式\n根据学生在阶段 3 选择的交付方式，给出对应说明：\n- 选 A（只发 localhost）：**这不是交付**，仅适合本机演示，下一步必须升级。\n- 选 B（发压缩包 + README）：适合**课堂作业、学生作品、早期评审**。\n- 选 C（公网部署）：适合**真实用户使用**、要给老师/客户上手。\n- 选 D（截图/演示稿）：**不算交付**，是宣传材料。\n\n## 5. 给老师/同学/客户看的打开说明\n- **本机演示**：在本机 `npm install && npm start`，浏览器开 `http://localhost:3000`。\n- **源码交付**：把压缩包 + README 发给对方，让他执行 `npm install && npm start`，再访问 `http://localhost:3000`。\n- **公网访问**：需要先把项目部署到 Vercel / Railway / 阿里云 ECS 等平台，配好域名和 HTTPS，再把网址发过去。\n\n## 6. 目前限制\n- 没有 HTTPS（明文传输，敏感信息不安全）\n- 数据只在本地 JSON/内存文件里，重启或换机器会丢\n- 没有用户身份校验 / 权限分级（任何人都能调用所有接口）\n- 没有监控告警 / 错误日志收集（出问题不容易排查）\n- 没有自动化部署 / CI（每次上线都要手动操作）\n\n## 7. 下一步上线建议\n1. **今天就能做**：把所有 `localhost:3000` 改成环境变量 + 配置文件\n2. **今天就能做**：补一个 `README.md`，含"如何运行 + 如何部署到 Vercel"\n3. **这周就能做**：把 `server/data.js` 换成 SQLite，引入 `better-sqlite3`\n4. **这周就能做**：用 Vercel / Railway 一键部署前端 + Node 后端\n5. **下周就能做**：配一个免费域名 + Cloudflare HTTPS，去掉"明文传输"风险\n\n---\n\n**部署交付能力评分（演示数据）**：great — 学生对"本地能跑 ≠ 别人能访问"有清晰认知。',
      decision: { hasDecision: false, prompt: '', multi: false, options: [] },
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
