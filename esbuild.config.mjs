import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const watch = process.argv.includes('--watch');
const webOnly = process.argv.includes('--web-only');
const outDir = path.resolve('dist');
const webOutDir = path.join(outDir, 'web');

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(webOutDir, { recursive: true });

const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));

function copyAssets() {
  const appCss = path.resolve('src/ui/styles/app.css');
  if (fs.existsSync(appCss)) {
    fs.copyFileSync(appCss, path.join(outDir, 'app.css'));
    fs.copyFileSync(appCss, path.join(webOutDir, 'app.css'));
  }

  const viewerCss = path.resolve('src/viewer/viewer.css');
  if (fs.existsSync(viewerCss)) {
    fs.copyFileSync(viewerCss, path.join(outDir, 'viewer.css'));
    fs.copyFileSync(viewerCss, path.join(webOutDir, 'viewer.css'));
  }

  const builtViewer = path.join(outDir, 'viewer.js');
  if (fs.existsSync(builtViewer)) {
    fs.copyFileSync(builtViewer, path.join(webOutDir, 'viewer.js'));
  }

  for (const webFile of ['index.html', 'manifest.webmanifest', 'sw.js']) {
    const srcWeb = path.resolve('src/web', webFile);
    if (fs.existsSync(srcWeb)) {
      let contents = fs.readFileSync(srcWeb, 'utf8');
      if (webFile === 'sw.js') {
        contents = contents.replace(/stepguide-pwa-v[^'"]+/g, `stepguide-pwa-v${pkg.version}`);
      } else if (webFile === 'index.html') {
        const v = encodeURIComponent(pkg.version);
        contents = contents
          .replace(/href="\.\/viewer\.css(?:\?v=[^"]*)?"/, `href="./viewer.css?v=${v}"`)
          .replace(/href="\.\/app\.css(?:\?v=[^"]*)?"/, `href="./app.css?v=${v}"`)
          .replace(/src="\.\/web\.js(?:\?v=[^"]*)?"/, `src="./web.js?v=${v}"`)
          .replace(
            /href="\.\/manifest\.webmanifest(?:\?v=[^"]*)?"/,
            `href="./manifest.webmanifest?v=${v}"`
          );
      }
      fs.writeFileSync(path.join(webOutDir, webFile), contents, 'utf8');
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
};

const webAppConfig = {
  entryPoints: ['src/web/webMain.tsx'],
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  outfile: 'dist/web/web.js',
  sourcemap: true,
  jsx: 'automatic',
  jsxImportSource: 'preact',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [assetsPlugin],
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
    const watchConfigs = existing([viewerConfig, webAppConfig, cliConfig]);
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

  const allConfigs = existing([cliConfig, viewerConfig, webAppConfig, ...testConfigs]);
  await Promise.all(allConfigs.map(c => esbuild.build(c)));
  copyAssets();
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
