# AI Coding Token Burn Meter & Cost Guard (Open VSX, VS Code & GitHub Action)

- **Install on VS Code Marketplace**: [marketplace.visualstudio.com/items?itemName=flyinghippo.ai-coding-token-burn-meter](https://marketplace.visualstudio.com/items?itemName=flyinghippo.ai-coding-token-burn-meter)
- **Install on Open VSX (Cursor / Windsurf / VSCodium)**: [open-vsx.org/extension/flyinghippo/ai-coding-token-burn-meter](https://open-vsx.org/extension/flyinghippo/ai-coding-token-burn-meter)
- **GitHub Marketplace Action**: [github.com/marketplace/actions/ai-coding-token-burn-meter-cost-guard](https://github.com/marketplace/actions/ai-coding-token-burn-meter-cost-guard)
- **Free Companion Web Tool**: [tryouraitools.com/tools/mcp-token-calculator/](https://tryouraitools.com/tools/mcp-token-calculator/?utm_source=github&utm_medium=readme&utm_campaign=token_burn_meter)

Stop runaway **$100-$400/mo AI coding bills** in Cursor, Windsurf, Claude Code, and VS Code with a **100% local zero-upload live token & USD burn meter**. Company card friendly: instant Creem PDF/VAT receipt for 60-second expense reimbursement.

| Tier | Capabilities Included | Price | Instant Action (Company Card VAT Receipt) |
| :--- | :--- | :---: | :--- |
| **Free Live Meter + Calculator** | Live Status Bar USD burn meter, prompt-cache breaker lint & MCP schema minifier preview | `$0` | [Free Online Calculator](https://tryouraitools.com/tools/mcp-token-calculator/?utm_source=openvsx&utm_medium=readme&utm_campaign=token_burn_meter) |
| **30-Day MCP Starter Pass** | 30-Day MCP & FinOps Pass (no auto-renew) + Pro SARIF FinOps CI export | **`$9` / 30d** | [Get $9 Starter Pass via Creem](https://www.creem.io/product/prod_34dKCEf27Tx4xWTisGufUx?utm_source=openvsx&utm_medium=readme&utm_campaign=token_burn_meter) |
| **MCP Security & FinOps Starter** | Recurring team MCP security + token budget guard (`$19/mo` or `$49/yr` Annual Pro) | **`$19/mo` / `$49/yr`** | [Starter ($19/mo)](https://www.creem.io/product/prod_6NCTbAQpNbz0gJk1asA9P1?utm_source=openvsx&utm_medium=readme&utm_campaign=token_burn_meter) · [Annual Pro ($49/yr)](https://www.creem.io/product/prod_4jslo9QjLAJehF1jED0zLv?utm_source=openvsx&utm_medium=readme&utm_campaign=token_burn_meter) |
| **Hosted SecOps & FinOps Pro** | 15,000 live Hosted SecOps & prompt-cache optimization calls/mo | **`$49` / mo** | [Get $49/mo FinOps Pro](https://www.creem.io/product/prod_3jJIDneSqoc7ERfdSgDAFw?utm_source=openvsx&utm_medium=readme&utm_campaign=token_burn_meter) |

> **60-Second Expense Approval**: Run `Token Burn Meter: Copy 60s Manager Expense Note (PDF/VAT Receipt)` in Command Palette.

## Why Developers Burn $100-$400/mo Without Realizing

Every time you hit Enter in Cursor Composer, Windsurf, or Claude Code, your IDE silently re-sends always-on rules, MCP server schemas, and uncached system prompts:

| Rule Code | Severity | What It Catches |
| :--- | :---: | :--- |
| `BURN_ALWAYS_ON_RULES_BLOAT` | CRITICAL / HIGH | Oversized `.cursorrules`, `CLAUDE.md`, `AGENTS.md`, or `.windsurfrules` (>2,500 tokens re-billed on every single turn) |
| `BURN_BLOATED_MCP_SCHEMA` | HIGH / WARN | `mcp.json` / `tools.json` with >15 tools, >6 concurrent MCP servers, or verbose descriptions (>160 chars) |
| `BURN_PROMPT_CACHE_BREAKER` | HIGH | Dynamic `new Date()`, `Date.now()`, `Math.random()`, `uuidv4()`, or `datetime.now()` inside system prompts that bust Anthropic/OpenAI prompt caching (90% cost spike) |
| `BURN_HUGE_CONTEXT_FILE` | HIGH / WARN | Oversized source/JSON files (>8,000 tokens) blowing up multi-turn sessions |
| `BURN_MISSING_IGNORE_FILE` | WARN | Lockfiles (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`) present without `.cursorignore` or `.claudeignore` |

## Live Status Bar Meter & 1-Click MCP Schema Minifier

- **Live Status Bar**: Shows real-time token count + 50-turn USD cost across **Claude Sonnet ($3/1M)**, **Claude Opus ($15/1M)**, **GPT-4o ($2.50/1M)**, and **Gemini 2.5 Pro ($1.25/1M)**.
- **Local MCP Schema Minifier Preview**: Run `Token Burn Meter: Preview MCP Schema Minification Savings` on any `mcp.json` or `tools.json` to strip verbose descriptions, `$comment`, and `examples` and see exact token & monthly USD savings side-by-side.

## Companion GitHub Action (Free PR Cost Guard)

```yaml
- uses: xiaomo945/ai-coding-token-burn-meter@v1
  with:
    path: '.'
    max-rules-tokens: '2500'
    max-file-tokens: '8000'
    fail-on: 'critical'
    sarif-output: '.token-burn-audit/finops-cost-report.sarif.json'
```

## Related Developer Security & FinOps Toolkits
- **VibeCheck RLS & Claude Security Audit**: [tryouraitools.com/tools/vibecheck-rls-claude-audit/](https://tryouraitools.com/tools/vibecheck-rls-claude-audit/?utm_source=openvsx&utm_medium=ext&utm_campaign=token_burn_meter)
- **Full 2027 Developer & Compliance Toolkit Catalog**: [tryouraitools.com/kit/](https://tryouraitools.com/kit/?utm_source=openvsx&utm_medium=ext&utm_campaign=token_burn_meter)
