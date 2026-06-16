# AI 数字工厂 · 软件工程虚拟仿真实训平台

> 面向 AI 时代软件工程人才培养。把"AI 时代的软件交付全流程"先跑通给学生看，
> 每一步当场产出可看的成果；每一步背后藏着可深入学习的知识点，
> **学不学、学多深，主动权完全交给学生。平台不是逼他学，是让他想学。**

学生扮演"实习工程师"，带着一个真实项目（校园失物招领小程序）走完 6 个工位：

| 工位 | AI 角色 | 学生看到 | 当场产出 | 想学就能深学 |
|---|---|---|---|---|
| 1 想做啥 | AI 客户 | 跟"AI 客户"聊几句 | **需求文档** | 什么是需求文档？怎么问需求？ |
| 2 拆任务 | AI 产品经理 | 看需求文档 | **用户故事 + 功能清单** | 什么是用户故事？为什么砍功能？ |
| 3 画结构 | AI 架构师 | 看功能清单 | **ER 图 + 接口设计** | ER 图是啥？接口是啥？ |
| 4 出代码 | AI 编码助手 | 看结构图 | **可运行代码** | 这段代码在干啥？ |
| 5 找毛病 | AI 评审+测试 | 看代码 | **测试用例 + Code Review** | 为什么要测试？什么是好代码？ |
| 6 交差 | AI 客户 | 走客户验收 | **验收报告 + 能力画像** | 我哪里强、哪里弱？ |

每一步都让学生**做一个真实判断**（追问哪些需求、砍哪些功能、找哪些漏洞、改哪一行、修哪些缺陷……），
AI 当场评估这些**真实行为**，汇成一张"能力画像"雷达图 —— 它是**行为证据**，不是测验分。

---

## 怎么跑起来（3 步）

> 需要先装 [Node.js](https://nodejs.org/)（18 及以上版本）。

```bash
# 1. 安装依赖
npm install

# 2. 配置 API Key（把 .env.example 复制成 .env，填入你的 DeepSeek API Key）
#    Windows：  copy .env.example .env
#    Mac/Linux：cp .env.example .env
#    然后用记事本打开 .env，把 DEEPSEEK_API_KEY= 后面填上你的 key（在 https://platform.deepseek.com 申请）

# 3. 启动
npm start
```

然后浏览器打开 **http://localhost:3000** 即可。

### 不填 Key 也能先看（演示模式）

如果 `.env` 里没填 `DEEPSEEK_API_KEY`，平台会进入**演示模式**：
6 个工位全都能点通、能看到效果，只是 AI 返回的是**预设的假数据**。
适合先把流程跑一遍、给团队/领导演示。填上真 key 重启，就变成真 AI。

---

## 配置项（.env）

| 变量 | 说明 |
|---|---|
| `DEEPSEEK_API_KEY` | 你的 DeepSeek API Key。不填 = 演示模式。 |
| `DEEPSEEK_MODEL` | 用哪个模型，默认 `deepseek-chat`。⚠️ 不要用 `deepseek-reasoner`，它不支持本项目需要的 JSON 模式。 |
| `DEEPSEEK_BASE_URL` | DeepSeek 接口地址，默认 `https://api.deepseek.com`。 |
| `PORT` | 服务端口，默认 `3000`。 |

> **安全**：API Key 只放在服务端 `.env` 里，浏览器永远拿不到。`.env` 已被 `.gitignore` 忽略，不会误传。

---

## 技术结构

```
ai-digital-factory/
├── server/              后端（Express）—— API Key 留在这里，统一代理 DeepSeek
│   ├── index.js           路由：/api/chat /api/generate /api/assess /api/portrait
│   ├── llm.js             DeepSeek API 封装（OpenAI 兼容，含演示模式）
│   ├── prompts.js         每个 AI 工位的"大脑"（system prompt）★想改案例改这里
│   ├── schemas.js         结构化输出的 JSON Schema
│   └── mock.js            演示模式的假数据
└── public/              前端（原生 HTML/CSS/JS，无需打包）
    ├── index.html
    ├── css/style.css      深绿+米黄+衬线字的"工厂"风格
    └── js/
        ├── app.js          启动、首页流水线、导航
        ├── nodes.js        6 个工位的交互 ★主要逻辑
        ├── data.js         工位定义、学习资料（标题刻意用大白话）
        ├── portrait.js     能力画像：行为打分 + 雷达图
        ├── markdown.js     成果物渲染（含 ER 图 / 代码高亮）
        ├── api.js          调后端
        └── state.js        全流程共享状态
```

### 换个案例？

把 `server/prompts.js` 顶部的 `CASE`（现在是"校园失物招领"）换成别的（请假审批、二手交易……），
再顺手调一下各任务里提到失物招领的措辞即可。前端的工位结构不用动。

---

## 联网说明

- 调真 AI 需要联网（访问 DeepSeek API）。
- ER 图（Mermaid）和代码高亮（highlight.js）通过 CDN 加载，也需要联网；
  断网时这两样会降级显示，不影响流程。
