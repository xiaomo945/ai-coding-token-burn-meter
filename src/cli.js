#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { auditFile, buildFinOpsMarkdown, buildSarifReport } = require('./meter');

const ALLOWED_EXTS = new Set(['.js', '.mjs', '.cjs', '.ts', '.jsx', '.tsx', '.py', '.json', '.jsonc', '.md', '.yml', '.yaml', '.txt']);
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.nuxt', '.venv', 'venv', 'coverage', '.token-burn-audit']);

function walk(target, out = []) {
  const st = fs.statSync(target);
  if (st.isFile()) {
    out.push(target);
    return out;
  }
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) walk(path.join(target, entry.name), out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ALLOWED_EXTS.has(ext) || /^\.(?:cursorrules|windsurfrules|clinerules)$/i.test(entry.name)) {
        out.push(path.join(target, entry.name));
      }
    }
  }
  return out;
}

function parseArgs(argv) {
  const opts = { path: '.', maxRulesTokens: 2500, maxFileTokens: 8000, failOn: 'critical', sarif: '', json: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--path' && argv[i + 1]) opts.path = argv[++i];
    else if (a === '--max-rules-tokens' && argv[i + 1]) opts.maxRulesTokens = Number(argv[++i]) || 2500;
    else if (a === '--max-file-tokens' && argv[i + 1]) opts.maxFileTokens = Number(argv[++i]) || 8000;
    else if (a === '--fail-on' && argv[i + 1]) opts.failOn = String(argv[++i]).toLowerCase();
    else if (a === '--sarif' && argv[i + 1]) opts.sarif = argv[++i];
    else if (a === '--json') opts.json = true;
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv);
  const absRoot = path.resolve(process.cwd(), opts.path);
  if (!fs.existsSync(absRoot)) {
    console.error(`[ai-coding-token-burn-meter] Path not found: ${absRoot}`);
    process.exit(2);
  }

  const files = walk(absRoot);
  const allFindings = [];
  let totalTokens = 0;

  // Root missing .cursorignore / .claudeignore check when lockfiles exist
  if (fs.statSync(absRoot).isDirectory()) {
    const hasLockfile = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'].some((f) => fs.existsSync(path.join(absRoot, f)));
    const hasAiIgnore = ['.cursorignore', '.claudeignore'].some((f) => fs.existsSync(path.join(absRoot, f)));
    if (hasLockfile && !hasAiIgnore) {
      allFindings.push({
        file: '.cursorignore',
        line: 0,
        col: 0,
        code: 'BURN_MISSING_IGNORE_FILE',
        severity: 'WARN',
        message: 'Project contains large lockfiles without .cursorignore or .claudeignore. Add lockfiles and dist/ to prevent accidental AI context token burn.'
      });
    }
  }

  for (const file of files) {
    if (/(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/i.test(file)) continue;
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
    const res = auditFile(text, {
      fileName: rel,
      maxRulesTokens: opts.maxRulesTokens,
      maxFileTokens: opts.maxFileTokens
    });
    totalTokens += res.tokens;
    for (const f of res.findings) allFindings.push({ file: rel, ...f });
  }

  if (opts.sarif) {
    const outPath = path.resolve(process.cwd(), opts.sarif);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(buildSarifReport(allFindings), null, 2), 'utf8');
  }

  const critical = allFindings.filter((f) => f.severity === 'CRITICAL').length;
  const high = allFindings.filter((f) => f.severity === 'HIGH').length;
  const warn = allFindings.filter((f) => f.severity === 'WARN').length;

  if (opts.json) {
    console.log(JSON.stringify({
      tool: 'flyinghippo.ai-coding-token-burn-meter',
      scannedFiles: files.length,
      totalTokens,
      totals: { total: allFindings.length, critical, high, warn },
      findings: allFindings
    }, null, 2));
  } else {
    console.log(buildFinOpsMarkdown(files.length, totalTokens, allFindings));
  }

  const shouldFail =
    (opts.failOn === 'critical' && critical > 0) ||
    (opts.failOn === 'high' && (critical > 0 || high > 0)) ||
    (opts.failOn === 'warn' && allFindings.length > 0);
  process.exit(shouldFail ? 1 : 0);
}

main();
