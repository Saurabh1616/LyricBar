import { useId } from 'react';

interface Props {
  size?: number;
  className?: string;
}

/** Minimalist glassmorphic vinyl disc + glowing soundwave + subtle geometric cat ears on a soft-gradient squircle. */
export function BrandLogo({ size = 32, className = '' }: Props) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="LyricBar logo"
    >
      <defs>
        <linearGradient id={`bg-${uid}`} x1="0" y1="0" x2="1024" y2="1024" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1b1526" />
          <stop offset="55%" stopColor="#0f0d16" />
          <stop offset="100%" stopColor="#15101e" />
        </linearGradient>
        <radialGradient id={`glowA-${uid}`} cx="220" cy="180" r="560" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffb86b" stopOpacity="0.48" />
          <stop offset="48%" stopColor="#ff8ac2" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#0f0d16" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`glowB-${uid}`} cx="840" cy="860" r="540" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9b6dff" stopOpacity="0.42" />
          <stop offset="55%" stopColor="#6be0d0" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#0f0d16" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`rim-${uid}`} x1="120" y1="60" x2="900" y2="960" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.38" />
          <stop offset="50%" stopColor="#ffd8a8" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#c4a2ff" stopOpacity="0.28" />
        </linearGradient>
        <linearGradient id={`disc-${uid}`} x1="250" y1="220" x2="790" y2="830" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="45%" stopColor="#1d1828" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#0d0b14" stopOpacity="0.96" />
        </linearGradient>
        <linearGradient id={`wave-${uid}`} x1="512" y1="430" x2="512" y2="660" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fff7e6" />
          <stop offset="60%" stopColor="#ffd28a" />
          <stop offset="100%" stopColor="#ff9f87" />
        </linearGradient>
        <linearGradient id={`ear-${uid}`} x1="300" y1="200" x2="720" y2="410" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffdfba" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#d09cff" stopOpacity="0.82" />
        </linearGradient>
        <radialGradient id={`centerGlow-${uid}`} cx="512" cy="548" r="190" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffc87a" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#ffc87a" stopOpacity="0" />
        </radialGradient>
        <filter id={`soft-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="16" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id={`clip-${uid}`}>
          <rect x="0" y="0" width="1024" height="1024" rx="236" />
        </clipPath>
        <mask id={`outside-${uid}`}>
          <rect width="1024" height="1024" fill="white" />
          <circle cx="512" cy="548" r="298" fill="black" />
        </mask>
      </defs>

      <g clipPath={`url(#clip-${uid})`}>
        <rect width="1024" height="1024" fill={`url(#bg-${uid})`} />
        <rect width="1024" height="1024" fill={`url(#glowA-${uid})`} />
        <rect width="1024" height="1024" fill={`url(#glowB-${uid})`} />

        {/* Subtle geometric cat ears fused cleanly behind the vinyl silhouette */}
        <g mask={`url(#outside-${uid})`}>
          <path
            d="M276 420 L254 206 C252 184 276 172 294 185 L436 296 Z"
            fill="#1b1627"
            stroke={`url(#rim-${uid})`}
            strokeWidth="12"
            strokeLinejoin="round"
          />
          <path
            d="M748 420 L770 206 C772 184 748 172 730 185 L588 296 Z"
            fill="#1b1627"
            stroke={`url(#rim-${uid})`}
            strokeWidth="12"
            strokeLinejoin="round"
          />
          <path d="M302 362 L288 242 C287 232 299 226 307 232 L386 294 Z" fill={`url(#ear-${uid})`} opacity="0.82" />
          <path d="M722 362 L736 242 C737 232 725 226 717 232 L638 294 Z" fill={`url(#ear-${uid})`} opacity="0.82" />
        </g>

        {/* Soft ambient halo behind center soundwave */}
        <circle cx="512" cy="548" r="240" fill={`url(#centerGlow-${uid})`} />

        {/* Glassmorphic vinyl disc */}
        <circle cx="512" cy="548" r="298" fill={`url(#disc-${uid})`} stroke={`url(#rim-${uid})`} strokeWidth="10" />
        <circle cx="512" cy="548" r="248" stroke="#ffffff" strokeOpacity="0.09" strokeWidth="4" />
        <circle cx="512" cy="548" r="206" stroke="#ffffff" strokeOpacity="0.08" strokeWidth="3.5" />
        <circle cx="512" cy="548" r="166" stroke="#ffd8a8" strokeOpacity="0.14" strokeWidth="4" />

        {/* Crisp glass specular sweep across upper arc */}
        <path
          d="M270 434 A270 270 0 0 1 650 318"
          stroke="#ffffff"
          strokeOpacity="0.34"
          strokeWidth="18"
          strokeLinecap="round"
        />

        {/* Inner frosted label */}
        <circle
          cx="512"
          cy="548"
          r="128"
          fill="#1b1526"
          fillOpacity="0.78"
          stroke={`url(#rim-${uid})`}
          strokeWidth="5"
        />

        {/* Minimalist glowing 5-bar soundwave */}
        <g filter={`url(#soft-${uid})`}>
          <rect x="408" y="514" width="26" height="68" rx="13" fill={`url(#wave-${uid})`} opacity="0.88" />
          <rect x="454" y="476" width="26" height="144" rx="13" fill={`url(#wave-${uid})`} />
          <rect x="499" y="446" width="26" height="204" rx="13" fill={`url(#wave-${uid})`} />
          <rect x="544" y="486" width="26" height="124" rx="13" fill={`url(#wave-${uid})`} />
          <rect x="590" y="518" width="26" height="60" rx="13" fill={`url(#wave-${uid})`} opacity="0.88" />
        </g>

        {/* Inner squircle glass border */}
        <rect
          x="10"
          y="10"
          width="1004"
          height="1004"
          rx="226"
          stroke={`url(#rim-${uid})`}
          strokeWidth="14"
        />
      </g>
    </svg>
  );
}
