import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Crown,
  HelpCircle,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import type { GpuProbeResult } from '../../../data/types';
import { formatBytes } from '../../../utils/cryptoAndApk';
import type { AutoGpuSelectionResult } from '../../../utils/builtInRuntimeCatalog';
import type { HostPreflightReport, RuntimeInstallState } from '../../../utils/runtimeInstallerEngine';
import type { RuntimeSelfTestSuite } from '../../../utils/runtimeSelfTest';
import type { NativeRuntimeDeviceReport } from '../../../utils/applicationLaunchManager';

type AssistantView = 'home' | 'chat' | 'search' | 'help' | 'features';

interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
}

export interface ArtDeskAssistantPanelProps {
  state: RuntimeInstallState;
  progressPercent: number;
  verifiedCount: number;
  requiredCount: number;
  totalComponents: number;
  storageUsedBytes: number;
  detectedAbisLabel: string;
  selectedGraphics: string;
  gpu: GpuProbeResult;
  autoGpu: AutoGpuSelectionResult;
  preflight: HostPreflightReport | null;
  deviceReport: NativeRuntimeDeviceReport | null;
  selfTestSuite: RuntimeSelfTestSuite | null;
  canOpenRuntime: boolean;
  onRunValidate: () => void;
  onNavigateTab: (tab: 'center' | 'components' | 'exe' | 'licenses') => void;
  onClose?: () => void;
}

interface KnowledgeTopic {
  id: string;
  title: string;
  category: string;
  summary: string;
  keywords: string[];
}

const KNOWLEDGE_TOPICS: KnowledgeTopic[] = [
  {
    id: 'abi',
    title: 'ABI arm64-v8a vs EXE Windows',
    category: 'Arsitektur',
    summary:
      'Host Android wajib arm64-v8a (API 29+). File EXE x86_64 diterjemahkan melalui Wine + Box64, sedangkan EXE x86 32-bit butuh WoW64/Box86 yang belum didukung di build ARM64-only.',
    keywords: ['abi', 'arm64', 'exe', 'x86', 'x86_64', 'host', 'guest'],
  },
  {
    id: 'sha256',
    title: 'Verifikasi Checksum SHA-256',
    category: 'Keamanan',
    summary:
      'Setiap artefak runtime wajib memiliki hash SHA-256 resmi 64-heksadesimal yang cocok dengan file unduhan. Hash placeholder seperti semua angka 0 otomatis ditolak.',
    keywords: ['sha', 'sha256', 'checksum', 'hash', 'manifest', 'keamanan'],
  },
  {
    id: 'elf',
    title: 'Inspeksi ELF64 & Zip Slip',
    category: 'Validasi',
    summary:
      'Verifier lokal memeriksa magic ELF, mesin EM_AARCH64 (0xB7), PT_LOAD, DT_NEEDED, perataan 16KB, serta memblokir path arsip berbahaya (Zip Slip / ../) sebelum ekstraksi.',
    keywords: ['elf', 'elf64', 'zip', 'slip', 'so', 'library', 'linker', '16kb'],
  },
  {
    id: 'graphics',
    title: 'Seleksi GPU Vulkan & OpenGL ES',
    category: 'Grafis',
    summary:
      'Turnip hanya diaktifkan pada GPU Adreno yang didukung. GPU Mali/PowerVR atau tanpa Vulkan menggunakan backend OpenGL ES atau Vulkan sistem secara otomatis.',
    keywords: ['gpu', 'vulkan', 'opengl', 'turnip', 'adreno', 'mali', 'dxvk', 'vkd3d', 'mesa'],
  },
  {
    id: 'box64',
    title: 'Wine & Box64 Dynarec di Android',
    category: 'Translation',
    summary:
      'Box64 menerjemahkan instruksi x86_64 ke ARM64. Di Android bionic, kompatibilitas harus diuji terhadap seccomp BPF, kebijakan W^X Android 10+, dan linking native.',
    keywords: ['wine', 'box64', 'dynarec', 'bionic', 'seccomp', 'winlator'],
  },
  {
    id: 'ready',
    title: 'Mengapa Status Belum READY?',
    category: 'Status',
    summary:
      'NEXORA tidak pernah memalsukan status READY. Status READY hanya muncul jika APK berjalan di Android 10+ arm64-v8a dan seluruh komponen inti terverifikasi SHA-256 serta lolos health check.',
    keywords: ['ready', 'unsupported', 'not installed', 'status', 'progress', '0%', 'palsu'],
  },
];

const QUICK_PROMPTS = [
  'Status saat ini?',
  'Kenapa belum READY?',
  'Cek GPU & Vulkan',
  'Apa itu Box64?',
];

function buildHonestReply(
  question: string,
  props: ArtDeskAssistantPanelProps
): string {
  const q = question.toLowerCase();
  const isNative = Boolean(props.deviceReport);
  const suite = props.selfTestSuite;

  if (q.includes('status') || q.includes('sekarang') || q.includes('saat ini') || q.includes('progress')) {
    const suiteText = suite
      ? `${suite.passedCount} PASSED, ${suite.failedCount} FAILED, ${suite.unsupportedCount} UNSUPPORTED`
      : 'belum dijalankan';
    return `Status aktual saat ini: ${props.state} (${props.progressPercent}%). Komponen inti terverifikasi: ${props.verifiedCount}/${props.requiredCount} (total katalog: ${props.totalComponents}). Penyimpanan terverifikasi: ${formatBytes(props.storageUsedBytes)}. Sumber deteksi: ${isNative ? 'Android JNI' : 'Web Browser Preview'}. Uji komponen: ${suiteText}.`;
  }

  if (q.includes('ready') || q.includes('kenapa') || q.includes('mengapa') || q.includes('unsupported') || q.includes('gagal')) {
    if (props.state === 'READY' && props.canOpenRuntime) {
      return 'Seluruh komponen inti sudah terverifikasi dan health check native lulus. Tombol Open Runtime telah aktif.';
    }
    if (!isNative) {
      return `Saat ini Anda berada di Web Browser Preview (${props.preflight?.platform ?? 'non-Android'}), sehingga binary ELF64 ARM64 tidak dapat dieksekusi langsung di browser. Selain itu, status saat ini adalah ${props.state} (${props.verifiedCount}/${props.requiredCount} komponen inti terverifikasi). NEXORA tidak memalsukan status READY.`;
    }
    return `Status masih ${props.state} karena komponen inti baru terverifikasi ${props.verifiedCount}/${props.requiredCount}. Jalankan tombol Validate untuk memeriksa ulang integritas SHA-256, ABI arm64-v8a, dan hasil pengujian komponen.`;
  }

  if (q.includes('gpu') || q.includes('vulkan') || q.includes('opengl') || q.includes('turnip') || q.includes('grafis')) {
    const vkInfo = props.deviceReport
      ? props.deviceReport.vulkanVersionRaw > 0
        ? `Vulkan aktif (raw=${props.deviceReport.vulkanVersionRaw})`
        : 'Vulkan tidak terdeteksi'
      : 'Vulkan tidak terekspos oleh browser';
    return `GPU terdeteksi: ${props.deviceReport?.gpuRenderer || `${props.autoGpu.vendorDetected} (${props.gpu.renderer})`}. Backend terpilih: ${props.selectedGraphics}. Status Vulkan: ${vkInfo}. Turnip Adreno: ${props.autoGpu.turnipAllowed ? 'diizinkan jika dibundel' : 'dinonaktifkan otomatis'}.`;
  }

  if (q.includes('abi') || q.includes('arm64') || q.includes('cpu') || q.includes('exe') || q.includes('x86')) {
    return `ABI host terdeteksi: ${props.detectedAbisLabel}. Host Android wajib arm64-v8a (API 29+). Untuk menjalankan EXE Windows x86_64 diperlukan Wine + Box64 yang sudah terverifikasi; EXE x86 32-bit butuh WoW64/Box86.`;
  }

  if (q.includes('box64') || q.includes('wine') || q.includes('mesa')) {
    return 'Wine menyediakan lapisan kompatibilitas API Windows, Box64 menerjemahkan instruksi x86_64 ke ARM64, dan Mesa/DXVK/VKD3D menangani grafis. Seluruh paket wajib lolos verifikasi SHA-256 dan pemeriksaan ELF64 sebelum dipasang secara atomik.';
  }

  if (q.includes('sha') || q.includes('hash') || q.includes('elf') || q.includes('zip')) {
    return 'Buka tab "Komponen & Grafis" untuk menggunakan Verifier Lokal ELF64 (.so/.zip) dan Validator Manifest JSON. Verifier otomatis menghitung SHA-256 asli, memeriksa EM_AARCH64, DT_NEEDED, dan mendeteksi Zip Slip.';
  }

  if (q.includes('ram') || q.includes('storage') || q.includes('memori') || q.includes('penyimpanan')) {
    const ram = props.deviceReport?.totalRamBytes
      ? formatBytes(props.deviceReport.totalRamBytes)
      : props.preflight?.memoryGb
        ? `~${props.preflight.memoryGb.toFixed(1)} GB`
        : 'Host-managed';
    const storage = props.deviceReport?.availableStorageBytes
      ? formatBytes(props.deviceReport.availableStorageBytes)
      : props.preflight?.storage.supported
        ? `~${formatBytes(Math.max(0, props.preflight.storage.quotaBytes - props.preflight.storage.usageBytes))}`
        : 'Host-managed';
    return `RAM terdeteksi: ${ram}. Ruang penyimpanan tersedia: ${storage}. Penyimpanan runtime terpakai saat ini: ${formatBytes(props.storageUsedBytes)}.`;
  }

  return `Saya adalah asisten lokal ArtDesk (tanpa koneksi LLM eksternal). Saat ini status runtime Anda adalah ${props.state} (${props.progressPercent}% · ${props.verifiedCount}/${props.requiredCount} inti). Coba tanyakan: "Status saat ini?", "Kenapa belum READY?", "Cek GPU & Vulkan", atau "Apa itu Box64?".`;
}

function ArtDeskEmblem() {
  return (
    <div className="relative flex items-center justify-center py-2">
      <div className="absolute w-24 h-24 rounded-full bg-violet-500/25 blur-xl pointer-events-none" />
      <div className="relative w-24 h-24 rounded-2xl bg-gradient-to-br from-indigo-500/25 via-violet-500/25 to-sky-500/20 border border-violet-300/35 flex items-center justify-center shadow-[0_12px_28px_rgba(30,27,75,0.45)]">
        <svg
          viewBox="0 0 96 96"
          className="w-20 h-20"
          role="img"
          aria-label="Ilustrasi asisten ArtDesk"
        >
          <defs>
            <linearGradient id="artdeskHeadset" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#a78bfa" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
            <linearGradient id="artdeskVisor" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#1e1b4b" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          {/* Headset band */}
          <path
            d="M22 46 C22 26, 74 26, 74 46"
            fill="none"
            stroke="url(#artdeskHeadset)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          {/* Cat-ear accents */}
          <path d="M27 32 L33 17 L43 26 Z" fill="#8b5cf6" opacity="0.92" />
          <path d="M69 32 L63 17 L53 26 Z" fill="#6366f1" opacity="0.92" />
          <path d="M31 29 L34 21 L40 26 Z" fill="#c4b5fd" opacity="0.8" />
          <path d="M65 29 L62 21 L56 26 Z" fill="#bae6fd" opacity="0.8" />
          {/* Head sphere */}
          <rect
            x="24"
            y="30"
            width="48"
            height="42"
            rx="20"
            fill="#e0e7ff"
            stroke="#c4b5fd"
            strokeWidth="1.5"
          />
          {/* Visor face */}
          <rect x="30" y="42" width="36" height="20" rx="10" fill="url(#artdeskVisor)" />
          {/* Expressive eyes */}
          <ellipse cx="41" cy="52" rx="4.2" ry="5.2" fill="#38bdf8" />
          <ellipse cx="55" cy="52" rx="4.2" ry="5.2" fill="#a78bfa" />
          <circle cx="42.5" cy="49.8" r="1.7" fill="#ffffff" />
          <circle cx="56.5" cy="49.8" r="1.7" fill="#ffffff" />
          {/* Soft blush & smile */}
          <ellipse cx="35" cy="58" rx="3" ry="1.4" fill="#f472b6" opacity="0.55" />
          <ellipse cx="61" cy="58" rx="3" ry="1.4" fill="#f472b6" opacity="0.55" />
          {/* Ear cups */}
          <rect x="15" y="44" width="9" height="18" rx="4.5" fill="url(#artdeskHeadset)" />
          <rect x="72" y="44" width="9" height="18" rx="4.5" fill="url(#artdeskHeadset)" />
          {/* Floating sparkle */}
          <path
            d="M80 22 L81.8 26.2 L86 28 L81.8 29.8 L80 34 L78.2 29.8 L74 28 L78.2 26.2 Z"
            fill="#c4b5fd"
          />
          <circle cx="17" cy="28" r="2.2" fill="#7dd3fc" opacity="0.9" />
          {/* Subtle shoulders */}
          <path
            d="M32 76 C36 69, 60 69, 64 76 L68 84 L28 84 Z"
            fill="url(#artdeskHeadset)"
            opacity="0.88"
          />
        </svg>
      </div>
    </div>
  );
}

export function ArtDeskAssistantPanel(props: ArtDeskAssistantPanelProps) {
  const {
    state,
    progressPercent,
    verifiedCount,
    requiredCount,
    onRunValidate,
    onNavigateTab,
    onClose,
  } = props;

  const [view, setView] = useState<AssistantView>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: `Halo! Saya asisten lokal ArtDesk. Status runtime terdeteksi: ${state} (${progressPercent}%). Tanyakan apa saja tentang ABI, SHA-256, GPU, atau status pemeriksaan.`,
    },
  ]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const filteredTopics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return KNOWLEDGE_TOPICS;
    return KNOWLEDGE_TOPICS.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.keywords.some((k) => k.includes(q))
    );
  }, [searchQuery]);

  const sendMessage = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const reply = buildHonestReply(clean, props);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: clean },
      { id: `a-${Date.now() + 1}`, role: 'assistant', text: reply },
    ]);
    setChatInput('');
    requestAnimationFrame(() => {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    });
  };

  const resetChat = () => {
    setMessages([
      {
        id: `reset-${Date.now()}`,
        role: 'assistant',
        text: `Riwayat dibersihkan. Status aktual saat ini: ${state} (${verifiedCount}/${requiredCount} komponen inti terverifikasi).`,
      },
    ]);
    setSearchQuery('');
    setView('home');
  };

  return (
    <aside
      aria-label="ArtDesk AI Assistant"
      className="artdesk-assistant h-full flex flex-col text-slate-900 dark:text-slate-100 overflow-hidden"
    >
      {/* Header */}
      <div className="h-12 px-3.5 border-b border-slate-200 dark:border-indigo-300/20 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {view !== 'home' ? (
            <button
              type="button"
              onClick={() => setView('home')}
              className="w-7 h-7 rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label="Kembali ke beranda asisten"
            >
              <ArrowLeft className="w-4 h-4 text-slate-600 dark:text-indigo-200" />
            </button>
          ) : (
            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(124,58,237,0.38)]">
              <Sparkles className="w-3.5 h-3.5 text-white" />
            </span>
          )}
          <span className="text-[13px] font-semibold tracking-tight truncate">
            {view === 'home' && 'ArtDesk AI Assistant'}
            {view === 'chat' && 'Chat Asisten Lokal'}
            {view === 'search' && 'Cari Informasi'}
            {view === 'help' && 'Bantuan Penggunaan'}
            {view === 'features' && 'Fitur ArtDesk'}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={resetChat}
            title="Reset tampilan asisten"
            aria-label="Reset tampilan asisten"
            className="w-7 h-7 rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/10 flex items-center justify-center text-slate-500 dark:text-indigo-200/80 transition-colors"
          >
            {view === 'chat' ? (
              <RotateCcw className="w-3.5 h-3.5" />
            ) : (
              <Settings2 className="w-4 h-4" />
            )}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Tutup panel asisten"
              aria-label="Tutup panel asisten"
              className="w-7 h-7 rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/10 flex items-center justify-center text-slate-500 dark:text-indigo-200/80 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto nexora-scrollbar p-3.5 flex flex-col gap-3 min-h-0">
        {view === 'home' && (
          <>
            <div className="space-y-1 pt-0.5">
              <h3 className="text-[15px] font-bold leading-snug tracking-tight text-slate-900 dark:text-white">
                Halo, selamat datang di ArtDesk!
              </h3>
              <p className="text-[11.5px] leading-relaxed text-slate-600 dark:text-indigo-100/75">
                Saya siap membantu Anda memahami status runtime, kompatibilitas ARM64, dan verifikasi komponen.
              </p>
            </div>

            <ArtDeskEmblem />

            <div className="space-y-2">
              {(
                [
                  {
                    id: 'chat' as const,
                    label: 'Buka Chat AI',
                    icon: MessageSquare,
                    tint: 'bg-sky-500/18 text-sky-600 dark:text-sky-300 border-sky-400/30',
                  },
                  {
                    id: 'search' as const,
                    label: 'Cari Informasi',
                    icon: Search,
                    tint: 'bg-indigo-500/18 text-indigo-600 dark:text-indigo-300 border-indigo-400/30',
                  },
                  {
                    id: 'help' as const,
                    label: 'Bantuan Penggunaan',
                    icon: HelpCircle,
                    tint: 'bg-violet-500/18 text-violet-600 dark:text-violet-300 border-violet-400/30',
                  },
                  {
                    id: 'features' as const,
                    label: 'Fitur Premium',
                    icon: Crown,
                    tint: 'bg-amber-500/18 text-amber-600 dark:text-amber-300 border-amber-400/30',
                  },
                ]
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setView(item.id)}
                    className="artdesk-subcard w-full h-10 px-2.5 rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer group"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6.5 h-6.5 rounded-lg border flex items-center justify-center shrink-0 ${item.tint}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-[12px] font-medium text-slate-800 dark:text-slate-100 truncate">
                        {item.label}
                      </span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-indigo-200/60 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </button>
                );
              })}
            </div>

            {/* Bottom Info Card (Honest ArtDesk Overview — No Fake Billing) */}
            <div className="mt-auto artdesk-premium-card rounded-2xl p-3 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0 mt-0.5">
                  <Crown className="w-4 h-4 text-amber-500 dark:text-amber-300" />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[12px] font-bold text-slate-900 dark:text-amber-100">
                    ArtDesk Premium
                  </div>
                  <p className="text-[10.5px] leading-snug text-slate-700 dark:text-indigo-100/80">
                    Akses verifier ELF64 lokal, audit manifest SHA-256, dan seluruh kontrol runtime tanpa biaya.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('components')}
                className="artdesk-btn-primary w-full h-8 rounded-xl text-white text-[11.5px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Lihat Komponen &amp; Grafis
              </button>
            </div>
          </>
        )}

        {view === 'chat' && (
          <div className="flex-1 flex flex-col gap-2.5 min-h-0">
            <div className="flex-1 overflow-y-auto nexora-scrollbar space-y-2 pr-0.5 min-h-[160px]">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-2.5 rounded-xl text-[11.5px] leading-relaxed ${
                    m.role === 'user'
                      ? 'ml-5 bg-gradient-to-br from-blue-600 to-violet-600 text-white'
                      : 'mr-3 artdesk-subcard text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {m.text}
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            <div className="flex flex-wrap gap-1.5 shrink-0">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="px-2 py-1 rounded-lg text-[10.5px] font-medium bg-indigo-500/12 hover:bg-indigo-500/22 border border-indigo-400/25 text-indigo-700 dark:text-indigo-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {prompt}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(chatInput);
              }}
              className="flex items-center gap-1.5 shrink-0 pt-1"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Tulis pertanyaan..."
                className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-white dark:bg-[#070f2b]/90 border border-slate-300 dark:border-indigo-400/30 text-[11.5px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
              <button
                type="submit"
                aria-label="Kirim pesan"
                className="artdesk-btn-primary w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
            <p className="text-[10px] text-slate-500 dark:text-indigo-200/55 leading-tight shrink-0">
              Asisten lokal berbasis status runtime nyata — tanpa panggilan LLM eksternal.
            </p>
          </div>
        )}

        {view === 'search' && (
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari ABI, SHA-256, Vulkan..."
                className="w-full h-9 pl-8 pr-3 rounded-xl bg-white dark:bg-[#070f2b]/90 border border-slate-300 dark:border-indigo-400/30 text-[11.5px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <div className="space-y-2">
              {filteredTopics.map((topic) => (
                <div key={topic.id} className="artdesk-subcard rounded-xl p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold text-slate-900 dark:text-white">
                      {topic.title}
                    </span>
                    <span className="text-[9.5px] font-mono text-indigo-600 dark:text-indigo-300 shrink-0">
                      {topic.category}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {topic.summary}
                  </p>
                </div>
              ))}
              {filteredTopics.length === 0 && (
                <p className="text-[11.5px] text-slate-500 dark:text-slate-400 text-center py-4">
                  Topik tidak ditemukan untuk &ldquo;{searchQuery}&rdquo;.
                </p>
              )}
            </div>
          </div>
        )}

        {view === 'help' && (
          <div className="space-y-2.5">
            <div className="artdesk-subcard rounded-xl p-3 space-y-2 text-[11.5px]">
              <div className="font-semibold text-slate-900 dark:text-white">
                Panduan Singkat Runtime Manager
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                <li>
                  Tekan <strong>Validate</strong> untuk memeriksa perangkat, ABI{' '}
                  <span className="font-mono">arm64-v8a</span>, GPU, dan status katalog tanpa input manual.
                </li>
                <li>
                  Tekan <strong>Install Runtime</strong> saat berada di APK Android 10+ dengan biner resmi tersedia.
                </li>
                <li>
                  Gunakan tab <strong>Komponen &amp; Grafis</strong> untuk inspeksi file{' '}
                  <span className="font-mono">.so</span>/<span className="font-mono">.zip</span> dan validasi manifest.
                </li>
                <li>
                  Tombol <strong>Open Runtime</strong> terbuka otomatis hanya jika semua komponen inti lulus verifikasi SHA-256 &amp; health check.
                </li>
              </ol>
            </div>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={onRunValidate}
                className="artdesk-btn-primary h-9 rounded-xl text-white text-[11.5px] font-semibold cursor-pointer"
              >
                Jalankan Validate Sekarang
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('exe')}
                className="artdesk-subcard h-9 rounded-xl text-[11.5px] font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
              >
                Buka Tab EXE Compatibility
              </button>
            </div>
          </div>
        )}

        {view === 'features' && (
          <div className="space-y-2.5">
            <div className="artdesk-premium-card rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-300 font-bold text-[12.5px]">
                <Crown className="w-4 h-4 shrink-0" />
                Kapabilitas Terbuka ArtDesk
              </div>
              <p className="text-[11px] leading-relaxed text-slate-700 dark:text-indigo-100/85">
                Seluruh alat verifikasi NEXORA built-in tersedia langsung tanpa langganan atau kunci API berbayar.
              </p>
            </div>
            <div className="artdesk-subcard rounded-xl p-3 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              <div className="font-semibold text-slate-900 dark:text-white">Sudah Tersedia:</div>
              <ul className="list-disc list-inside space-y-1">
                <li>Deteksi otomatis Android 10+, ABI, RAM, GPU, &amp; storage</li>
                <li>Verifier lokal ELF64 AArch64, PT_LOAD 16KB, &amp; anti Zip Slip</li>
                <li>Validator manifest JSON &amp; verifikasi SHA-256 ketat</li>
                <li>6 uji komponen terpisah dengan pelaporan jujur</li>
                <li>Transparansi lisensi upstream (Wine, Box64, Mesa, Winlator)</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('licenses')}
              className="artdesk-btn-primary w-full h-9 rounded-xl text-white text-[11.5px] font-semibold cursor-pointer"
            >
              Lihat Lisensi &amp; Atribusi
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
