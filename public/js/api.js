// ===========================================================================
//  api.js —— 调用后端接口（后端再去调 DeepSeek，API Key 不出服务端）
// ===========================================================================

async function post(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
  return data;
}

async function postBlob(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await res.text()) || `请求失败：${res.status}`);
  return res.blob();
}

export const api = {
  health: () => fetch('/api/health').then((r) => r.json()),

  // 对话型工位（节点 1 / 6）
  chat: (role, history) => post('/api/chat', { role, history }),

  // 生成成果物（节点 1 文档 / 节点 2~5）
  generate: (task, context) => post('/api/generate', { task, context }),

  // 判断题评估（节点 2~5）
  assess: (task, selectedIds, options, context) =>
    post('/api/assess', { task, selectedIds, options, context }),

  // 能力画像（节点 6）
  portrait: (scores, log) => post('/api/portrait', { scores, log }),
  buildProject: (payload) => post('/api/project/build', payload),
  downloadProject: (payload) => postBlob('/api/project/download', payload),
  runProject: (payload) => post('/api/project/run', payload),
  previewHtmlDemo: (html) => post('/api/html-demo/preview', { html }),
};
