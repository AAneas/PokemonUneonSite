import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PHOBIA_CATEGORIES } from "../data/phobias";
import { openLogs } from "../logger";
import { logError } from "../logger";
import { openSuggestions, proposeSuggestion } from "../suggestionsDialog";
import { useHasDraft } from "../suggestions/draft";
import { useUnseenAnswers } from "../suggestions/mine";
import { randomSiteColor } from "../colorChoice";
import { DEFAULT_SITE_COLOR } from "../palette";
import { DEFAULT_FONT_SIZE, DEFAULT_VOLUME, FONT_SIZE_STEP, MAX_FONT_SIZE, MIN_FONT_SIZE, setFontSize, setVolume, useFontSize, useVolume } from "../preferences";
import { playPositive } from "../sounds";
import { setSiteColor, setTheme, useSiteColor, useTheme } from "../theme";
import { addCustomPhobia, CUSTOM_PHOBIA_MAX_LENGTH, removeCustomPhobia, setButtonLabels, togglePhobia, useUserData } from "../userData";
import { SiteColorChoice } from "./SiteColorChoice";
import { ThemeToggle } from "./ThemeToggle";

/**
 * Opens the small menu of the look of the site: light or dark theme, on the left of the colours (src/components/
 * SiteColorChoice.tsx: one colour or a gradient of several). Under them: the size of the texts, the volume of the
 * sounds, and at the bottom the buttons as emoji or names, and what puts all of it back as the site first shows it
 * (DOCUMENT_CODAGE.md, §10, §13 and §19). The menu is on every page: so is the volume.
 */
export function ColorPicker({ className }: { className?: string }) {
  const color = useSiteColor();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const { buttonLabels } = useUserData();
  const labels = buttonLabels === "label";
  const fontSize = useFontSize();
  const volume = useVolume();
  const initial = color === DEFAULT_SITE_COLOR && theme === "light" && !labels && fontSize === DEFAULT_FONT_SIZE && volume === DEFAULT_VOLUME;

  /**
   * While the size of the texts is slid, the menu keeps the size it had until the pointer is let go: otherwise the
   * slider would grow or shrink, and move away from under the pointer. The page behind follows at once.
   */
  function freezeMenuSize() {
    const element = menu.current;
    if (!element || element.style.getPropertyValue("--font-scale")) return;
    element.style.setProperty("--font-scale", String(fontSize / 100));
    // Its place on the screen too: the buttons it hangs from grow or shrink with the texts.
    const { top, left } = element.getBoundingClientRect();
    const right = element.style.right;
    Object.assign(element.style, { position: "fixed", top: `${top}px`, left: `${left}px`, right: "auto" });
    const release = () => {
      element.style.removeProperty("--font-scale");
      Object.assign(element.style, { position: "", top: "", left: "", right });
      document.removeEventListener("pointerup", release);
      document.removeEventListener("pointercancel", release);
    };
    document.addEventListener("pointerup", release);
    document.addEventListener("pointercancel", release);
  }

  /** The look and the sound as the site first shows them; what the account keeps besides (phobias, captures…) stays. */
  function reset() {
    setSiteColor(DEFAULT_SITE_COLOR);
    setTheme("light");
    setButtonLabels("emoji");
    setFontSize(DEFAULT_FONT_SIZE);
    setVolume(DEFAULT_VOLUME);
  }

  // A click elsewhere, or the Escape key, closes the menu.
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  // The menu opens under its button, to the left; on a narrow screen it moves back inside the window.
  useLayoutEffect(() => {
    const element = menu.current;
    if (!open || !element) return;
    element.style.right = "0px";
    const { left, width } = element.getBoundingClientRect();
    if (width > 0 && left < 8) element.style.right = `${left - 8}px`;
  }, [open]);

  return (
    <div className="color-picker" ref={container}>
      <button
        className={className}
        type="button"
        aria-label="Apparence du site"
        aria-expanded={open}
        aria-haspopup="true"
        title="Apparence du site"
        onClick={() => setOpen((current) => !current)}
      >
        🎨
      </button>
      {open && (
        <div className="color-picker-menu look-menu" ref={menu}>
          <ThemeToggle />
          <SiteColorChoice />
          <div className="display-settings">
            <label className="display-setting">
              <span>Texte</span>
              <input
                type="range"
                min={MIN_FONT_SIZE}
                max={MAX_FONT_SIZE}
                step={FONT_SIZE_STEP}
                value={fontSize}
                aria-label="Taille du texte"
                aria-valuetext={`${fontSize} %`}
                onPointerDown={freezeMenuSize}
                onChange={(event) => setFontSize(Number(event.target.value))}
              />
              <output>{fontSize} %</output>
            </label>
            <label className="display-setting">
              <span>{volume === 0 ? "🔇" : "🔊"} Volume</span>
              {/* A sound once the cursor is let go: how loud the site is from now on. */}
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={volume}
                aria-label="Volume des sons"
                aria-valuetext={`${volume} %`}
                onChange={(event) => setVolume(Number(event.target.value))}
                onPointerUp={playPositive}
                onKeyUp={playPositive}
              />
              <output>{volume} %</output>
            </label>
            <div className="display-settings-actions">
              {/* The buttons that are only an emoji, or written with their name; kept for the account (questionnaire 69). */}
              <button
                type="button"
                className="button-labels-toggle"
                aria-label={labels ? "Boutons en libellés" : "Boutons en emoji"}
                title={labels ? "Boutons écrits en toutes lettres : cliquer pour les emoji" : "Boutons en emoji : cliquer pour les écrire en toutes lettres"}
                onClick={() => setButtonLabels(labels ? "emoji" : "label")}
              >
                {labels ? "Intitulés des boutons" : "🔧"}
              </button>
              <button
                type="button"
                className="random-look"
                aria-label="Couleur au hasard"
                title="Couleur au hasard : une chance sur deux d'avoir un dégradé"
                onClick={() => setSiteColor(randomSiteColor())}
              >
                🎲
              </button>
              <button
                type="button"
                className="link-button"
                disabled={initial}
                title="Remettre la couleur, le thème, les boutons, la taille du texte et le volume d'origine"
                onClick={reset}
              >
                Réinitialiser
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function normalized(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Opens the list of the phobias the user can tick (DOCUMENT_CODAGE.md, §13 and annexe L): the artworks of the Pokémon
 * tagged with a ticked one are blurred everywhere, until a click on one of them clears it. Kept for the account.
 * The field at the top searches the list; "Ajouter" writes down what it holds as another fear, listed as
 * "Autre : …" for this user (no Pokémon is tagged with those), and proposes to create it in the "Boîte à propositions".
 */
export function PhobiaPicker({ className }: { className?: string }) {
  const { phobias, customPhobias } = useUserData();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const shownCategories = PHOBIA_CATEGORIES.filter(({ label }) => normalized(label).includes(normalized(search.trim())));

  function add() {
    const added = addCustomPhobia(search);
    if (!added) return;
    setSearch("");
    // The game masters are asked to make it a phobia of the list, through the "Boîte à propositions".
    proposeSuggestion(`Créer la phobie « ${added} »`).catch((error: unknown) => logError("Proposition de la phobie impossible", error));
  }
  const container = useRef<HTMLDivElement>(null);

  // A click elsewhere, or the Escape key, closes the menu.
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div className="color-picker" ref={container}>
      <button
        className={className}
        type="button"
        aria-label="Phobies"
        aria-expanded={open}
        aria-haspopup="true"
        title={phobias.size ? `Phobies : ${phobias.size} cochée(s)` : "Phobies"}
        onClick={() => setOpen((current) => !current)}
      >
        🙈
      </button>
      {open && (
        <div className="color-picker-menu phobia-menu" role="group" aria-label="Phobies">
          <form className="phobia-search" onSubmit={(event) => { event.preventDefault(); add(); }}>
            <input
              type="search"
              aria-label="Rechercher ou ajouter une phobie"
              placeholder="Rechercher…"
              value={search}
              maxLength={CUSTOM_PHOBIA_MAX_LENGTH}
              onChange={(event) => setSearch(event.target.value)}
            />
            <button className="secondary" type="submit" disabled={!search.trim()}>Ajouter</button>
          </form>
          <p>Les Pokémon concernés sont floutés ; un clic sur l'un d'eux l'affiche ou le floute à nouveau.</p>
          {shownCategories.map(({ key, label }) => (
            <label key={key}>
              <input type="checkbox" checked={phobias.has(key)} onChange={() => togglePhobia(key)} />
              {label}
            </label>
          ))}
          {customPhobias.length > 0 && (
            <p className="phobia-custom">
              <b>Autre :</b>{" "}
              {customPhobias.map((text, index) => (
                <span key={text}>
                  {index > 0 && ", "}
                  {text}
                  <button type="button" className="phobia-remove" aria-label={`Retirer « ${text} »`} title="Retirer" onClick={() => removeCustomPhobia(text)}>×</button>
                </span>
              ))}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The buttons found on every page: look of the site (colour and theme), phobias, journal, and once signed in the
 * "Boîte à propositions", which opens over the page.
 */
export function SiteControls({ className, suggestions = false, journal = true }: { className?: string; suggestions?: boolean; journal?: boolean }) {
  return (
    <>
      <ColorPicker className={className} />
      <PhobiaPicker className={className} />
      {suggestions && <SuggestionsButton className={className} />}
      {journal && <JournalButton className={className} />}
    </>
  );
}

export function JournalButton({ className }: { className?: string }) {
  return <button className={className} type="button" aria-label="Journal" title="Journal" onClick={openLogs}>📰</button>;
}

/**
 * 📥, with a mark (questionnaire 130): the number of proposals of this browser that a game master answered since it
 * last looked, or a dot while a proposal is being written.
 */
export function SuggestionsButton({ className }: { className?: string }) {
  const answers = useUnseenAnswers();
  const draft = useHasDraft();
  const label = ["Boîte à propositions", answers ? `${answers} nouvelle${answers > 1 ? "s" : ""} réponse${answers > 1 ? "s" : ""}` : "", draft ? "brouillon en cours" : ""]
    .filter(Boolean).join(" — ");
  return (
    <button className={`${className ?? ""} suggestions-button`.trim()} type="button" aria-label={label} title={label} onClick={openSuggestions}>
      📥
      {answers > 0 ? <span className="suggestions-mark count" aria-hidden="true">{answers}</span>
        : draft && <span className="suggestions-mark" aria-hidden="true" />}
    </button>
  );
}
