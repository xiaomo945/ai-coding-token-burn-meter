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
const STARTER_19_URL = 'https://www.creem.io/product/prod_6NCTbAQpNbz0gJk1asA9P1';
const PRO_49YR_URL = 'https://www.creem.io/product/prod_4jslo9QjLAJehF1jED0zLv';
const FINOPS_49MO_URL = 'https://www.creem.io/product/prod_3jJIDneSqoc7ERfdSgDAFw';
const SCAN_COUNT_KEY = 'tokenBurnMeter.successfulScans';
const REVIEW_SHOWN_KEY = 'tokenBurnMeter.reviewPromptShown';

const EXPENSE_NOTE = [
  'Subject: Expense Reimbursement - AI Coding Token Burn Meter & MCP FinOps Pack ($9-$49)',
  '',
  'Hi Manager,',
  'To curb runaway Cursor / Windsurf / Claude Code API token spend ($100-$400/mo per seat) from bloated MCP schemas, oversized .cursorrules/CLAUDE.md files, and prompt-cache breakers, I am requesting company-card reimbursement for:',
  '- 30-Day MCP & FinOps Starter Pass ($9 one-time, no auto-renew): https://www.creem.io/product/prod_34dKCEf27Tx4xWTisGufUx',
  '- MCP Security & FinOps Starter ($19/mo): https://www.creem.io/product/prod_6NCTbAQpNbz0gJk1asA9P1',
  '- MCP Pro Annual ($49/yr, 10,000 live checks/mo): https://www.creem.io/product/prod_4jslo9QjLAJehF1jED0zLv',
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
      if (res.summary.total > 0) {
        const hasMcp = res.findings.some((f) => f.code === 'BURN_BLOATED_MCP_SCHEMA');
        const pick = await vscode.window.showQuickPick(
          [
            {
              label: '$(eye) Preview Token Burn & Bloat Remediation (.md)',
              description: `~${res.tokens.toLocaleString()} tok | Sonnet $${res.costs.claudeSonnet.sessionUsd}/50t (${res.summary.total} alert(s))`,
              action: 'preview',
            },
            ...(hasMcp
              ? [{
                  label: '$(zap) Minify MCP JSON Schema Preview (Cut 30%-60% Tokens)',
                  description: 'Side-by-side minified mcp.json diff',
                  action: 'minify',
                }]
              : []),
            {
              label: '$(file-code) Export Workspace FinOps Cost Report & SARIF',
              description: 'Writes .token-burn-audit/ Markdown + SARIF 2.1.0',
              action: 'export',
            },
            {
              label: '$(pass) 30-Day MCP & FinOps Starter Pass - $9 (Creem PDF/VAT Receipt)',
              description: 'One-time pass, no auto-renew',
              url: PASS_9_URL,
            },
            {
              label: '$(note) Copy 60s Manager Expense Note (PDF/VAT Receipt)',
              description: 'Company card reimbursement wording',
              action: 'expense',
            },
          ],
          { placeHolder: msg },
        );
        if (pick?.action === 'preview') {
          const rel = vscode.workspace.asRelativePath(editor.document.uri).replace(/\\/g, '/');
          const content = buildFinOpsMarkdown(1, res.tokens, res.findings.map((f) => ({ file: rel, ...f })));
          const doc = await vscode.workspace.openTextDocument({ language: 'markdown', content });
          await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
        } else if (pick?.action === 'minify') {
          await vscode.commands.executeCommand('tokenBurnMeter.minifyMcpSchema');
        } else if (pick?.action === 'export') {
          await vscode.commands.executeCommand('tokenBurnMeter.exportFinOpsReport');
        } else if (pick?.action === 'expense') {
          await vscode.commands.executeCommand('tokenBurnMeter.copyExpenseNote');
        } else if (pick?.url) {
          vscode.env.openExternal(vscode.Uri.parse(pick.url));
        }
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
          'Get $49/yr Pro'
        );
        if (choice === 'Get $9 Starter Pass') vscode.env.openExternal(vscode.Uri.parse(PASS_9_URL));
        if (choice === 'Get $49/yr Pro') vscode.env.openExternal(vscode.Uri.parse(PRO_49YR_URL));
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
        'Get $49/mo Hosted FinOps'
      );
      if (next === 'Get $9 Starter Pass') vscode.env.openExternal(vscode.Uri.parse(PASS_9_URL));
      if (next === 'Get $49/mo Hosted FinOps') vscode.env.openExternal(vscode.Uri.parse(FINOPS_49MO_URL));
    }),

    vscode.commands.registerCommand('tokenBurnMeter.openToolkit', () => {
      vscode.env.openExternal(vscode.Uri.parse(TOOLKIT_URL));
    }),

    vscode.commands.registerCommand('tokenBurnMeter.copyExpenseNote', async () => {
      await vscode.env.clipboard.writeText(EXPENSE_NOTE);
      const choice = await vscode.window.showInformationMessage(
        '60s Manager Expense Note copied to clipboard (instant Creem PDF/VAT receipt).',
        'Get $9 Starter Pass',
        'Get $19/mo Starter',
        'Open Toolkit Catalog'
      );
      if (choice === 'Get $9 Starter Pass') vscode.env.openExternal(vscode.Uri.parse(PASS_9_URL));
      if (choice === 'Get $19/mo Starter') vscode.env.openExternal(vscode.Uri.parse(STARTER_19_URL));
      if (choice === 'Open Toolkit Catalog') vscode.env.openExternal(vscode.Uri.parse(KIT_URL));
    })
  );

  if (vscode.window.activeTextEditor?.document) {
    analyzeDoc(vscode.window.activeTextEditor.document, true);
  }
}

function deactivate() {}

module.exports = { activate, deactivate };
