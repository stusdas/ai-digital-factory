// ===========================================================================
//  llm.js —— 与 DeepSeek API 的唯一接口
//  - DeepSeek 兼容 OpenAI 协议，所以用 openai 这个 SDK，把地址指向 DeepSeek。
//  - API Key 留在服务端，前端永远拿不到。
//  - 用 DeepSeek 的"JSON 模式"返回结构化结果，再用提示词约束成我们要的形状。
//  - 没配 Key 时进入 mock（演示）模式，返回假数据，让整个流程还能跑通。
// ===========================================================================

import OpenAI from 'openai';

const API_KEY = process.env.DEEPSEEK_API_KEY?.trim();
const BASE_URL = process.env.DEEPSEEK_BASE_URL?.trim() || 'https://api.deepseek.com';
export const MODEL = process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat';
export const IS_MOCK = !API_KEY;

const client = IS_MOCK ? null : new OpenAI({
  apiKey: API_KEY,
  baseURL: BASE_URL,
  maxRetries: 3,
  timeout: 60_000,
});

if (IS_MOCK) {
  console.log('\n⚠️  未检测到 DEEPSEEK_API_KEY —— 进入【演示模式】，AI 返回的是预设假数据。');
  console.log('   想用真 AI：把 .env 里的 DEEPSEEK_API_KEY 填上你的 key，然后重启。\n');
} else {
  console.log(`\n✅ 已连接 DeepSeek，使用模型：${MODEL}（${BASE_URL}）\n`);
}

// DeepSeek 的 JSON 模式返回纯 JSON，但偶尔会被 ```json 包裹，这里兜底去掉
function stripFences(text) {
  return String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
}

// 尽量从一段文本里抠出合法 JSON 对象：先直接解析，失败就截取第一个 { 到最后一个 }
function extractJSON(text) {
  const cleaned = stripFences(text);
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)); // 仍可能抛错，由上层处理
    }
    throw new Error('未找到 JSON 对象');
  }
}

/**
 * 让 DeepSeek 按给定 JSON Schema 返回结构化结果。
 * @param {string} system  系统提示词
 * @param {Array}  messages 多轮对话 [{role, content}]
 * @param {object} schema  JSON Schema（写进提示词里约束输出形状）
 * @param {number} maxTokens
 * @returns {Promise<object>} 解析后的 JSON 对象
 */
export async function generateJSON(system, messages, schema, maxTokens = 4000) {
  const sys =
    system +
    `\n\n【输出格式要求】只返回一个 JSON 对象，必须严格符合下面的 JSON Schema：` +
    `字段名、类型、枚举值都要对上，不要多字段也不要少字段；` +
    `不要输出任何解释文字，也不要用 markdown 代码块包裹。\n` +
    `JSON Schema：\n${JSON.stringify(schema)}`;

  // 最多尝试 2 次：第一次失败（空内容 / 非法 JSON / 被截断）自动重试一次。
  let lastErr;
  let tokens = maxTokens;
  const fullMessages = [{ role: 'system', content: sys }, ...messages];

  for (let attempt = 0; attempt < 2; attempt++) {
    let choice, text;
    try {
      const resp = await client.chat.completions.create({
        model: MODEL,
        max_tokens: tokens,
        temperature: 0.3,
        messages: fullMessages,
        response_format: { type: 'json_object' },
      });
      choice = resp.choices?.[0];
      text = choice?.message?.content || '';
    } catch (e) {
      lastErr = e; // 网络 / 限流等
      continue;
    }

    if (text) {
      try {
        return extractJSON(text);
      } catch (e) {
        lastErr = e;
        console.error(`[generateJSON] JSON 解析失败（attempt ${attempt + 1}，finish_reason=${choice?.finish_reason}）：`,
          text.slice(0, 200));
        // 被截断 → 下次给更大的 token 上限
        if (choice?.finish_reason === 'length') tokens = Math.min(Math.round(tokens * 1.6), 8192);
      }
    } else {
      lastErr = new Error('AI 未返回内容');
      console.error(`[generateJSON] 空内容（attempt ${attempt + 1}，finish_reason=${choice?.finish_reason}）`);
    }
  }

  throw new Error('AI 返回的内容暂时无法解析（已自动重试）。请再点一次试试，或检查 DeepSeek 额度/网络。' +
    (lastErr?.message ? `（${lastErr.message}）` : ''));
}
