#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
const outDir = path.resolve('dist', 'vsix');
fs.mkdirSync(outDir, { recursive: true });

const outFile = path.join(outDir, `${pkg.name}-${pkg.version}.vsix`);
const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';

execFileSync(
  npxCmd,
  [
    '-y',
    '@vscode/vsce',
    'package',
    '--no-dependencies',
    '--baseImagesUrl',
    'https://raw.githubusercontent.com/Slate-and-Pulse/step-guide-studio/main',
    '--out',
    outFile,
  ],
  { stdio: 'inherit' }
);
