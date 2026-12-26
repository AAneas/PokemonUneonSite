/**
 * How the site talks to the database: it only calls functions (supabase/migrations/0005 and later), one HTTP
 * request each, without any library. The tests give the adapter another `Rpc`, which calls the same functions in
 * a database kept in memory.
 */

/** Calls a function of the database with its named parameters, and gives what it returns (null for nothing). */
export type Rpc = (name: string, parameters: Record<string, unknown>) => Promise<unknown>;

/** The session does not exist, or no longer: expired, closed elsewhere, or closed by a temporary password. */
export const SESSION_REQUIRED = "UN001";
/** A game master wrote a temporary password: nothing else is allowed until it is changed. */
export const TEMPORARY_PASSWORD = "UN002";
/** The server could not be reached at all. */
export const UNREACHABLE = "unreachable";
/** A function of the database is missing: its latest migrations are not applied. */
const MISSING_FUNCTION = ["PGRST202", "42883"];

/** True for the failure of a function the database does not have yet: its latest migrations are to be applied. */
export function isMissingFunction(error: unknown): boolean {
  return error instanceof RpcError && MISSING_FUNCTION.includes(error.code);
}

/** A refusal of the database, or a failure to reach it; `code` is the one of PostgreSQL or of the API. */
export class RpcError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = "RpcError";
  }
}

/** The message shown for a failure: the database writes its own refusals in French, the rest is explained here. */
export function rpcFailure(code: string, message: string): RpcError {
  // P0001: a refusal written in a function (`raise exception`); UN…: the same, with a code the site knows.
  if (code === "P0001" || code.startsWith("UN")) return new RpcError(message, code);
  if (MISSING_FUNCTION.includes(code)) {
    return new RpcError("La base de données n'est pas à jour : ses dernières migrations (supabase/migrations) sont à appliquer.", code);
  }
  return new RpcError(`La base de données a refusé la demande (${code})${message ? ` : ${message}` : "."}`, code);
}

/** Calls the functions through the API of Supabase (PostgREST), with the public key of the project. */
export function httpRpc(url: string, key: string, timeout = 15_000): Rpc {
  const base = `${url.replace(/\/+$/, "")}/rest/v1/rpc/`;
  return async (name, parameters) => {
    let response: Response;
    let text: string;
    try {
      response = await fetch(base + name, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(parameters),
        // A request that never ends would stop the readings that follow it.
        signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(timeout) : undefined,
      });
      text = await response.text();
    } catch {
      throw new RpcError("Le serveur ne répond pas : vérifiez votre connexion à Internet.", UNREACHABLE);
    }
    let body: unknown = null;
    try {
      // A function that returns nothing answers without any text.
      if (text) body = JSON.parse(text);
    } catch {
      throw new RpcError(`Réponse illisible du serveur (${response.status}).`, String(response.status));
    }
    if (response.ok) return body;
    const failure = (body && typeof body === "object" ? body : {}) as { code?: unknown; message?: unknown };
    throw rpcFailure(
      typeof failure.code === "string" && failure.code ? failure.code : String(response.status),
      typeof failure.message === "string" ? failure.message : "",
    );
  };
}
