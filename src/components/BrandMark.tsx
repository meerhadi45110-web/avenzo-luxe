interface BrandMarkProps {
  inverted?: boolean;
  compact?: boolean;
}

export function BrandMark({ inverted = false, compact = false }: BrandMarkProps) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width={compact ? 24 : 28}
        height={compact ? 24 : 28}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          fill={inverted ? '#101010' : '#101010'}
          stroke="#D6AD55"
          strokeWidth="2"
        />
        <path
          d="M32 12L49 50H42.2L37.8 39.8H26.2L21.8 50H15L32 12ZM28.6 33.8H35.4L32 25.4L28.6 33.8Z"
          fill="#D6AD55"
        />
      </svg>
      <span
        className={`font-display text-lg tracking-[0.18em] font-semibold uppercase ${
          inverted ? 'text-white' : 'text-[#101010]'
        }`}
      >
        AVENZO LUXE
      </span>
    </span>
  );
}
