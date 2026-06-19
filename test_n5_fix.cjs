// 验证修复后的 deploy_link 初次出题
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
  // 1. 修复后：传非空 history
  console.log('=== 修复测试 1: /api/chat?role=deploy_link 带上下文 ===');
  let r = await post('/api/chat', {
    role: 'deploy_link',
    history: [
      { role: 'user', content: '【项目上下文】\n项目名：校园失物招领小程序；目标用户：全校学生+老师；技术栈：Node+Express+静态前端；本地地址：http://localhost:3000\n\n请基于这个项目出一道「链接能不能发给别人」的单选题。' },
    ],
  });
  console.log('status:', r.status);
  if (r.body.question) {
    console.log('question:', r.body.question);
    console.log('options 数:', (r.body.options || []).length);
    console.log('dims:', JSON.stringify(r.body.dims));
  } else {
    console.log('body:', JSON.stringify(r.body).slice(0, 200));
  }
})().catch((e) => { console.error('ERR:', e); process.exit(1); });
