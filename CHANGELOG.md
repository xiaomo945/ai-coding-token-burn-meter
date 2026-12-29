# Changelog

## 1.0.6 - 2026-12-29
- Embedded PMM `1200x627` showcase banner (`media/banner.png`) locally inside VSIX above the fold and deduplicated the `$9` 30-Day Solo Pass row in the README pricing table.

## 1.0.5 - 2026-12-29
- Wired live `402/429` JSON parsing in Webview (`error.data.auto_fix_preview`, `checkout_note`, `activate_hint`, `resetAt`) so quota exhaustion shows concise diagnostic details, Creem MoR EU VAT / Beleg note, and 1-field `ch_...` activation.
- Backfilled missing `1.0.4` changelog header below.

## 1.0.4 - 2026-12-29
- Unified above-the-fold pricing and quota copy to `2 free calls/day per IP`, `$9` 30d Solo Pass (`prod_34dKCEf27Tx4xWTisGufUx`, zero auto-renew), and `$49` 90d Team Pass (`prod_1CENIyBiLdpYRZkObnGTce`, up to 5 devs, 15,000 calls, zero auto-renew); removed stale `$19/mo`, `$49/mo`, and `$49/yr` offers.

## 1.0.3 - 2026-12-26

- Upgraded StatusBar click into an interactive FinOps Token Burn & MCP Minifier Webview Panel (`createWebviewPanel`) featuring CSS `blur(4px)` optimization preview, 1-click live `secops-api.tryouraitools.com` gateway check, `$9` 30d Solo / `$49` 90d Team Pass (`prod_1CENIyBiLdpYRZkObnGTce`), and inline `ch_...` activation.

## 1.0.2 - 2026-12-26

- Added lazy `onLanguage:json`, `jsonc`, and `markdown` activation triggers so standalone `mcp.json`, `.cursorrules`, and `CLAUDE.md` files trigger instant zero-popup StatusBar burn metering.
- Upgraded StatusBar click into an interactive QuickPick with FinOps remediation preview, MCP Schema Minifier, and `$9` Starter Pass options; tightened marketplace description (`<=180` chars) and keywords (10).

## 1.0.1 - 2026-12-26

- Replaced `onStartupFinished` with lazy `workspaceContains` (`package.json`, `mcp.json`, `.mcp.json`, `.cursorrules`, `CLAUDE.md`, `AGENTS.md`) and command triggers while keeping live status bar burn metering automatic on project open.
- Preserved `852b9bd` store/web links and added above-the-fold Free vs `$9/$19/$49` comparison table with Open VSX UTM attribution.

## 1.0.0 - 2026-12-26

- Initial release of AI Coding Token Burn Meter & Cost Guard for VS Code, Cursor, Windsurf, and VSCodium.
- Live zero-upload Status Bar token & 50-turn USD burn meter across Claude Sonnet, Claude Opus, GPT-4o, and Gemini 2.5 Pro.
- Static bloat & prompt-caching audit for `.cursorrules`, `CLAUDE.md`, `AGENTS.md`, `mcp.json`, `tools.json`, missing `.cursorignore`/`.claudeignore`, and dynamic system-prompt cache breakers.
- Built-in local MCP schema minifier preview, `.token-burn-audit/` Markdown + SARIF 2.1.0 exporter, Inline CodeLens, and 60s Manager Expense Note.
- Added zero-injection GitHub Action (`action.yml`) and CLI runner (`src/cli.js`).
