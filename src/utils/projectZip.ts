import type { SourceFileEntry } from '../data/types';
import { triggerSafeBlobDownload } from './launcherExport';

export async function downloadAndroidProjectZip(
  files?: SourceFileEntry[]
): Promise<{ fileCount: number; sizeBytes: number }> {
  const [{ default: JSZip }, sourceFiles] = await Promise.all([
    import('jszip'),
    files ? Promise.resolve(files) : import('../data/androidProject').then((m) => m.ALL_ANDROID_SOURCE_FILES),
  ]);
  const zip = new JSZip();
  const root = zip.folder('NEXORA-Android-ARM64');
  if (!root) {
    throw new Error('Gagal membuat folder arsip ZIP.');
  }

  for (const file of sourceFiles) {
    root.file(file.path, file.content);
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const download = triggerSafeBlobDownload(blob, 'NEXORA-Android-ARM64.zip');
  if (!download.ok) {
    throw new Error(download.error ?? 'Gagal mengunduh arsip ZIP.');
  }

  return { fileCount: sourceFiles.length, sizeBytes: download.sizeBytes };
}

export function downloadSingleSourceFile(file: SourceFileEntry): void {
  const fileName = file.path.split('/').pop() ?? 'source.txt';
  const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
  triggerSafeBlobDownload(blob, fileName);
}
