interface NexoraLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export function NexoraLogo({ size = 'md', className = '' }: NexoraLogoProps) {
  const dim =
    size === 'sm'
      ? 'w-5 h-5'
      : size === 'lg'
        ? 'w-12 h-12'
        : size === 'xl'
          ? 'w-20 h-20'
          : 'w-7 h-7';

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={`${dim} shrink-0 drop-shadow-[0_0_12px_rgba(99,102,241,0.55)] ${className}`}
    >
      <defs>
        <linearGradient id="nexoraGradA" x1="8" y1="54" x2="54" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="48%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#A855F7" />
        </linearGradient>
        <linearGradient id="nexoraGradB" x1="16" y1="8" x2="50" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>
      </defs>
      <path
        d="M11 50L19 14H28L20 50H11Z"
        fill="url(#nexoraGradA)"
      />
      <path
        d="M36 50L44 14H53L45 50H36Z"
        fill="url(#nexoraGradB)"
      />
      <path
        d="M19 14H28.5L45 50H35.5L19 14Z"
        fill="url(#nexoraGradA)"
      />
    </svg>
  );
}
