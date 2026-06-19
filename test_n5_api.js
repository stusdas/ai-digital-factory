// 节点 5 部署上线 API 联调脚本
const http = require('http');

const PORT = 3000;

function post(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request(
      { hostname: 'localhost', port: PORT, path, method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } },
      (res) => {
        let buf = '';
        res.on('data', (c) => (buf += c));
        res.on('end', () => {
          try { resolve({ status: res.statusCode, body: JSON.parse(buf) }); }
          catch (e) { resolve({ status: res.statusCode, body: buf }); }
        });
      }
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

(async () => {
  // 1. /api/chat deploy_link
  console.log('=== Test 1: /api/chat?role=deploy_link ===');
  let r = await post('/api/chat', {
    role: 'deploy_link',
    history: [
      { role: 'user', content: '项目名：校园失物招领小程序；目标用户：全校学生+老师；技术栈：Node+Express+静态前端；本地地址：http://localhost:3000' },
    ],
  });
  console.log('status:', r.status);
  console.log(JSON.stringify(r.body, null, 2));

  // 2. /api/chat deploy_check
  console.log('\n=== Test 2: /api/chat?role=deploy_check ===');
  r = await post('/api/chat', {
    role: 'deploy_check',
    history: [
      { role: 'user', content: '【项目上下文】\n项目名：校园失物招领小程序；技术栈：Node+Express+静态前端；本地地址：http://localhost:3000\n\n【学生第 1 步选择】\n我选了 C：不能，localhost 只是你自己的电脑，换台电脑就找不到这个服务' },
    ],
  });
  console.log('status:', r.status);
  console.log(JSON.stringify(r.body, null, 2));

  // 3. /api/chat deploy_path
  console.log('\n=== Test 3: /api/chat?role=deploy_path ===');
  r = await post('/api/chat', {
    role: 'deploy_path',
    history: [
      { role: 'user', content: '【项目上下文】\n项目名：校园失物招领小程序；技术栈：Node+Express+静态前端\n\n【学生第 1 步】选了 C\n\n【学生第 2 步】上线检查项勾了：c1,c2,c4,c5,c6' },
    ],
  });
  console.log('status:', r.status);
  console.log(JSON.stringify(r.body, null, 2));

  // 4. /api/generate deployReport
  console.log('\n=== Test 4: /api/generate?task=deployReport ===');
  r = await post('/api/generate', {
    task: 'deployReport',
    context: [
      '【项目上下文】',
      '项目名：校园失物招领小程序；目标用户：全校学生+老师',
      '技术栈：Node + Express + 静态前端（HTML/CSS/JS）',
      '本地地址：http://localhost:3000',
      '启动方式：npm install && npm start',
      '',
      '【学生 3 步判断汇总】',
      '第 1 步 · 链接能发吗：',
      '问题：你刚把这个项目跑起来了，地址是 http://localhost:3000。发给张老师能打开吗？',
      '学生选择：C：不能，localhost 只是你自己的电脑',
      'AI 点评：对，localhost / 127.0.0.1 只代表本机。',
      '',
      '第 2 步 · 上线缺什么：',
      '问题：上线前最需要检查的工程项是哪些？',
      '学生勾选：c1, c2, c4, c5, c6',
      'AI 评估：基本抓住了核心。',
      '',
      '第 3 步 · 怎么交付：',
      '问题：最合适的交付方式是什么？',
      '学生选择：B：发项目压缩包 + README',
      '学生补充："先让同学在课堂上本地跑一遍，下周再考虑部署到 Vercel"',
      'AI 点评：先课堂内交付，再升级公网，路径清楚。',
    ].join('\n'),
  });
  console.log('status:', r.status);
  console.log('artifact (前 600 字):', String(r.body.artifact || '').slice(0, 600));
  console.log('decision:', JSON.stringify(r.body.decision));
})().catch((e) => { console.error('ERR:', e); process.exit(1); });
