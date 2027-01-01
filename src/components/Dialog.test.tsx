import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialog, Question } from "./Dialog";

describe("a window over the page", () => {
  afterEach(cleanup);

  it("takes the focus and gives it back, and closes with its cross, Escape or a click outside", () => {
    const onClose = vi.fn();
    render(<button>Ouvrir</button>);
    const opener = screen.getByRole("button", { name: "Ouvrir" });
    opener.focus();
    const { unmount } = render(<Dialog className="essai" titleId="essai" title="Essai" aside={<b>à côté</b>} onClose={onClose} over={<p>dessus</p>}><p>Contenu</p></Dialog>);
    const dialog = screen.getByRole("dialog", { name: "Essai" });
    expect(dialog).toHaveFocus();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toContainElement(screen.getByText("Contenu"));
    expect(dialog).toContainElement(screen.getByText("à côté"));
    expect(dialog).not.toContainElement(screen.getByText("dessus"));
    fireEvent.mouseDown(screen.getByText("Contenu"));
    fireEvent.keyDown(window, { key: "Enter" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.mouseDown(dialog.parentElement!);
    expect(onClose).toHaveBeenCalledTimes(3);
    unmount();
    expect(opener).toHaveFocus();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("keeps the page under it still, and the room of its scroll bar empty", () => {
    const { documentElement: page, body } = document;
    vi.spyOn(page, "clientWidth", "get").mockReturnValue(window.innerWidth - 15);
    body.style.paddingRight = "3px";
    const { unmount } = render(<Dialog className="essai" titleId="essai" title="Essai" onClose={vi.fn()}>Contenu</Dialog>);
    expect([page.style.overflow, body.style.paddingRight]).toEqual(["hidden", "15px"]);
    unmount();
    expect([page.style.overflow, body.style.paddingRight]).toEqual(["", "3px"]);
    body.style.paddingRight = "";
    vi.restoreAllMocks();
  });

  it("lets the page scroll again once the last window is closed, whichever opened first", () => {
    const { style } = document.documentElement;
    const open = (title: string) => render(<Dialog className="essai" titleId={title} title={title} onClose={vi.fn()}>Contenu</Dialog>);
    const [first, second] = [open("un"), open("deux")];
    first.unmount();
    expect(style.overflow).toBe("hidden");
    second.unmount();
    expect(style.overflow).toBe("");
  });

  it("asks a question over the window: it takes the focus, and a click outside it goes back, unless something is under way", () => {
    const onBack = vi.fn();
    const onClose = vi.fn();
    const window = (question: ReactNode) => <Dialog className="essai" titleId="essai" title="Essai" onClose={onClose} over={question}><p>Contenu</p></Dialog>;
    const asked = (busy: boolean) => window(<Question id="sur" title="Sûr ?" text={<p>Pour de bon.</p>} busy={busy} onBack={onBack}><button>Oui</button></Question>);
    const { rerender } = render(window(null));
    expect(screen.getByRole("dialog", { name: "Essai" })).toHaveFocus();
    rerender(asked(false));
    const question = screen.getByRole("alertdialog", { name: "Sûr ?" });
    expect(question).toHaveFocus();
    expect(question).toHaveAccessibleDescription("Pour de bon.");
    expect(question).toContainElement(screen.getByRole("button", { name: "Oui" }));
    fireEvent.mouseDown(screen.getByText("Pour de bon."));
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.mouseDown(question.parentElement!);
    expect(onBack).toHaveBeenCalledTimes(1);
    rerender(asked(true));
    fireEvent.mouseDown(question.parentElement!);
    expect(onBack).toHaveBeenCalledTimes(1);
    // The window stays open under it.
    expect(onClose).not.toHaveBeenCalled();
  });

  it("names its cross as asked, and keeps it off while something is under way", () => {
    render(<Dialog className="essai" titleId="essai" title="Essai" closeLabel="Quitter le magasin" busy onClose={vi.fn()}>Contenu</Dialog>);
    expect(screen.getByRole("button", { name: "Quitter le magasin" })).toBeDisabled();
  });
});
