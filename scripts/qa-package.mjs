#!/usr/bin/env node
/**
 * Layer 4 Package Artifact Validator (`npm run qa:package`)
 *
 * Verifies:
 * 1. VSIX archive contents (required bundles present, no test/audit/source-map leaks)
 * 2. npm pack --dry-run tarball contents (CLI + viewer present, no src/test/docs leaks)
 * 3. dist/cli.js --help and stdio MCP smoke execution from a clean temp directory
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const requireVsix = process.argv.includes('--require-vsix');

const errors = [];
const passes = [];

function pass(msg) {
  passes.push(msg);
}

function fail(msg) {
  errors.push(msg);
}

/**
 * Pure-Node ZIP central directory parser (reads entry names without unzip binary).
 */
function listZipEntries(zipPath) {
  const buf = fs.readFileSync(zipPath);
  const EOCD_SIG = 0x06054b50;
  const CD_SIG = 0x02014b50;

  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error(`Invalid ZIP archive (missing EOCD): ${zipPath}`);
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const entries = [];
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== CD_SIG) {
      throw new Error(`Corrupt ZIP central directory at entry ${i} in ${zipPath}`);
    }
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const name = buf.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    entries.push(name);
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

// ---------------------------------------------------------------------------
// 1. VSIX Archive Validation
// ---------------------------------------------------------------------------
function checkVsix() {
  const vsixPath = path.join(ROOT, 'dist', 'vsix', `${pkg.name}-${pkg.version}.vsix`);
  if (!fs.existsSync(vsixPath)) {
    const msg = `VSIX artifact not found at ${path.relative(ROOT, vsixPath)} (run "npm run package" first)`;
    if (requireVsix) {
      fail(msg);
    } else {
      console.warn(`  WARN  ${msg} - skipping VSIX inspection (pass --require-vsix to enforce)`);
    }
    return;
  }

  const entries = listZipEntries(vsixPath);
  const entrySet = new Set(entries);

  const required = [
    'extension/package.json',
    'extension/dist/extension.cjs',
    'extension/dist/vscode/webview.js',
    'extension/dist/vscode/app.css',
    'extension/dist/vscode/viewer.css',
    'extension/dist/viewer.js',
    'extension/dist/viewer.css',
    'extension/assets/icon.png',
  ];

  let missing = 0;
  for (const req of required) {
    if (!entrySet.has(req)) {
      missing += 1;
      fail(`VSIX missing required file: ${req}`);
    }
  }

  const forbidden = entries.filter(
    name =>
      name.startsWith('extension/src/') ||
      name.startsWith('extension/test/') ||
      name.startsWith('extension/docs/audits/') ||
      name.startsWith('extension/scripts/') ||
      name.startsWith('extension/dist/web/') ||
      name.endsWith('.map') ||
      name.endsWith('.vsix')
  );
  if (forbidden.length > 0) {
    fail(`VSIX contains forbidden stray files: ${forbidden.slice(0, 10).join(', ')}`);
  }

  if (missing === 0 && forbidden.length === 0) {
    const sizeKb = Math.round(fs.statSync(vsixPath).size / 1024);
    pass(`VSIX validated (${path.basename(vsixPath)}, ${entries.length} entries, ${sizeKb} KB)`);
  }
}

// ---------------------------------------------------------------------------
// 2. npm pack --dry-run Validation
// ---------------------------------------------------------------------------
function checkNpmPack() {
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  let stdout = '';
  try {
    stdout = execFileSync(npmCmd, ['pack', '--dry-run', '--json'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    fail(`npm pack --dry-run failed: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }

  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch (err) {
    fail(`Could not parse npm pack --dry-run --json output: ${err.message}`);
    return;
  }

  const files = Array.isArray(parsed) && parsed[0] && Array.isArray(parsed[0].files)
    ? parsed[0].files.map(f => f.path)
    : [];
  const fileSet = new Set(files);

  const required = ['package.json', 'dist/cli.js', 'dist/viewer.js', 'dist/viewer.css', 'README.md'];
  let missing = 0;
  for (const req of required) {
    if (!fileSet.has(req)) {
      missing += 1;
      fail(`npm tarball missing required file: ${req}`);
    }
  }

  const forbidden = files.filter(
    f =>
      f.startsWith('src/') ||
      f.startsWith('test/') ||
      f.startsWith('docs/') ||
      f.startsWith('scripts/') ||
      f.startsWith('dist/web/') ||
      f.startsWith('dist/vscode/') ||
      f.endsWith('.map') ||
      f.endsWith('.vsix')
  );
  if (forbidden.length > 0) {
    fail(`npm tarball contains forbidden stray files: ${forbidden.slice(0, 10).join(', ')}`);
  }

  if (missing === 0 && forbidden.length === 0) {
    const sizeKb = Math.round((parsed[0].size || 0) / 1024);
    pass(`npm pack --dry-run validated (${files.length} files, ${sizeKb} KB packed)`);
  }
}

// ---------------------------------------------------------------------------
// 3. dist/cli.js Smoke Execution from Clean Temp Directory
// ---------------------------------------------------------------------------
function checkCliSmoke() {
  const cliPath = path.join(ROOT, 'dist', 'cli.js');
  if (!fs.existsSync(cliPath)) {
    fail('dist/cli.js not found. Run "npm run build" first.');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepguide-qa-pkg-'));
  try {
    const helpOut = execFileSync(process.execPath, [cliPath, '--help'], {
      cwd: tmpDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (!/stepguide/i.test(helpOut)) {
      fail('dist/cli.js --help output did not include expected usage text');
      return;
    }

    // Smoke-test stdio MCP initialize + tools/list
    const mcpReq = [
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    ].join('\n') + '\n';
    const mcpOut = execFileSync(process.execPath, [cliPath, 'mcp', '--root', tmpDir], {
      cwd: tmpDir,
      input: mcpReq,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const lines = mcpOut.trim().split('\n').map(l => JSON.parse(l));
    const initResp = lines.find(r => r.id === 1);
    const toolsResp = lines.find(r => r.id === 2);
    if (!initResp?.result?.serverInfo?.version) {
      fail('MCP smoke check failed: initialize did not return serverInfo.version');
      return;
    }
    const toolNames = (toolsResp?.result?.tools || []).map(t => t.name);
    if (!toolNames.includes('stepguide_create') || !toolNames.includes('stepguide_edit')) {
      fail(`MCP smoke check failed: unexpected tools list (${toolNames.join(', ')})`);
      return;
    }

    pass(`CLI & MCP smoke test passed from clean temp dir (v${initResp.result.serverInfo.version}, ${toolNames.length} MCP tools)`);
  } catch (err) {
    fail(`CLI smoke test failed: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

checkVsix();
checkNpmPack();
checkCliSmoke();

console.log('\n=== Step Guide Studio: QA Package Gate ===');
for (const p of passes) console.log(`  PASS  ${p}`);
for (const e of errors) console.error(`  FAIL  ${e}`);

if (errors.length > 0) {
  console.error(`\nQA Package Gate failed with ${errors.length} error(s).`);
  process.exit(1);
}
console.log(`\nQA Package Gate passed (${passes.length} checks).\n`);
