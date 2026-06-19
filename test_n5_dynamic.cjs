// 测试动态 mock：3 种项目类型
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

const fs = require('fs');

const cases = {
  node: {
    name: '校园失物招领小程序（Node + Express）',
    ctx: `【项目上下文】
context_so_far...

【项目本地运行信息（从第 4 步实际产物推断，不写死）】
项目名：校园失物招领小程序
技术栈：
- backend: node
- frontend: html
- frontend: css
- frontend: js
第 4 步已生成的产物：8 个项目文件（含 package.json / server/index.js / public/index.html）
推断出的本地启动方式：npm start
推断出的本地访问地址：http://localhost:3000
推断依据：package.json scripts.start + app.listen(3000)
`,
  },
  html: {
    name: '纯 HTML 演示稿',
    ctx: `【项目上下文】
context_so_far...

【项目本地运行信息（从第 4 步实际产物推断，不写死）】
项目名：班级活动报名表
技术栈：
- frontend: html
- frontend: css
- frontend: js
第 4 步已生成的产物：3 个项目文件（含 index.html / style.css / app.js）
推断出的本地启动方式：用浏览器直接打开 HTML
推断出的本地访问地址：file://.../index.html
推断依据：只有 HTML 静态文件
`,
  },
  python: {
    name: 'Python Flask 选课系统',
    ctx: `【项目上下文】
context_so_far...

【项目本地运行信息（从第 4 步实际产物推断，不写死）】
项目名：选课系统
技术栈：
- backend: python
- framework: flask
- frontend: html
第 4 步已生成的产物：6 个项目文件（含 app.py / requirements.txt / templates/index.html）
推断出的本地启动方式：python app.py
推断出的本地访问地址：http://localhost:5000
推断依据：存在 .py 文件 + port=5000
`,
  },
};

(async () => {
  for (const [type, c] of Object.entries(cases)) {
    console.log('\n========== 项目类型: ' + type + ' | ' + c.name + ' ==========');
    const r1 = await post('/api/chat', {
      role: 'deploy_link',
      history: [{ role: 'user', content: c.ctx + '\n请基于这个项目出一道「链接能不能发给别人」的单选题。' }],
    });
    console.log('--- deploy_link ---');
    console.log('Q:', r1.body.question);
    console.log('选项:');
    for (const o of r1.body.options || []) console.log('  ' + o.id + '. ' + o.label);

    const r2 = await post('/api/chat', {
      role: 'deploy_check',
      history: [{ role: 'user', content: c.ctx + '\n\n【学生第 1 步选择】\n我选了 C' }],
    });
    console.log('--- deploy_check ---');
    console.log('Q:', r2.body.question);
    console.log('选项:');
    for (const o of r2.body.options || []) console.log('  ' + o.id + '. ' + o.label);

    const r3 = await post('/api/chat', {
      role: 'deploy_path',
      history: [{ role: 'user', content: c.ctx + '\n\n【学生第 1 步】选了 C\n\n【学生第 2 步】上线检查项勾了：c1, c2, c4' }],
    });
    console.log('--- deploy_path ---');
    console.log('Q:', r3.body.question);
    console.log('选项:');
    for (const o of r3.body.options || []) console.log('  ' + o.id + '. ' + o.label);
  }
})().catch((e) => { console.error('ERR:', e); process.exit(1); });
