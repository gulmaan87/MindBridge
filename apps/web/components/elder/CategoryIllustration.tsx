/**
 * Earth & Botanical vector artwork using Soft Sage, Warm Beige, Natural Sand,
 * Soft Olive, Forest Green, Earth Brown, and Muted Terracotta.
 */
export function CategoryIllustration({
  category,
  className = "h-24 w-full",
}: {
  category: string;
  className?: string;
}) {
  const key = category.toUpperCase();

  if (key === "GAME") {
    return (
      <svg
        viewBox="0 0 240 120"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <rect width="240" height="120" rx="12" fill="#F0E5D5" />
        <rect
          x="34"
          y="28"
          width="50"
          height="64"
          rx="10"
          fill="#FFFFFF"
          stroke="#D8DED5"
          strokeWidth="2"
        />
        <circle
          cx="59"
          cy="60"
          r="14"
          fill="#E5EDE2"
          stroke="#426B54"
          strokeWidth="2.5"
        />
        <rect
          x="95"
          y="22"
          width="50"
          height="64"
          rx="10"
          fill="#FFFFFF"
          stroke="#426B54"
          strokeWidth="2"
        />
        <path
          d="M120 40L134 66H106L120 40Z"
          fill="#D9C1A4"
          fillOpacity="0.45"
          stroke="#B77D5B"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <rect
          x="156"
          y="30"
          width="50"
          height="64"
          rx="10"
          fill="#FFFFFF"
          stroke="#D8DED5"
          strokeWidth="2"
        />
        <rect
          x="170"
          y="48"
          width="22"
          height="22"
          rx="4"
          fill="#B9CDB8"
          fillOpacity="0.55"
          stroke="#426B54"
          strokeWidth="2.5"
        />
      </svg>
    );
  }

  if (key === "FAMILY") {
    return (
      <svg viewBox="0 0 240 110" fill="none" aria-hidden="true" className={className}>
        <rect width="240" height="110" rx="12" fill="#F0E5D5" />
        <path d="M40 84C40 68 58 58 84 58C110 58 128 68 128 84" fill="#E5EDE2" />
        <circle cx="84" cy="44" r="15" fill="#FFFFFF" stroke="#426B54" strokeWidth="2.5" />
        <circle cx="136" cy="48" r="12" fill="#FFFFFF" stroke="#B77D5B" strokeWidth="2.5" />
        <circle cx="176" cy="54" r="10" fill="#FFFFFF" stroke="#594533" strokeWidth="2" />
        <path d="M116 86C116 74 128 66 146 66C164 66 176 74 176 86" fill="#B9CDB8" fillOpacity="0.55" />
      </svg>
    );
  }

  if (key === "INTERESTS") {
    return (
      <svg viewBox="0 0 240 110" fill="none" aria-hidden="true" className={className}>
        <rect width="240" height="110" rx="12" fill="#E5EDE2" />
        <path d="M120 84V44" stroke="#426B54" strokeWidth="3" strokeLinecap="round" />
        <path
          d="M120 62C102 62 94 48 98 36C110 38 118 48 120 62Z"
          fill="#B9CDB8"
          stroke="#426B54"
          strokeWidth="1.5"
        />
        <path
          d="M120 56C138 56 146 42 142 30C130 32 122 42 120 56Z"
          fill="#426B54"
          fillOpacity="0.35"
        />
        <circle cx="120" cy="30" r="10" fill="#F0E5D5" stroke="#B77D5B" strokeWidth="2.5" />
      </svg>
    );
  }

  if (key === "WORK" || key === "EDUCATION") {
    return (
      <svg viewBox="0 0 240 110" fill="none" aria-hidden="true" className={className}>
        <rect width="240" height="110" rx="12" fill="#F0E5D5" />
        <rect x="64" y="28" width="112" height="56" rx="8" fill="#FFFFFF" stroke="#D8DED5" strokeWidth="2" />
        <path d="M84 46H156M84 58H140M84 70H124" stroke="#426B54" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }

  // Earth & Botanical memory frame for BIOGRAPHY & default
  return (
    <svg viewBox="0 0 240 110" fill="none" aria-hidden="true" className={className}>
      <rect width="240" height="110" rx="12" fill="#E5EDE2" />
      <rect x="62" y="20" width="116" height="70" rx="10" fill="#FFFFFF" stroke="#D8DED5" strokeWidth="2" />
      <circle cx="92" cy="45" r="9" fill="#D9C1A4" stroke="#B77D5B" strokeWidth="2" />
      <path d="M76 78L104 54L126 70L144 56L164 78H76Z" fill="#B9CDB8" />
    </svg>
  );
}
