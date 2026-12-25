import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  FileCode2,
  Globe,
  RotateCw,
  ShieldCheck,
} from 'lucide-react';

interface BrowserAppProps {
  onOpenSourceFile: (path: string) => void;
}

const BOOKMARKS = [
  {
    title: 'README Arsitektur NEXORA',
    url: 'nexora://docs/README.md',
    path: 'README.md',
    desc: 'Panduan lengkap arsitektur multi-modul Kotlin, Compose, C++20 NDK, dan ABI arm64-v8a.',
  },
  {
    title: 'Audit & Signed Release (Stage 7)',
    url: 'nexora://docs/STAGE7_AUDIT_AND_RELEASE.md',
    path: 'docs/STAGE7_AUDIT_AND_RELEASE.md',
    desc: 'Daftar perbaikan bug JNI/Gradle, performa startup, guard memori, dan GitHub Secrets.',
  },
  {
    title: 'Kebijakan Runtime Windows',
    url: 'nexora://docs/RUNTIME_POLICY.md',
    path: 'docs/RUNTIME_POLICY.md',
    desc: 'Prinsip kejujuran Wine Android & gerbang validasi Box64 tanpa binary palsu.',
  },
  {
    title: 'GitHub Actions ARM64 Workflow',
    url: 'nexora://ci/android-build.yml',
    path: '.github/workflows/android-build.yml',
    desc: 'Pipeline otomatis build Debug & Signed Release khusus ARM64-v8a.',
  },
  {
    title: 'Skrip Verifikasi APK',
    url: 'nexora://scripts/verify_apk_arm64.sh',
    path: 'scripts/verify_apk_arm64.sh',
    desc: 'Pemeriksaan ABI tunggal arm64-v8a, minSdk 29, dan apksigner verify.',
  },
  {
    title: 'Fondasi Stage 1 Checklist',
    url: 'nexora://docs/STAGE1_FOUNDATION.md',
    path: 'docs/STAGE1_FOUNDATION.md',
    desc: 'Konfigurasi awal Gradle Kotlin DSL, DI container, dan CMake.',
  },
];

export function BrowserApp({ onOpenSourceFile }: BrowserAppProps) {
  const [address, setAddress] = useState('nexora://portal/home');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = address.trim();
    const matched = BOOKMARKS.find(
      (b) => b.url.toLowerCase() === trimmed.toLowerCase()
    );
    if (matched) {
      onOpenSourceFile(matched.path);
      setStatusMessage(`Membuka ${matched.path} di File Manager & Source.`);
    } else if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      setStatusMessage(
        'Mode web sandbox memblokir embedding iframe situs eksternal demi keamanan. Pada APK Android, tautan ini membuka Custom Tabs / WebView resmi dengan persetujuan pengguna.'
      );
    } else {
      setStatusMessage(`Halaman internal "${trimmed}" tidak ditemukan. Pilih bookmark di bawah.`);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#080f28] text-slate-100">
      {/* Toolbar */}
      <form
        onSubmit={handleSubmit}
        className="px-3 py-2.5 border-b border-blue-400/20 bg-[#0b1538]/90 flex items-center gap-2"
      >
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setAddress('nexora://portal/home')}
            aria-label="Kembali ke Portal"
            className="h-8 w-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-300"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setStatusMessage('Sudah berada di halaman terakhir.')}
            aria-label="Maju"
            className="h-8 w-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-400"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setStatusMessage('Portal internal disegarkan.')}
            aria-label="Segarkan"
            className="h-8 w-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-300"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="relative flex-1 min-w-0">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            aria-label="Address bar NEXORA Browser"
            className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#060b20] border border-blue-400/25 text-xs font-mono text-sky-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
          />
        </div>
        <button
          type="submit"
          className="h-8 px-3 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 hover:brightness-110 text-xs font-medium text-white shrink-0"
        >
          Buka
        </button>
      </form>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5 nexora-scrollbar">
        <div className="rounded-2xl nexora-brand-glow border border-blue-400/30 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-300">
              <Globe className="w-3.5 h-3.5" />
              NEXORA Internal Portal
            </div>
            <h3 className="text-lg font-semibold text-white">
              Dokumentasi &amp; Repositori ARM64
            </h3>
            <p className="text-xs text-blue-100/80 leading-relaxed">
              Akses cepat dokumen arsitektur, kebijakan runtime jujur, dan pipeline CI tanpa
              meninggalkan desktop. Pada APK Android 10+, shortcut browser menggunakan Android{' '}
              <span className="font-mono">Custom Tabs</span> / browser default sistem.
            </p>
          </div>
        </div>

        {statusMessage && (
          <div className="rounded-xl bg-blue-500/15 border border-sky-400/30 px-3.5 py-2.5 text-xs text-sky-100">
            {statusMessage}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {BOOKMARKS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => {
                setAddress(item.url);
                onOpenSourceFile(item.path);
              }}
              className="text-left rounded-2xl p-4 bg-white/5 hover:bg-blue-500/15 border border-blue-400/20 hover:border-sky-400/45 transition-all group"
            >
              <div className="flex items-center justify-between gap-2 text-sky-300 mb-2">
                <BookOpen className="w-4 h-4" />
                <FileCode2 className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100" />
              </div>
              <div className="text-xs font-semibold text-white">{item.title}</div>
              <div className="text-[11px] text-blue-100/70 mt-1 line-clamp-2 leading-relaxed">
                {item.desc}
              </div>
              <div className="text-[10px] font-mono text-sky-300/80 mt-2 truncate">
                {item.path}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
