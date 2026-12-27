import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalAdapter } from "../data/localAdapter";
import DRIVE_ILLUSTRATIONS from "../data/driveIllustrations.json";
import { driveImageUrl, driveRefsFor, IllustrationPicker, illustrationSource, parseKeywords, SHARE_QUESTION } from "./Illustration";

/** The images of the Drive folder in the order offered to a trainer of undetermined gender: the duos first. */
const DRIVE_IDS = driveRefsFor("indetermine").map((ref) => ref.slice("drive:".length));

const WEBP_BYTES = new Uint8Array([...new TextEncoder().encode("RIFF"), 16, 0, 0, 0, ...new TextEncoder().encode("WEBPVP8 "), 0, 0, 0, 0]);
const drawn: Array<[number, number]> = [];

function Picker({ adapter, master = false }: { adapter: LocalAdapter; master?: boolean }) {
  const [value, setValue] = useState("");
  return (
    <>
      <IllustrationPicker adapter={adapter} value={value} onChange={setValue} master={master} />
      <output data-testid="value">{value}</output>
    </>
  );
}

beforeEach(() => {
  localStorage.clear();
  drawn.length = 0;
  // jsdom draws nothing: an image of 2048 × 1024, made a WebP of 512 × 256.
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 2048, height: 1024, close() {} })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    const canvas = this;
    return { drawImage: () => drawn.push([canvas.width, canvas.height]) } as unknown as CanvasRenderingContext2D;
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done: BlobCallback, type?: string) => {
    done(type === "image/webp" ? new Blob([WEBP_BYTES], { type: "image/webp" }) : null);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("The illustration of a trainer", () => {
  it("tells the kinds of illustrations apart, and refuses the rest", () => {
    expect(illustrationSource("https://exemple.fr/a.png")).toBe("web");
    expect(illustrationSource(`drive:${DRIVE_IDS[0]}`)).toBe("drive");
    expect(illustrationSource("fichier:0b5d1c2e-3f4a-4b6c-8d9e-0f1a2b3c4d5e")).toBe("file");
    expect(illustrationSource("javascript:alert(1)")).toBeNull();
    expect(driveImageUrl("drive:abc_DEF-1234")).toBe("https://drive.google.com/thumbnail?id=abc_DEF-1234&sz=w512");
  });

  it("offers the images of the Drive folder without their names, and picks one", async () => {
    const adapter = new LocalAdapter();
    await adapter.signUp("Iris", "");
    render(<Picker adapter={adapter} />);
    const list = screen.getByRole("list", { name: "Illustrations proposées" });
    const buttons = within(list).getAllByRole("button", { name: /^Illustration proposée \d+$/ });
    expect(buttons).toHaveLength(DRIVE_ILLUSTRATIONS.length);
    fireEvent.click(buttons[1]);
    expect(screen.getByTestId("value")).toHaveTextContent(`drive:${DRIVE_IDS[1]}`);
    expect(screen.getByRole("img", { name: "Illustration choisie" })).toHaveAttribute("src", driveImageUrl(`drive:${DRIVE_IDS[1]}`));
  });

  it("opens on « Adresse web » for a sheet already made, and keeps the image until a valid address replaces it", async () => {
    const adapter = new LocalAdapter();
    await adapter.signUp("Iris", "");
    const first = `drive:${DRIVE_IDS[0]}`;
    function Sheet() {
      const [value, setValue] = useState(first);
      return (
        <>
          <IllustrationPicker adapter={adapter} value={value} onChange={setValue} master={false} initialMode="web" />
          <output data-testid="value">{value}</output>
        </>
      );
    }
    render(<Sheet />);
    expect(screen.getByRole("radio", { name: "Adresse web" })).toBeChecked();
    const address = screen.getByLabelText("Adresse de l'image");
    expect(address).toHaveValue("");
    expect(screen.getByRole("img", { name: "Illustration choisie" })).toHaveAttribute("src", driveImageUrl(first));
    fireEvent.change(address, { target: { value: "http" } });
    expect(screen.getByTestId("value")).toHaveTextContent(first);
    expect(screen.getByRole("img", { name: "Illustration choisie" })).toHaveAttribute("src", driveImageUrl(first));
    fireEvent.change(address, { target: { value: "https://exemple.fr/dresseur.png" } });
    expect(screen.getByTestId("value")).toHaveTextContent("https://exemple.fr/dresseur.png");
  });

  it("keeps what goes under the image inside the frame, right under it, with or without an illustration", async () => {
    const adapter = new LocalAdapter();
    await adapter.signUp("Iris", "");
    function Framed() {
      const [value, setValue] = useState("");
      return <IllustrationPicker adapter={adapter} value={value} onChange={setValue} master={false} below={<p data-testid="below">Taille</p>} />;
    }
    render(<Framed />);
    const frame = screen.getByRole("group", { name: "Illustration du dresseur" });
    // No illustration yet: still in the frame.
    expect(within(frame).getByTestId("below")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("list", { name: "Illustrations proposées" })).getAllByRole("button", { name: /^Illustration proposée \d+$/ })[0]);
    // An illustration: the very next thing after the image, before the buttons.
    const image = within(frame).getByRole("img", { name: "Illustration choisie" });
    const shown = image.closest(".illustration-shown")!;
    expect(shown.children).toHaveLength(2);
    expect(shown.children[0]).toContainElement(image);
    expect(shown.children[1]).toBe(within(frame).getByTestId("below"));
    expect(within(frame).getAllByTestId("below")).toHaveLength(1);
  });

  it("shrinks a file of the device to 512 px in WebP, keeps it, and shares it after a warning", async () => {
    const adapter = new LocalAdapter();
    await adapter.signUp("Iris", "");
    render(<Picker adapter={adapter} />);
    fireEvent.click(screen.getByRole("radio", { name: "Image de l'appareil" }));
    const input = screen.getByLabelText(/Choisir une image/);
    fireEvent.change(input, { target: { files: [new File(["photo"], "photo.png", { type: "image/png" })] } });

    await waitFor(() => expect(screen.queryByRole("alert")?.textContent ?? screen.getByTestId("value").textContent).toMatch(/^fichier:/));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(drawn).toEqual([[512, 256]]);
    const image = await screen.findByRole("img", { name: "Illustration choisie" });
    expect(image.getAttribute("src")).toMatch(/^data:image\/webp;base64,UklGR/);

    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter aux illustrations proposées" }));
    expect(confirm).toHaveBeenCalledWith(SHARE_QUESTION);
    expect((await adapter.listIllustrations()).shared).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter aux illustrations proposées" }));
    expect(await screen.findByText("Dans les illustrations proposées, visible de tous.")).toBeInTheDocument();
    expect((await adapter.listIllustrations()).shared).toHaveLength(1);
    // It comes after those of the Drive folder.
    fireEvent.click(screen.getByRole("radio", { name: "Illustrations proposées" }));
    expect(await screen.findByRole("button", { name: `Illustration proposée ${DRIVE_ILLUSTRATIONS.length + 1}` })).toHaveAttribute("aria-pressed", "true");
  });

  it("lets a game master take a proposed illustration out of the list", async () => {
    const adapter = new LocalAdapter();
    const master = await adapter.signUp("Chen", "");
    await adapter.createTable(master.id, "Table");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<Picker adapter={adapter} master />);
    fireEvent.click(screen.getByRole("button", { name: "Retirer l'illustration proposée 1" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^Illustration proposée \d+$/ })).toHaveLength(DRIVE_ILLUSTRATIONS.length - 1));
    expect((await adapter.listIllustrations()).hidden).toEqual([`drive:${DRIVE_IDS[0]}`]);
  });

  it("offers the illustrations in the order of the gender of the trainer: their own, then the duos, then the others", () => {
    const groupOf = new Map((DRIVE_ILLUSTRATIONS as Array<{ id: string; group: string }>).map((image) => [`drive:${image.id}`, image.group]));
    const groups = (refs: string[]) => [...new Set(refs.map((ref) => groupOf.get(ref)))];
    expect(groups(driveRefsFor("garcon"))).toEqual(["garcon", "groupe", "fille"]);
    expect(groups(driveRefsFor("fille"))).toEqual(["fille", "groupe", "garcon"]);
    expect(groups(driveRefsFor("indetermine"))).toEqual(["groupe", "garcon", "fille"]);
    expect(driveRefsFor("fille")).toHaveLength(DRIVE_ILLUSTRATIONS.length);
  });

  it("lets a game master give keywords to a proposed illustration, which the search then finds", async () => {
    expect(parseKeywords(" Ranger, duo ,, ranger ")).toEqual(["ranger", "duo"]);
    const adapter = new LocalAdapter();
    const master = await adapter.signUp("Chen", "");
    await adapter.createTable(master.id, "Table");
    render(<Picker adapter={adapter} master />);
    const list = screen.getByRole("list", { name: "Illustrations proposées" });
    fireEvent.click(within(list).getAllByRole("button", { name: /^Illustration proposée \d+$/ })[2]);
    fireEvent.change(screen.getByLabelText(/^Mots-clés de l'illustration/), { target: { value: "Ranger, Duo" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer les mots-clés" }));
    expect(await screen.findByText("Mots-clés enregistrés.")).toBeInTheDocument();
    expect((await adapter.listIllustrations()).keywords).toEqual({ [`drive:${DRIVE_IDS[2]}`]: ["duo", "ranger"] });
    fireEvent.change(screen.getByLabelText("Rechercher par mot-clé"), { target: { value: "rang" } });
    expect(within(screen.getByRole("list", { name: "Illustrations proposées" })).getAllByRole("button", { name: /^Illustration proposée \d+$/ })).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Rechercher par mot-clé"), { target: { value: "pirate" } });
    expect(screen.getByText("Aucune illustration n'a ce mot-clé.")).toBeInTheDocument();
  });
});
