import type { AppId } from '../data/types';
import { APP_MAP } from '../data/desktopApps';
import { resolveIconDescriptor } from '../utils/iconSystemEngine';
import { BrandAndSystemIconSvg } from './icons/BrandAndSystemIcons';

interface AppIconProps {
  appId: AppId;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showIntentBadge?: boolean;
}

/**
 * Renders the authentic vector icon on a clean transparent background with
 * zero gradient boxes, zero cropping, and crisp aspect-square scaling.
 */
export function AppIcon({ appId, size = 'md', showIntentBadge }: AppIconProps) {
  const meta = APP_MAP[appId];
  const descriptor = resolveIconDescriptor(appId);

  const sizeClass =
    size === 'sm'
      ? 'w-6 h-6'
      : size === 'xl'
        ? 'w-14 h-14'
        : size === 'lg'
          ? 'w-11 h-11'
          : 'w-8 h-8';

  const shouldShowBadge =
    showIntentBadge ?? (meta.sourceType === 'android_intent' && (size === 'lg' || size === 'xl'));

  return (
    <div
      className={`relative ${sizeClass} aspect-square flex items-center justify-center shrink-0 select-none drop-shadow-[0_2px_6px_rgba(2,6,23,0.42)]`}
      data-icon-source={descriptor.sourceKind}
      aria-hidden="true"
    >
      <BrandAndSystemIconSvg appId={appId} className="w-full h-full object-contain" />
      {shouldShowBadge && meta.sourceType === 'android_intent' && (
        <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-white text-slate-900 text-[8px] font-bold leading-none flex items-center justify-center shadow ring-1 ring-slate-900/20">
          ↗
        </span>
      )}
    </div>
  );
}
