import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SuggestionsScreen from "./SuggestionsScreen";
import { LocalAdapter, SUGGESTIONS_KEY } from "./data/localAdapter";
import { addDraftAttachment, clearDraft, getDraft, setDraftAccount } from "./suggestions/draft";
import { setIdentityNames } from "./suggestions/identity";
import { setMineAccount } from "./suggestions/mine";

/**
 * The « Boîte à propositions » of the questionnaire 130: the draft, its images and blocks, the question when a block
 * shows who wrote it, « Mes propositions », the status « Faite », « Copier pour Claude », the search and the similar
 * proposals. The local adapter stands for the database.
 */

const WEBP = btoa("RIFF\u0010\u0000\u0000\u0000WEBPVP8 \u0000\u0000");
vi.mock("./characters/Illustration", async (original) => ({
  ...(await original<typeof import("./characters/Illustration")>()),
  shrinkImage: vi.fn(async () => WEBP),
}));

async function signUp(name: string, master: boolean) {
  const adapter = new LocalAdapter();
  const user = await adapter.signUp(name, "motdepasse-123");
  if (master) await adapter.createTable(user.id, "Campagne");
  // What the layer of the box does for the account signed in.
  setDraftAccount(user.id);
  setMineAccount(user.id);
  return { adapter, user };
}

const card = (text: string) => within(screen.getByText(text, { selector: ".suggestion-text" }).closest<HTMLElement>(".suggestion")!);
const texts = () => [...document.querySelectorAll(".suggestion-text")].map((text) => text.textContent);
const attachments = () => within(screen.getByRole("list", { name: "Pièces jointes" }));
const BLOCK = { kind: "html" as const, html: "<p class=\"avatar\">Sacha</p>", page: "Mes tables › Mon compte", context: { theme: "sombre", window: "800×600" } };

describe("Boîte à propositions : pièces jointes et brouillon", () => {
  afterEach(() => {
    clearDraft();
    setDraftAccount(null);
    setMineAccount(null);
    setIdentityNames([]);
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("keeps the proposal being written when the box closes, and sends it with its images and blocks", async () => {
    const { adapter, user } = await signUp("Sacha", false);
    const first = render(<SuggestionsScreen adapter={adapter} isMaster={false} onClose={vi.fn()} />);
    await screen.findByText("Aucune proposition pour le moment.");
    fireEvent.change(screen.getByLabelText(/^Votre proposition/), { target: { value: "Le bouton Mon compte est trop petit" } });
    fireEvent.change(screen.getByLabelText("Catégorie"), { target: { value: "bug" } });
    // An image by its address (a link of Drive becomes its picture), then a file of the device.
    fireEvent.click(screen.getByRole("button", { name: /Lien d’image/ }));
    fireEvent.change(screen.getByLabelText("Adresse de l’image"), { target: { value: "https://drive.google.com/file/d/1abcdefghijklmnop/view" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    fireEvent.change(screen.getByLabelText("Image à joindre"), { target: { files: [new File(["x"], "capture.png", { type: "image/png" })] } });
    await waitFor(() => expect(attachments().getAllByRole("img")).toHaveLength(2));
    expect(attachments().getAllByRole("img")[0]).toHaveAttribute("src", "https://drive.google.com/thumbnail?id=1abcdefghijklmnop&sz=w1600");
    // A block designated in the mode of inspection, and an extract of the journal.
    addDraftAttachment(BLOCK);
    addDraftAttachment({ kind: "journal", entries: [{ kind: "erreur", message: "Lecture impossible" }] });
    first.unmount();

    // Opened again: everything is still there, kept in this browser for this account.
    render(<SuggestionsScreen adapter={adapter} isMaster={false} onClose={vi.fn()} />);
    expect(screen.getByLabelText(/^Votre proposition/)).toHaveValue("Le bouton Mon compte est trop petit");
    expect(screen.getByLabelText("Catégorie")).toHaveValue("bug");
    expect(screen.getByRole("list", { name: "Pièces jointes" }).children).toHaveLength(4);
    expect(attachments().getByText(/Élément : Mes tables › Mon compte/)).toBeInTheDocument();
    expect(localStorage.getItem(`pokemon-uneon:suggestion-draft:${user.id}`)).toContain("trop petit");
    // Each by its ✕.
    fireEvent.click(attachments().getAllByRole("button", { name: "Retirer cette pièce jointe" })[0]);
    expect(screen.getByRole("list", { name: "Pièces jointes" }).children).toHaveLength(3);

    // The block shows the pseudonym: the box asks first.
    setIdentityNames(["Sacha"]);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("« Sacha »"));
    expect(screen.queryByText("Merci ! Votre proposition est enregistrée.")).not.toBeInTheDocument();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(await screen.findByText("Merci ! Votre proposition est enregistrée.")).toBeInTheDocument();

    // Sent: the draft is gone, the proposal is « mine », anonymous; the player sees its image, not its blocks.
    expect(getDraft()).toMatchObject({ text: "", attachments: [] });
    expect(localStorage.getItem(`pokemon-uneon:suggestion-draft:${user.id}`)).toBeNull();
    const proposal = card("Le bouton Mon compte est trop petit");
    expect(proposal.getByText("Ma proposition")).toBeInTheDocument();
    expect(proposal.getByText("🐞 Bug")).toBeInTheDocument();
    await waitFor(() => expect(proposal.getByRole("img", { name: "Image jointe à la proposition" })).toHaveAttribute("src", `data:image/webp;base64,${WEBP}`));
    expect(proposal.queryByText(/Élément joint/)).not.toBeInTheDocument();
    expect(proposal.queryByText(/Extrait du journal/)).not.toBeInTheDocument();
    expect(localStorage.getItem(SUGGESTIONS_KEY)).not.toContain(user.id);
  });

  it("shows a game master the blocks and the extracts, marks a proposal done and copies it for Claude", async () => {
    const { adapter } = await signUp("Pierre", true);
    await adapter.addSuggestion("Le bouton est caché", { category: "site", attachments: [BLOCK, { kind: "journal", entries: [{ kind: "erreur", message: "Oups" }] }], authorKey: null });
    const write = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: write } });
    render(<SuggestionsScreen adapter={adapter} isMaster onClose={vi.fn()} />);
    await waitFor(() => expect(texts()).toEqual(["Le bouton est caché"]));
    const proposal = card("Le bouton est caché");

    const block = proposal.getByText(/Élément joint : Mes tables › Mon compte/).closest("details")!;
    fireEvent.click(within(block).getByText(/Élément joint/));
    block.open = true;
    fireEvent(block, new Event("toggle"));
    // The preview runs in a frame that allows nothing; the code is shown as text.
    const frame = await within(block).findByTitle("Aperçu de l’élément joint");
    expect(frame).toHaveAttribute("sandbox", "");
    expect(frame.getAttribute("srcdoc")).toContain("Content-Security-Policy");
    expect(frame.getAttribute("srcdoc")).toContain("<p class=\"avatar\">Sacha</p>");
    fireEvent.click(within(block).getByRole("button", { name: "Code" }));
    expect(within(block).getByText("<p class=\"avatar\">Sacha</p>")).toBeInTheDocument();
    expect(within(block).getByText("thème sombre · fenêtre 800×600")).toBeInTheDocument();
    expect(proposal.getByText("Extrait du journal (1 entrée)")).toBeInTheDocument();

    fireEvent.click(proposal.getByRole("button", { name: /Copier pour Claude/ }));
    await waitFor(() => expect(write).toHaveBeenCalled());
    expect(write.mock.calls[0][0]).toContain("```html\n<p class=\"avatar\">Sacha</p>\n```");

    fireEvent.click(proposal.getByRole("button", { name: "Faite" }));
    await waitFor(() => expect(proposal.getByText("🛠️ Faite")).toBeInTheDocument());
    fireEvent.click(within(screen.getByRole("group", { name: "Filtrer les propositions" })).getByRole("button", { name: "Faites 1" }));
    expect(texts()).toEqual(["Le bouton est caché"]);
  });

  it("lets the browser that sent a proposal edit it, then withdraw it", async () => {
    const { adapter } = await signUp("Sacha", false);
    render(<SuggestionsScreen adapter={adapter} isMaster={false} onClose={vi.fn()} />);
    await screen.findByText("Aucune proposition pour le moment.");
    fireEvent.change(screen.getByLabelText(/^Votre proposition/), { target: { value: "Une idée" } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    await waitFor(() => expect(texts()).toEqual(["Une idée"]));

    fireEvent.click(card("Une idée").getByRole("button", { name: "Modifier" }));
    fireEvent.change(screen.getByLabelText(/^Ma proposition/), { target: { value: "Une idée précisée" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(texts()).toEqual(["Une idée précisée"]));
    expect(card("Une idée précisée").getByText("modifiée")).toBeInTheDocument();

    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(card("Une idée précisée").getByRole("button", { name: "Retirer" }));
    expect(await screen.findByText("Aucune proposition pour le moment.")).toBeInTheDocument();
  });

  it("shows the proposals like the one being written, and searches, filters and sorts the list", async () => {
    const { adapter } = await signUp("Sacha", false);
    const fishing = await adapter.addSuggestion("Ajouter un mini-jeu de pêche à la ligne", { category: "site", attachments: [], authorKey: null });
    await adapter.addSuggestion("Corriger les PV de Bulbizarre", { category: "pokedex", attachments: [], authorKey: null });
    await adapter.reactToSuggestion(fishing.id, "up");
    render(<SuggestionsScreen adapter={adapter} isMaster={false} onClose={vi.fn()} />);
    await waitFor(() => expect(texts()).toHaveLength(2));

    fireEvent.change(screen.getByLabelText(/^Votre proposition/), { target: { value: "Un mini-jeu de pêche en mer" } });
    const similar = within(screen.getByText(/Ces propositions ressemblent/).closest<HTMLElement>(".suggestion-similar")!);
    fireEvent.click(similar.getByRole("button", { name: "Ajouter un mini-jeu de pêche à la ligne" }));
    expect(document.querySelector(".suggestion.highlighted .suggestion-text")).toHaveTextContent("Ajouter un mini-jeu de pêche à la ligne");

    fireEvent.change(screen.getByLabelText("Rechercher"), { target: { value: "bulbi" } });
    expect(texts()).toEqual(["Corriger les PV de Bulbizarre"]);
    fireEvent.change(screen.getByLabelText("Rechercher"), { target: { value: "" } });
    fireEvent.change(document.getElementById("suggestion-category-filter")!, { target: { value: "site" } });
    expect(texts()).toEqual(["Ajouter un mini-jeu de pêche à la ligne"]);
    fireEvent.change(document.getElementById("suggestion-category-filter")!, { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Trier"), { target: { value: "liked" } });
    expect(texts()[0]).toBe("Ajouter un mini-jeu de pêche à la ligne");
  });

  it("takes an image pasted in the field, three at most", async () => {
    const { adapter } = await signUp("Sacha", false);
    render(<SuggestionsScreen adapter={adapter} isMaster={false} onClose={vi.fn()} />);
    await screen.findByText("Aucune proposition pour le moment.");
    const field = screen.getByLabelText(/^Votre proposition/);
    const image = new File(["x"], "capture.png", { type: "image/png" });
    for (let index = 0; index < 3; index += 1) {
      fireEvent.paste(field, { clipboardData: { files: [image] } });
      await waitFor(() => expect(attachments().getAllByRole("img")).toHaveLength(index + 1));
    }
    expect(screen.getByRole("button", { name: "Image" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Lien d’image/ })).toBeDisabled();
    fireEvent.paste(field, { clipboardData: { files: [image] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("3 images au plus par proposition.");
  });
});
