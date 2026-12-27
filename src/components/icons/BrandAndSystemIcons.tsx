import type { AppId } from '../../data/types';

/**
 * Faithful high-resolution vector icons on transparent backgrounds (viewBox 0 0 48 48).
 * - External Android apps (Chrome, Gmail, YouTube, Play Store, Outlook): authentic brand marks.
 *   In native Android APK builds, AndroidPackageIconProvider.kt loads the actual installed
 *   applicationIcon / AdaptiveIconDrawable directly via PackageManager.
 * - Windows system items (This PC, File Explorer, Recycle Bin, Settings): Fluent-inspired layered icons.
 * - NEXORA internal apps: distinct cohesive vector identities (no generic Lucide-in-a-gradient-box).
 */
export function BrandAndSystemIconSvg({
  appId,
  className = 'w-full h-full',
}: {
  appId: AppId;
  className?: string;
}) {
  switch (appId) {
    // === Google Chrome (Authentic 4-color ring + blue core) ===
    case 'chrome':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="cr-r" x1="6" y1="4" x2="40" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#EA4335" />
              <stop offset="1" stopColor="#D93025" />
            </linearGradient>
            <linearGradient id="cr-y" x1="24" y1="14" x2="36" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#FBBC04" />
              <stop offset="1" stopColor="#F9AB00" />
            </linearGradient>
            <linearGradient id="cr-g" x1="6" y1="16" x2="24" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#34A853" />
              <stop offset="1" stopColor="#1E8E3E" />
            </linearGradient>
            <clipPath id="cr-clip">
              <circle cx="24" cy="24" r="20" />
            </clipPath>
          </defs>
          <g clipPath="url(#cr-clip)">
            {/* Exact 120° tangent pinwheel sectors around (24,24) with r=9.6 */}
            {/* Green left-bottom base */}
            <path d="M4 4h40v40H4Z" fill="url(#cr-g)" />
            {/* Yellow right-bottom tangent sector (tangent at 30° & 270°) */}
            <path d="M24 14.4H48V48H20.31L32.31 28.8 24 24Z" fill="url(#cr-y)" />
            {/* Red top tangent sector (tangent at 150° & 270°) */}
            <path d="M3.69 8.02 15.69 28.8 24 24V14.4H48V0H0Z" fill="url(#cr-r)" />
            {/* Center white ring + Google blue sphere */}
            <circle cx="24" cy="24" r="9.6" fill="#FFFFFF" />
            <circle cx="24" cy="24" r="7.7" fill="#1A73E8" />
          </g>
        </svg>
      );

    // === Google Gmail (Authentic 4-color M envelope) ===
    case 'gmail':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect x="4" y="10" width="40" height="28" rx="4" fill="#FFFFFF" fillOpacity="0.96" />
          <path d="M4 14.5A4.5 4.5 0 0 1 8.5 10h2L24 20.5 37.5 10h2A4.5 4.5 0 0 1 44 14.5v19a4.5 4.5 0 0 1-4.5 4.5H35V22.5L24 30.8 13 22.5V38H8.5A4.5 4.5 0 0 1 4 33.5v-19Z" fill="#EA4335" />
          <path d="M4 15.2V34a4 4 0 0 0 4 4h5V22L4 15.2Z" fill="#4285F4" />
          <path d="M44 15.2V34a4 4 0 0 1-4 4h-5V22l9-6.8Z" fill="#34A853" />
          <path d="M35 12v10l9-6.8V14a4 4 0 0 0-6.4-3.2L35 12Z" fill="#FBBC04" />
          <path d="M13 12v10L4 15.2V14a4 4 0 0 1 6.4-3.2L13 12Z" fill="#C5221F" />
        </svg>
      );

    // === YouTube (Authentic red rounded rectangle + white play glyph) ===
    case 'youtube':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <path
            d="M43.2 14.2a5.2 5.2 0 0 0-3.66-3.68C36.3 9.65 24 9.65 24 9.65s-12.3 0-15.54.87A5.2 5.2 0 0 0 4.8 14.2C3.95 17.46 3.95 24 3.95 24s0 6.54.85 9.8a5.2 5.2 0 0 0 3.66 3.68c3.24.87 15.54.87 15.54.87s12.3 0 15.54-.87a5.2 5.2 0 0 0 3.66-3.68c.85-3.26.85-9.8.85-9.8s0-6.54-.85-9.8Z"
            fill="#FF0000"
          />
          <path d="M20 30.2V17.8L30.6 24 20 30.2Z" fill="#FFFFFF" />
        </svg>
      );

    // === Google Play Store (Authentic 4-color play prism) ===
    case 'playstore':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <path d="M9.6 5.6A3.2 3.2 0 0 0 8.5 8.1v31.8a3.2 3.2 0 0 0 1.1 2.5L27.2 24 9.6 5.6Z" fill="#4285F4" />
          <path d="M27.2 24 9.6 5.6a3.1 3.1 0 0 1 3.2-.3l21 12L27.2 24Z" fill="#34A853" />
          <path d="M27.2 24l6.6 6.7-21 12a3.1 3.1 0 0 1-3.2-.3L27.2 24Z" fill="#EA4335" />
          <path d="M33.8 17.3l6.4 3.65a3.5 3.5 0 0 1 0 6.1l-6.4 3.65L27.2 24l6.6-6.7Z" fill="#FBBC04" />
        </svg>
      );

    // === Microsoft Outlook (Authentic layered blue envelope + O badge) ===
    case 'outlook':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect x="17" y="8" width="26" height="22" rx="3" fill="#28A8EA" />
          <rect x="17" y="16" width="26" height="22" rx="3" fill="#0364B8" />
          <path d="M17 19l13 8.5L43 19v16a3 3 0 0 1-3 3H20a3 3 0 0 1-3-3V19Z" fill="#1490DF" />
          <path d="M17 19l13 8.5L43 19" fill="none" stroke="#50D9FF" strokeWidth="1.2" opacity="0.5" />
          <rect x="5" y="14" width="20" height="20" rx="3" fill="#0078D4" />
          <circle cx="15" cy="24" r="5.5" fill="none" stroke="#FFFFFF" strokeWidth="2.6" />
        </svg>
      );

    // === This PC (Windows 11 Fluent monitor) ===
    case 'thispc':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="pc-scr" x1="6" y1="8" x2="42" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#5CE1FF" />
              <stop offset="0.55" stopColor="#1B85F3" />
              <stop offset="1" stopColor="#0D47A1" />
            </linearGradient>
          </defs>
          <rect x="20" y="34" width="8" height="6" fill="#94A3B8" />
          <rect x="14" y="39" width="20" height="3.2" rx="1.6" fill="#64748B" />
          <rect x="4" y="7" width="40" height="28" rx="3.5" fill="#1E293B" />
          <rect x="6.5" y="9.5" width="35" height="23" rx="2" fill="url(#pc-scr)" />
          <path d="M6.5 25c8-6 15 4 24-4 4-3.5 8-3 11-1v12.5h-35V25Z" fill="#0A3A8A" opacity="0.4" />
          <rect x="22" y="33" width="4" height="1" rx="0.5" fill="#CBD5E1" opacity="0.7" />
        </svg>
      );

    // === File Manager / Explorer (Windows 11 Fluent golden folder) ===
    case 'files':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="fe-back" x1="4" y1="9" x2="44" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#F59E0B" />
              <stop offset="1" stopColor="#D97706" />
            </linearGradient>
            <linearGradient id="fe-front" x1="4" y1="18" x2="44" y2="41" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#FDE047" />
              <stop offset="0.55" stopColor="#FACC15" />
              <stop offset="1" stopColor="#EAB308" />
            </linearGradient>
          </defs>
          <path d="M4 13a4 4 0 0 1 4-4h10.2a4 4 0 0 1 2.83 1.17L24 13h16a4 4 0 0 1 4 4v19a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V13Z" fill="url(#fe-back)" />
          <rect x="8" y="13.5" width="32" height="6" rx="1.5" fill="#FFFFFF" opacity="0.92" />
          <path d="M4 19.5a3.5 3.5 0 0 1 3.5-3.5h12.2l2.8-2.5H40.5A3.5 3.5 0 0 1 44 17v19.5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-17Z" fill="url(#fe-front)" />
          <rect x="17" y="29" width="14" height="11.5" rx="1.5" fill="#1D63D8" opacity="0.92" />
          <rect x="20" y="31.8" width="8" height="2" rx="1" fill="#BAE6FD" />
        </svg>
      );

    // === Recycle Bin (Windows 11 frosted glass bin with recycling glyph) ===
    case 'recycle':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="rb-body" x1="12" y1="14" x2="36" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#E2E8F0" stopOpacity="0.95" />
              <stop offset="0.55" stopColor="#94A3B8" stopOpacity="0.9" />
              <stop offset="1" stopColor="#64748B" stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <path d="M11 13h26l-2.6 26.5a3.5 3.5 0 0 1-3.48 3.15H17.08a3.5 3.5 0 0 1-3.48-3.15L11 13Z" fill="url(#rb-body)" />
          <ellipse cx="24" cy="12.5" rx="13.5" ry="3.6" fill="#CBD5E1" stroke="#64748B" strokeWidth="1" />
          <ellipse cx="24" cy="12.5" rx="10.2" ry="2" fill="#475569" opacity="0.45" />
          <path d="M24 20.5l4.2 7.2h-8.4L24 20.5Z" fill="none" stroke="#16A34A" strokeWidth="2.3" strokeLinejoin="round" />
          <circle cx="24" cy="25.2" r="1.4" fill="#16A34A" />
        </svg>
      );

    // === Settings (Windows 11 metallic blue-silver gear) ===
    case 'settings':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="st-g" x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#93C5FD" />
              <stop offset="0.45" stopColor="#3B82F6" />
              <stop offset="1" stopColor="#1E3A8A" />
            </linearGradient>
          </defs>
          <path
            d="M21 5h6l1.3 4.8a14.4 14.4 0 0 1 3.7 1.55l4.3-2.55 4.24 4.24-2.55 4.3a14.4 14.4 0 0 1 1.55 3.7L44.3 22.3v6l-4.76 1.3a14.4 14.4 0 0 1-1.55 3.7l2.55 4.3-4.24 4.24-4.3-2.55a14.4 14.4 0 0 1-3.7 1.55L27 45.6h-6l-1.3-4.76a14.4 14.4 0 0 1-3.7-1.55l-4.3 2.55-4.24-4.24 2.55-4.3a14.4 14.4 0 0 1-1.55-3.7L3.7 28.3v-6l4.76-1.26a14.4 14.4 0 0 1 1.55-3.7l-2.55-4.3 4.24-4.24 4.3 2.55a14.4 14.4 0 0 1 3.7-1.55L21 5Z"
            fill="url(#st-g)"
            transform="scale(0.95) translate(1.2, 0.8)"
          />
          <circle cx="24" cy="24" r="9" fill="#0F172A" fillOpacity="0.28" />
          <circle cx="24" cy="24" r="6.8" fill="#E2E8F0" />
        </svg>
      );

    // === Uninstaller (App package box with amber/red remove glyph) ===
    case 'uninstaller':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <path d="M24 5 41 14v20L24 43 7 34V14L24 5Z" fill="#D97706" />
          <path d="M24 5 41 14 24 23 7 14 24 5Z" fill="#FBBF24" />
          <path d="M24 23v20L7 34V14l17 9Z" fill="#B45309" />
          <path d="M16 9.2 33 18.2l-3.5 1.9L12.5 11.1 16 9.2Z" fill="#FEF3C7" opacity="0.85" />
          <circle cx="35.5" cy="35.5" r="8.5" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2" />
          <path d="M32.2 32.2l6.6 6.6M38.8 32.2l-6.6 6.6" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );

    // === Camera ===
    case 'camera':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect x="10" y="9" width="10" height="5" rx="2" fill="#94A3B8" />
          <rect x="5" y="13" width="38" height="26" rx="6" fill="#334155" />
          <rect x="7" y="15" width="34" height="22" rx="4.5" fill="#475569" />
          <circle cx="36" cy="19.5" r="2.2" fill="#FBBF24" />
          <circle cx="24" cy="26" r="9.5" fill="#0F172A" stroke="#CBD5E1" strokeWidth="2" />
          <circle cx="24" cy="26" r="6" fill="#0284C7" />
          <circle cx="21.5" cy="23.5" r="2" fill="#BAE6FD" />
        </svg>
      );

    // === NEXORA PLAYSTATION HUB (Original geometric console disc icon, no Sony trademarks) ===
    case 'pshub':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="nxPsBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1D4ED8" />
              <stop offset="55%" stopColor="#0F172A" />
              <stop offset="100%" stopColor="#0EA5E9" />
            </linearGradient>
          </defs>
          <rect x="4" y="6" width="40" height="36" rx="10" fill="url(#nxPsBg)" />
          <circle cx="24" cy="24" r="12" fill="#04091D" stroke="#38BDF8" strokeWidth="2.2" />
          <circle cx="24" cy="24" r="4.2" fill="#0EA5E9" />
          <path d="M16 16a11 11 0 0 1 16 0" fill="none" stroke="#E0F2FE" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
          <path d="M32 32a11 11 0 0 1-16 0" fill="none" stroke="#60A5FA" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        </svg>
      );

    // === NEXORA KEYMAPPER ===
    case 'keymapper':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="nxKmBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#9333EA" />
              <stop offset="55%" stopColor="#4F46E5" />
              <stop offset="100%" stopColor="#0EA5E9" />
            </linearGradient>
          </defs>
          <rect x="4" y="6" width="40" height="36" rx="10" fill="url(#nxKmBg)" />
          <rect x="8" y="13" width="32" height="22" rx="4.5" fill="#07091E" stroke="#C4B5FD" strokeWidth="1.5" />
          <rect x="12" y="17" width="4.5" height="4.5" rx="1" fill="#A855F7" />
          <rect x="18" y="17" width="4.5" height="4.5" rx="1" fill="#38BDF8" />
          <rect x="24" y="17" width="4.5" height="4.5" rx="1" fill="#A855F7" />
          <rect x="30" y="17" width="5.5" height="4.5" rx="1" fill="#6366F1" />
          <rect x="12" y="23" width="4.5" height="4.5" rx="1" fill="#38BDF8" />
          <rect x="18" y="23" width="4.5" height="4.5" rx="1" fill="#A855F7" />
          <rect x="24" y="23" width="4.5" height="4.5" rx="1" fill="#38BDF8" />
          <rect x="14" y="29" width="20" height="3.5" rx="1.2" fill="#E0E7FF" opacity="0.9" />
          <circle cx="34" cy="27" r="4.5" fill="#07091E" stroke="#38BDF8" strokeWidth="1.6" />
          <circle cx="34" cy="27" r="1.4" fill="#A855F7" />
        </svg>
      );

    // === Clock ===
    case 'clock':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <circle cx="24" cy="24" r="20" fill="#1E293B" />
          <circle cx="24" cy="24" r="17.5" fill="#FFFFFF" />
          <circle cx="24" cy="24" r="15.5" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="1" />
          <path d="M24 11v3M24 34v3M11 24h3M34 24h3" stroke="#64748B" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M24 24l0-9.5" stroke="#0F172A" strokeWidth="3" strokeLinecap="round" />
          <path d="M24 24l7 4.2" stroke="#1D4ED8" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M24 24l-5 8" stroke="#EF4444" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="24" cy="24" r="2.4" fill="#0F172A" />
        </svg>
      );

    // === Themes ===
    case 'themes':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <path d="M24 6C13.5 6 5 13.8 5 23.5c0 8.5 6.8 14.5 14 14.5h3c2.2 0 3.5-1.6 3.5-3.4 0-1.6-.9-2.8-.9-4.1 0-1.9 1.6-3.3 3.8-3.3h4.8c5.6 0 9.8-4 9.8-9.2C43 11.2 34.4 6 24 6Z" fill="#7C3AED" />
          <circle cx="15.5" cy="20" r="3.4" fill="#F43F5E" />
          <circle cx="21.5" cy="13.5" r="3.4" fill="#FBBF24" />
          <circle cx="30" cy="14" r="3.4" fill="#34D399" />
          <circle cx="34.5" cy="21" r="3.4" fill="#38BDF8" />
          <circle cx="16.5" cy="29.5" r="3.2" fill="#E0E7FF" />
        </svg>
      );

    // === Gallery ===
    case 'gallery':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect x="8" y="6" width="32" height="28" rx="4" transform="rotate(-6 24 20)" fill="#38BDF8" opacity="0.55" />
          <rect x="6" y="10" width="36" height="29" rx="5" fill="#FFFFFF" />
          <rect x="9" y="13" width="30" height="21" rx="3" fill="#0EA5E9" />
          <circle cx="17" cy="20" r="3.5" fill="#FDE047" />
          <path d="M9 32l8-8 6 6 5-5 11 9H9Z" fill="#0F766E" />
          <path d="M23 30l5-5 11 9H19l4-4Z" fill="#14B8A6" />
        </svg>
      );

    // === Services & Feedback ===
    case 'feedback':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <path d="M12 10h24a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6H23l-9 7v-7h-2a6 6 0 0 1-6-6V16a6 6 0 0 1 6-6Z" fill="#2563EB" />
          <path d="M15 19h18M15 25h12" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
          <circle cx="36" cy="14" r="6" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2" />
          <path d="M33.5 14l1.8 1.8 3.4-3.6" fill="none" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    // === Calendar ===
    case 'calendar':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect x="6" y="10" width="36" height="32" rx="5" fill="#FFFFFF" />
          <path d="M6 15a5 5 0 0 1 5-5h26a5 5 0 0 1 5 5v5H6v-5Z" fill="#2563EB" />
          <rect x="14" y="6" width="4" height="8" rx="2" fill="#93C5FD" />
          <rect x="30" y="6" width="4" height="8" rx="2" fill="#93C5FD" />
          <rect x="12" y="25" width="6" height="5" rx="1.2" fill="#CBD5E1" />
          <rect x="21" y="25" width="6" height="5" rx="1.2" fill="#3B82F6" />
          <rect x="30" y="25" width="6" height="5" rx="1.2" fill="#CBD5E1" />
          <rect x="12" y="33" width="6" height="5" rx="1.2" fill="#CBD5E1" />
          <rect x="21" y="33" width="6" height="5" rx="1.2" fill="#CBD5E1" />
          <rect x="30" y="33" width="6" height="5" rx="1.2" fill="#CBD5E1" />
        </svg>
      );

    // === Recorder ===
    case 'recorder':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect x="17" y="6" width="14" height="24" rx="7" fill="#F97316" />
          <rect x="19.5" y="9" width="9" height="10" rx="4.5" fill="#FED7AA" opacity="0.65" />
          <path d="M11 23a13 13 0 0 0 26 0" fill="none" stroke="#CBD5E1" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M24 36v6M17 42h14" stroke="#94A3B8" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );

    // === Calculator ===
    case 'calculator':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect x="9" y="5" width="30" height="38" rx="5" fill="#1E293B" />
          <rect x="13" y="9" width="22" height="9" rx="2" fill="#38BDF8" />
          <rect x="13" y="22" width="5.8" height="5" rx="1.2" fill="#64748B" />
          <rect x="21.1" y="22" width="5.8" height="5" rx="1.2" fill="#64748B" />
          <rect x="29.2" y="22" width="5.8" height="5" rx="1.2" fill="#64748B" />
          <rect x="13" y="29" width="5.8" height="5" rx="1.2" fill="#64748B" />
          <rect x="21.1" y="29" width="5.8" height="5" rx="1.2" fill="#64748B" />
          <rect x="13" y="36" width="13.9" height="4" rx="1.2" fill="#94A3B8" />
          <rect x="29.2" y="29" width="5.8" height="11" rx="1.2" fill="#2563EB" />
        </svg>
      );

    // === Notes ===
    case 'notes':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect x="8" y="6" width="32" height="36" rx="4.5" fill="#FEF08A" />
          <path d="M8 10.5A4.5 4.5 0 0 1 12.5 6h23a4.5 4.5 0 0 1 4.5 4.5V14H8v-3.5Z" fill="#EAB308" />
          <path d="M14 21h20M14 27h20M14 33h12" stroke="#854D0E" strokeWidth="2.4" strokeLinecap="round" opacity="0.65" />
          <path d="M31 37l9-9 3 3-9 9h-3v-3Z" fill="#2563EB" />
        </svg>
      );

    // === Weather ===
    case 'weather':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <circle cx="30" cy="18" r="10" fill="#FBBF24" />
          <path
            d="M14 38h21a8 8 0 0 0 .8-15.96A10.5 10.5 0 0 0 16 19.6a8.2 8.2 0 0 0-2 18.4Z"
            fill="#F1F5F9"
          />
          <path
            d="M15 38h19.5a6.5 6.5 0 0 0 .5-13"
            fill="none"
            stroke="#93C5FD"
            strokeWidth="1.5"
            opacity="0.65"
          />
        </svg>
      );

    // === Scanner ===
    case 'scanner':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect x="12" y="10" width="24" height="28" rx="3" fill="#FFFFFF" />
          <path d="M16 16h16M16 21h10M16 30h14" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M6 15V9a3 3 0 0 1 3-3h6M42 15V9a3 3 0 0 0-3-3h-6M6 33v6a3 3 0 0 0 3 3h6M42 33v6a3 3 0 0 1-3 3h-6" fill="none" stroke="#10B981" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M5 24h38" stroke="#06B6D4" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );

    // === Control Panel (Windows 11 Fluent sliders + blue system pane) ===
    case 'controlpanel':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="cp-bg" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#60A5FA" />
              <stop offset="0.55" stopColor="#2563EB" />
              <stop offset="1" stopColor="#1E3A8A" />
            </linearGradient>
          </defs>
          <rect x="5" y="7" width="38" height="34" rx="7" fill="url(#cp-bg)" />
          <rect x="8.5" y="10.5" width="31" height="27" rx="4.5" fill="#0F172A" fillOpacity="0.22" />
          <path d="M13 18h22M13 24h22M13 30h22" stroke="#DBEAFE" strokeWidth="2.8" strokeLinecap="round" opacity="0.8" />
          <circle cx="29" cy="18" r="3.6" fill="#FFFFFF" />
          <circle cx="19" cy="24" r="3.6" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.6" />
          <circle cx="31" cy="30" r="3.6" fill="#FFFFFF" />
        </svg>
      );

    // === Task Manager (Windows 11 Fluent dark monitor + pulse waveform) ===
    case 'taskmanager':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="tm-scr" x1="6" y1="8" x2="42" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#1E293B" />
              <stop offset="1" stopColor="#0B1120" />
            </linearGradient>
            <linearGradient id="tm-line" x1="8" y1="24" x2="40" y2="24" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#38BDF8" />
              <stop offset="0.55" stopColor="#22D3EE" />
              <stop offset="1" stopColor="#34D399" />
            </linearGradient>
          </defs>
          <rect x="5" y="8" width="38" height="32" rx="6" fill="url(#tm-scr)" stroke="#38BDF8" strokeWidth="1.5" strokeOpacity="0.55" />
          <path d="M9 17h30M9 24h30M9 31h30" stroke="#334155" strokeWidth="0.9" opacity="0.7" />
          <path d="M18 11v26M26 11v26M34 11v26" stroke="#334155" strokeWidth="0.9" opacity="0.7" />
          <path d="M9 28h6l3-9 4.5 14 3.5-8 3 3h10" fill="none" stroke="url(#tm-line)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="10" y="12" width="12" height="3" rx="1.5" fill="#64748B" />
          <circle cx="36" cy="13.5" r="2" fill="#34D399" />
        </svg>
      );

    // === Terminal (Windows 11 Fluent graphite console + cyan prompt) ===
    case 'terminal':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="tr-top" x1="5" y1="8" x2="43" y2="17" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#475569" />
              <stop offset="1" stopColor="#334155" />
            </linearGradient>
            <linearGradient id="tr-body" x1="5" y1="15" x2="43" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#1E293B" />
              <stop offset="1" stopColor="#090D16" />
            </linearGradient>
          </defs>
          <rect x="5" y="8" width="38" height="32" rx="6" fill="url(#tr-body)" />
          <path d="M5 14a6 6 0 0 1 6-6h26a6 6 0 0 1 6 6v3H5v-3Z" fill="url(#tr-top)" />
          <rect x="9" y="11" width="10" height="3.2" rx="1.5" fill="#E2E8F0" opacity="0.8" />
          <circle cx="35.5" cy="12.6" r="1.4" fill="#94A3B8" />
          <circle cx="39" cy="12.6" r="1.4" fill="#38BDF8" />
          <path d="M12.5 23l7 5-7 5" fill="none" stroke="#38BDF8" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M23.5 33h11.5" stroke="#E2E8F0" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    // === App Store (Windows 11 Fluent shopping bag with four-pane emblem) ===
    case 'appstore':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="as-bag" x1="7" y1="14" x2="41" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#F8FAFC" />
              <stop offset="1" stopColor="#CBD5E1" />
            </linearGradient>
          </defs>
          <path d="M17 15v-2.5a7 7 0 0 1 14 0V15" fill="none" stroke="#2563EB" strokeWidth="3.2" strokeLinecap="round" />
          <rect x="7" y="14" width="34" height="28" rx="6" fill="url(#as-bag)" />
          <path d="M7 20a6 6 0 0 1 6-6h22a6 6 0 0 1 6 6v1H7v-1Z" fill="#2563EB" opacity="0.14" />
          <rect x="17" y="23" width="6.2" height="6.2" rx="1.2" fill="#F43F5E" />
          <rect x="24.8" y="23" width="6.2" height="6.2" rx="1.2" fill="#22C55E" />
          <rect x="17" y="30.8" width="6.2" height="6.2" rx="1.2" fill="#3B82F6" />
          <rect x="24.8" y="30.8" width="6.2" height="6.2" rx="1.2" fill="#F59E0B" />
        </svg>
      );

    // === Internal Browser (Windows 11 Fluent ocean-wave globe, distinct from Chrome) ===
    case 'browser':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="br-base" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#38BDF8" />
              <stop offset="0.55" stopColor="#0284C7" />
              <stop offset="1" stopColor="#1D4ED8" />
            </linearGradient>
            <linearGradient id="br-wave" x1="12" y1="8" x2="42" y2="30" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#5EEAD4" />
              <stop offset="1" stopColor="#38BDF8" />
            </linearGradient>
          </defs>
          <circle cx="24" cy="24" r="19" fill="url(#br-base)" />
          <path d="M8.5 28.5c2 9 11 14.5 20.2 13 9-1.5 14.8-9.5 14.2-17.8-.4-6.2-5-11.2-11.2-11.2-5.5 0-9.6 3.5-9.6 8.3 0 3.7 2.5 6.4 6 6.4 2.4 0 4.4-1.2 5.2-3.2-1.8 4.4-6.4 7.3-11.6 7-7.4-.4-12.5-6.2-13-13.2-.2 3.4-.3 7.2 0 10.7Z" fill="url(#br-wave)" opacity="0.92" />
          <circle cx="24" cy="24" r="7.5" fill="#0C4A6E" fillOpacity="0.65" />
          <circle cx="24" cy="24" r="5" fill="#E0F2FE" fillOpacity="0.9" />
        </svg>
      );
    case 'runtime':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <path d="M24 6 42 15 24 24 6 15 24 6Z" fill="#60A5FA" />
          <path d="M6 24l18 9 18-9" fill="none" stroke="#818CF8" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M6 33l18 9 18-9" fill="none" stroke="#A78BFA" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'apk':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect x="8" y="10" width="32" height="30" rx="5" fill="#10B981" />
          <path d="M18 19a6 6 0 0 1 12 0" fill="#D1FAE5" />
          <circle cx="21" cy="16.5" r="1.1" fill="#065F46" />
          <circle cx="27" cy="16.5" r="1.1" fill="#065F46" />
          <rect x="16" y="21" width="16" height="12" rx="2.5" fill="#D1FAE5" />
        </svg>
      );
    case 'gpu':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect x="10" y="10" width="28" height="28" rx="4" fill="#4F46E5" />
          <rect x="17" y="17" width="14" height="14" rx="2" fill="#C4B5FD" />
          <path d="M17 5v5M24 5v5M31 5v5M17 38v5M24 38v5M31 38v5M5 17h5M5 24h5M5 31h5M38 17h5M38 24h5M38 31h5" stroke="#818CF8" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case 'architecture':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <circle cx="14" cy="12" r="5" fill="#06B6D4" />
          <circle cx="34" cy="16" r="5" fill="#3B82F6" />
          <circle cx="14" cy="36" r="5" fill="#8B5CF6" />
          <path d="M14 17v14M19 13l10 2M19 34l10-14" stroke="#93C5FD" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'sysinfo':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <rect x="6" y="9" width="36" height="30" rx="5" fill="#1E293B" stroke="#38BDF8" strokeWidth="2" />
          <path d="M14 19l6 5-6 5M24 29h10" fill="none" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'gaming':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="gm-body" x1="6" y1="12" x2="42" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#1E1B4B" />
              <stop offset="1" stopColor="#090A1C" />
            </linearGradient>
            <linearGradient id="gm-glow" x1="8" y1="12" x2="40" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#A855F7" />
              <stop offset="0.55" stopColor="#6366F1" />
              <stop offset="1" stopColor="#38BDF8" />
            </linearGradient>
          </defs>
          <path
            d="M15 14h18c5.5 0 9.5 4.2 10.6 10.2l1.2 6.8c.7 3.9-2.2 7.5-6.1 7.5-2.1 0-4.1-1-5.3-2.8l-2.1-3.1c-.6-.9-1.6-1.4-2.6-1.4h-9.4c-1 0-2 .5-2.6 1.4l-2.1 3.1a6.4 6.4 0 0 1-5.3 2.8c-3.9 0-6.8-3.6-6.1-7.5l1.2-6.8C5.5 18.2 9.5 14 15 14Z"
            fill="url(#gm-body)"
            stroke="url(#gm-glow)"
            strokeWidth="2.2"
          />
          <path d="M15.5 21v7M12 24.5h7" stroke="#E2E8F0" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="32.5" cy="21.5" r="1.9" fill="#C084FC" />
          <circle cx="36" cy="24.8" r="1.9" fill="#38BDF8" />
          <circle cx="32.5" cy="28" r="1.9" fill="#818CF8" />
          <circle cx="29" cy="24.8" r="1.9" fill="#E0F2FE" />
        </svg>
      );
  }
}
