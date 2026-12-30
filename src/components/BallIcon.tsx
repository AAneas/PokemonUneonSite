/** The top half of each Ball, as the emoji of the object; the Soin Ball is pink and the Master Ball violet (demand of 30/12/2026). */
export const BALL_COLORS: Readonly<Record<string, string>> = {
  "Poké Ball": "#dd2e44",
  "Super Ball": "#3b88e0",
  "Hyper Ball": "#3d434b",
  "Faiblo Ball": "#5fae4b",
  "Soin Ball": "#f48fb8",
  "Rapide Ball": "#fdcb58",
  "Chrono Ball": "#dfe3e6",
  // Their emoji is a globe: turquoise and dark green, as in the games.
  "Filet Ball": "#22a7a5",
  "Safari Ball": "#6b7f2a",
  "Master Ball": "#8e3fc0",
  "Snatch Ball": "#a5603f",
};

/** A Ball drawn as the logo of the site (capture.png), in its own colour; once it has caught, its button is grey. */
export function BallIcon({ ball, caught = false }: { ball: string; caught?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" data-ball={ball}>
      <circle cx="32" cy="32" r="31" fill="#000" stroke="#8c8c8c" strokeWidth="1.5" />
      <path d="M5 29a27 27 0 0 1 54 0z" fill={BALL_COLORS[ball] ?? BALL_COLORS["Poké Ball"]} />
      <path d="M5 35a27 27 0 0 0 54 0z" fill="#fff" />
      <circle cx="32" cy="32" r="11" fill="#000" />
      <circle className="ball-button" cx="32" cy="32" r="6.5" fill={caught ? "#8c8c8c" : "#fff"} />
    </svg>
  );
}
