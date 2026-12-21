import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDirectory = path.join(projectRoot, 'dist');
const serverOutDirectory = path.join(outputDirectory, 'server-dist');
const tsc = path.join(projectRoot, 'node_modules', 'typescript', 'bin', 'tsc');

await rm(serverOutDirectory, { recursive: true, force: true });
await mkdir(serverOutDirectory, { recursive: true });

execFileSync(
  process.execPath,
  [
    tsc,
    path.join(projectRoot, 'server.ts'),
    '--target', 'ES2022',
    '--module', 'commonjs',
    '--moduleResolution', 'node',
    '--esModuleInterop',
    '--resolveJsonModule',
    '--skipLibCheck',
    '--types', 'node',
    '--rootDir', projectRoot,
    '--outDir', serverOutDirectory,
  ],
  { cwd: projectRoot, stdio: 'inherit' }
);

await copyFile(
  path.join(projectRoot, 'firebase-applet-config.json'),
  path.join(serverOutDirectory, 'firebase-applet-config.json')
);
console.info('Server compiled cleanly to dist/server-dist/server.js');
