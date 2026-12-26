import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalAdapter } from "../data/localAdapter";
import DRIVE_ILLUSTRATIONS from "../data/driveIllustrations.json";
import { driveImageUrl, IllustrationPicker, illustrationSource, SHARE_QUESTION } from "./Illustration";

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
    expect(illustrationSource(`drive:${DRIVE_ILLUSTRATIONS[0]}`)).toBe("drive");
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
    expect(screen.getByTestId("value")).toHaveTextContent(`drive:${DRIVE_ILLUSTRATIONS[1]}`);
    expect(screen.getByRole("img", { name: "Illustration choisie" })).toHaveAttribute("src", driveImageUrl(`drive:${DRIVE_ILLUSTRATIONS[1]}`));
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
    expect((await adapter.listIllustrations()).hidden).toEqual([`drive:${DRIVE_ILLUSTRATIONS[0]}`]);
  });
});
