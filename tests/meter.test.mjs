import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  estimateTokens,
  estimateModelCosts,
  auditFile,
  minifyMcpSchemaText,
  buildFinOpsMarkdown,
  buildSarifReport
} = require('../src/meter.js');

test('estimates tokens and 50-turn USD costs accurately', () => {
  const tok = estimateTokens('a'.repeat(4000));
  assert.equal(tok, 1000);
  const costs = estimateModelCosts(10000, 50);
  assert.equal(costs.claudeSonnet.sessionUsd, 1.5);
  assert.equal(costs.claudeOpus.sessionUsd, 7.5);
});

test('flags bloated always-on .cursorrules file and prompt-cache breaker', () => {
  const bigRules = 'Follow strict TypeScript guidelines. '.repeat(350);
  const res1 = auditFile(bigRules, { fileName: '.cursorrules', maxRulesTokens: 2500 });
  assert.ok(res1.findings.some((f) => f.code === 'BURN_ALWAYS_ON_RULES_BLOAT'));

  const promptCode = `
    const systemPrompt = \`You are a coding agent. Current timestamp: \${new Date().toISOString()}\`;
  `;
  const res2 = auditFile(promptCode, { fileName: 'src/prompt.ts' });
  assert.ok(res2.findings.some((f) => f.code === 'BURN_PROMPT_CACHE_BREAKER'));
});

test('flags bloated MCP schema and minifies it with measurable token savings', () => {
  const raw = JSON.stringify({
    tools: [
      {
        name: 'search_docs',
        description: 'This extremely verbose tool description explains every historical implementation detail, edge case, retry policy, and formatting preference in way too many words so it burns tokens on every single turn of the conversation.',
        examples: [{ query: 'example 1' }, { query: 'example 2' }],
        $comment: 'internal developer note that should never be sent to an LLM'
      }
    ]
  }, null, 2);

  const audit = auditFile(raw, { fileName: 'tools.json' });
  assert.ok(audit.findings.some((f) => f.code === 'BURN_BLOATED_MCP_SCHEMA'));

  const min = minifyMcpSchemaText(raw);
  assert.ok(min.afterTokens < min.beforeTokens);
  assert.ok(min.savedPct > 20);
  assert.ok(!min.minifiedJson.includes('$comment'));
  assert.ok(!min.minifiedJson.includes('examples'));
});

test('builds valid FinOps Markdown and SARIF 2.1.0 output', () => {
  const findings = [{ file: '.cursorrules', line: 0, col: 0, code: 'BURN_ALWAYS_ON_RULES_BLOAT', severity: 'HIGH', message: 'Too large' }];
  const md = buildFinOpsMarkdown(4, 12000, findings);
  assert.ok(md.includes('Claude Sonnet'));
  const sarif = buildSarifReport(findings);
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs[0].results.length, 1);
});
