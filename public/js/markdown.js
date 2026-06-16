// ===========================================================================
//  markdown.js —— 轻量 Markdown 渲染器
//  支持：标题/段落/列表/加粗/行内代码/引用/表格/围栏代码块。
//  特殊：```mermaid 渲染成 ER 图；```lang 代码块走语法高亮。
// ===========================================================================

const esc = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 行内：加粗、行内代码
function inline(s) {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`);
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return t;
}

export function renderMarkdown(md) {
  const src = String(md || '');
  const lines = src.split('\n');
  const out = [];
  let i = 0;

  const flushList = (buf, ordered) => {
    if (!buf.length) return;
    const tag = ordered ? 'ol' : 'ul';
    out.push(`<${tag}>${buf.map((x) => `<li>${inline(x)}</li>`).join('')}</${tag}>`);
    buf.length = 0;
  };

  let listBuf = [];
  let listOrdered = false;

  while (i < lines.length) {
    let line = lines[i];

    // --- 围栏代码块 ---
    const fence = line.match(/^```\s*(\w+)?\s*$/);
    if (fence) {
      flushList(listBuf, listOrdered);
      const lang = (fence[1] || '').toLowerCase();
      const code = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        code.push(lines[i]);
        i++;
      }
      i++; // 跳过结束的 ```
      const body = code.join('\n');
      if (lang === 'mermaid') {
        out.push(`<div class="mermaid">${esc(body)}</div>`);
      } else {
        const cls = lang ? ` class="language-${lang}"` : '';
        out.push(`<pre><code${cls}>${esc(body)}</code></pre>`);
      }
      continue;
    }

    // --- 表格 ---
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      flushList(listBuf, listOrdered);
      const cells = (row) => row.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim());
      const header = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|')) {
        rows.push(cells(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${header.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody>`;
      out.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // --- 标题 ---
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flushList(listBuf, listOrdered);
      const lvl = Math.min(h[1].length, 3);
      out.push(`<h${lvl}>${inline(h[2])}</h${lvl}>`);
      i++;
      continue;
    }

    // --- 引用 ---
    if (/^>\s?/.test(line)) {
      flushList(listBuf, listOrdered);
      out.push(`<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`);
      i++;
      continue;
    }

    // --- 列表 ---
    const ul = line.match(/^\s*[-*]\s+(.*)$/);
    const ol = line.match(/^\s*\d+\.\s+(.*)$/);
    if (ul || ol) {
      const ordered = !!ol;
      if (listBuf.length && ordered !== listOrdered) flushList(listBuf, listOrdered);
      listOrdered = ordered;
      listBuf.push((ul || ol)[1]);
      i++;
      continue;
    }

    // --- 空行 / 段落 ---
    if (line.trim() === '') {
      flushList(listBuf, listOrdered);
      i++;
      continue;
    }
    flushList(listBuf, listOrdered);
    out.push(`<p>${inline(line)}</p>`);
    i++;
  }
  flushList(listBuf, listOrdered);
  return out.join('\n');
}

// 渲染完成后：跑 mermaid 画图、给代码块上高亮
export async function enhance(container) {
  if (window.hljs) {
    container.querySelectorAll('pre code').forEach((el) => {
      try { window.hljs.highlightElement(el); } catch (_) {}
    });
  }
  if (window.mermaid) {
    const nodes = [...container.querySelectorAll('.mermaid')].filter((n) => !n.dataset.processed);
    if (nodes.length) {
      try { await window.mermaid.run({ nodes }); } catch (e) {
        nodes.forEach((n) => { if (!n.dataset.processed) n.innerHTML = '<span style="color:#a0a098;font-size:12px">（ER 图渲染需要联网加载 mermaid，稍候或检查网络）</span>'; });
      }
    }
  }
}
