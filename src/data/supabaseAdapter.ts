import { createClient, type SupabaseClient, type RealtimeChannel } from "@supabase/supabase-js";
import type { AppUser, Suggestion, SuggestionComment, SuggestionReaction, SuggestionStatus, Table, TableMembership, UserSettings } from "../types";
import { cleanAnswer, cleanComment, cleanSuggestion, cleanTableName, type GameAdapter } from "./gameAdapter";
import { readLocalArtworkDirections, readLocalUserSettings, writeLocalArtworkDirections, writeLocalUserSettings } from "./localAdapter";

/** The columns of a table read by the site; `capstick_obtained` comes with migration 0002. */
const TABLE_COLUMNS = "id,name,invite_code,owner_id,updated_at,capstick_obtained";
const OLD_TABLE_COLUMNS = "id,name,invite_code,owner_id,updated_at";

type TableRow = { id: string; name: string; invite_code: string; owner_id: string; updated_at: string; capstick_obtained?: boolean };

function toTable(row: TableRow): Table {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.invite_code,
    ownerId: row.owner_id,
    updatedAt: row.updated_at,
    capstickObtained: row.capstick_obtained === true,
  };
}

/** True when the error says that a column, or a function, of a migration not applied yet is missing. */
function isMissing(error: { code?: string } | null): boolean {
  return error?.code === "42703" || error?.code === "PGRST204" || error?.code === "PGRST202" || error?.code === "42883";
}

/** The server answers a thousand rows at most at a time. */
const PAGE_SIZE = 1000;

function normalizePseudonyme(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .toLowerCase();
}

export class SupabaseAdapter implements GameAdapter {
  private readonly client: SupabaseClient;

  constructor(url: string, anonKey: string) {
    this.client = createClient(url, anonKey);
  }

  async signIn(pseudonyme: string, password: string): Promise<AppUser> {
    const email = `${normalizePseudonyme(pseudonyme)}@capture-styler.local`;
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw new Error("Pseudonyme ou mot de passe incorrect.");
    return this.userFromProfile(data.user.id);
  }

  async signUp(pseudonyme: string, password: string): Promise<AppUser> {
    const clean = pseudonyme.trim();
    if (password.length < 8) throw new Error("Le mot de passe doit contenir au moins 8 caractères.");
    const email = `${normalizePseudonyme(clean)}@capture-styler.local`;
    const { data, error } = await this.client.auth.signUp({ email, password });
    if (error) throw error;
    if (!data.user) throw new Error("Création du compte impossible.");
    const { error: profileError } = await this.client.from("profiles").insert({
      id: data.user.id,
      pseudonyme: clean,
      display_name: clean,
    });
    if (profileError) throw profileError;
    return { id: data.user.id, pseudonyme: clean, displayName: clean };
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut();
    if (error) throw error;
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    if (newPassword.length < 8) throw new Error("Le nouveau mot de passe doit contenir au moins 8 caractères.");
    const { data: sessionData } = await this.client.auth.getSession();
    if (!sessionData.session?.user.email) throw new Error("Vous devez être connecté.");
    const { error: verificationError } = await this.client.auth.signInWithPassword({
      email: sessionData.session.user.email,
      password: currentPassword,
    });
    if (verificationError) throw new Error("Mot de passe actuel incorrect.");
    const { error } = await this.client.auth.updateUser({ password: newPassword });
    if (error) throw error;
  }

  async currentUser(): Promise<AppUser | null> {
    const { data } = await this.client.auth.getSession();
    if (!data.session) return null;
    return this.userFromProfile(data.session.user.id);
  }

  async findPseudonymes(query: string): Promise<string[]> {
    const clean = query.trim();
    if (!clean) return [];
    const { data, error } = await this.client
      .from("profiles")
      .select("pseudonyme")
      .ilike("pseudonyme", `%${clean}%`)
      .limit(8);
    if (error) return [];
    return (data ?? []).map((row) => row.pseudonyme as string);
  }

  async listTables(userId: string): Promise<{ tables: Table[]; memberships: TableMembership[] }> {
    const { data: ownMemberships, error: membershipError } = await this.client
      .from("table_memberships")
      .select("table_id,user_id,role")
      .eq("user_id", userId);
    if (membershipError) throw membershipError;
    const ids = (ownMemberships ?? []).map((row) => row.table_id as string);
    if (!ids.length) return { tables: [], memberships: [] };
    const { data: membershipRows, error: allMembershipsError } = await this.client
      .from("table_memberships")
      .select("table_id,user_id,role")
      .in("table_id", ids);
    if (allMembershipsError) throw allMembershipsError;
    const memberIds = [...new Set((membershipRows ?? []).map((row) => row.user_id as string))];
    const { data: profiles, error: profilesError } = await this.client
      .from("profiles")
      .select("id,display_name")
      .in("id", memberIds);
    if (profilesError) throw profilesError;
    const displayNames = new Map((profiles ?? []).map((profile) => [profile.id as string, profile.display_name as string]));
    const memberships: TableMembership[] = (membershipRows ?? []).map((row) => ({
      tableId: row.table_id,
      userId: row.user_id,
      role: row.role as "mj" | "joueur",
      displayName: displayNames.get(row.user_id) ?? "Joueur inconnu",
    }));
    const tables = await this.readTables(ids);
    // The phobias of a table, for its game masters only; nothing while migration 0004 is not applied.
    const mastered = new Set((ownMemberships ?? []).filter((row) => row.role === "mj").map((row) => row.table_id as string));
    await Promise.all(tables.filter((table) => mastered.has(table.id)).map(async (table) => {
      const { data: phobias, error: phobiaError } = await this.client.rpc("table_phobias", { p_table: table.id });
      if (!phobiaError) table.phobias = (phobias as string[] | null) ?? [];
    }));
    return { tables, memberships };
  }

  /** The tables asked for, the latest changed first; without the « 🌀 » box while migration 0002 is not applied. */
  private async readTables(ids: string[]): Promise<Table[]> {
    const query = (columns: string) => this.client.from("tables").select(columns).in("id", ids).order("updated_at", { ascending: false });
    let { data, error } = await query(TABLE_COLUMNS);
    if (isMissing(error)) ({ data, error } = await query(OLD_TABLE_COLUMNS));
    if (error) throw error;
    return ((data ?? []) as unknown as TableRow[]).map(toTable);
  }

  async createTable(ownerId: string, name: string): Promise<Table> {
    const cleanName = name.trim();
    if (!cleanName) throw new Error("Le nom de la table est requis.");
    const inviteCode = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    const { data, error } = await this.client
      .from("tables")
      .insert({ name: cleanName, invite_code: inviteCode, owner_id: ownerId })
      .select(OLD_TABLE_COLUMNS)
      .single();
    if (error) throw error;
    const membershipError = await this.client
      .from("table_memberships")
      .insert({ table_id: data.id, user_id: ownerId, role: "mj" });
    if (membershipError.error) throw membershipError.error;
    return toTable(data);
  }

  async joinTable(userId: string, inviteCode: string): Promise<Table> {
    // The function of the database checks the code and always gives the role « joueur » (migration 0002).
    const { data: tableId, error: joinError } = await this.client.rpc("join_table", { p_invite_code: inviteCode });
    if (!joinError) {
      const [table] = await this.readTables([tableId as string]);
      if (!table) throw new Error("Code d'invitation introuvable.");
      return table;
    }
    if (!isMissing(joinError)) throw new Error(joinError.message || "Impossible de rejoindre la table.");
    // Migration 0002 not applied yet: as before.
    const { data, error } = await this.client
      .from("tables")
      .select(OLD_TABLE_COLUMNS)
      .eq("invite_code", inviteCode.trim().toUpperCase())
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Code d'invitation introuvable.");
    const { error: membershipError } = await this.client
      .from("table_memberships")
      .upsert({ table_id: data.id, user_id: userId, role: "joueur" }, { onConflict: "table_id,user_id" });
    if (membershipError) throw membershipError;
    return toTable(data);
  }

  async setCapstickObtained(tableId: string, obtained: boolean): Promise<void> {
    const { data, error } = await this.client
      .from("tables")
      .update({ capstick_obtained: obtained, updated_at: new Date().toISOString() })
      .eq("id", tableId)
      .select("id");
    if (isMissing(error)) throw new Error("La base doit d'abord être mise à jour (supabase/migrations/0002_capstick_et_meneurs.sql).");
    if (error) throw error;
    // The rules of the database let nothing through for someone who is not a game master of the table.
    if (!data?.length) throw new Error("Seul un meneur de la table peut cocher « Capstick obtenu ».");
  }

  async demoteToPlayer(tableId: string, userId: string): Promise<void> {
    await this.call("demote_to_player", { p_table: tableId, p_user: userId }, "Impossible de faire repasser ce meneur joueur.");
  }

  async removeMember(tableId: string, userId: string): Promise<void> {
    await this.call("remove_member", { p_table: tableId, p_user: userId }, "Impossible de retirer ce membre.");
  }

  async leaveTable(tableId: string): Promise<void> {
    await this.call("leave_table", { p_table: tableId }, "Impossible de quitter la table.");
  }

  async renameTable(tableId: string, name: string): Promise<void> {
    const { data, error } = await this.client
      .from("tables")
      .update({ name: cleanTableName(name), updated_at: new Date().toISOString() })
      .eq("id", tableId)
      .select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("Seul un meneur de la table peut la renommer.");
  }

  async deleteTable(tableId: string): Promise<void> {
    const { data, error } = await this.client.from("tables").delete().eq("id", tableId).select("id");
    if (error) throw error;
    // Without migration 0004, or for someone else than the creator, the rules of the database delete nothing.
    if (!data?.length) throw new Error("Seul le créateur de la table peut la supprimer (la base doit avoir la migration 0004).");
  }

  async regenerateInviteCode(tableId: string): Promise<string> {
    return (await this.call("regenerate_invite_code", { p_table: tableId }, "Impossible de changer le code d'invitation.")) as string;
  }

  /** Calls a function of the database added by migration 0004. */
  private async call(name: string, args: Record<string, unknown>, failure: string): Promise<unknown> {
    const { data, error } = await this.client.rpc(name, args);
    if (isMissing(error)) throw new Error("La base doit d'abord être mise à jour (supabase/migrations/0004_gestion_des_tables.sql).");
    if (error) throw new Error(error.message || failure);
    return data;
  }

  async promoteToMaster(tableId: string, userId: string): Promise<void> {
    const { error } = await this.client.rpc("promote_to_master", { p_table: tableId, p_user: userId });
    if (isMissing(error)) throw new Error("La base doit d'abord être mise à jour (supabase/migrations/0002_capstick_et_meneurs.sql).");
    if (error) throw new Error(error.message || "Impossible de faire passer ce joueur meneur.");
  }

  /**
   * Settings follow the account (table `user_settings`, see supabase/schema.sql). This browser keeps a copy,
   * used when the table cannot be reached, for instance before its script was run.
   */
  async loadUserSettings(userId: string): Promise<UserSettings | null> {
    const { data, error } = await this.client
      .from("user_settings")
      .select("data")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data?.data) return readLocalUserSettings(userId);
    const settings = data.data as UserSettings;
    writeLocalUserSettings(userId, settings);
    return settings;
  }

  async saveUserSettings(userId: string, settings: UserSettings): Promise<void> {
    writeLocalUserSettings(userId, settings);
    const { error } = await this.client
      .from("user_settings")
      .upsert({ user_id: userId, data: settings, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw error;
  }

  /**
   * The direction of the artworks is the same for everyone (table `pokemon_artwork_directions`, see
   * supabase/schema.sql). This browser keeps a copy, used when the table cannot be reached, for instance
   * before its script was run.
   */
  async loadArtworkDirections(): Promise<Record<string, boolean>> {
    const directions: Record<string, boolean> = {};
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await this.client
        .from("pokemon_artwork_directions")
        .select("pokemon_id,faces_right")
        .order("pokemon_id")
        .range(from, from + PAGE_SIZE - 1);
      if (error) return readLocalArtworkDirections();
      for (const row of data ?? []) directions[row.pokemon_id as string] = row.faces_right as boolean;
      if ((data ?? []).length < PAGE_SIZE) break;
    }
    writeLocalArtworkDirections(directions);
    return directions;
  }

  async saveArtworkDirection(pokemonId: string, facesRight: boolean): Promise<void> {
    writeLocalArtworkDirections({ ...readLocalArtworkDirections(), [pokemonId]: facesRight });
    const { data } = await this.client.auth.getSession();
    const { error } = await this.client
      .from("pokemon_artwork_directions")
      .upsert(
        { pokemon_id: pokemonId, faces_right: facesRight, updated_by: data.session?.user.id ?? null, updated_at: new Date().toISOString() },
        { onConflict: "pokemon_id" },
      );
    if (error) throw error;
  }

  /**
   * The proposals of the "Boîte à propositions" (table `suggestions`, see supabase/schema.sql): no column says who
   * wrote or answered them.
   */
  async listSuggestions(): Promise<Suggestion[]> {
    const [suggestions, comments, counts, mine] = await Promise.all([
      this.readSuggestions(),
      this.readAll<{ id: string; suggestion_id: string; text: string; created_at: string }>("suggestion_comments", "id,suggestion_id,text,created_at", "created_at", true),
      // Until migration 0003 is applied, the proposals are listed without comments nor reactions.
      this.client.rpc("suggestion_reaction_counts").then(({ data, error }) => {
        if (error && !isMissing(error) && error.code !== "42P01") throw error;
        return (data ?? []) as Array<{ suggestion_id: string; up: number; down: number }>;
      }),
      this.readAll<{ suggestion_id: string; reaction: SuggestionReaction }>("suggestion_reactions", "suggestion_id,reaction", "suggestion_id", true),
    ]);
    return suggestions.map((suggestion) => {
      const count = counts.find((item) => item.suggestion_id === suggestion.id);
      return {
        ...suggestion,
        comments: comments.filter((comment) => comment.suggestion_id === suggestion.id)
          .map((comment): SuggestionComment => ({ id: comment.id, text: comment.text, createdAt: comment.created_at })),
        reactions: {
          up: Number(count?.up ?? 0),
          down: Number(count?.down ?? 0),
          mine: mine.find((item) => item.suggestion_id === suggestion.id)?.reaction ?? null,
        },
      };
    });
  }

  /** Every row of a table, page by page; none when the table does not exist yet (migration not applied). */
  private async readAll<T>(table: string, columns: string, order: string, ascending: boolean): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await this.client.from(table).select(columns).order(order, { ascending }).range(from, from + PAGE_SIZE - 1);
      if (error) {
        if (error.code === "42P01" || error.code === "PGRST205") return rows;
        throw error;
      }
      rows.push(...((data ?? []) as T[]));
      if ((data ?? []).length < PAGE_SIZE) return rows;
    }
  }

  private async readSuggestions(): Promise<Array<Omit<Suggestion, "comments" | "reactions">>> {
    const suggestions: Array<Omit<Suggestion, "comments" | "reactions">> = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await this.client
        .from("suggestions")
        .select("id,text,created_at,status,answer,answered_at")
        .order("created_at", { ascending: false })
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      suggestions.push(...(data ?? []).map((row) => ({
        id: row.id as string,
        text: row.text as string,
        createdAt: row.created_at as string,
        status: row.status as SuggestionStatus,
        answer: (row.answer as string | null) ?? null,
        answeredAt: (row.answered_at as string | null) ?? null,
      })));
      if ((data ?? []).length < PAGE_SIZE) return suggestions;
    }
  }

  async addSuggestion(text: string): Promise<Suggestion> {
    const { data, error } = await this.client
      .from("suggestions")
      .insert({ text: cleanSuggestion(text) })
      .select("id,text,created_at,status,answer,answered_at")
      .single();
    if (error) throw error;
    return {
      id: data.id, text: data.text, createdAt: data.created_at, status: data.status, answer: data.answer, answeredAt: data.answered_at,
      comments: [], reactions: { up: 0, down: 0, mine: null },
    };
  }

  async addSuggestionComment(id: string, text: string): Promise<void> {
    const { error } = await this.client.from("suggestion_comments").insert({ suggestion_id: id, text: cleanComment(text) });
    if (error) throw error;
  }

  async reactToSuggestion(id: string, reaction: SuggestionReaction | null): Promise<void> {
    const { data: auth } = await this.client.auth.getUser();
    if (!auth.user) throw new Error("Vous devez être connecté.");
    const { error } = reaction
      ? await this.client.from("suggestion_reactions").upsert({ suggestion_id: id, user_id: auth.user.id, reaction }, { onConflict: "suggestion_id,user_id" })
      : await this.client.from("suggestion_reactions").delete().eq("suggestion_id", id).eq("user_id", auth.user.id);
    if (error) throw error;
  }

  async deleteSuggestion(id: string): Promise<void> {
    // Only a game master may: the rules of the table refuse anyone else (migration 0003).
    const { data, error } = await this.client.from("suggestions").delete().eq("id", id).select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("Seul un meneur peut supprimer une proposition.");
  }

  async answerSuggestion(id: string, status: Exclude<SuggestionStatus, "pending">, answer: string): Promise<void> {
    // Only a game master may: the rules of the table refuse anyone else (see supabase/schema.sql).
    const { data, error } = await this.client
      .from("suggestions")
      .update({ status, answer: cleanAnswer(answer), answered_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("Seul un meneur peut valider ou refuser une proposition.");
  }

  subscribe(callback: () => void): () => void {
    const channel: RealtimeChannel = this.client
      .channel("capture-styler-tables")
      .on("postgres_changes", { event: "*", schema: "public", table: "tables" }, callback)
      .on("postgres_changes", { event: "*", schema: "public", table: "table_memberships" }, callback)
      .subscribe();
    return () => { void this.client.removeChannel(channel); };
  }

  /** A channel of its own: until its script is run, the missing table must not stop the news of the tables. */
  subscribeSuggestions(callback: () => void): () => void {
    const channel: RealtimeChannel = this.client
      .channel("capture-styler-suggestions")
      .on("postgres_changes", { event: "*", schema: "public", table: "suggestions" }, callback)
      .on("postgres_changes", { event: "*", schema: "public", table: "suggestion_comments" }, callback)
      .subscribe();
    return () => { void this.client.removeChannel(channel); };
  }

  private async userFromProfile(userId: string): Promise<AppUser> {
    const { data, error } = await this.client
      .from("profiles")
      .select("pseudonyme,display_name")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Profil utilisateur introuvable.");
    return { id: userId, pseudonyme: data.pseudonyme, displayName: data.display_name };
  }
}
