interface CompanionFaceProps {
  name: string;
}

/**
 * Original lightweight 2D companion stage for personas without a photo (plan H3).
 * Pure inline SVG + CSS animations (blink, gaze drift, talking mouth, emotion brows/cheeks);
 * driven by the existing presence-card speaking/thinking/emotion classes and side-channel.
 */
export function CompanionFace({ name }: CompanionFaceProps) {
  return (
    <svg
      className="companion-face"
      viewBox="0 0 240 240"
      role="img"
      aria-label={`Illustrated companion face for ${name}`}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <radialGradient id="companion-halo" cx="50%" cy="42%" r="58%">
          <stop offset="0%" stopColor="#ff9fbe" stopOpacity="0.35" />
          <stop offset="55%" stopColor="#8f7dff" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#0e0c15" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="companion-face" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffd9c4" />
          <stop offset="55%" stopColor="#f3b392" />
          <stop offset="100%" stopColor="#dd8f77" />
        </linearGradient>
        <linearGradient id="companion-hair" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4b2f62" />
          <stop offset="100%" stopColor="#1c1428" />
        </linearGradient>
        <linearGradient id="companion-shoulders" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3b2a55" />
          <stop offset="100%" stopColor="#181322" />
        </linearGradient>
      </defs>
      <circle cx="120" cy="112" r="112" fill="url(#companion-halo)" />
      <path
        d="M34 238 C44 198 80 182 120 182 C160 182 196 198 206 238 Z"
        fill="url(#companion-shoulders)"
      />
      <rect x="106" y="158" width="28" height="34" rx="13" fill="#e39b82" />
      <circle cx="55" cy="116" r="11" fill="#e9a68a" />
      <circle cx="185" cy="116" r="11" fill="#e9a68a" />

      <g className="companion-head">
        <path
          d="M54 102 C50 48 86 26 120 26 C156 26 190 48 186 104 C174 78 154 64 120 64 C86 64 66 78 54 102 Z"
          fill="url(#companion-hair)"
        />
        <ellipse cx="120" cy="112" rx="62" ry="68" fill="url(#companion-face)" />
        <path
          d="M62 92 C76 72 96 66 118 66 C104 76 88 86 78 106 Z"
          fill="#3a244e"
          opacity="0.55"
        />

        <g className="companion-eye companion-eye-left">
          <ellipse cx="95" cy="112" rx="14" ry="15" fill="#fff8f4" />
          <g className="companion-pupil">
            <circle cx="95" cy="113" r="7.5" fill="#382544" />
            <circle cx="95" cy="113" r="3.2" fill="#160d1f" />
            <circle cx="97.5" cy="109.5" r="2.2" fill="#ffffff" />
          </g>
        </g>
        <g className="companion-eye companion-eye-right">
          <ellipse cx="145" cy="112" rx="14" ry="15" fill="#fff8f4" />
          <g className="companion-pupil">
            <circle cx="145" cy="113" r="7.5" fill="#382544" />
            <circle cx="145" cy="113" r="3.2" fill="#160d1f" />
            <circle cx="147.5" cy="109.5" r="2.2" fill="#ffffff" />
          </g>
        </g>

        <path
          className="companion-brow companion-brow-left"
          d="M80 92 Q94 84 109 89"
          fill="none"
          stroke="#3a244e"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          className="companion-brow companion-brow-right"
          d="M131 89 Q146 84 160 92"
          fill="none"
          stroke="#3a244e"
          strokeWidth="4.5"
          strokeLinecap="round"
        />

        <ellipse
          className="companion-cheek companion-cheek-left"
          cx="80"
          cy="140"
          rx="12"
          ry="6.5"
          fill="#ff6f96"
          opacity="0.32"
        />
        <ellipse
          className="companion-cheek companion-cheek-right"
          cx="160"
          cy="140"
          rx="12"
          ry="6.5"
          fill="#ff6f96"
          opacity="0.32"
        />
        <path
          d="M119 124 Q114 135 121 137"
          fill="none"
          stroke="#c67b64"
          strokeWidth="3"
          strokeLinecap="round"
        />

        <path
          className="companion-mouth-smile"
          d="M96 150 Q120 172 144 150"
          fill="none"
          stroke="#7c2f45"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          className="companion-mouth-calm"
          d="M101 157 Q120 151 139 157"
          fill="none"
          stroke="#7c2f45"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <ellipse
          className="companion-mouth-talk"
          cx="120"
          cy="155"
          rx="15"
          ry="8"
          fill="#5c1f32"
          stroke="#7c2f45"
          strokeWidth="3"
        />
      </g>
    </svg>
  );
}
