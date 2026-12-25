import { ExternalLink, Info, Pin, PinOff, Play } from 'lucide-react';
import { APP_MAP } from '../data/desktopApps';
import type { AppId } from '../data/types';
import { isExternalAndroidApp } from '../utils/applicationLaunchManager';
import { AppIcon } from './AppIcon';

interface AppContextMenuProps {
  appId: AppId;
  x: number;
  y: number;
  isPinned: boolean;
  onOpen: (appId: AppId) => void;
  onTogglePin: (appId: AppId) => void;
  onShowInfo: (appId: AppId) => void;
  onClose: () => void;
}

/**
 * Right-click context menu for any app icon (Desktop, Start Menu, Taskbar).
 * App Information is strictly relegated here — never shown as the primary click action.
 */
export function AppContextMenu({
  appId,
  x,
  y,
  isPinned,
  onOpen,
  onTogglePin,
  onShowInfo,
  onClose,
}: AppContextMenuProps) {
  const meta = APP_MAP[appId];
  if (!meta) return null;

  const isExternal = isExternalAndroidApp(appId);
  const safeX = Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 224);
  const safeY = Math.min(y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 180);

  const itemClass =
    'w-full px-3 py-2 flex items-center gap-2.5 hover:bg-blue-500/18 text-left transition-colors rounded-lg whitespace-nowrap';

  return (
    <div
      role="menu"
      aria-label={`Menu konteks ${meta.name}`}
      style={{ left: `${Math.max(8, safeX)}px`, top: `${Math.max(8, safeY)}px` }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed w-52 z-[9650] p-1.5 rounded-2xl nexora-glass text-xs text-slate-900 dark:text-slate-100 animate-nexora-fade"
    >
      <div className="px-2.5 py-2 mb-1 flex items-center gap-2.5 border-b border-blue-400/15">
        <AppIcon appId={appId} size="sm" />
        <span className="font-semibold truncate">{meta.name}</span>
      </div>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onOpen(appId);
          onClose();
        }}
        className={itemClass}
      >
        {isExternal ? (
          <ExternalLink className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        ) : (
          <Play className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        )}
        Buka {meta.shortName}
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onTogglePin(appId);
          onClose();
        }}
        className={itemClass}
      >
        {isPinned ? (
          <PinOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        ) : (
          <Pin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        )}
        {isPinned ? 'Lepas dari Taskbar' : 'Sematkan ke Taskbar'}
      </button>

      <div className="my-1 border-t border-blue-400/15" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onShowInfo(appId);
          onClose();
        }}
        className={itemClass}
      >
        <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        Info Aplikasi
      </button>
    </div>
  );
}
