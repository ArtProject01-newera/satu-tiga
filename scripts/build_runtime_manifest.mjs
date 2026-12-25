#!/usr/bin/env node
/**
 * Builds a real, verifiable RuntimeManifest.json from genuinely built ARM64-v8a artifacts.
 * Never fabricates download URLs, file sizes, or SHA-256 digests.
 *
 * Usage:
 *   node scripts/build_runtime_manifest.mjs --dir ./artifacts --base-url https://github.com/<org>/<repo>/releases/download/<tag> --out ./artifacts/RuntimeManifest.json
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      args[argv[i].slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function validateHttpsBaseUrl(raw) {
  if (!raw) return null;
  const parsed = new URL(raw);
  if (parsed.protocol !== 'https:') {
    throw new Error(`--base-url wajib HTTPS: ${raw}`);
  }
  const blocked = new Set(['example.com', 'example.org', 'example.net', 'example.invalid', 'localhost', '127.0.0.1']);
  if (blocked.has(parsed.hostname.toLowerCase())) {
    throw new Error(`--base-url host placeholder/lokal ditolak: ${parsed.hostname}`);
  }
  return raw.replace(/\/+$/, '');
}

function isElf64Aarch64(buf) {
  if (buf.length < 20) return false;
  if (buf[0] !== 0x7f || buf[1] !== 0x45 || buf[2] !== 0x4c || buf[3] !== 0x46) return false;
  const elfClass = buf[4];
  const endian = buf[5];
  const machine = buf.readUInt16LE(18);
  return elfClass === 2 && endian === 1 && machine === 183;
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return { sha256: hash.digest('hex'), sizeBytes: data.length, buf: data };
}

const args = parseArgs(process.argv);
if (!args.dir || !args.out) {
  console.error('Usage: node scripts/build_runtime_manifest.mjs --dir <artifact-dir> --out <RuntimeManifest.json> [--base-url https://...]');
  process.exit(1);
}

const baseUrl = validateHttpsBaseUrl(args['base-url']);
const dir = path.resolve(args.dir);
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.zip') || f.endsWith('.so'));
const components = [];

for (const fileName of files) {
  const fullPath = path.join(dir, fileName);
  const { sha256, sizeBytes, buf } = sha256File(fullPath);
  if (sizeBytes <= 0) {
    throw new Error(`Artifact kosong ditolak: ${fileName}`);
  }
  if (fileName.endsWith('.so') && !isElf64Aarch64(buf)) {
    throw new Error(`Artifact .so bukan ELF64 EM_AARCH64: ${fileName}`);
  }
  const id = fileName.replace(/\.(zip|so)$/i, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  components.push({
    id,
    name: fileName,
    androidAbi: 'arm64-v8a',
    fileSizeBytes: sizeBytes,
    sha256,
    officialDownloadUrl: baseUrl ? `${baseUrl}/${encodeURIComponent(fileName)}` : null,
    minAndroidApi: 29,
  });
}

const manifest = {
  schemaVersion: 1,
  manifestId: `nexora-arm64-${new Date().toISOString().slice(0, 10)}`,
  publishedAt: new Date().toISOString(),
  targetAbi: 'arm64-v8a',
  components,
};

fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
fs.writeFileSync(path.resolve(args.out), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`Generated real manifest with ${components.length} verified artifact(s) -> ${args.out}`);
