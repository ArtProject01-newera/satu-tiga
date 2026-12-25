import type { SourceFileEntry } from '../data/types';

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

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'NEXORA-Android-ARM64.zip';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { fileCount: sourceFiles.length, sizeBytes: blob.size };
}

export function downloadSingleSourceFile(file: SourceFileEntry): void {
  const fileName = file.path.split('/').pop() ?? 'source.txt';
  const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
