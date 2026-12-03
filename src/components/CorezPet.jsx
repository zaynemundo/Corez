import "./CorezPet.css";

/**
 * A small original Corez companion. It is decorative, inline SVG (no external
 * asset, no floating widget) and only reacts to Activity state: a slow breath
 * when idle, a busier bob and glowing antenna while work is running.
 */
export default function CorezPet({ mood = "idle", still = false }) {
  const working = mood === "working";
  return (
    <div
      className={`corez-pet corez-pet-${working ? "working" : "idle"}${
        still ? " corez-pet-still" : ""
      }`}
      role="img"
      aria-label={
        working
          ? "Corez pet is working with you"
          : "Corez pet is resting"
      }
    >
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <ellipse className="corez-pet-shadow" cx="60" cy="108" rx="28" ry="6" />
        <g className="corez-pet-body">
          <path
            className="corez-pet-ear"
            d="M34 34 L28 16 Q27 12 32 14 L46 24 Z"
          />
          <path
            className="corez-pet-ear"
            d="M86 34 L92 16 Q93 12 88 14 L74 24 Z"
          />
          <path
            className="corez-pet-shell"
            d="M60 20 C85 20 100 38 100 62 C100 88 84 102 60 102 C36 102 20 88 20 62 C20 38 35 20 60 20 Z"
          />
          <g className="corez-pet-face">
            <ellipse className="corez-pet-eye" cx="46" cy="60" rx="4.2" ry="5.4" />
            <ellipse className="corez-pet-eye" cx="74" cy="60" rx="4.2" ry="5.4" />
            <path className="corez-pet-mouth" d="M55 74 Q60 79 65 74" />
            <circle className="corez-pet-cheek" cx="36" cy="73" r="4" />
            <circle className="corez-pet-cheek" cx="84" cy="73" r="4" />
          </g>
          <g className="corez-pet-antenna">
            <path d="M60 21 C60 12 66 9 70 6" />
            <circle cx="71" cy="5" r="4" />
          </g>
        </g>
      </svg>
    </div>
  );
}
