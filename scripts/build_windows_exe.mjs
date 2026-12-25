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

function verifyPeExecutable(filePath, { requireX64 = false, minBytes = 1024 * 1024 } = {}) {
  const stat = fs.statSync(filePath);
  if (stat.size < minBytes) {
    throw new Error(`Invalid EXE (too small: ${stat.size} bytes, minimum ${minBytes}): ${filePath}`);
  }
  const fd = fs.openSync(filePath, 'r');
  try {
    const dos = Buffer.alloc(64);
    if (fs.readSync(fd, dos, 0, 64, 0) < 64) {
      throw new Error(`Unable to read DOS header: ${filePath}`);
    }
    if (dos[0] !== 0x4d || dos[1] !== 0x5a) {
      throw new Error(`Invalid PE EXE signature (expected MZ): ${filePath}`);
    }
    const peOffset = dos.readUInt32LE(60);
    if (peOffset < 64 || peOffset + 6 > stat.size) {
      throw new Error(`Invalid PE e_lfanew offset (${peOffset}): ${filePath}`);
    }
    const pe = Buffer.alloc(6);
    if (fs.readSync(fd, pe, 0, 6, peOffset) < 6) {
      throw new Error(`Unable to read PE header: ${filePath}`);
    }
    if (pe[0] !== 0x50 || pe[1] !== 0x45 || pe[2] !== 0x00 || pe[3] !== 0x00) {
      throw new Error(`Invalid PE\\0\\0 signature: ${filePath}`);
    }
    const machine = pe.readUInt16LE(4);
    if (requireX64 && machine !== 0x8664) {
      throw new Error(`Expected x64 (0x8664) PE binary, got 0x${machine.toString(16)}: ${filePath}`);
    }
    const archLabel =
      machine === 0x8664
        ? 'x64 (AMD64)'
        : machine === 0x014c
          ? 'x86 stub (NSIS/SFX packaging x64 payload)'
          : `0x${machine.toString(16)}`;
    if (machine !== 0x8664 && machine !== 0x014c) {
      throw new Error(`Unexpected PE machine type (${archLabel}): ${filePath}`);
    }
    const hash = crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
    return { fileName: path.basename(filePath), sizeBytes: stat.size, archLabel, sha256: hash };
  } finally {
    fs.closeSync(fd);
  }
}

run('npm run build', rootDir);

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error('Missing dist/index.html after Vite build.');
}

fs.rmSync(electronAppDir, { recursive: true, force: true });
fs.mkdirSync(electronAppDir, { recursive: true });
fs.cpSync(distDir, electronAppDir, { recursive: true });

if (!fs.existsSync(path.join(electronAppDir, 'index.html'))) {
  throw new Error('Missing electron/app/index.html after copying Vite dist bundle.');
}

const hasElectronLock = fs.existsSync(path.join(electronDir, 'package-lock.json'));
if (!fs.existsSync(path.join(electronDir, 'node_modules'))) {
  run(
    hasElectronLock
      ? 'npm ci --include=optional --no-audit --no-fund'
      : 'npm install --include=optional --no-audit --no-fund',
    electronDir
  );
}

fs.rmSync(outputDir, { recursive: true, force: true });
fs.mkdirSync(outputDir, { recursive: true });

run('npm run build:win', electronDir);

const unpackedExe = path.join(outputDir, 'win-unpacked', 'NEXORA.exe');
if (fs.existsSync(unpackedExe)) {
  const unpacked = verifyPeExecutable(unpackedExe, { requireX64: true });
  console.log(`Verified unpacked binary: win-unpacked/NEXORA.exe (${unpacked.archLabel}, ${unpacked.sizeBytes} bytes)`);
}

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
  console.log(`- ${f.fileName} (${f.sizeBytes} bytes, ${f.archLabel}) sha256=${f.sha256}`);
}
