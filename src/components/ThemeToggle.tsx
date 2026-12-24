import { setTheme, useTheme } from "../theme";

/**
 * Switches the whole site between its light and dark themes: an on/off switch whose knob slides from the sun,
 * at the top, down to the moon.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const dark = useTheme() === "dark";
  return (
    <button
      className={`theme-switch${className ? ` ${className}` : ""}`}
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Thème sombre"
      title={`Passer au thème ${dark ? "clair" : "sombre"}`}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      <span className="theme-switch-sun" aria-hidden="true">🔅</span>
      <span className="theme-switch-moon" aria-hidden="true">🌛</span>
    </button>
  );
}
