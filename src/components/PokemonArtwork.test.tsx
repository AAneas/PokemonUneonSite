import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pokemonData from "../data/pokedex.json";
import { hasArtworkVariant, PokemonArtwork } from "./PokemonArtwork";
import type { PokemonEntry } from "../types/pokemon";

const pokedex = pokemonData as PokemonEntry[];

function driveFileId(pokemon: PokemonEntry): string {
  const id = pokemon.images.drive?.match(/[?&]id=([^&]+)/)?.[1];
  expect(id).toBeDefined();
  return id!;
}

describe("PokemonArtwork", () => {
  it("tries Drive first, then the local file, and displays the next selected Pokémon after a failed image", () => {
    const missingArtwork = pokedex.find((pokemon) => !pokemon.images.localFile && !pokemon.images.drive);
    const bulbizarre = pokedex.find((pokemon) => pokemon.nameFr === "Bulbizarre");
    const carapuce = pokedex.find((pokemon) => pokemon.nameFr === "Carapuce");
    const rouclair = pokedex.find((pokemon) => pokemon.nameFr === "Rouclair");
    expect(missingArtwork).toBeDefined();
    expect(bulbizarre?.images.localFile).toBeTruthy();
    expect(carapuce).toBeDefined();
    expect(rouclair?.images.localFile).toContain("017.10-Rouclair");
    expect(rouclair?.images.shinyLocalFile).toContain("017.11-Rouclair");

    const { rerender } = render(<PokemonArtwork pokemon={missingArtwork!} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    rerender(<PokemonArtwork pokemon={bulbizarre!} />);
    const image = () => screen.getByRole("img", { name: "Bulbizarre" });
    const bulbizarreId = driveFileId(bulbizarre!);
    // Google answers 429 to Drive images when the referring page is sent.
    expect(image()).toHaveAttribute("referrerpolicy", "no-referrer");

    // Every Drive URL is tried before the local file.
    const driveAttempts: string[] = [];
    while (!(image().getAttribute("src") ?? "").includes("/pokemon-assets/") && driveAttempts.length < 5) {
      const src = image().getAttribute("src") ?? "";
      expect(src).toContain(bulbizarreId);
      driveAttempts.push(src);
      fireEvent.error(image());
    }
    expect(driveAttempts.some((src) => src.includes("lh3.googleusercontent.com/d/"))).toBe(true);
    expect(driveAttempts.some((src) => src.includes("drive.google.com/thumbnail?id="))).toBe(true);
    expect(image().getAttribute("src")).toContain("/pokemon-assets/");

    // When every source fails, a placeholder replaces the image.
    fireEvent.error(image());
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    // Failures belong to Bulbizarre's URLs: the next Pokémon still loads from Drive.
    rerender(<PokemonArtwork pokemon={carapuce!} />);
    expect(screen.getByRole("img", { name: "Carapuce" }).getAttribute("src")).toContain(driveFileId(carapuce!));
  });

  it("flips the artworks drawn facing the other way, and only those", () => {
    const metamorph = pokedex.find((pokemon) => pokemon.id === "U132")!;
    // Métamorph looking like Mega Rayquaza attacks towards the right; its other artworks look to the left.
    expect(metamorph.images.variants?.filter((variant) => variant.mirrored).map((variant) => variant.key)).toEqual(["t384a"]);

    const { rerender } = render(<PokemonArtwork pokemon={metamorph} variant="pose:t384a" />);
    expect(screen.getByRole("img")).toHaveClass("mirrored");
    rerender(<PokemonArtwork pokemon={metamorph} variant="shinyPose:t384a" />);
    expect(screen.getByRole("img")).toHaveClass("mirrored");
    rerender(<PokemonArtwork pokemon={metamorph} variant="pose:t384" />);
    expect(screen.getByRole("img")).not.toHaveClass("mirrored");
    rerender(<PokemonArtwork pokemon={metamorph} />);
    expect(screen.getByRole("img")).not.toHaveClass("mirrored");
  });
});

describe("PokemonArtwork thumbnail", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("downloads the reduced image, then the full one if that fails", () => {
    const bulbizarre = pokedex.find((pokemon) => pokemon.nameFr === "Bulbizarre")!;
    const fullSize = `https://lh3.googleusercontent.com/d/${driveFileId(bulbizarre)}`;
    const image = () => screen.getByRole("img", { name: "Bulbizarre" });

    const { unmount } = render(<PokemonArtwork pokemon={bulbizarre} thumbnail />);
    // 96 px wide: enough for a 40 px box on a high-density screen.
    expect(image()).toHaveAttribute("src", `${fullSize}=s96`);
    fireEvent.error(image());
    expect(image()).toHaveAttribute("src", fullSize);
    unmount();

    // Elsewhere, the full image comes first.
    render(<PokemonArtwork pokemon={bulbizarre} />);
    expect(image()).toHaveAttribute("src", fullSize);
  });

  it("asks for a reduced image twice as wide as the artwork is displayed", () => {
    const bulbizarre = pokedex.find((pokemon) => pokemon.nameFr === "Bulbizarre")!;
    const fullSize = `https://lh3.googleusercontent.com/d/${driveFileId(bulbizarre)}`;
    const image = () => screen.getByRole("img", { name: "Bulbizarre" });

    const { rerender } = render(<PokemonArtwork pokemon={bulbizarre} thumbnail={48} />);
    expect(image()).toHaveAttribute("src", `${fullSize}=s96`);
    rerender(<PokemonArtwork pokemon={bulbizarre} thumbnail={52} />);
    expect(image()).toHaveAttribute("src", `${fullSize}=s192`);
    rerender(<PokemonArtwork pokemon={bulbizarre} thumbnail={96} />);
    expect(image()).toHaveAttribute("src", `${fullSize}=s192`);
    // The largest reduced image is still far lighter than the full one.
    rerender(<PokemonArtwork pokemon={bulbizarre} thumbnail={120} />);
    expect(image()).toHaveAttribute("src", `${fullSize}=s256`);
  });

  /** Makes the image look loaded, 2 px by 2 px, with the given opacity (0 to 255) for each of its four pixels. */
  function loadWithAlpha(image: HTMLElement, alpha: number[]) {
    Object.defineProperty(image, "naturalWidth", { value: 2, configurable: true });
    Object.defineProperty(image, "naturalHeight", { value: 2, configurable: true });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
      getImageData: () => ({ data: Uint8ClampedArray.from(alpha.flatMap((value) => [0, 0, 0, value])) }),
    } as unknown as CanvasRenderingContext2D);
    fireEvent.load(image);
  }

  it("replaces a reduced image that lost its transparency with the full image", () => {
    const bulbizarre = pokedex.find((pokemon) => pokemon.nameFr === "Bulbizarre")!;
    const fullSize = `https://lh3.googleusercontent.com/d/${driveFileId(bulbizarre)}`;
    const image = () => screen.getByRole("img", { name: "Bulbizarre" });

    // Artwork on a see-through background: at least one corner is empty, the reduced image stays.
    const { unmount } = render(<PokemonArtwork pokemon={bulbizarre} thumbnail />);
    loadWithAlpha(image(), [0, 255, 255, 255]);
    expect(image()).toHaveAttribute("src", `${fullSize}=s96`);
    unmount();

    // Google turned the background black: every corner is opaque.
    render(<PokemonArtwork pokemon={bulbizarre} thumbnail />);
    loadWithAlpha(image(), [255, 255, 255, 255]);
    expect(image()).toHaveAttribute("src", fullSize);
    expect(image()).toBeVisible();

    // The full image is kept whatever its corners are.
    loadWithAlpha(image(), [255, 255, 255, 255]);
    expect(image()).toHaveAttribute("src", fullSize);
  });
});

/** Stands in for the browser: the test decides when an element is near the visible part of its scroll area. */
class FakeIntersectionObserver {
  static readonly instances: FakeIntersectionObserver[] = [];
  readonly observed = new Set<Element>();

  constructor(
    private readonly callback: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit = {},
  ) {
    FakeIntersectionObserver.instances.push(this);
  }

  static watching(target: Element): FakeIntersectionObserver {
    const observer = FakeIntersectionObserver.instances.find((instance) => instance.observed.has(target));
    expect(observer).toBeDefined();
    return observer!;
  }

  observe(target: Element) { this.observed.add(target); }
  unobserve(target: Element) { this.observed.delete(target); }

  report(target: Element, isIntersecting: boolean) {
    act(() => this.callback([{ target, isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver));
  }
}

describe("PokemonArtwork in a long list (lazy)", () => {
  const bulbizarre = pokedex.find((pokemon) => pokemon.nameFr === "Bulbizarre")!;
  const emptyBox = (container: HTMLElement) => container.querySelector(".pokemon-art-pending");
  const wait = (milliseconds: number) => act(() => { vi.advanceTimersByTime(milliseconds); });

  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("downloads the image only once it has stayed near the visible part of its list", () => {
    const { container } = render(
      <div data-lazy-scroll><PokemonArtwork pokemon={bulbizarre} className="pokemon-list-art" lazy /></div>,
    );
    const box = emptyBox(container)!;
    // The empty box takes the place, and the size, of the image.
    expect(box).toHaveClass("pokemon-list-art");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    const observer = FakeIntersectionObserver.watching(box);
    expect(observer.options.root).toBe(container.firstElementChild);
    expect(observer.options.rootMargin).toBe("400px 0px");

    // Far from the visible rows: nothing is downloaded.
    observer.report(box, false);
    wait(10_000);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    // Flying past during a fast scroll: still nothing.
    observer.report(box, true);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    observer.report(box, false);
    wait(10_000);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    // Staying close: the image replaces the box and the browser may load it at once.
    observer.report(box, true);
    wait(10_000);
    const image = screen.getByRole("img", { name: "Bulbizarre" });
    expect(image.getAttribute("src")).toContain(driveFileId(bulbizarre));
    expect(image).not.toHaveAttribute("loading");
    expect(emptyBox(container)).not.toBeInTheDocument();
    expect(observer.observed.size).toBe(0);
  });

  it("measures against the window outside a scrolling list", () => {
    const { container } = render(<PokemonArtwork pokemon={bulbizarre} lazy />);
    expect(FakeIntersectionObserver.watching(emptyBox(container)!).options.root).toBeNull();
  });

  it("stops waiting when the row disappears", () => {
    const { container, unmount } = render(<div data-lazy-scroll><PokemonArtwork pokemon={bulbizarre} lazy /></div>);
    const box = emptyBox(container)!;
    const observer = FakeIntersectionObserver.watching(box);
    observer.report(box, true);
    expect(vi.getTimerCount()).toBe(1);

    unmount();
    expect(observer.observed.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("loads at once when it is not lazy, or when the browser cannot report visibility", () => {
    const eager = render(<PokemonArtwork pokemon={bulbizarre} />);
    // Outside lists, the browser's own lazy loading is enough.
    expect(screen.getByRole("img", { name: "Bulbizarre" })).toHaveAttribute("loading", "lazy");
    expect(FakeIntersectionObserver.instances.every((observer) => observer.observed.size === 0)).toBe(true);
    eager.unmount();

    vi.unstubAllGlobals();
    render(<PokemonArtwork pokemon={bulbizarre} lazy />);
    expect(screen.getByRole("img", { name: "Bulbizarre" }).getAttribute("src")).toContain(driveFileId(bulbizarre));
  });
});

describe("PokemonArtwork of an official Pokémon", () => {
  const bulbizarre = pokedex.find((pokemon) => pokemon.nameFr === "Bulbizarre")!;
  const original = "https://www.pokepedia.fr/images/8/8e/Flamiaou-SL.png";
  const reduced = (width: number) => `https://www.pokepedia.fr/images/thumb/8/8e/Flamiaou-SL.png/${width}px-Flamiaou-SL.png`;
  const shiny = "https://www.pokepedia.fr/images/8/86/Sprite_0725_chromatique_HOME.png";
  /** Its pictures are kept by Poképédia: an artwork 1635 pixels wide, and a sprite of 512 pixels for the shiny one. */
  const flamiaou: PokemonEntry = {
    ...bulbizarre,
    id: "0725",
    category: "official",
    nameFr: "Flamiaou",
    images: {
      localFile: null, shinyLocalFile: null, alternateLocalFile: null, shinyAlternateLocalFile: null,
      drive: null, shinyDrive: null, alternateDrive: null, shinyAlternateDrive: null,
      wiki: { url: original, width: 1635 },
      shinyWiki: { url: shiny, width: 512 },
    },
  };
  const image = () => screen.getByRole("img", { name: "Flamiaou" });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("asks Poképédia for a reduced image, then for the one it always has, then for the original", () => {
    render(<PokemonArtwork pokemon={flamiaou} thumbnail />);
    // 40 px wide in a list: 120 px is the smallest reduced image that stays sharp on a high-density screen.
    expect(image()).toHaveAttribute("src", reduced(120));
    // Poképédia only keeps the reduced images its own pages show: some Pokémon have none of 120 px, all have 250 px.
    fireEvent.error(image());
    expect(image()).toHaveAttribute("src", reduced(250));
    fireEvent.error(image());
    expect(image()).toHaveAttribute("src", original);
    fireEvent.error(image());
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("matches the reduced image to the width of the artwork, and asks for 500 px in a sheet", () => {
    const { rerender } = render(<PokemonArtwork pokemon={flamiaou} thumbnail={60} />);
    expect(image()).toHaveAttribute("src", reduced(120));
    rerender(<PokemonArtwork pokemon={flamiaou} thumbnail={96} />);
    expect(image()).toHaveAttribute("src", reduced(250));
    rerender(<PokemonArtwork pokemon={flamiaou} thumbnail={160} />);
    expect(image()).toHaveAttribute("src", reduced(500));

    // Not a thumbnail: the artwork of the sheet, never the original of several megabytes at first.
    rerender(<PokemonArtwork pokemon={flamiaou} />);
    expect(image()).toHaveAttribute("src", reduced(500));
    fireEvent.error(image());
    expect(image()).toHaveAttribute("src", original);
  });

  it("uses as it is a picture hardly wider than what is shown", () => {
    const { rerender } = render(<PokemonArtwork pokemon={flamiaou} variant="shiny" />);
    expect(image()).toHaveAttribute("src", shiny);
    fireEvent.error(image());
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    // An artwork 700 pixels wide in a sheet: no reduced image of 500 pixels is worth asking for.
    const small = { ...flamiaou, images: { ...flamiaou.images, wiki: { url: original, width: 700 } } };
    rerender(<PokemonArtwork pokemon={small} />);
    expect(image()).toHaveAttribute("src", original);
    rerender(<PokemonArtwork pokemon={small} thumbnail />);
    expect(image()).toHaveAttribute("src", reduced(120));
  });

  it("does not ask to read the pixels of a picture of Poképédia, which does not allow it, unlike Google", () => {
    const readPixels = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
    const { rerender } = render(<PokemonArtwork pokemon={flamiaou} thumbnail />);
    expect(image()).not.toHaveAttribute("crossorigin");
    expect(image()).toHaveAttribute("referrerpolicy", "no-referrer");
    // Loaded: the reduced image stays, whatever its corners are.
    fireEvent.load(image());
    expect(readPixels).not.toHaveBeenCalled();
    expect(image()).toHaveAttribute("src", reduced(120));

    rerender(<PokemonArtwork pokemon={bulbizarre} thumbnail />);
    expect(screen.getByRole("img", { name: "Bulbizarre" })).toHaveAttribute("crossorigin", "anonymous");
  });

  it("tells which artworks an official Pokémon has", () => {
    expect(hasArtworkVariant(flamiaou, "normal")).toBe(true);
    expect(hasArtworkVariant(flamiaou, "shiny")).toBe(true);
    expect(hasArtworkVariant(flamiaou, "alternate")).toBe(false);
    expect(hasArtworkVariant(flamiaou, "shinyAlternate")).toBe(false);
    expect(hasArtworkVariant({ ...flamiaou, images: { ...flamiaou.images, shinyWiki: null } }, "shiny")).toBe(false);
    // A Pokémon of the workbook has no picture of Poképédia: nothing changes for it.
    expect(hasArtworkVariant(bulbizarre, "normal")).toBe(true);
  });
});
