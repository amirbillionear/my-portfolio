interface BrandMarkProps {
  visible: boolean;
  onClick: () => void;
  ariaLabel: string;
}

/**
 * Fixed top-right shimmering & pulsing AMIR AI brand mark.
 * Revealed cleanly alongside the floating dock after the intro sequence.
 */
export function BrandMark({ visible, onClick, ariaLabel }: BrandMarkProps) {
  return (
    <button
      type="button"
      className={`amir-top-brand${visible ? ' is-visible' : ''}`}
      onClick={onClick}
      aria-label={ariaLabel}
    >
      <span className="amir-pulse-dot" aria-hidden="true" />
      <span className="amir-logo-text" data-text="AMIR AI">
        AMIR AI
      </span>
    </button>
  );
}
