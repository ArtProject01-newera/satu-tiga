import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const electronDir = path.join(rootDir, 'electron');
const electronAppDir = path.join(electronDir, 'app');
const outputDir = path.join(rootDir, 'release-windows');

function run(command, cwd = rootDir) {
  console.log(`==> ${command} (cwd: ${cwd})`);
  execSync(command, { cwd, stdio: 'inherit' });
}

function verifyPeExecutable(filePath) {
  const stat = fs.statSync(filePath);
  if (stat.size < 1024) {
    throw new Error(`Invalid EXE (too small: ${stat.size} bytes): ${filePath}`);
  }
  const fd = fs.openSync(filePath, 'r');
  const header = Buffer.alloc(2);
  try {
    fs.readSync(fd, header, 0, 2, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (header[0] !== 0x4d || header[1] !== 0x5a) {
    throw new Error(`Invalid PE EXE signature (expected MZ): ${filePath}`);
  }
  const hash = crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
  return { fileName: path.basename(filePath), sizeBytes: stat.size, sha256: hash };
}

run('npm run build', rootDir);

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error('Missing dist/index.html after Vite build.');
}

fs.rmSync(electronAppDir, { recursive: true, force: true });
fs.mkdirSync(electronAppDir, { recursive: true });
fs.cpSync(distDir, electronAppDir, { recursive: true });

if (!fs.existsSync(path.join(electronDir, 'node_modules'))) {
  run('npm install --no-audit --no-fund', electronDir);
}

fs.rmSync(outputDir, { recursive: true, force: true });
fs.mkdirSync(outputDir, { recursive: true });

run('npm run build:win', electronDir);

const exeFiles = fs
  .readdirSync(outputDir)
  .filter((name) => name.toLowerCase().endsWith('.exe'))
  .map((name) => verifyPeExecutable(path.join(outputDir, name)));

if (exeFiles.length === 0) {
  throw new Error('Electron Builder finished without producing any .exe files in release-windows/.');
}

const sums = exeFiles.map((f) => `${f.sha256}  ${f.fileName}`).join('\n') + '\n';
fs.writeFileSync(path.join(outputDir, 'SHA256SUMS-windows.txt'), sums, 'utf8');

console.log('\nVerified Windows EXE outputs:');
for (const f of exeFiles) {
  console.log(`- ${f.fileName} (${f.sizeBytes} bytes) sha256=${f.sha256}`);
}
