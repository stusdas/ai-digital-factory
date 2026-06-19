// ===========================================================================
//  state.js —— 全流程共享状态
//  贯穿 6 个工位：能力分数、已完成工位、各步成果物、真实行为日志。
// ===========================================================================

export const state = {
  mock: false,                       // 是否演示模式
  current: 0,                        // 当前工位
  completed: new Set(),              // 已完成的工位 id
  scores: { req: 0, design: 0, ai: 0, qa: 0, deliver: 0 }, // 能力雷达（0~100）
  artifacts: {},                     // 各工位成果物：{ requirements, userStories, erDiagram, code, tests }
  behaviorLog: [],                   // 真实行为记录（喂给能力画像）
  aiPortrait: null,                  // 节点 6 生成的 AI 画像
};

// 记录一条"学生真实做了什么"，作为能力画像的证据
export function logBehavior(text) {
  state.behaviorLog.push(text);
}

// 把前面几步的成果物拼成上下文，传给下一步的 AI
export function contextSoFar() {
  const a = state.artifacts;
  const parts = [];
  if (a.requirements) parts.push('【需求文档】\n' + a.requirements);
  if (a.userStories) parts.push('【用户故事/功能清单】\n' + a.userStories);
  if (a.erDiagram) parts.push('【数据结构与接口】\n' + a.erDiagram);
  if (a.code) parts.push('【核心代码】\n' + a.code);
  if (a.deployReport) parts.push('【部署上线报告】\n' + a.deployReport);
  return parts.join('\n\n');
}
