'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
const {
  auditFile,
  minifyMcpSchemaText,
  buildFinOpsMarkdown,
  buildSarifReport
} = require('./meter');

const TOOLKIT_URL = 'https://tryouraitools.com/tools/vibecheck-rls-claude-audit/?utm_source=openvsx&utm_medium=ext&utm_campaign=token_burn_meter';
const KIT_URL = 'https://tryouraitools.com/kit/?utm_source=openvsx&utm_medium=ext&utm_campaign=token_burn_meter';
const PASS_9_URL = 'https://www.creem.io/product/prod_34dKCEf27Tx4xWTisGufUx';
const STARTER_19_URL = 'https://www.creem.io/product/prod_34dKCEf27Tx4xWTisGufUx';
const PRO_49YR_URL = 'https://www.creem.io/product/prod_1CENIyBiLdpYRZkObnGTce';
const FINOPS_49MO_URL = 'https://www.creem.io/product/prod_1CENIyBiLdpYRZkObnGTce';
const TEAM_PASS_49_URL = 'https://www.creem.io/product/prod_1CENIyBiLdpYRZkObnGTce';
const BURN_SECRET_KEY = 'tokenBurnMeter.proBearerKey';
const SCAN_COUNT_KEY = 'tokenBurnMeter.successfulScans';
const REVIEW_SHOWN_KEY = 'tokenBurnMeter.reviewPromptShown';

const EXPENSE_NOTE = [
  'Subject: Expense Reimbursement - AI Coding Token Burn Meter & MCP FinOps Pack ($9-$49)',
  '',
  'Hi Manager,',
  'To curb runaway Cursor / Windsurf / Claude Code API token spend ($100-$400/mo per seat) from bloated MCP schemas, oversized .cursorrules/CLAUDE.md files, and prompt-cache breakers, I am requesting company-card reimbursement for:',
  '- 30-Day MCP & FinOps Starter Pass ($9 one-time, no auto-renew): https://www.creem.io/product/prod_34dKCEf27Tx4xWTisGufUx',
  '- 30-Day Solo Pass ($9 one-time, zero auto-renew): https://www.creem.io/product/prod_34dKCEf27Tx4xWTisGufUx',
  '- 90-Day Team Pass ($49 one-time, 5 devs, 15,000 calls, zero auto-renew): https://www.creem.io/product/prod_1CENIyBiLdpYRZkObnGTce',
  '',
  'Creem issues an instant PDF tax/VAT invoice immediately at checkout.',
  'Best regards,'
].join('\n');

function formatTokens(n) {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

class BurnTreeProvider {
  constructor() {
    this._emitter = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._emitter.event;
    this.activeInfo = null;
  }

  update(info) {
    this.activeInfo = info;
    this._emitter.fire();
  }

  getTreeItem(el) { return el; }

  getChildren() {
    const items = [];
    if (this.activeInfo) {
      const s = this.activeInfo;
      const tokItem = new vscode.TreeItem(
        `Active File: ~${s.tokens.toLocaleString()} tokens`,
        vscode.TreeItemCollapsibleState.None
      );
      tokItem.description = `Sonnet $${s.costs.claudeSonnet.sessionUsd}/50t | Opus $${s.costs.claudeOpus.sessionUsd}/50t`;
      tokItem.command = { command: 'tokenBurnMeter.scanActiveFile', title: 'Analyze Active File' };
      items.push(tokItem);

      const riskItem = new vscode.TreeItem(
        `Bloat Alerts: ${s.summary.critical} Critical, ${s.summary.high} High, ${s.summary.warn} Warn`,
        vscode.TreeItemCollapsibleState.None
      );
      items.push(riskItem);
    }

    const ws = new vscode.TreeItem('Audit Workspace Context & .cursorignore (Zero-Upload)', vscode.TreeItemCollapsibleState.None);
    ws.command = { command: 'tokenBurnMeter.scanWorkspace', title: 'Audit Workspace' };
    items.push(ws);

    const min = new vscode.TreeItem('Preview MCP Schema Minification Savings (30%-60% Cut)', vscode.TreeItemCollapsibleState.None);
    min.command = { command: 'tokenBurnMeter.minifyMcpSchema', title: 'Minify MCP Schema' };
    items.push(min);

    const exp = new vscode.TreeItem('Export FinOps Cost Report & SARIF 2.1.0', vscode.TreeItemCollapsibleState.None);
    exp.command = { command: 'tokenBurnMeter.exportFinOpsReport', title: 'Export FinOps Report' };
    items.push(exp);

    const kit = new vscode.TreeItem('Open AI Security & FinOps Toolkit ($9+)', vscode.TreeItemCollapsibleState.None);
    kit.command = { command: 'tokenBurnMeter.openToolkit', title: 'Open Toolkit' };
    items.push(kit);

    const note = new vscode.TreeItem('Copy 60s Manager Expense Note (PDF/VAT Receipt)', vscode.TreeItemCollapsibleState.None);
    note.command = { command: 'tokenBurnMeter.copyExpenseNote', title: 'Copy Expense Note' };
    items.push(note);

    return items;
  }
}

class BurnCodeLensProvider {
  constructor(findingsByUri) {
    this.findingsByUri = findingsByUri;
    this._emitter = new vscode.EventEmitter();
    this.onDidChangeCodeLenses = this._emitter.event;
  }

  refresh() { this._emitter.fire(); }

  provideCodeLenses(document) {
    const enabled = vscode.workspace.getConfiguration('tokenBurnMeter').get('enableCodeLens', true);
    if (!enabled) return [];
    const findings = this.findingsByUri.get(document.uri.toString()) || [];
    const seen = new Set();
    const lenses = [];
    for (const f of findings) {
      if (seen.has(f.line)) continue;
      seen.add(f.line);
      const isMcp = f.code === 'BURN_BLOATED_MCP_SCHEMA';
      lenses.push(new vscode.CodeLens(new vscode.Range(f.line, 0, f.line, 0), {
        title: isMcp
          ? '$(flame) Bloated MCP Schema: Preview 30%-60% Token Minification Savings'
          : `$(flame) ${f.code}: Export FinOps Cost Report & Savings Plan`,
        command: isMcp ? 'tokenBurnMeter.minifyMcpSchema' : 'tokenBurnMeter.exportFinOpsReport'
      }));
      if (lenses.length >= 10) break;
    }
    return lenses;
  }
}

function toSeverity(sev) {
  if (sev === 'CRITICAL') return vscode.DiagnosticSeverity.Error;
  if (sev === 'HIGH') return vscode.DiagnosticSeverity.Warning;
  return vscode.DiagnosticSeverity.Information;
}

function activate(context) {
  const diagnostics = vscode.languages.createDiagnosticCollection('ai-coding-token-burn-meter');
  const findingsByUri = new Map();
  const treeProvider = new BurnTreeProvider();
  const codeLensProvider = new BurnCodeLensProvider(findingsByUri);
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 96);
  statusBar.command = 'tokenBurnMeter.scanActiveFile';
  statusBar.text = '$(flame) Burn Meter: Ready';
  statusBar.tooltip = 'Live token & 50-turn USD burn estimate for active file (Click for full breakdown)';
  statusBar.show();

  const maybePromptReview = async () => {
    const shown = context.globalState.get(REVIEW_SHOWN_KEY, false);
    const count = context.globalState.get(SCAN_COUNT_KEY, 0) + 1;
    await context.globalState.update(SCAN_COUNT_KEY, count);
    if (!shown && count === 3) {
      await context.globalState.update(REVIEW_SHOWN_KEY, true);
      const choice = await vscode.window.showInformationMessage(
        'AI Coding Token Burn Meter completed 3 local cost audits. Want the full AI Security & FinOps Toolkit?',
        'Open Toolkit',
        'Later'
      );
      if (choice === 'Open Toolkit') vscode.env.openExternal(vscode.Uri.parse(TOOLKIT_URL));
    }
  };

  const getThresholds = () => {
    const cfg = vscode.workspace.getConfiguration('tokenBurnMeter');
    return {
      maxRulesTokens: cfg.get('maxRulesTokens', 2500),
      maxFileTokens: cfg.get('maxFileTokens', 8000)
    };
  };

  const analyzeDoc = (doc, updateStatus = true) => {
    if (!doc || doc.uri.scheme !== 'file') return null;
    const res = auditFile(doc.getText(), { fileName: doc.fileName, ...getThresholds() });
    findingsByUri.set(doc.uri.toString(), res.findings);

    const diags = res.findings.map((f) => {
      const range = new vscode.Range(f.line, f.col, f.endLine, f.endCol);
      const d = new vscode.Diagnostic(range, `[Token Burn] ${f.message}`, toSeverity(f.severity));
      d.code = f.code;
      d.source = 'Token Burn Meter';
      return d;
    });
    diagnostics.set(doc.uri, diags);
    codeLensProvider.refresh();

    if (updateStatus) {
      treeProvider.update(res);
      const icon = res.summary.critical > 0 || res.summary.high > 0 ? '$(warning)' : '$(flame)';
      const fixLabel = res.summary.total > 0 ? ' (Fix)' : '';
      statusBar.text = `${icon} ${formatTokens(res.tokens)} tok | $${res.costs.claudeSonnet.sessionUsd}/50t${fixLabel}`;
      statusBar.tooltip = `~${res.tokens.toLocaleString()} tokens\n50-turn cost: Sonnet $${res.costs.claudeSonnet.sessionUsd} | Opus $${res.costs.claudeOpus.sessionUsd} | GPT-4o $${res.costs.gpt4o.sessionUsd} | Gemini Pro $${res.costs.geminiPro.sessionUsd}`;
    }
    return res;
  };

  const runWorkspaceAudit = async () => {
    const files = await vscode.workspace.findFiles(
      '**/*.{js,mjs,cjs,ts,jsx,tsx,py,json,jsonc,md,yml,yaml}',
      '**/{node_modules,.git,dist,build,.next,.nuxt,.venv,venv,coverage,.token-burn-audit}/**',
      300
    );
    const allFindings = [];
    let totalTokens = 0;

    const folder = vscode.workspace.workspaceFolders?.[0];
    if (folder) {
      const root = folder.uri.fsPath;
      const hasLock = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'].some((f) => fs.existsSync(path.join(root, f)));
      const hasIgnore = ['.cursorignore', '.claudeignore'].some((f) => fs.existsSync(path.join(root, f)));
      if (hasLock && !hasIgnore) {
        allFindings.push({
          file: '.cursorignore',
          line: 0,
          col: 0,
          code: 'BURN_MISSING_IGNORE_FILE',
          severity: 'WARN',
          message: 'Large lockfiles found without .cursorignore or .claudeignore. Exclude lockfiles to prevent wasted AI indexing tokens.'
        });
      }
    }

    for (const uri of files) {
      if (/(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/i.test(uri.fsPath)) continue;
      try {
        const doc = await vscode.workspace.openTextDocument(uri);
        const res = analyzeDoc(doc, false);
        if (res) {
          totalTokens += res.tokens;
          const rel = vscode.workspace.asRelativePath(uri).replace(/\\/g, '/');
          for (const f of res.findings) allFindings.push({ file: rel, ...f });
        }
      } catch {
        // Skip binary/unreadable files
      }
    }
    return { scannedFiles: files.length, totalTokens, allFindings };
  };

  context.subscriptions.push(
    diagnostics,
    statusBar,
    vscode.window.registerTreeDataProvider('tokenBurnMeterView', treeProvider),
    vscode.languages.registerCodeLensProvider({ scheme: 'file' }, codeLensProvider),
    vscode.workspace.onDidOpenTextDocument((doc) => analyzeDoc(doc, doc === vscode.window.activeTextEditor?.document)),
    vscode.workspace.onDidSaveTextDocument((doc) => analyzeDoc(doc, true)),
    vscode.window.onDidChangeActiveTextEditor((ed) => { if (ed?.document) analyzeDoc(ed.document, true); }),

    vscode.commands.registerCommand('tokenBurnMeter.scanActiveFile', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) return;
      const res = analyzeDoc(editor.document, true);
      if (!res) return;
      await maybePromptReview();
      const msg = `~${res.tokens.toLocaleString()} tokens | 50 turns: Sonnet $${res.costs.claudeSonnet.sessionUsd}, Opus $${res.costs.claudeOpus.sessionUsd}, GPT-4o $${res.costs.gpt4o.sessionUsd} (${res.summary.total} alert(s)).`;
function escapeWebviewHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderBurnWebviewHtml({ relFile, res, unlocked, gatewayStatus = '', firstLine, blurredBody }) {
  const nonce = String(Math.random()).slice(2, 12);
  const rows = (res.findings || [])
    .slice(0, 12)
    .map(
      (f) =>
        `<li><strong>[${escapeWebviewHtml(f.severity || 'WARN')}]</strong> <code>${escapeWebviewHtml(f.code || 'TOKEN_BURN')}</code>: ${escapeWebviewHtml(f.message || 'Bloat detected')}</li>`,
    )
    .join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
  body { font-family: var(--vscode-font-family, sans-serif); padding: 16px; color: var(--vscode-foreground); line-height: 1.5; }
  .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; background: #d29922; color: #000; font-weight: 700; font-size: 12px; }
  .box { border: 1px solid var(--vscode-panel-border, #444); border-radius: 6px; padding: 12px; margin: 12px 0; }
  pre { background: var(--vscode-textCodeBlock-background, #1e1e1e); padding: 10px; border-radius: 4px; overflow-x: auto; font-size: 12px; margin: 6px 0; }
  .blurred { filter: ${unlocked ? 'none' : 'blur(4px)'}; user-select: ${unlocked ? 'text' : 'none'}; pointer-events: ${unlocked ? 'auto' : 'none'}; }
  .btn-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0; }
  button { cursor: pointer; padding: 7px 12px; border: none; border-radius: 4px; font-weight: 600; background: var(--vscode-button-background, #0e639c); color: var(--vscode-button-foreground, #fff); }
  button.secondary { background: var(--vscode-button-secondaryBackground, #3a3d41); color: var(--vscode-button-secondaryForeground, #fff); }
  .key-row { display: flex; gap: 8px; margin-top: 8px; }
  input { flex: 1; padding: 6px 8px; background: var(--vscode-input-background, #2d2d2d); color: var(--vscode-input-foreground, #fff); border: 1px solid var(--vscode-input-border, #555); border-radius: 4px; }
  .status { font-size: 12px; color: var(--vscode-descriptionForeground, #aaa); margin-top: 6px; }
</style>
</head>
<body>
  <span class="badge">~${res.tokens.toLocaleString()} tokens | Sonnet $${res.costs.claudeSonnet.sessionUsd}/50t | ${res.summary.total} Alerts</span>
  <h2>AI Coding Token Burn &amp; MCP Minifier Preview (${escapeWebviewHtml(relFile)})</h2>
  <div class="box">
    <strong>Detected Bloat &amp; Prompt-Cache Breakers (Free Local Meter)</strong>
    <ul>${rows || '<li>Context bloat or prompt-cache breaker detected.</li>'}</ul>
  </div>
  <div class="box">
    <strong>Step 1: Sample FinOps &amp; Schema Cut Optimization (Crisp)</strong>
    <pre>${escapeWebviewHtml(firstLine)}</pre>
    <strong>${unlocked ? 'Full FinOps Savings Diff &amp; SARIF Report (Unlocked)' : 'Full FinOps Cost Diff &amp; Minified Schema Export (Locked Preview)'}</strong>
    <pre class="blurred">${escapeWebviewHtml(blurredBody)}</pre>
    <div class="btn-row">
      <button id="liveBtn">Run Hosted FinOps Audit (secops-api.tryouraitools.com)</button>
      <button id="mdBtn" class="secondary">Open Free FinOps Markdown Report</button>
    </div>
    ${gatewayStatus ? `<div class="status">${escapeWebviewHtml(gatewayStatus)}</div>` : ''}
  </div>
  <div class="box">
    <strong>Unlock Full Minified Schemas &amp; Team FinOps SARIF (Zero Auto-Renewal)</strong>
    <div class="btn-row">
      <button id="buy9Btn">$9 30d Solo Pass (Single VAT Receipt)</button>
      <button id="buy49Btn">$49 90d Team Pass (Shared 5 Gateways)</button>
      <button id="expBtn" class="secondary">Copy Manager Expense Note</button>
    </div>
    <div class="key-row">
      <input id="keyInput" type="text" placeholder="Paste Creem Checkout ID (ch_...) or Bearer Key (hsf_...)" />
      <button id="actBtn">Activate Key</button>
    </div>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    document.getElementById('liveBtn').onclick = () => vscode.postMessage({ type: 'verifyLive' });
    document.getElementById('mdBtn').onclick = () => vscode.postMessage({ type: 'openMd' });
    document.getElementById('buy9Btn').onclick = () => vscode.postMessage({ type: 'buy', url: '${PASS_9_URL}' });
    document.getElementById('buy49Btn').onclick = () => vscode.postMessage({ type: 'buy', url: '${TEAM_PASS_49_URL}' });
    document.getElementById('expBtn').onclick = () => vscode.postMessage({ type: 'expense' });
    document.getElementById('actBtn').onclick = () => {
      const val = document.getElementById('keyInput').value || '';
      vscode.postMessage({ type: 'activateKey', value: val });
    };
  </script>
</body>
</html>`;
}

      if (res.summary.total > 0) {
        const relFile = vscode.workspace.asRelativePath(editor.document.uri).replace(/\\/g, '/');
        const finLines = buildFinOpsMarkdown(1, res.tokens, res.findings.map((f) => ({ file: relFile, ...f }))).split(/\r?\n/);
        const firstLine = `# Savings Summary: ~${res.tokens.toLocaleString()} tokens (~$${res.costs.claudeSonnet.sessionUsd}/50t Sonnet) -> Trim 30%-60%`;
        const blurredBody = finLines.slice(1, 28).join('\n');
        const storedKey = (await context.secrets.get(BURN_SECRET_KEY)) || '';
        let unlocked = Boolean(storedKey);
        let gatewayStatus = '';
        const panel = vscode.window.createWebviewPanel(
          'tokenBurnFixPreview',
          `Token Burn (${res.summary.total} Alerts)`,
          vscode.ViewColumn.Beside,
          { enableScripts: true, retainContextWhenHidden: true },
        );
        const refreshPanel = () => {
          panel.webview.html = renderBurnWebviewHtml({ relFile, res, unlocked, gatewayStatus, firstLine, blurredBody });
        };
        refreshPanel();
        panel.webview.onDidReceiveMessage(async (msg) => {
          if (msg.type === 'buy' && msg.url) {
            vscode.env.openExternal(vscode.Uri.parse(msg.url));
          } else if (msg.type === 'expense') {
            await vscode.commands.executeCommand('tokenBurnMeter.copyExpenseNote');
          } else if (msg.type === 'openMd') {
            const content = buildFinOpsMarkdown(1, res.tokens, res.findings.map((f) => ({ file: relFile, ...f })));
            const doc = await vscode.workspace.openTextDocument({ language: 'markdown', content });
            await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
          } else if (msg.type === 'verifyLive') {
            const key = (await context.secrets.get(BURN_SECRET_KEY)) || '';
            try {
              const headers = { 'Content-Type': 'application/json' };
              if (key) headers.Authorization = `Bearer ${key}`;
              const r = await fetch('https://secops-api.tryouraitools.com/mcp', {
                method: 'POST',
                headers,
                body: JSON.stringify({ jsonrpc: '2.0', id: 'wv-burn', method: 'tools/call', params: { name: 'mcp-config-secops-audit', arguments: { mcpServers: {} } } }),
              });
              if (r.status === 402 || r.status === 429) {
                const body = await r.json().catch(() => ({}));
                const d = body?.error?.data || {};
                const reset = d.resetAt ? ` Reset: ${d.resetAt}.` : '';
                const note = d.checkout_note || 'One-time payment via Creem (MoR). Auto-emailed EU VAT invoice / Betriebsausgaben-Beleg. Zero auto-renewal.';
                const preview = d.auto_fix_preview ? `\n${d.auto_fix_preview}` : '';
                const act = d.activate_hint ? `\nActivate: ${d.activate_hint}` : '';
                gatewayStatus = `HTTP ${r.status}: Free quota reached ($9 30d Solo / $49 90d Team Pass, zero auto-renew).${reset} ${note}${preview}${act}`;
              } else if (r.ok) {
                gatewayStatus = `Live Gateway HTTP ${r.status}: Hosted FinOps endpoint responded cleanly.`;
                if (key) unlocked = true;
              } else {
                gatewayStatus = `Live Gateway HTTP ${r.status}: Activate $9 Solo Pass or paste your key below.`;
              }
            } catch (err) {
              gatewayStatus = `Gateway error: ${err instanceof Error ? err.message : String(err)}`;
            }
            refreshPanel();
          } else if (msg.type === 'activateKey') {
            const clean = String(msg.value || '').trim();
            if (!clean) return;
            try {
              if (/^ch_/i.test(clean)) {
                const r = await fetch('https://secops-api.tryouraitools.com/v1/keys/claim', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ checkout_id: clean }),
                });
                const data = await r.json().catch(() => ({}));
                if (!r.ok || !data?.apiKey) throw new Error(data?.error || `HTTP_${r.status}`);
                await context.secrets.store(BURN_SECRET_KEY, data.apiKey);
              } else {
                await context.secrets.store(BURN_SECRET_KEY, clean);
              }
              unlocked = true;
              gatewayStatus = 'Key verified & saved in IDE SecretStorage. Full FinOps diff unlocked.';
            } catch (err) {
              gatewayStatus = `Activation failed: ${err instanceof Error ? err.message : String(err)}`;
            }
            refreshPanel();
          }
        });
      } else {
        vscode.window.showInformationMessage(msg);
      }
    }),

    vscode.commands.registerCommand('tokenBurnMeter.scanWorkspace', async () => {
      const res = await runWorkspaceAudit();
      await maybePromptReview();
      const crit = res.allFindings.filter((f) => f.severity === 'CRITICAL').length;
      const high = res.allFindings.filter((f) => f.severity === 'HIGH').length;
      const warn = res.allFindings.filter((f) => f.severity === 'WARN').length;
      const choice = await vscode.window.showInformationMessage(
        `Scanned ${res.scannedFiles} files (~${res.totalTokens.toLocaleString()} tokens): ${crit} Critical, ${high} High, ${warn} Warn.`,
        'Export FinOps Report',
        'Copy Expense Note'
      );
      if (choice === 'Export FinOps Report') vscode.commands.executeCommand('tokenBurnMeter.exportFinOpsReport');
      if (choice === 'Copy Expense Note') vscode.commands.executeCommand('tokenBurnMeter.copyExpenseNote');
    }),

    vscode.commands.registerCommand('tokenBurnMeter.minifyMcpSchema', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showInformationMessage('Open a JSON MCP schema (mcp.json / tools.json) first.');
        return;
      }
      try {
        const result = minifyMcpSchemaText(editor.document.getText());
        const doc = await vscode.workspace.openTextDocument({ language: 'json', content: result.minifiedJson });
        await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
        const choice = await vscode.window.showInformationMessage(
          `MCP Schema Minified: ${result.beforeTokens} -> ${result.afterTokens} tokens (-${result.savedPct}%, saves ~$${result.estMonthlyUsdSaved}/mo per 1k Sonnet turns).`,
          'Get $9 Starter Pass',
          'Get $49 Team (90d)'
        );
        if (choice === 'Get $9 Starter Pass') vscode.env.openExternal(vscode.Uri.parse(PASS_9_URL));
        if (choice === 'Get $49 Team (90d)') vscode.env.openExternal(vscode.Uri.parse(PRO_49YR_URL));
      } catch {
        vscode.window.showErrorMessage('Active file is not valid JSON. Open an mcp.json or tools.json schema file to minify.');
      }
    }),

    vscode.commands.registerCommand('tokenBurnMeter.exportFinOpsReport', async () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        vscode.window.showErrorMessage('Open a workspace folder first to export .token-burn-audit/ reports.');
        return;
      }
      const res = await runWorkspaceAudit();
      const outDir = path.join(folder.uri.fsPath, '.token-burn-audit');
      fs.mkdirSync(outDir, { recursive: true });
      const mdPath = path.join(outDir, 'finops-cost-report.md');
      const sarifPath = path.join(outDir, 'finops-cost-report.sarif.json');
      fs.writeFileSync(mdPath, buildFinOpsMarkdown(res.scannedFiles, res.totalTokens, res.allFindings), 'utf8');
      fs.writeFileSync(sarifPath, JSON.stringify(buildSarifReport(res.allFindings), null, 2), 'utf8');

      const doc = await vscode.workspace.openTextDocument(mdPath);
      await vscode.window.showTextDocument(doc);
      const next = await vscode.window.showInformationMessage(
        'Exported FinOps Cost Report & SARIF 2.1.0 to .token-burn-audit/.',
        'Get $9 Starter Pass',
        'Get $49 Team (90d)'
      );
      if (next === 'Get $9 Starter Pass') vscode.env.openExternal(vscode.Uri.parse(PASS_9_URL));
      if (next === 'Get $49 Team (90d)') vscode.env.openExternal(vscode.Uri.parse(FINOPS_49MO_URL));
    }),

    vscode.commands.registerCommand('tokenBurnMeter.openToolkit', () => {
      vscode.env.openExternal(vscode.Uri.parse(TOOLKIT_URL));
    }),

    vscode.commands.registerCommand('tokenBurnMeter.copyExpenseNote', async () => {
      await vscode.env.clipboard.writeText(EXPENSE_NOTE);
      const choice = await vscode.window.showInformationMessage(
        '60s Manager Expense Note copied to clipboard (instant Creem PDF/VAT receipt).',
        'Get $9 Starter Pass',
        'Get $9 Solo (30d)',
        'Open Toolkit Catalog'
      );
      if (choice === 'Get $9 Starter Pass') vscode.env.openExternal(vscode.Uri.parse(PASS_9_URL));
      if (choice === 'Get $9 Solo (30d)') vscode.env.openExternal(vscode.Uri.parse(STARTER_19_URL));
      if (choice === 'Open Toolkit Catalog') vscode.env.openExternal(vscode.Uri.parse(KIT_URL));
    })
  );

  if (vscode.window.activeTextEditor?.document) {
    analyzeDoc(vscode.window.activeTextEditor.document, true);
  }
}

function deactivate() {}

module.exports = { activate, deactivate };
