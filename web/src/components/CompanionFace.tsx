interface CompanionFaceProps {
  name: string;
}

interface CompanionLook {
  id: string;
  skin: [string, string, string];
  hair: [string, string];
  shoulders: [string, string];
  accent: string;
  brow: string;
  lip: string;
  eye: string;
  accessory: 'star' | 'glasses' | 'flower' | 'headphones';
}

const LOOKS: CompanionLook[] = [
  {
    id: 'ember',
    skin: ['#ffd9c4', '#f3b392', '#dd8f77'],
    hair: ['#4b2f62', '#1c1428'],
    shoulders: ['#3b2a55', '#181322'],
    accent: '#ff5d8f',
    brow: '#3a244e',
    lip: '#7c2f45',
    eye: '#382544',
    accessory: 'star',
  },
  {
    id: 'ocean',
    skin: ['#f6d3b8', '#e8b38f', '#cf8f6e'],
    hair: ['#24425f', '#101a2a'],
    shoulders: ['#1f3a54', '#0e1724'],
    accent: '#8fe3c8',
    brow: '#1c3145',
    lip: '#7a2f45',
    eye: '#223247',
    accessory: 'glasses',
  },
  {
    id: 'sunset',
    skin: ['#ffe0c7', '#f4bd93', '#de9871'],
    hair: ['#7d3b2a', '#3e1a18'],
    shoulders: ['#5a2f3f', '#24131e'],
    accent: '#ffc46b',
    brow: '#4a2219',
    lip: '#7c2f45',
    eye: '#3b2033',
    accessory: 'flower',
  },
  {
    id: 'mint',
    skin: ['#e8c3a5', '#cf9d7d', '#b17c5c'],
    hair: ['#1f3b35', '#0c1a17'],
    shoulders: ['#1e3f3a', '#0c1c1a'],
    accent: '#a99bff',
    brow: '#1b2f2a',
    lip: '#743047',
    eye: '#1d2c2a',
    accessory: 'headphones',
  },
];

function hashName(name: string): number {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) >>> 0;
  }
  return hash;
}

export function companionLook(name: string): CompanionLook {
  return LOOKS[hashName(name.trim().toLowerCase()) % LOOKS.length];
}

function monogramFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'A';
  const letters = parts.map((part) => part[0]).join('');
  return letters.slice(0, 2).toUpperCase();
}

/**
 * Distinct 2D persona illustration for personas without a photo: each name maps to its own
 * palette, hair colour, accessory and monogram so Nova, Vera, Lyra or a custom character look
 * different on stage. Motion is driven only while the persona is listening or talking.
 */
export function CompanionFace({ name }: CompanionFaceProps) {
  const look = companionLook(name);
  const safeId = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'persona';
  const monogram = monogramFor(name);
  return (
    <svg
      className="companion-face"
      data-look={look.id}
      data-accessory={look.accessory}
      viewBox="0 0 240 240"
      role="img"
      aria-label={`Illustrated companion face for ${name}`}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <radialGradient id={`companion-halo-${safeId}`} cx="50%" cy="42%" r="58%">
          <stop offset="0%" stopColor={look.accent} stopOpacity="0.34" />
          <stop offset="55%" stopColor="#8f7dff" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#0e0c15" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`companion-face-${safeId}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={look.skin[0]} />
          <stop offset="55%" stopColor={look.skin[1]} />
          <stop offset="100%" stopColor={look.skin[2]} />
        </linearGradient>
        <linearGradient id={`companion-hair-${safeId}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={look.hair[0]} />
          <stop offset="100%" stopColor={look.hair[1]} />
        </linearGradient>
        <linearGradient id={`companion-shoulders-${safeId}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={look.shoulders[0]} />
          <stop offset="100%" stopColor={look.shoulders[1]} />
        </linearGradient>
      </defs>
      <circle cx="120" cy="112" r="112" fill={`url(#companion-halo-${safeId})`} />
      <path
        d="M34 238 C44 198 80 182 120 182 C160 182 196 198 206 238 Z"
        fill={`url(#companion-shoulders-${safeId})`}
      />
      <rect x="106" y="158" width="28" height="34" rx="13" fill={look.skin[2]} />
      <circle cx="55" cy="116" r="11" fill={look.skin[1]} />
      <circle cx="185" cy="116" r="11" fill={look.skin[1]} />

      <g className="companion-head">
        <path
          d="M54 102 C50 48 86 26 120 26 C156 26 190 48 186 104 C174 78 154 64 120 64 C86 64 66 78 54 102 Z"
          fill={`url(#companion-hair-${safeId})`}
        />
        <ellipse cx="120" cy="112" rx="62" ry="68" fill={`url(#companion-face-${safeId})`} />
        <path
          d="M62 92 C76 72 96 66 118 66 C104 76 88 86 78 106 Z"
          fill={look.hair[1]}
          opacity="0.5"
        />

        <g className="companion-eye companion-eye-left">
          <ellipse cx="95" cy="112" rx="14" ry="15" fill="#fff8f4" />
          <g className="companion-pupil">
            <circle cx="95" cy="113" r="7.5" fill={look.eye} />
            <circle cx="95" cy="113" r="3.2" fill="#160d1f" />
            <circle cx="97.5" cy="109.5" r="2.2" fill="#ffffff" />
          </g>
        </g>
        <g className="companion-eye companion-eye-right">
          <ellipse cx="145" cy="112" rx="14" ry="15" fill="#fff8f4" />
          <g className="companion-pupil">
            <circle cx="145" cy="113" r="7.5" fill={look.eye} />
            <circle cx="145" cy="113" r="3.2" fill="#160d1f" />
            <circle cx="147.5" cy="109.5" r="2.2" fill="#ffffff" />
          </g>
        </g>

        <path
          className="companion-brow companion-brow-left"
          d="M80 92 Q94 84 109 89"
          fill="none"
          stroke={look.brow}
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          className="companion-brow companion-brow-right"
          d="M131 89 Q146 84 160 92"
          fill="none"
          stroke={look.brow}
          strokeWidth="4.5"
          strokeLinecap="round"
        />

        <ellipse
          className="companion-cheek companion-cheek-left"
          cx="80"
          cy="140"
          rx="12"
          ry="6.5"
          fill={look.accent}
          opacity="0.32"
        />
        <ellipse
          className="companion-cheek companion-cheek-right"
          cx="160"
          cy="140"
          rx="12"
          ry="6.5"
          fill={look.accent}
          opacity="0.32"
        />
        <path
          d="M119 124 Q114 135 121 137"
          fill="none"
          stroke={look.skin[2]}
          strokeWidth="3"
          strokeLinecap="round"
        />

        <path
          className="companion-mouth-smile"
          d="M96 150 Q120 172 144 150"
          fill="none"
          stroke={look.lip}
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          className="companion-mouth-calm"
          d="M101 157 Q120 151 139 157"
          fill="none"
          stroke={look.lip}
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
          stroke={look.lip}
          strokeWidth="3"
        />

        {look.accessory === 'glasses' && (
          <g fill="none" stroke={look.accent} strokeWidth="3" opacity="0.95">
            <circle cx="95" cy="112" r="20" />
            <circle cx="145" cy="112" r="20" />
            <path d="M115 112 H125 M75 112 L60 118 M165 112 L180 118" strokeLinecap="round" />
          </g>
        )}
        {look.accessory === 'star' && (
          <path
            d="M178 58 l5 10 11 2 -8 8 2 11 -10 -5 -10 5 2 -11 -8 -8 11 -2z"
            fill={look.accent}
            stroke="#fff"
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />
        )}
        {look.accessory === 'flower' && (
          <g>
            <circle cx="176" cy="56" r="7" fill={look.accent} />
            <circle cx="188" cy="62" r="7" fill={look.accent} />
            <circle cx="181" cy="72" r="7" fill={look.accent} />
            <circle cx="170" cy="68" r="7" fill={look.accent} />
            <circle cx="179" cy="65" r="5" fill="#ffc46b" />
          </g>
        )}
        {look.accessory === 'headphones' && (
          <g>
            <path
              d="M52 108 C54 46 90 22 120 22 C150 22 186 46 188 108"
              fill="none"
              stroke={look.accent}
              strokeWidth="7"
              strokeLinecap="round"
            />
            <rect x="38" y="92" width="22" height="42" rx="11" fill={look.accent} />
            <rect x="180" y="92" width="22" height="42" rx="11" fill={look.accent} />
          </g>
        )}
      </g>

      <g>
        <circle cx="204" cy="46" r="21" fill={look.accent} fillOpacity="0.92" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.4" />
        <text
          x="204"
          y="52.5"
          textAnchor="middle"
          fontFamily="Georgia, 'Times New Roman', serif"
          fontSize={monogram.length > 1 ? 16 : 19}
          fontWeight="700"
          fill="#1a1014"
        >
          {monogram}
        </text>
      </g>
    </svg>
  );
}
