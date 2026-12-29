import { describe, expect, it, vi } from "vitest";
import type { GameAdapter } from "../data/gameAdapter";
import { BATTLE_MOVED_ON, BATTLE_OVER, RpcError, UNREACHABLE } from "../data/rpc";
import type { BattleSave, LoadedBattle, SharedBattle } from "../types";
import { BattleSaver, freshChoices, newLink, takeChoices, type SharedFight } from "./sharing";

// The fight of the game master saved as it goes on (migration 0018): one save at a time, always the last state of the
// fight; what is lost on the way is sent again; another screen that went on with it is followed.

const tick = () => new Promise((done) => { setTimeout(done, 0); });
const at = (turn: number): SharedFight => ({ link: newLink({ id: "c1", version: 1 }), save: () => ({ step: `${turn}:action`, state: { turn }, shown: {}, orders: {} }) as unknown as BattleSave });
const loaded = (change: Partial<LoadedBattle> = {}): LoadedBattle => ({
  id: "c1", tableId: "t1", kind: "duel", title: "Solal", encounterId: null, characters: ["iris"], step: "9:action", version: 5, writer: "autre", closed: false, ended: false, state: {}, ...change,
});
const heard = (change: Partial<SharedBattle> = {}) => ({ id: "c1", version: 1, writer: "ici", closed: false, choices: [], step: "1:action", ...change }) as SharedBattle;

function stage() {
  const pending: Array<{ version: number; save: BattleSave; answer: (version: number | Error) => void }> = [];
  const events = { onSaved: vi.fn(), onMoved: vi.fn(), onOver: vi.fn(), onTrouble: vi.fn() };
  const adapter = {
    saveBattle: vi.fn((_: string, version: number, save: BattleSave) => new Promise<number>((done, fail) => {
      pending.push({ version, save, answer: (result) => (typeof result === "number" ? done(result) : fail(result)) });
    })),
    loadBattle: vi.fn(async () => loaded()),
    closeBattle: vi.fn(async () => undefined),
  };
  const saver = new BattleSaver(adapter as unknown as GameAdapter, "c1", 1, () => events, "ici");
  /** Answers the save that is waited for, and lets what follows happen. */
  const answer = async (result: number | Error) => {
    pending.shift()!.answer(result);
    await tick();
  };
  return { adapter, saver, events, pending, answer };
}

describe("the fight saved as it goes on", () => {
  it("sends one save at a time, always of the fight as it is last, and nothing that the base already has", async () => {
    const { saver, adapter, events, pending, answer } = stage();
    for (const turn of [1, 2, 3]) saver.want(at(turn));
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ version: 1, save: { step: "1:action", writer: "ici", used: {} } });
    await answer(2);
    expect(events.onSaved).toHaveBeenCalledWith("c1", 2);
    // The second state was never sent: the third one replaced it meanwhile.
    expect(pending[0]).toMatchObject({ version: 2, save: { step: "3:action" } });
    await answer(3);
    saver.want(at(3));
    await tick();
    expect(adapter.saveBattle).toHaveBeenCalledTimes(2);
    expect(saver.version).toBe(3);
  });

  it("tells what goes wrong, and sends again what did not reach the base", async () => {
    const { saver, adapter, events, pending, answer } = stage();
    saver.want(at(1));
    await answer(new RpcError("La base ne répond pas.", UNREACHABLE));
    expect(events.onTrouble).toHaveBeenLastCalledWith("La base ne répond pas.");
    expect(pending).toHaveLength(0);
    saver.retry();
    expect(pending[0]).toMatchObject({ version: 1, save: { step: "1:action" } });
    await answer(2);
    expect(events.onTrouble).toHaveBeenLastCalledWith("");
    // Refused as it is: sent again once the fight changed only.
    saver.want(at(2));
    await answer(new Error("Ce combat est trop long pour être enregistré."));
    expect(events.onTrouble).toHaveBeenLastCalledWith("Ce combat est trop long pour être enregistré.");
    saver.retry();
    expect(pending).toHaveLength(0);
    saver.want(at(3));
    expect(pending[0]).toMatchObject({ version: 2, save: { step: "3:action" } });
    await answer(3);
    expect(adapter.saveBattle).toHaveBeenCalledTimes(4);
  });

  it("goes on from its own save when only the answer to it was lost", async () => {
    const { saver, adapter, events, pending, answer } = stage();
    adapter.loadBattle.mockResolvedValue(loaded({ version: 2, writer: "ici" }));
    saver.want(at(1));
    await answer(new RpcError("Ce combat a continué sur un autre écran.", BATTLE_MOVED_ON));
    expect(events.onMoved).not.toHaveBeenCalled();
    expect(pending[0]).toMatchObject({ version: 2, save: { step: "1:action" } });
    await answer(3);
    expect(saver.version).toBe(3);
  });

  it("follows another screen that went on with the fight: its version is shown, then what is played from there is sent", async () => {
    const { saver, adapter, events, pending, answer } = stage();
    saver.want(at(1));
    saver.want(at(2));
    await answer(new RpcError("Ce combat a continué sur un autre écran.", BATTLE_MOVED_ON));
    expect(events.onMoved).toHaveBeenCalledWith(loaded());
    // What this screen had is left aside; what it shows now comes from the base: nothing to send.
    saver.want(at(9));
    await tick();
    expect(adapter.saveBattle).toHaveBeenCalledTimes(1);
    saver.want(at(10));
    expect(pending[0]).toMatchObject({ version: 5, save: { step: "10:action" } });
    await answer(6);
  });

  it("hears from the base that another screen went on, or that the fight is over", async () => {
    const { saver, adapter, events, answer } = stage();
    saver.want(at(1));
    await answer(2);
    // Older than its last save, or its own: nothing new.
    await saver.hear(heard({ version: 1, writer: "autre" }));
    await saver.hear(heard({ version: 2 }));
    await saver.hear(heard({ version: 3 }));
    expect(adapter.loadBattle).not.toHaveBeenCalled();
    await saver.hear(heard({ version: 5, writer: "autre" }));
    expect(events.onMoved).toHaveBeenCalledTimes(1);
    await saver.hear(undefined);
    expect(events.onOver).toHaveBeenCalledWith("c1");
    saver.want(at(4));
    await tick();
    expect(adapter.saveBattle).toHaveBeenCalledTimes(1);
  });

  it("does not take a reading made while it saves for the truth", async () => {
    const { saver, events, answer } = stage();
    saver.want(at(1));
    await saver.hear(undefined);
    await saver.hear(heard({ version: 9, writer: "autre" }));
    expect(events.onOver).not.toHaveBeenCalled();
    expect(events.onMoved).not.toHaveBeenCalled();
    await answer(2);
  });

  it("is told that the fight was stopped, once", async () => {
    const { saver, events, answer, adapter } = stage();
    saver.want(at(1));
    await answer(new RpcError("Ce combat est terminé.", BATTLE_OVER));
    expect(events.onOver).toHaveBeenCalledTimes(1);
    saver.retry();
    saver.want(at(2));
    await tick();
    expect(adapter.saveBattle).toHaveBeenCalledTimes(1);
    // Read as closed after another screen went on with it.
    const other = stage();
    other.adapter.loadBattle.mockResolvedValue(loaded({ closed: true }));
    other.saver.want(at(1));
    await other.answer(new RpcError("…", BATTLE_MOVED_ON));
    expect(other.events.onOver).toHaveBeenCalledTimes(1);
    expect(other.events.onMoved).not.toHaveBeenCalled();
  });

  it("stops sharing once what was being sent is, at the version it got", async () => {
    const { saver, adapter, answer } = stage();
    saver.want(at(1));
    saver.want(at(2));
    const closed = saver.close();
    expect(adapter.closeBattle).not.toHaveBeenCalled();
    await answer(2);
    await closed;
    expect(adapter.saveBattle).toHaveBeenCalledTimes(1);
    expect(adapter.closeBattle).toHaveBeenCalledWith("c1", 2);
  });

  it("stops the fight it played even when an answer was lost, but not the one another screen plays", async () => {
    const moved = new RpcError("…", BATTLE_MOVED_ON);
    const own = stage();
    own.adapter.closeBattle.mockRejectedValueOnce(moved);
    own.adapter.loadBattle.mockResolvedValue(loaded({ version: 4, writer: "ici" }));
    await own.saver.close();
    expect(own.adapter.closeBattle).toHaveBeenLastCalledWith("c1", 4);

    const others = stage();
    others.adapter.closeBattle.mockRejectedValueOnce(moved);
    await others.saver.close();
    expect(others.adapter.closeBattle).toHaveBeenCalledTimes(1);

    const over = stage();
    over.adapter.closeBattle.mockRejectedValueOnce(new RpcError("…", BATTLE_OVER));
    await expect(over.saver.close()).resolves.toBeUndefined();

    const away = stage();
    away.adapter.closeBattle.mockRejectedValueOnce(new RpcError("La base ne répond pas.", UNREACHABLE));
    await expect(away.saver.close()).rejects.toThrow("La base ne répond pas.");
  });
});

describe("the choices of the players", () => {
  const link = { ...newLink({ id: "c1", version: 1 }), used: { iris: 3 } };
  const battle = heard({ step: "2:action", choices: [{ character: "iris", rev: 4, choice: { leave: true } }, { character: "noé", rev: 2, choice: { actors: [{ id: "n1", move: 0 }] } }] });

  it("are those of this step that were not played yet", () => {
    expect([...freshChoices(battle, link, "2:action")]).toEqual([["iris", { rev: 4, choice: { leave: true } }], ["noé", { rev: 2, choice: { actors: [{ id: "n1", move: 0 }] } }]]);
    // The base is late: what it has is for the step before. Another fight, or none.
    expect(freshChoices(battle, link, "3:action").size).toBe(0);
    expect(freshChoices(battle, { ...link, id: "c2" }, "2:action").size).toBe(0);
    expect(freshChoices(battle, undefined, "2:action").size).toBe(0);
    expect(freshChoices(undefined, link, "2:action").size).toBe(0);
    expect([...freshChoices(battle, { ...link, used: { iris: 4 } }, "2:action").keys()]).toEqual(["noé"]);
  });

  it("are not asked for again once played; a refused flight is told for its step", () => {
    const chosen = freshChoices(battle, link, "2:action");
    expect(takeChoices(link, chosen, ["iris", "noé", "zoé"])).toEqual({ ...link, used: { iris: 4, noé: 2 } });
    expect(takeChoices(link, chosen, ["iris"], "2:action")).toEqual({ ...link, used: { iris: 4 }, refused: { iris: "2:action" } });
  });
});
