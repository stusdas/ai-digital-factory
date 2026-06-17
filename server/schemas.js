// ===========================================================================
//  schemas.js —— 结构化输出的 JSON Schema
//  结构化输出要求：每个对象都要 additionalProperties:false，且 properties 全部 required。
// ===========================================================================

import { DIMS, REQ_SLOTS } from './prompts.js';

// 5 个能力维度的增量分对象：5 项全部必填（用不到的给 0）
const dimsSchema = {
  type: 'object',
  additionalProperties: false,
  required: DIMS,
  properties: Object.fromEntries(DIMS.map((k) => [k, { type: 'number' }])),
};

// 对话型工位（节点 1 / 6）
export const CHAT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'newlyCovered', 'quality', 'dims'],
  properties: {
    reply: { type: 'string' },
    newlyCovered: {
      type: 'array',
      items: { type: 'string', enum: [...REQ_SLOTS, 'deliver'] },
    },
    quality: { type: 'string', enum: ['good', 'vague', 'offtopic'] },
    dims: dimsSchema,
  },
};

// 节点 1 阶段 2 后的【无尽拷问】：AI 抛出新的防坑细节问题 + 3 个选项
export const QUIZ_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['feedback', 'question', 'options', 'dims'],
  properties: {
    feedback: { type: 'string' },
    question: { type: 'string' },
    options: {
      type: 'array',
      minItems: 2,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'label'],
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
        },
      },
    },
    dims: dimsSchema,
  },
};

// 生成型工位（节点 2~5 / 节点 1 文档）：成果物 + 可选判断题
export const GENERATE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['artifact', 'decision'],
  properties: {
    artifact: { type: 'string' },
    decision: {
      type: 'object',
      additionalProperties: false,
      required: ['hasDecision', 'prompt', 'multi', 'options'],
      properties: {
        hasDecision: { type: 'boolean' },
        prompt: { type: 'string' },
        multi: { type: 'boolean' },
        options: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'label', 'hint'],
            properties: {
              id: { type: 'string' },
              label: { type: 'string' },
              hint: { type: 'string' },
            },
          },
        },
      },
    },
  },
};

export const PROJECT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['artifact', 'files', 'decision'],
  properties: {
    artifact: { type: 'string' },
    files: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['path', 'content'],
        properties: {
          path: { type: 'string' },
          content: { type: 'string' },
        },
      },
    },
    decision: GENERATE_SCHEMA.properties.decision,
  },
};

// 判断题评估（节点 2~5）
export const ASSESS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'feedback', 'dims'],
  properties: {
    verdict: { type: 'string', enum: ['great', 'ok', 'off'] },
    feedback: { type: 'string' },
    dims: dimsSchema,
  },
};

// 能力画像（节点 6）
export const PORTRAIT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'strengths', 'weaknesses', 'advice'],
  properties: {
    summary: { type: 'string' },
    strengths: { type: 'array', items: { type: 'string' } },
    weaknesses: { type: 'array', items: { type: 'string' } },
    advice: { type: 'string' },
  },
};
