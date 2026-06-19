const { execSync } = require('child_process');
const cwd = 'd:/desktoptop/处理日常文件/数字化/ai-digital-factory';
const h = execSync(`git -C "${cwd}" log -1 --format=%H`, { encoding: 'utf8' }).trim();
const out = execSync(`git -C "${cwd}" cat-file commit ${h}`);
console.log('HEAD commit hash:', h);
console.log('--- commit message (first 4 lines) ---');
const txt = out.toString('utf8');
const lines = txt.split('\n');
// skip the tree / parent / author / committer lines, show subject
for (const l of lines) {
  if (l.startsWith('修复') || l.startsWith('修')) { console.log(l); break; }
}
console.log('--- bytes of subject (raw) ---');
const idx = txt.indexOf('\n\n');
const subject = txt.slice(idx + 2).split('\n')[0];
console.log('subject length:', subject.length);
console.log('first 12 chars:', subject.slice(0, 12));
console.log('first 12 bytes hex:', Buffer.from(subject, 'utf8').slice(0, 12).toString('hex'));
