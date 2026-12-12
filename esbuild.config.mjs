import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const watch = process.argv.includes('--watch');
const webOnly = process.argv.includes('--web-only');
const vscodeOnly = process.argv.includes('--vscode-only');
const outDir = path.resolve('dist');
const webOutDir = path.join(outDir, 'web');
const vscodeOutDir = path.join(outDir, 'vscode');

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(webOutDir, { recursive: true });

const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));

function copyAssets() {
  fs.mkdirSync(vscodeOutDir, { recursive: true });

  const appCss = path.resolve('src/ui/styles/app.css');
  if (fs.existsSync(appCss)) {
    fs.copyFileSync(appCss, path.join(outDir, 'app.css'));
    fs.copyFileSync(appCss, path.join(webOutDir, 'app.css'));
    fs.copyFileSync(appCss, path.join(vscodeOutDir, 'app.css'));
  }

  const viewerCss = path.resolve('src/viewer/viewer.css');
  if (fs.existsSync(viewerCss)) {
    fs.copyFileSync(viewerCss, path.join(outDir, 'viewer.css'));
    fs.copyFileSync(viewerCss, path.join(webOutDir, 'viewer.css'));
    fs.copyFileSync(viewerCss, path.join(vscodeOutDir, 'viewer.css'));
  }

  const builtViewer = path.join(outDir, 'viewer.js');
  if (fs.existsSync(builtViewer)) {
    fs.copyFileSync(builtViewer, path.join(webOutDir, 'viewer.js'));
  }

  for (const webFile of [
    'index.html',
    'landing.css',
    'landing.js',
    'app/index.html',
    'privacy.html',
    'robots.txt',
    'sitemap.xml',
    'manifest.webmanifest',
    'sw.js',
    'CNAME',
    'llms.txt',
    'schema-v1.json',
    '.well-known/security.txt',
  ]) {
    const srcWeb = path.resolve('src/web', webFile);
    if (fs.existsSync(srcWeb)) {
      let contents = fs.readFileSync(srcWeb, 'utf8');
      if (webFile === 'sw.js') {
        contents = contents.replace(/stepguide-pwa-v[^'"]+/g, `stepguide-pwa-v${pkg.version}`);
      } else if (webFile === 'index.html') {
        const v = encodeURIComponent(pkg.version);
        contents = contents
          .replace(/href="\.\/landing\.css(?:\?v=[^"]*)?"/, `href="./landing.css?v=${v}"`)
          .replace(/src="\.\/landing\.js(?:\?v=[^"]*)?"/, `src="./landing.js?v=${v}"`)
          .replace(
            /href="\.\/manifest\.webmanifest(?:\?v=[^"]*)?"/,
            `href="./manifest.webmanifest?v=${v}"`
          )
          .replace(
            /"softwareVersion":\s*"[^"]*"/,
            `"softwareVersion": ${JSON.stringify(pkg.version)}`
          );
      } else if (webFile === 'app/index.html') {
        const v = encodeURIComponent(pkg.version);
        contents = contents
          .replace(/href="\.\.\/viewer\.css(?:\?v=[^"]*)?"/, `href="../viewer.css?v=${v}"`)
          .replace(/href="\.\.\/app\.css(?:\?v=[^"]*)?"/, `href="../app.css?v=${v}"`)
          .replace(/src="\.\.\/web\.js(?:\?v=[^"]*)?"/, `src="../web.js?v=${v}"`)
          .replace(
            /href="\.\.\/manifest\.webmanifest(?:\?v=[^"]*)?"/,
            `href="../manifest.webmanifest?v=${v}"`
          );
      }
      const destWeb = path.join(webOutDir, webFile);
      fs.mkdirSync(path.dirname(destWeb), { recursive: true });
      fs.writeFileSync(destWeb, contents, 'utf8');
    }
  }

  if (webOnly) {
    const webMapPath = path.join(webOutDir, 'web.js.map');
    if (fs.existsSync(webMapPath)) {
      fs.rmSync(webMapPath, { force: true });
    }
  }

  const srcIconsDir = path.resolve('src/web/icons');
  if (fs.existsSync(srcIconsDir)) {
    const outIconsDir = path.join(webOutDir, 'icons');
    fs.mkdirSync(outIconsDir, { recursive: true });
    for (const entry of fs.readdirSync(srcIconsDir)) {
      const srcFile = path.join(srcIconsDir, entry);
      if (fs.statSync(srcFile).isFile()) {
        fs.copyFileSync(srcFile, path.join(outIconsDir, entry));
      }
    }
  }

  fs.writeFileSync(path.join(webOutDir, '.nojekyll'), '', 'utf8');
}

const assetsPlugin = {
  name: 'copy-assets',
  setup(build) {
    build.onEnd(() => copyAssets());
  },
};

const cliConfig = {
  entryPoints: ['src/cli/stepguide.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: 'dist/cli.js',
  banner: { js: '#!/usr/bin/env node' },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  sourcemap: true,
};

const viewerConfig = {
  entryPoints: ['src/viewer/viewerMain.tsx'],
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  outfile: 'dist/viewer.js',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [assetsPlugin],
};

const webAppConfig = {
  entryPoints: ['src/web/webMain.tsx'],
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  outfile: 'dist/web/web.js',
  sourcemap: !webOnly,
  jsx: 'automatic',
  jsxImportSource: 'preact',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [assetsPlugin],
};

const extensionConfig = {
  entryPoints: ['src/vscode/extension.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: 'dist/extension.cjs',
  external: ['vscode'],
  sourcemap: true,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
};

const webviewConfig = {
  entryPoints: ['src/vscode/webviewMain.tsx'],
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  outfile: 'dist/vscode/webview.js',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  sourcemap: true,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
};

const testConfigs = [
  {
    entryPoints: ['test/unit.test.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outfile: 'dist/test/unit.test.js',
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    sourcemap: true,
  },
];

function existing(configs) {
  return configs.filter(c => fs.existsSync(c.entryPoints[0]));
}

async function run() {
  if (watch) {
    const watchConfigs = existing([
      viewerConfig,
      webAppConfig,
      cliConfig,
      extensionConfig,
      webviewConfig,
    ]);
    const ctxs = await Promise.all(watchConfigs.map(c => esbuild.context(c)));
    await Promise.all(ctxs.map(c => c.watch()));
    console.log('Watching Step Guide Studio bundles...');
    return;
  }

  if (webOnly) {
    const webConfigs = existing([viewerConfig, webAppConfig]);
    await Promise.all(webConfigs.map(c => esbuild.build(c)));
    copyAssets();
    return;
  }

  if (vscodeOnly) {
    const vscodeConfigs = existing([viewerConfig, extensionConfig, webviewConfig]);
    await Promise.all(vscodeConfigs.map(c => esbuild.build(c)));
    copyAssets();
    return;
  }

  const allConfigs = existing([
    cliConfig,
    viewerConfig,
    webAppConfig,
    extensionConfig,
    webviewConfig,
    ...testConfigs,
  ]);
  await Promise.all(allConfigs.map(c => esbuild.build(c)));
  copyAssets();
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
