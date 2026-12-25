import {
  FolderGit2,
  Image as ImageIcon,
  LayoutGrid,
  Lock,
  RefreshCw,
  Settings,
  SlidersHorizontal,
} from 'lucide-react';
import type { AppId } from '../data/types';

interface ContextMenuProps {
  x: number;
  y: number;
  widgetsVisible: boolean;
  onLaunchApp: (appId: AppId) => void;
  onRefreshDesktop: () => void;
  onResetIcons: () => void;
  onToggleWidgets: () => void;
  onOpenControlCenter: () => void;
  onLockScreen: () => void;
  onClose: () => void;
}

export function ContextMenu({
  x,
  y,
  widgetsVisible,
  onLaunchApp,
  onRefreshDesktop,
  onResetIcons,
  onToggleWidgets,
  onOpenControlCenter,
  onLockScreen,
  onClose,
}: ContextMenuProps) {
  const safeX = Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 230);
  const safeY = Math.min(y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 320);

  const itemClass =
    'w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-blue-500/18 text-left transition-colors rounded-lg';

  return (
    <div
      role="menu"
      aria-label="Desktop context menu"
      style={{ left: `${Math.max(8, safeX)}px`, top: `${Math.max(8, safeY)}px` }}
      className="fixed w-56 z-[9600] p-1.5 rounded-2xl nexora-glass text-xs text-slate-900 dark:text-slate-100 animate-nexora-fade"
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onRefreshDesktop();
          onClose();
        }}
        className={itemClass}
      >
        <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
        Segarkan Desktop
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onLaunchApp('files');
          onClose();
        }}
        className={itemClass}
      >
        <FolderGit2 className="w-3.5 h-3.5 text-amber-400" />
        Buka File Explorer
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onOpenControlCenter();
          onClose();
        }}
        className={itemClass}
      >
        <SlidersHorizontal className="w-3.5 h-3.5 text-violet-400" />
        Buka Control Center
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onToggleWidgets();
          onClose();
        }}
        className={itemClass}
      >
        <LayoutGrid className="w-3.5 h-3.5 text-cyan-400" />
        {widgetsVisible ? 'Sembunyikan Widget' : 'Tampilkan Widget'}
      </button>
      <div className="my-1 border-t border-blue-400/20" />
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onResetIcons();
          onClose();
        }}
        className={itemClass}
      >
        <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
        Rapikan Ikon Desktop
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onLaunchApp('themes');
          onClose();
        }}
        className={itemClass}
      >
        <ImageIcon className="w-3.5 h-3.5 text-indigo-400" />
        Themes &amp; Wallpaper
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onLaunchApp('controlpanel');
          onClose();
        }}
        className={itemClass}
      >
        <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
        Control Panel
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onLaunchApp('settings');
          onClose();
        }}
        className={itemClass}
      >
        <Settings className="w-3.5 h-3.5 text-slate-400" />
        Settings
      </button>
      <div className="my-1 border-t border-blue-400/20" />
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onLockScreen();
          onClose();
        }}
        className={itemClass}
      >
        <Lock className="w-3.5 h-3.5 text-rose-400" />
        Kunci Layar
      </button>
    </div>
  );
}
