import { lazy, Suspense, useEffect } from "react";
import type { GameAdapter } from "../data/gameAdapter";
import { closeSuggestions, useSuggestionsOpen } from "../suggestionsDialog";
import { setDraftAccount } from "./draft";
import { setIdentityNames } from "./identity";
import { InspectorOverlay } from "./Inspector";
import { hasMine, noteSuggestions, setMineAccount } from "./mine";

const SuggestionsScreen = lazy(() => import("../SuggestionsScreen"));

/** How often the answers to the proposals of this browser are looked for while the box is closed, in milliseconds. */
const ANSWERS_EVERY = 60_000;

/**
 * The « Boîte à propositions » over every page of a user signed in (questionnaire 130): the box when it is open, the
 * mode of inspection, the draft and the proposals of this browser for this account, the names that a block must not
 * show without asking, and now and then the answers of the game masters, for the mark on 📥.
 */
export default function SuggestionsLayer({ adapter, userId, names, isMaster }: {
  adapter: GameAdapter;
  userId: string;
  /** The pseudonym of the account and the names of its characters. */
  names: readonly string[];
  isMaster: boolean;
}) {
  const open = useSuggestionsOpen();

  useEffect(() => {
    setDraftAccount(userId);
    setMineAccount(userId);
    return () => {
      setDraftAccount(null);
      setMineAccount(null);
    };
  }, [userId]);

  const nameKey = names.join("\n");
  useEffect(() => {
    setIdentityNames(nameKey.split("\n"));
    return () => setIdentityNames([]);
  }, [nameKey]);

  useEffect(() => {
    if (open) return undefined;
    let alive = true;
    const read = () => {
      if (!hasMine() || document.hidden) return;
      adapter.listSuggestions().then((list) => { if (alive) noteSuggestions(list); }).catch(() => undefined);
    };
    read();
    const timer = window.setInterval(read, ANSWERS_EVERY);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [adapter, open]);

  return (
    <>
      {open && (
        <Suspense fallback={null}>
          <SuggestionsScreen adapter={adapter} isMaster={isMaster} onClose={closeSuggestions} />
        </Suspense>
      )}
      <InspectorOverlay />
    </>
  );
}
