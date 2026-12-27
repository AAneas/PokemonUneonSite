import { afterEach, describe, expect, it, vi } from "vitest";
import { httpRpc, PAUSED, RpcError, SESSION_REQUIRED, TEMPORARY_PASSWORD, UNREACHABLE } from "./rpc";

/** What the API of Supabase (PostgREST) answers. */
function answer(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body), { status });
}

function serverAnswering(...answers: Array<Response | Error>) {
  const fetched = vi.fn(async (_url: string, _request: RequestInit) => {
    const next = answers.shift();
    if (!next) throw new Error("no answer left");
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal("fetch", fetched);
  return fetched;
}

describe("the calls to the functions of the database", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends one request for each call, with the public key, and the parameters in its body only", async () => {
    const fetched = serverAnswering(answer(200, { tables: [], memberships: [] }));
    const rpc = httpRpc("https://projet.supabase.co//", "cle-publique");
    expect(await rpc("sign_in", { p_pseudonyme: "Sacha", p_password: "secret" })).toEqual({ tables: [], memberships: [] });

    expect(fetched).toHaveBeenCalledTimes(1);
    const [url, request] = fetched.mock.calls[0];
    // Nothing of the call in the address: a password would be kept in the journals of the server.
    expect(url).toBe("https://projet.supabase.co/rest/v1/rpc/sign_in");
    expect(request.method).toBe("POST");
    expect(request.headers).toEqual({ apikey: "cle-publique", Authorization: "Bearer cle-publique", "Content-Type": "application/json" });
    expect(JSON.parse(request.body as string)).toEqual({ p_pseudonyme: "Sacha", p_password: "secret" });
  });

  it("gives null for a function that returns nothing, and what the others return, even null or a text", async () => {
    serverAnswering(answer(204), answer(200, "null"), answer(200, JSON.stringify("ABCD1234")));
    const rpc = httpRpc("https://projet.supabase.co", "cle");
    expect(await rpc("sign_out", { p_token: "t" })).toBeNull();
    expect(await rpc("current_account", { p_token: "t" })).toBeNull();
    expect(await rpc("regenerate_invite_code", { p_token: "t", p_table: "x" })).toBe("ABCD1234");
  });

  it("keeps the refusal that the database wrote, with its code", async () => {
    serverAnswering(
      answer(400, { code: "P0001", message: "Ce pseudonyme est déjà pris.", details: null, hint: null }),
      answer(400, { code: "UN001", message: "Connexion requise.", details: null, hint: null }),
      answer(400, { code: "UN002", message: "Changez d'abord votre mot de passe temporaire.", details: null, hint: null }),
    );
    const rpc = httpRpc("https://projet.supabase.co", "cle");
    const taken = await rpc("sign_up", {}).catch((error: unknown) => error);
    expect(taken).toBeInstanceOf(RpcError);
    expect(taken).toMatchObject({ code: "P0001", message: "Ce pseudonyme est déjà pris." });
    await expect(rpc("list_tables", {})).rejects.toMatchObject({ code: SESSION_REQUIRED, message: "Connexion requise." });
    await expect(rpc("list_tables", {})).rejects.toMatchObject({ code: TEMPORARY_PASSWORD, message: "Changez d'abord votre mot de passe temporaire." });
  });

  it("says that the migrations are to be applied when the database does not have a function", async () => {
    serverAnswering(answer(404, { code: "PGRST202", message: "Could not find the function public.find_pseudonymes(p_query) in the schema cache" }));
    await expect(httpRpc("https://projet.supabase.co", "cle")("find_pseudonymes", { p_query: "sa" })).rejects.toMatchObject({
      code: "PGRST202",
      message: "La base de données n'est pas à jour : ses dernières migrations (supabase/migrations) sont à appliquer.",
    });
  });

  it("explains every other failure with its code", async () => {
    serverAnswering(
      answer(403, { code: "42501", message: "permission denied for function session_owner" }),
      answer(500, {}),
      answer(502, "<html>Bad gateway</html>"),
    );
    const rpc = httpRpc("https://projet.supabase.co", "cle");
    await expect(rpc("session_owner", {})).rejects.toMatchObject({
      code: "42501", message: "La base de données a refusé la demande (42501) : permission denied for function session_owner",
    });
    await expect(rpc("list_tables", {})).rejects.toMatchObject({ code: "500", message: "La base de données a refusé la demande (500)." });
    await expect(rpc("list_tables", {})).rejects.toMatchObject({ code: "502", message: "Réponse illisible du serveur (502)." });
  });

  it("tells a server that cannot be reached apart from a refusal", async () => {
    // Neither the call nor the request that asks to read nothing gets an answer.
    const fetched = serverAnswering(new TypeError("Failed to fetch"), new TypeError("Failed to fetch"));
    const failure = await httpRpc("https://projet.supabase.co", "cle")("list_tables", { p_token: "t" }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(RpcError);
    expect(failure).toMatchObject({ code: UNREACHABLE, message: "Le serveur ne répond pas : vérifiez votre connexion à Internet." });
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it("says that the server is asleep when Supabase answers that the project is paused", async () => {
    serverAnswering(answer(540, { message: "Project paused" }), answer(540, "<html>paused</html>"));
    const rpc = httpRpc("https://projet.supabase.co", "cle");
    const asleep = { code: PAUSED, message: "Serveur en veille, réessayez dans une minute." };
    await expect(rpc("current_account", { p_token: "t" })).rejects.toMatchObject(asleep);
    await expect(rpc("current_account", { p_token: "t" })).rejects.toMatchObject(asleep);
  });

  it("takes a server that answers without letting the site read it as asleep, and sends it nothing to find out", async () => {
    // The browser hides the answer of a paused project (CORS): the call fails as if nothing answered.
    const fetched = serverAnswering(new TypeError("Failed to fetch"), answer(200));
    const failure = await httpRpc("https://projet.supabase.co", "cle")("sign_in", { p_pseudonyme: "Sacha", p_password: "secret" })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(RpcError);
    expect(failure).toMatchObject({ code: PAUSED, message: "Serveur en veille, réessayez dans une minute." });
    expect(fetched).toHaveBeenCalledTimes(2);
    const [url, request] = fetched.mock.calls[1];
    expect(url).toBe("https://projet.supabase.co/rest/v1/rpc/");
    expect(request).toMatchObject({ mode: "no-cors" });
    expect(request.headers).toBeUndefined();
    expect(request.body).toBeUndefined();
    expect(request.method).toBeUndefined();
  });

  it("does not take a server that is too slow, or a browser without a network, as asleep", async () => {
    const slow = new Error("The operation timed out.");
    slow.name = "TimeoutError";
    const fetched = serverAnswering(slow, new TypeError("Failed to fetch"));
    const rpc = httpRpc("https://projet.supabase.co", "cle");
    await expect(rpc("list_tables", { p_token: "t" })).rejects.toMatchObject({ code: UNREACHABLE });
    expect(fetched).toHaveBeenCalledTimes(1);
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await expect(rpc("list_tables", { p_token: "t" })).rejects.toMatchObject({ code: UNREACHABLE });
    expect(fetched).toHaveBeenCalledTimes(2);
    online.mockRestore();
  });

  it("gives up a request that does not end, where the browser allows it", async () => {
    const fetched = serverAnswering(answer(204));
    const timeout = vi.spyOn(AbortSignal, "timeout");
    await httpRpc("https://projet.supabase.co", "cle", 4_000)("sign_out", { p_token: "t" });
    expect(timeout).toHaveBeenCalledWith(4_000);
    expect(fetched.mock.calls[0][1].signal).toBe(timeout.mock.results[0].value);
    timeout.mockRestore();
  });
});
