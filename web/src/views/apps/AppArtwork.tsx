import { useId } from 'react';

/**
 * Decorative in-card artwork for each Avatar App. Pure inline SVG + CSS animation,
 * no external images or cloud assets, so previews stay local and instant.
 */
export function AppArtwork({ appId, featured = false }: { appId: string; featured?: boolean }) {
  const uid = useId().replace(/:/g, '');
  const grad = (name: string, stops: [string, string, string?]) => (
    <linearGradient id={`${uid}-${name}`} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor={stops[0]} />
      <stop offset="0.56" stopColor={stops[1]} />
      {stops[2] && <stop offset="1" stopColor={stops[2]} />}
    </linearGradient>
  );
  const glow = (name: string, color: string, opacity = 0.55) => (
    <radialGradient id={`${uid}-${name}`}>
      <stop offset="0" stopColor={color} stopOpacity={opacity} />
      <stop offset="1" stopColor={color} stopOpacity="0" />
    </radialGradient>
  );
  const common = (
    <defs>
      {grad('a', ['#b8a7ff', '#ff5d8f', '#7bd6ff'])}
      {grad('b', ['#ffc46b', '#ff5d8f', '#a99bff'])}
      {grad('c', ['#7bd6ff', '#8fe3c8', '#a99bff'])}
      {grad('d', ['#ff7da5', '#ffc46b', '#a99bff'])}
      {glow('violet', '#a99bff')}
      {glow('rose', '#ff5d8f')}
      {glow('cyan', '#7bd6ff')}
      {glow('mint', '#8fe3c8')}
      {glow('gold', '#ffc46b')}
    </defs>
  );

  if (appId === 'imagine') {
    return (
      <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="apps-art-svg">
        {common}
        <rect width="400" height="260" fill="#130d1d" />
        <circle cx="310" cy="40" r="150" fill={`url(#${uid}-violet)`} />
        <circle cx="80" cy="200" r="140" fill={`url(#${uid}-cyan)`} opacity="0.55" />
        <g className="art-float">
          <rect x="46" y="40" width="138" height="88" rx="14" fill={`url(#${uid}-a)`} opacity="0.92" />
          <rect x="52" y="46" width="126" height="76" rx="10" fill="#1b1230" opacity="0.42" />
          <circle cx="100" cy="78" r="22" fill="#fff" opacity="0.2" />
        </g>
        <g className="art-float art-delay">
          <rect x="214" y="28" width="132" height="84" rx="14" fill={`url(#${uid}-b)`} opacity="0.9" />
          <path d="M240 92l26-28 22 20 18-16 20 24z" fill="#1b1230" opacity="0.35" />
        </g>
        <g className="art-float art-delay-2">
          <rect x="78" y="146" width="126" height="78" rx="14" fill={`url(#${uid}-c)`} opacity="0.86" />
          <circle cx="118" cy="178" r="18" fill="#190f26" opacity="0.35" />
        </g>
        <rect x="232" y="142" width="118" height="82" rx="14" fill={`url(#${uid}-d)`} opacity="0.78" />
        <path d="M254 184c14-20 26-20 40 0s26 20 38 0" fill="none" stroke="#1a0d20" strokeWidth="5" strokeLinecap="round" opacity="0.48" />
        <circle cx="338" cy="46" r="12" fill="#fff" opacity="0.22" className="art-pulse" />
        {featured && <text x="30" y="236" fill="#fbf2e8" fontSize="11" opacity="0.45" letterSpacing="0.18em">LOCAL IMAGE MODEL</text>}
      </svg>
    );
  }

  if (appId === 'photo-clip') {
    return (
      <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="apps-art-svg">
        {common}
        <rect width="400" height="260" fill="#0d1420" />
        <circle cx="290" cy="150" r="150" fill={`url(#${uid}-rose)`} opacity="0.55" />
        <circle cx="80" cy="50" r="120" fill={`url(#${uid}-cyan)`} opacity="0.45" />
        <defs>
          <pattern id={`${uid}-check`} width="22" height="22" patternUnits="userSpaceOnUse">
            <rect width="22" height="22" fill="#1b2334" />
            <rect width="11" height="11" fill="#2a3750" />
            <rect x="11" y="11" width="11" height="11" fill="#2a3750" />
          </pattern>
        </defs>
        <rect x="56" y="48" width="172" height="160" rx="18" fill={`url(#${uid}-check)`} stroke="rgba(255,255,255,0.18)" />
        <path d="M96 166c18-48 40-70 62-58 21 11 18 37 42 33 18-3 20-22 34-28v74H96z" fill={`url(#${uid}-a)`} />
        <circle cx="160" cy="44" r="34" fill="#fbf2e8" opacity="0.86" />
        <rect x="252" y="92" width="18" height="76" rx="9" fill="#fff" opacity="0.4" className="art-slide" />
        <rect x="286" y="66" width="52" height="112" rx="16" fill={`url(#${uid}-d)`} opacity="0.88" />
        <path d="M296 120h32M296 138h22" stroke="#1a0d20" strokeWidth="5" strokeLinecap="round" opacity="0.55" />
        <path d="M214 128h44" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.45" />
      </svg>
    );
  }

  if (appId === 'talk') {
    return (
      <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="apps-art-svg">
        {common}
        <rect width="400" height="260" fill="#160f1d" />
        <circle cx="96" cy="60" r="130" fill={`url(#${uid}-rose)`} opacity="0.55" />
        <circle cx="310" cy="200" r="140" fill={`url(#${uid}-gold)`} opacity="0.45" />
        <circle cx="132" cy="106" r="52" fill={`url(#${uid}-b)`} opacity="0.92" />
        <path d="M60 238c12-54 42-78 74-78s58 24 70 78z" fill="#2a1730" stroke="rgba(255,255,255,0.16)" />
        <g className="art-wave" fill="none" strokeLinecap="round">
          <path d="M214 112c18-18 36-18 54 0s36 18 54 0 36-18 54 0" stroke="#ffc46b" strokeWidth="4" opacity="0.85" />
          <path d="M230 138c16-14 30-14 46 0s30 14 46 0 30-14 46 0" stroke="#ff7da5" strokeWidth="4" opacity="0.7" />
          <path d="M244 164c12-10 24-10 36 0s24 10 36 0" stroke="#b8a7ff" strokeWidth="4" opacity="0.6" />
        </g>
        <g className="art-bars">
          <rect x="288" y="62" width="6" height="24" rx="3" fill="#fff" opacity="0.6" />
          <rect x="302" y="50" width="6" height="44" rx="3" fill="#fff" opacity="0.45" />
          <rect x="316" y="66" width="6" height="28" rx="3" fill="#fff" opacity="0.35" />
        </g>
        <circle cx="340" cy="112" r="8" fill="#ffc46b" className="art-pulse" />
      </svg>
    );
  }

  if (appId === 'present') {
    return (
      <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="apps-art-svg">
        {common}
        <rect width="400" height="260" fill="#101b1a" />
        <circle cx="300" cy="60" r="140" fill={`url(#${uid}-mint)`} opacity="0.55" />
        <circle cx="60" cy="220" r="130" fill={`url(#${uid}-gold)`} opacity="0.35" />
        <path d="M30 220L190 80l180 140z" fill="#8fe3c8" opacity="0.12" />
        <g className="art-float">
          <rect x="116" y="42" width="198" height="112" rx="12" fill="#1a2c2b" stroke="rgba(255,255,255,0.22)" />
          <rect x="128" y="54" width="174" height="88" rx="8" fill={`url(#${uid}-c)`} opacity="0.8" />
          <circle cx="170" cy="94" r="18" fill="#fff" opacity="0.28" />
          <path d="M206 84h70M206 100h52M206 116h60" stroke="#0f1f1f" strokeWidth="6" strokeLinecap="round" opacity="0.45" />
        </g>
        <rect x="144" y="164" width="150" height="72" rx="12" fill="#162220" stroke="rgba(255,255,255,0.12)" />
        <path d="M162 190h80M162 206h48" stroke="#8fe3c8" strokeWidth="6" strokeLinecap="round" opacity="0.55" />
        <path d="M314 150l20 30-14 2 8 22-10 4-8-22-10 10z" fill="#fbf2e8" opacity="0.85" className="art-float art-delay" />
      </svg>
    );
  }

  if (appId === 'animate') {
    return (
      <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="apps-art-svg">
        {common}
        <rect width="400" height="260" fill="#1a1220" />
        <circle cx="310" cy="50" r="140" fill={`url(#${uid}-gold)`} opacity="0.45" />
        <circle cx="80" cy="200" r="140" fill={`url(#${uid}-rose)`} opacity="0.6" />
        <g className="art-float">
          <rect x="52" y="54" width="150" height="112" rx="14" fill={`url(#${uid}-d)`} opacity="0.34" transform="rotate(-8 127 110)" />
          <rect x="90" y="64" width="150" height="112" rx="14" fill={`url(#${uid}-b)`} opacity="0.55" transform="rotate(-3 165 120)" />
          <rect x="132" y="76" width="160" height="118" rx="16" fill={`url(#${uid}-a)`} opacity="0.92" />
          <circle cx="188" cy="122" r="24" fill="#1c1126" opacity="0.45" />
          <path d="M164 170c12-26 30-34 48-24s26 26 46 12" fill="none" stroke="#1c1126" strokeWidth="6" strokeLinecap="round" opacity="0.45" />
        </g>
        <path d="M92 220c36-34 74-48 112-54 50-8 90-4 130 20" fill="none" stroke="#ffc46b" strokeWidth="3" strokeDasharray="6 8" opacity="0.75" className="art-dash" />
        <rect x="300" y="52" width="72" height="26" rx="8" fill="#120b1a" stroke="rgba(255,255,255,0.16)" />
        <circle cx="318" cy="65" r="4" fill="#ffc46b" />
        <circle cx="334" cy="65" r="4" fill="#ff7da5" />
        <circle cx="350" cy="65" r="4" fill="#a99bff" />
      </svg>
    );
  }

  if (appId === 'look') {
    return (
      <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="apps-art-svg">
        {common}
        <rect width="400" height="260" fill="#0d1b1a" />
        <circle cx="100" cy="70" r="140" fill={`url(#${uid}-mint)`} opacity="0.48" />
        <circle cx="310" cy="200" r="140" fill={`url(#${uid}-cyan)`} opacity="0.5" />
        <rect x="102" y="30" width="196" height="200" rx="26" fill="#142527" stroke="rgba(255,255,255,0.14)" />
        <path d="M142 154c4-48 22-78 58-78s54 30 58 78c-18 34-38 50-58 50s-40-16-58-50z" fill={`url(#${uid}-c)`} opacity="0.82" />
        <g fill="none" stroke="#e8fff6" strokeWidth="2" opacity="0.65" className="art-pulse">
          <path d="M160 122l24-10 24 10 24-10 24 10" />
          <path d="M160 126l8 22M200 112v42M240 126l-8 22" />
          <circle cx="176" cy="132" r="4" />
          <circle cx="224" cy="132" r="4" />
        </g>
        <g className="art-swatches">
          <rect x="296" y="74" width="56" height="18" rx="9" fill="#8fe3c8" opacity="0.85" />
          <rect x="306" y="102" width="46" height="18" rx="9" fill="#7bd6ff" opacity="0.7" />
          <rect x="296" y="130" width="50" height="18" rx="9" fill="#ffc46b" opacity="0.65" />
        </g>
        <path d="M74 78c18-12 34-12 50 0" fill="none" stroke="#8fe3c8" strokeWidth="4" strokeLinecap="round" opacity="0.55" className="art-dash" />
      </svg>
    );
  }

  if (appId === 'sing') {
    return (
      <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="apps-art-svg">
        {common}
        <rect width="400" height="260" fill="#1b1021" />
        <circle cx="300" cy="60" r="140" fill={`url(#${uid}-rose)`} opacity="0.6" />
        <circle cx="80" cy="210" r="130" fill={`url(#${uid}-gold)`} opacity="0.38" />
        <path d="M34 172c42-90 82 42 122-34s74 46 116-28 62 12 94-20" fill="none" stroke={`url(#${uid}-d)`} strokeWidth="12" strokeLinecap="round" opacity="0.95" className="art-dash" />
        <g fill="#ffc46b" opacity="0.8" className="art-bars">
          <rect x="62" y="196" width="12" height="26" rx="6" />
          <rect x="86" y="184" width="12" height="38" rx="6" />
          <rect x="110" y="196" width="12" height="26" rx="6" />
          <rect x="134" y="174" width="12" height="48" rx="6" />
        </g>
        <g className="art-wave">
          <circle cx="262" cy="108" r="44" fill="none" stroke="#ff7da5" strokeWidth="4" opacity="0.7" />
          <circle cx="262" cy="108" r="64" fill="none" stroke="#ffc46b" strokeWidth="3" opacity="0.4" />
        </g>
        <path d="M246 112c10-20 20-20 30 0" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.8" />
        <rect x="240" y="176" width="120" height="10" rx="5" fill="rgba(255,255,255,0.16)" />
        <rect x="240" y="176" width="72" height="10" rx="5" fill="#ff5d8f" className="art-slide" />
      </svg>
    );
  }

  if (appId === 'sound') {
    return (
      <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="apps-art-svg">
        {common}
        <rect width="400" height="260" fill="#0c1824" />
        <circle cx="300" cy="70" r="150" fill={`url(#${uid}-cyan)`} opacity="0.55" />
        <circle cx="80" cy="220" r="140" fill={`url(#${uid}-mint)`} opacity="0.38" />
        <g fill="none" strokeLinecap="round" className="art-wave">
          <path d="M34 104c28-28 52 28 80 0s52-28 80 0 52 28 80 0 52-28 80 0" stroke="#7bd6ff" strokeWidth="5" opacity="0.85" />
          <path d="M34 138c24-20 46 20 70 0s46-20 70 0 46 20 70 0 46-20 70 0" stroke="#8fe3c8" strokeWidth="4" opacity="0.65" />
          <path d="M34 172c20-14 38 14 58 0s38-14 58 0 38 14 58 0 38-14 58 0" stroke="#b8a7ff" strokeWidth="4" opacity="0.55" />
        </g>
        <g fill="#7bd6ff" className="art-bars">
          <rect x="86" y="196" width="10" height="18" rx="5" opacity="0.7" />
          <rect x="104" y="188" width="10" height="34" rx="5" opacity="0.8" />
          <rect x="122" y="178" width="10" height="54" rx="5" opacity="0.9" />
          <rect x="140" y="192" width="10" height="30" rx="5" opacity="0.7" />
          <rect x="158" y="182" width="10" height="46" rx="5" opacity="0.85" />
        </g>
        <circle cx="306" cy="160" r="34" fill="rgba(11,18,32,0.72)" stroke="rgba(255,255,255,0.2)" />
        <path d="M306 130v60" stroke="#7bd6ff" strokeWidth="4" strokeLinecap="round" />
        <circle cx="306" cy="152" r="11" fill="#8fe3c8" />
      </svg>
    );
  }

  if (appId === 'personas') {
    return (
      <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="apps-art-svg">
        {common}
        <rect width="400" height="260" fill="#1d1320" />
        <circle cx="300" cy="60" r="140" fill={`url(#${uid}-gold)`} opacity="0.45" />
        <circle cx="70" cy="210" r="140" fill={`url(#${uid}-violet)`} opacity="0.55" />
        <g className="art-float">
          <rect x="86" y="58" width="112" height="148" rx="18" fill={`url(#${uid}-b)`} opacity="0.38" transform="rotate(-10 142 132)" />
          <rect x="128" y="46" width="118" height="156" rx="18" fill={`url(#${uid}-a)`} opacity="0.55" transform="rotate(-3 187 124)" />
          <rect x="174" y="54" width="132" height="160" rx="20" fill="#22152e" stroke="rgba(255,255,255,0.18)" />
          <circle cx="240" cy="112" r="30" fill={`url(#${uid}-b)`} />
          <path d="M194 200c8-38 24-56 46-56s38 18 46 56z" fill={`url(#${uid}-d)`} opacity="0.86" />
          <path d="M228 108c4-4 8-4 12 0M252 108c4-4 8-4 12 0" stroke="#1c1126" strokeWidth="3" strokeLinecap="round" />
        </g>
        <g className="art-swatches">
          <circle cx="330" cy="76" r="9" fill="#ffc46b" />
          <circle cx="330" cy="102" r="9" fill="#ff7da5" />
          <circle cx="330" cy="128" r="9" fill="#b8a7ff" />
        </g>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="apps-art-svg">
      {common}
      <rect width="400" height="260" fill="#171021" />
      <circle cx="300" cy="70" r="160" fill={`url(#${uid}-violet)`} />
      <circle cx="90" cy="210" r="130" fill={`url(#${uid}-rose)`} opacity="0.5" />
    </svg>
  );
}
