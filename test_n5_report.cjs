// 验证 /api/generate?task=deployReport 返回的 artifact 包含 7 个标准小标题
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

const requiredSections = [
  '## 1. 当前项目状态',
  '## 2. 访问边界说明',
  '## 3. 上线前检查项',
  '## 4. 推荐交付方式',
  '## 5. 给老师/同学/客户看的打开说明',
  '## 6. 目前限制',
  '## 7. 下一步上线建议',
];

(async () => {
  const r = await post('/api/generate', {
    task: 'deployReport',
    context: [
      '项目名：校园失物招领小程序；目标用户：全校学生+老师',
      '技术栈：Node + Express + 静态前端',
      '本地地址：http://localhost:3000',
      '第 1 步学生选择：C（不能）',
      '第 2 步勾选：c1, c2, c4, c5, c6',
      '第 3 步选择：B（压缩包+README）',
      '第 3 步补充：先在课堂跑，下周再上 Vercel',
    ].join('\n'),
  });
  if (r.status !== 200) {
    console.log('FAIL status:', r.status);
    return;
  }
  const art = r.body.artifact || '';
  console.log('artifact 长度:', art.length, '字符');
  console.log('decision:', JSON.stringify(r.body.decision));
  console.log('');
  const fs = require('fs');
  fs.writeFileSync('d:/desktoptop/处理日常文件/数字化/ai-digital-factory/test_n5_report.out.txt', art, 'utf8');
  console.log('完整 artifact 已写入 test_n5_report.out.txt');
  console.log('');
  console.log('7 段小标题检查：');
  for (const sec of requiredSections) {
    const ok = art.includes(sec);
    console.log((ok ? 'OK  ' : 'MISS') + '  ' + sec);
  }
})().catch((e) => { console.error('ERR:', e); process.exit(1); });
