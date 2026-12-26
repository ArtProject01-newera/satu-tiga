import type { ControllerGlyphLayout, ControllerInputKey } from '../../../utils/gamepadEngine';

interface ControllerVisualizerSvgProps {
  glyphLayout: ControllerGlyphLayout;
  pressedButtons: ReadonlySet<ControllerInputKey>;
  leftStick: { x: number; y: number };
  rightStick: { x: number; y: number };
  leftTrigger: number;
  rightTrigger: number;
  onPressToggle?: (key: ControllerInputKey, pressed: boolean) => void;
}

export function ControllerVisualizerSvg({
  glyphLayout,
  pressedButtons,
  leftStick,
  rightStick,
  leftTrigger,
  rightTrigger,
  onPressToggle,
}: ControllerVisualizerSvgProps) {
  const isPs = glyphLayout === 'playstation';
  const activeFill = '#DC2626';
  const activeStroke = '#FCA5A5';
  const baseFill = '#1E2230';
  const baseStroke = '#394158';

  const btnStyle = (key: ControllerInputKey) => {
    const active = pressedButtons.has(key);
    return {
      fill: active ? activeFill : baseFill,
      stroke: active ? activeStroke : baseStroke,
      strokeWidth: active ? 2 : 1.25,
      className: onPressToggle ? 'cursor-pointer transition-colors duration-100' : 'transition-colors duration-100',
    };
  };

  const bind = (key: ControllerInputKey) =>
    onPressToggle
      ? {
          onPointerDown: () => onPressToggle(key, true),
          onPointerUp: () => onPressToggle(key, false),
          onPointerLeave: () => onPressToggle(key, false),
        }
      : {};

  const lsX = 166 + leftStick.x * 16;
  const lsY = 178 + leftStick.y * 16;
  const rsX = 294 + rightStick.x * 16;
  const rsY = 178 + rightStick.y * 16;

  return (
    <svg
      viewBox="0 0 460 280"
      className="w-full h-auto max-h-[290px] select-none"
      role="img"
      aria-label="Visual controller live input monitor"
    >
      <defs>
        <linearGradient id="nex-pad-shell" x1="80" y1="60" x2="380" y2="260" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#1A1E2B" />
          <stop offset="0.55" stopColor="#11141E" />
          <stop offset="1" stopColor="#090B11" />
        </linearGradient>
        <linearGradient id="nex-pad-grip" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#262B3D" />
          <stop offset="1" stopColor="#0D1018" />
        </linearGradient>
      </defs>

      {/* L2 / R2 analog trigger pressure bars */}
      <g>
        <rect x="82" y="20" width="76" height="22" rx="7" {...btnStyle('L2')} {...bind('L2')} />
        <rect
          x="84"
          y="36"
          width={Math.max(0, Math.min(1, leftTrigger)) * 72}
          height="4"
          rx="2"
          fill="#E11D48"
        />
        <text x="120" y="34" textAnchor="middle" fill="#E2E8F0" fontSize="10" fontWeight="600" pointerEvents="none">
          {isPs ? 'L2' : 'LT / L2'}
        </text>
      </g>
      <g>
        <rect x="302" y="20" width="76" height="22" rx="7" {...btnStyle('R2')} {...bind('R2')} />
        <rect
          x="304"
          y="36"
          width={Math.max(0, Math.min(1, rightTrigger)) * 72}
          height="4"
          rx="2"
          fill="#E11D48"
        />
        <text x="340" y="34" textAnchor="middle" fill="#E2E8F0" fontSize="10" fontWeight="600" pointerEvents="none">
          {isPs ? 'R2' : 'RT / R2'}
        </text>
      </g>

      {/* L1 / R1 bumpers */}
      <g>
        <rect x="78" y="48" width="84" height="20" rx="8" {...btnStyle('L1')} {...bind('L1')} />
        <text x="120" y="61" textAnchor="middle" fill="#F1F5F9" fontSize="10" fontWeight="600" pointerEvents="none">
          {isPs ? 'L1' : 'LB / L1'}
        </text>
      </g>
      <g>
        <rect x="298" y="48" width="84" height="20" rx="8" {...btnStyle('R1')} {...bind('R1')} />
        <text x="340" y="61" textAnchor="middle" fill="#F1F5F9" fontSize="10" fontWeight="600" pointerEvents="none">
          {isPs ? 'R1' : 'RB / R1'}
        </text>
      </g>

      {/* Main sculpted controller body */}
      <path
        d="M126 70 H334 C378 70 412 108 424 168 L430 210 C434 238 412 260 384 260 C366 260 352 248 342 232 L322 200 H138 L118 232 C108 248 94 260 76 260 C48 260 26 238 30 210 L36 168 C48 108 82 70 126 70 Z"
        fill="url(#nex-pad-shell)"
        stroke="#2E354A"
        strokeWidth="1.6"
      />
      {/* Crimson edge accents along inner contour */}
      <path
        d="M150 74 H310"
        stroke="#DC2626"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.7"
      />
      <rect x="190" y="88" width="80" height="36" rx="8" fill="#151925" stroke="#283044" strokeWidth="1" />

      {/* System buttons: Select / Share, Home / PS, Start / Options */}
      <g>
        <rect x="166" y="102" width="16" height="10" rx="4" {...btnStyle('SELECT')} {...bind('SELECT')} />
        <text x="174" y="96" textAnchor="middle" fill="#94A3B8" fontSize="8" pointerEvents="none">
          {isPs ? 'SHR' : 'SEL'}
        </text>
      </g>
      <g>
        <circle cx="230" cy="134" r="12" {...btnStyle('HOME')} {...bind('HOME')} />
        <text x="230" y="138" textAnchor="middle" fill="#F8FAFC" fontSize="8" fontWeight="700" pointerEvents="none">
          {isPs ? 'PS' : 'NX'}
        </text>
      </g>
      <g>
        <rect x="278" y="102" width="16" height="10" rx="4" {...btnStyle('START')} {...bind('START')} />
        <text x="286" y="96" textAnchor="middle" fill="#94A3B8" fontSize="8" pointerEvents="none">
          {isPs ? 'OPT' : 'STR'}
        </text>
      </g>

      {/* D-Pad cluster */}
      <g>
        <rect x="108" y="108" width="22" height="22" rx="4" {...btnStyle('DPAD_UP')} {...bind('DPAD_UP')} />
        <rect x="108" y="152" width="22" height="22" rx="4" {...btnStyle('DPAD_DOWN')} {...bind('DPAD_DOWN')} />
        <rect x="86" y="130" width="22" height="22" rx="4" {...btnStyle('DPAD_LEFT')} {...bind('DPAD_LEFT')} />
        <rect x="130" y="130" width="22" height="22" rx="4" {...btnStyle('DPAD_RIGHT')} {...bind('DPAD_RIGHT')} />
        <rect x="108" y="130" width="22" height="22" fill="#141823" />
      </g>

      {/* Face buttons (PlayStation vs Xbox glyphs) */}
      <g>
        <circle cx="342" cy="112" r="14" {...btnStyle('BTN_Y')} {...bind('BTN_Y')} />
        <text x="342" y="116" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="700" pointerEvents="none">
          {isPs ? '△' : 'Y'}
        </text>
      </g>
      <g>
        <circle cx="372" cy="138" r="14" {...btnStyle('BTN_B')} {...bind('BTN_B')} />
        <text x="372" y="142" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="700" pointerEvents="none">
          {isPs ? '○' : 'B'}
        </text>
      </g>
      <g>
        <circle cx="312" cy="138" r="14" {...btnStyle('BTN_X')} {...bind('BTN_X')} />
        <text x="312" y="142" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="700" pointerEvents="none">
          {isPs ? '□' : 'X'}
        </text>
      </g>
      <g>
        <circle cx="342" cy="164" r="14" {...btnStyle('BTN_A')} {...bind('BTN_A')} />
        <text x="342" y="168" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="700" pointerEvents="none">
          {isPs ? '✕' : 'A'}
        </text>
      </g>

      {/* Left Analog Stick (L3) */}
      <g>
        <circle cx="166" cy="178" r="28" fill="url(#nex-pad-grip)" stroke="#2F374D" strokeWidth="1.4" />
        <circle cx={lsX} cy={lsY} r="17" {...btnStyle('L3')} {...bind('L3')} />
        <circle cx={lsX} cy={lsY} r="7" fill="none" stroke="#64748B" strokeWidth="1" opacity="0.6" pointerEvents="none" />
        <text x="166" y="220" textAnchor="middle" fill="#94A3B8" fontSize="9" pointerEvents="none">
          L / L3
        </text>
      </g>

      {/* Right Analog Stick (R3) */}
      <g>
        <circle cx="294" cy="178" r="28" fill="url(#nex-pad-grip)" stroke="#2F374D" strokeWidth="1.4" />
        <circle cx={rsX} cy={rsY} r="17" {...btnStyle('R3')} {...bind('R3')} />
        <circle cx={rsX} cy={rsY} r="7" fill="none" stroke="#64748B" strokeWidth="1" opacity="0.6" pointerEvents="none" />
        <text x="294" y="220" textAnchor="middle" fill="#94A3B8" fontSize="9" pointerEvents="none">
          R / R3
        </text>
      </g>
    </svg>
  );
}
