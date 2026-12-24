import { setTheme, useTheme } from "../theme";

/** Switches the whole site between its light and dark themes. */
export function ThemeToggle({ className }: { className?: string }) {
  const dark = useTheme() === "dark";
  return (
    <button
      className={className}
      type="button"
      aria-label={`Passer au thème ${dark ? "clair" : "sombre"}`}
      aria-pressed={dark}
      title={dark ? "Thème sombre" : "Thème clair"}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      {dark ? "🌛" : "🔅"}
    </button>
  );
}
