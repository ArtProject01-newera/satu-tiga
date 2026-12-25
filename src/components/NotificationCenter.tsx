import {
  AlignCenter,
  AlignLeft,
  Bell,
  Eye,
  EyeOff,
  Moon,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import type { TaskbarAlignment, ThemeMode } from '../data/types';

export interface DesktopNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
}

interface NotificationCenterProps {
  isOpen: boolean;
  notifications: DesktopNotification[];
  theme: ThemeMode;
  showDesktopIcons: boolean;
  taskbarAlignment: TaskbarAlignment;
  onDismissNotification: (id: string) => void;
  onClearAll: () => void;
  onToggleTheme: () => void;
  onToggleDesktopIcons: () => void;
  onToggleTaskbarAlignment: () => void;
  onOpenSettings: () => void;
}

export function NotificationCenter({
  isOpen,
  notifications,
  theme,
  showDesktopIcons,
  taskbarAlignment,
  onDismissNotification,
  onClearAll,
  onToggleTheme,
  onToggleDesktopIcons,
  onToggleTaskbarAlignment,
  onOpenSettings,
}: NotificationCenterProps) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-label="Pusat Notifikasi NEXORA"
      className="fixed bottom-14 right-3 w-[min(calc(100vw-1.5rem),344px)] max-h-[min(78vh,560px)] z-[9500] flex flex-col rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl border border-slate-200 dark:border-slate-700/80 shadow-2xl shadow-black/40 overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Bell className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
            Notifikasi
          </h3>
          {notifications.length > 0 && (
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {notifications.length}
            </span>
          )}
        </div>
        {notifications.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded px-1"
          >
            Hapus Semua
          </button>
        )}
      </div>

      {/* Notification Feed */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 nexora-scrollbar min-h-[120px]">
        {notifications.length === 0 ? (
          <div className="py-8 px-4 text-center">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Tidak ada notifikasi baru
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Perubahan tema, wallpaper, tata letak ikon, dan ekspor ZIP akan muncul di sini.
            </p>
          </div>
        ) : (
          notifications.map((item) => (
            <div
              key={item.id}
              className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 p-3 flex items-start justify-between gap-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {item.title}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                    {item.timestamp}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  {item.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onDismissNotification(item.id)}
                aria-label={`Tutup notifikasi ${item.title}`}
                className="h-6 w-6 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        )}
      </div>

      {/* Quick Settings Grid */}
      <div className="p-3 bg-slate-50 dark:bg-slate-950/85 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
        <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 px-0.5">
          Pengaturan Cepat
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-pressed={theme === 'dark'}
            className={`h-10 px-3 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              theme === 'dark'
                ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            {theme === 'dark' ? (
              <Moon className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Sun className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">{theme === 'dark' ? 'Tema Gelap' : 'Tema Terang'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleDesktopIcons}
            aria-pressed={showDesktopIcons}
            className={`h-10 px-3 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              showDesktopIcons
                ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            {showDesktopIcons ? (
              <Eye className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">{showDesktopIcons ? 'Ikon Tampil' : 'Ikon Sembunyi'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTaskbarAlignment}
            aria-pressed={taskbarAlignment === 'center'}
            className="h-10 px-3 rounded-xl border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {taskbarAlignment === 'center' ? (
              <AlignCenter className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlignLeft className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">
              {taskbarAlignment === 'center' ? 'Bar: Tengah' : 'Bar: Kiri'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="h-10 px-3 rounded-xl border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Pengaturan</span>
          </button>
        </div>
      </div>
    </div>
  );
}
