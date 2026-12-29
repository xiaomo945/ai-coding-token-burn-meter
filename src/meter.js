'use strict';

const path = require('node:path');

const MODEL_PRICING_PER_1M_INPUT = Object.freeze({
  claudeSonnet: { label: 'Claude Sonnet', usdPer1M: 3.0 },
  claudeOpus: { label: 'Claude Opus', usdPer1M: 15.0 },
  gpt4o: { label: 'GPT-4o', usdPer1M: 2.5 },
  geminiPro: { label: 'Gemini 2.5 Pro', usdPer1M: 1.25 }
});

const ALWAYS_ON_RULES_RE = /(?:^|\/)(?:\.cursorrules|claude\.md|agents\.md|copilot-instructions\.md|\.windsurfrules|\.clinerules)$/i;
const MCP_SCHEMA_FILE_RE = /(?:^|\/)(?:mcp\.json|claude_desktop_config\.json|tools\.json|mcp-tools\.json|[^/]+\.tools\.json)$/i;
const PROMPT_CONTEXT_RE = /\b(system_prompt|systemPrompt|role\s*:\s*['"]system['"]|instructions\s*:|SYSTEM_MESSAGE)\b/i;
const CACHE_BREAKER_RE = /\b(new\s+Date\s*\(\s*\)(?:\.toISOString\(\)|\.toLocaleString\(\)|\.getTime\(\))?|Date\.now\s*\(\s*\)|Math\.random\s*\(\s*\)|uuidv4\s*\(\s*\)|crypto\.randomUUID\s*\(\s*\)|datetime\.now\s*\(\s*\)|time\.time\s*\(\s*\))/g;

function estimateTokens(text) {
  const s = String(text || '');
  if (!s) return 0;
  // Slightly denser tokenization for JSON/code punctuation
  const punct = (s.match(/[{}[\]():;,="']/g) || []).length;
  return Math.max(1, Math.ceil((s.length + punct * 0.35) / 4));
}

function estimateModelCosts(tokens, turns = 50) {
  const t = Math.max(0, Number(tokens) || 0);
  const out = {};
  for (const [k, model] of Object.entries(MODEL_PRICING_PER_1M_INPUT)) {
    const perTurn = (t / 1_000_000) * model.usdPer1M;
    out[k] = {
      label: model.label,
      perTurnUsd: Number(perTurn.toFixed(6)),
      sessionUsd: Number((perTurn * turns).toFixed(4))
    };
  }
  return out;
}

function computeLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function offsetToLineCol(lineStarts, offset) {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  const line = Math.max(0, lo - 1);
  const col = Math.max(0, offset - lineStarts[line]);
  return { line, col };
}

function auditFile(text, options = {}) {
  const fileName = String(options.fileName || 'file.ts').replace(/\\/g, '/');
  const maxRulesTokens = Number(options.maxRulesTokens) > 0 ? Number(options.maxRulesTokens) : 2500;
  const maxFileTokens = Number(options.maxFileTokens) > 0 ? Number(options.maxFileTokens) : 8000;
  const source = String(text || '');
  const tokens = estimateTokens(source);
  const costs = estimateModelCosts(tokens, 50);
  const lineStarts = computeLineStarts(source);
  const findings = [];

  const pushAt = (offset, length, item) => {
    const start = offsetToLineCol(lineStarts, offset);
    const end = offsetToLineCol(lineStarts, offset + Math.max(1, length));
    findings.push({
      ...item,
      line: start.line,
      col: start.col,
      endLine: end.line,
      endCol: end.col
    });
  };

  // 1. Always-on AI rules files (.cursorrules, CLAUDE.md, AGENTS.md)
  if (ALWAYS_ON_RULES_RE.test(fileName)) {
    if (tokens > maxRulesTokens * 2.4) {
      pushAt(0, Math.min(source.length, 40), {
        code: 'BURN_ALWAYS_ON_RULES_BLOAT',
        severity: 'CRITICAL',
        tokens,
        message: `Always-on AI instruction file (${path.basename(fileName)}) is ~${tokens.toLocaleString()} tokens (~$${costs.claudeSonnet.sessionUsd}/50 Sonnet turns or ~$${costs.claudeOpus.sessionUsd}/50 Opus turns). Trim below ${maxRulesTokens} tokens.`
      });
    } else if (tokens > maxRulesTokens) {
      pushAt(0, Math.min(source.length, 40), {
        code: 'BURN_ALWAYS_ON_RULES_BLOAT',
        severity: 'HIGH',
        tokens,
        message: `Always-on AI instruction file (${path.basename(fileName)}) is ~${tokens.toLocaleString()} tokens (limit ${maxRulesTokens}). Every chat turn re-pays this overhead.`
      });
    }
  } else if (tokens > maxFileTokens * 1.5) {
    pushAt(0, Math.min(source.length, 40), {
      code: 'BURN_HUGE_CONTEXT_FILE',
      severity: 'HIGH',
      tokens,
      message: `Oversized file (~${tokens.toLocaleString()} tokens, ~$${costs.claudeSonnet.sessionUsd}/50 Sonnet turns). Split or exclude via .cursorignore / .claudeignore.`
    });
  } else if (tokens > maxFileTokens) {
    pushAt(0, Math.min(source.length, 40), {
      code: 'BURN_HUGE_CONTEXT_FILE',
      severity: 'WARN',
      tokens,
      message: `Large context file (~${tokens.toLocaleString()} tokens > ${maxFileTokens} budget). Avoid attaching whole file in multi-turn sessions.`
    });
  }

  // 2. MCP schema / tools.json bloat check
  if (MCP_SCHEMA_FILE_RE.test(fileName)) {
    try {
      const parsed = JSON.parse(source);
      const tools = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.tools)
          ? parsed.tools
          : [];
      const servers = parsed && typeof parsed.mcpServers === 'object' && parsed.mcpServers
        ? Object.keys(parsed.mcpServers)
        : [];

      if (tools.length > 15) {
        pushAt(0, Math.min(source.length, 40), {
          code: 'BURN_BLOATED_MCP_SCHEMA',
          severity: 'HIGH',
          tokens,
          message: `MCP schema exposes ${tools.length} tools (~${tokens.toLocaleString()} tokens per turn). Group or prune unused tools to cut 30%-60% token burn.`
        });
      }
      for (const tool of tools) {
        if (tool && typeof tool.description === 'string' && tool.description.length > 160) {
          const idx = Math.max(0, source.indexOf(tool.description.slice(0, 32)));
          pushAt(idx, Math.min(tool.description.length, 40), {
            code: 'BURN_BLOATED_MCP_SCHEMA',
            severity: 'HIGH',
            tokens: estimateTokens(tool.description),
            message: `Tool "${tool.name || 'unnamed'}" description is ${tool.description.length} chars (>160). Minify MCP schema prose to lower every-turn input token cost.`
          });
        }
      }
      if (servers.length > 6) {
        pushAt(0, Math.min(source.length, 40), {
          code: 'BURN_BLOATED_MCP_SCHEMA',
          severity: 'WARN',
          tokens,
          message: `${servers.length} MCP servers enabled simultaneously in ${path.basename(fileName)}. Each server injects full tool JSON into every prompt.`
        });
      }
    } catch {
      // Ignore non-JSONC parse errors cleanly
    }
  }

  // 3. Prompt caching breakers inside system prompts
  if (PROMPT_CONTEXT_RE.test(source)) {
    CACHE_BREAKER_RE.lastIndex = 0;
    let m;
    while ((m = CACHE_BREAKER_RE.exec(source)) !== null) {
      pushAt(m.index, m[0].length, {
        code: 'BURN_PROMPT_CACHE_BREAKER',
        severity: 'HIGH',
        tokens,
        message: `Dynamic value (${m[0]}) found in prompt template. Putting timestamps/UUIDs inside system prompts busts Anthropic/OpenAI prompt caching (up to 90% cost spike). Move dynamic values to the end of the user turn.`
      });
    }
  }

  findings.sort((a, b) => (a.line - b.line) || (a.col - b.col));
  return {
    tokens,
    costs,
    findings,
    summary: {
      file: fileName,
      tokens,
      total: findings.length,
      critical: findings.filter((f) => f.severity === 'CRITICAL').length,
      high: findings.filter((f) => f.severity === 'HIGH').length,
      warn: findings.filter((f) => f.severity === 'WARN').length
    }
  };
}

function minifyValue(node) {
  if (Array.isArray(node)) return node.map(minifyValue);
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === '$comment' || k === 'examples' || k === 'example') continue;
    if (k === 'description' && typeof v === 'string') {
      const clean = v.replace(/\s+/g, ' ').trim();
      out[k] = clean.length > 110 ? `${clean.slice(0, 107).trim()}...` : clean;
    } else {
      out[k] = minifyValue(v);
    }
  }
  return out;
}

function minifyMcpSchemaText(rawJson) {
  const beforeTokens = estimateTokens(rawJson);
  const parsed = JSON.parse(rawJson);
  const minifiedObj = minifyValue(parsed);
  const minifiedJson = JSON.stringify(minifiedObj, null, 2);
  const afterTokens = estimateTokens(minifiedJson);
  const savedTokens = Math.max(0, beforeTokens - afterTokens);
  const savedPct = beforeTokens > 0 ? Number(((savedTokens / beforeTokens) * 100).toFixed(1)) : 0;
  // Estimate 1,000 turns/month on Claude Sonnet ($3/1M input tokens)
  const estMonthlyUsdSaved = Number((((savedTokens * 1000) / 1_000_000) * 3.0).toFixed(2));
  return { minifiedJson, beforeTokens, afterTokens, savedTokens, savedPct, estMonthlyUsdSaved };
}

function buildFinOpsMarkdown(scannedFiles, totalTokens, findings) {
  const crit = findings.filter((f) => f.severity === 'CRITICAL').length;
  const high = findings.filter((f) => f.severity === 'HIGH').length;
  const warn = findings.filter((f) => f.severity === 'WARN').length;
  const costs = estimateModelCosts(totalTokens, 50);

  const lines = [
    '# AI Coding Token Burn & FinOps Audit Report',
    '',
    `- **Scanned Files**: ${scannedFiles}`,
    `- **Total Estimated Tokens**: ${totalTokens.toLocaleString()}`,
    `- **50-Turn Session Cost (if attached)**: Claude Sonnet ~$${costs.claudeSonnet.sessionUsd} | Claude Opus ~$${costs.claudeOpus.sessionUsd} | GPT-4o ~$${costs.gpt4o.sessionUsd} | Gemini 2.5 Pro ~$${costs.geminiPro.sessionUsd}`,
    `- **Findings**: ${crit} CRITICAL | ${high} HIGH | ${warn} WARN`,
    ''
  ];

  if (findings.length === 0) {
    lines.push('No context bloat, oversized always-on rules, or prompt-cache breakers detected.');
  } else {
    lines.push('## Cost Drivers Detected', '');
    for (const f of findings) {
      lines.push(`- **[${f.severity}]** \`${f.file}:${f.line + 1}\` \`${f.code}\`: ${f.message}`);
    }
  }

  lines.push(
    '',
    '---',
    '- **30-Day MCP & FinOps Starter Pass ($9 via Creem, no auto-renew)**: https://www.creem.io/product/prod_34dKCEf27Tx4xWTisGufUx',
    '- **30-Day Solo Pass ($9 one-time via Creem, zero auto-renew)**: https://www.creem.io/product/prod_34dKCEf27Tx4xWTisGufUx',
    '- **90-Day Team Pass ($49 one-time via Creem, 5 devs, 15,000 calls, zero auto-renew)**: https://www.creem.io/product/prod_1CENIyBiLdpYRZkObnGTce',
    '- **Key Claim & mcp.json (2 free calls/day per IP)**: https://secops-api.tryouraitools.com/claim',
    '- **VibeCheck & AI Audit Web Tool**: https://tryouraitools.com/tools/vibecheck-rls-claude-audit/?utm_source=openvsx&utm_medium=ext&utm_campaign=token_burn_meter'
  );
  return lines.join('\n');
}

function buildSarifReport(findings) {
  return {
    version: '2.1.0',
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    runs: [
      {
        tool: {
          driver: {
            name: 'AI Coding Token Burn Meter & Cost Guard',
            informationUri: 'https://tryouraitools.com/tools/vibecheck-rls-claude-audit/?utm_source=openvsx&utm_medium=ext&utm_campaign=token_burn_meter'
          }
        },
        results: findings.map((f) => ({
          ruleId: f.code,
          level: f.severity === 'CRITICAL' ? 'error' : f.severity === 'HIGH' ? 'warning' : 'note',
          message: { text: f.message },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: f.file || 'workspace' },
                region: { startLine: (f.line || 0) + 1, startColumn: (f.col || 0) + 1 }
              }
            }
          ]
        }))
      }
    ]
  };
}

module.exports = {
  estimateTokens,
  estimateModelCosts,
  auditFile,
  minifyMcpSchemaText,
  buildFinOpsMarkdown,
  buildSarifReport
};
