import { createClient, type SupabaseClient, type RealtimeChannel } from "@supabase/supabase-js";
import type { AppUser, Table, TableMembership, UserSettings } from "../types";
import type { GameAdapter } from "./gameAdapter";
import { readLocalArtworkDirections, readLocalUserSettings, writeLocalArtworkDirections, writeLocalUserSettings } from "./localAdapter";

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
    const { data, error } = await this.client
      .from("tables")
      .select("id,name,invite_code,owner_id,updated_at")
      .in("id", ids)
      .order("updated_at", { ascending: false });
    if (error) throw error;
    const tables: Table[] = (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      inviteCode: row.invite_code,
      ownerId: row.owner_id,
      updatedAt: row.updated_at,
    }));
    return { tables, memberships };
  }

  async createTable(ownerId: string, name: string): Promise<Table> {
    const cleanName = name.trim();
    if (!cleanName) throw new Error("Le nom de la table est requis.");
    const inviteCode = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    const { data, error } = await this.client
      .from("tables")
      .insert({ name: cleanName, invite_code: inviteCode, owner_id: ownerId })
      .select("id,name,invite_code,owner_id,updated_at")
      .single();
    if (error) throw error;
    const membershipError = await this.client
      .from("table_memberships")
      .insert({ table_id: data.id, user_id: ownerId, role: "mj" });
    if (membershipError.error) throw membershipError.error;
    return {
      id: data.id,
      name: data.name,
      inviteCode: data.invite_code,
      ownerId: data.owner_id,
      updatedAt: data.updated_at,
    };
  }

  async joinTable(userId: string, inviteCode: string): Promise<Table> {
    const { data, error } = await this.client
      .from("tables")
      .select("id,name,invite_code,owner_id,updated_at")
      .eq("invite_code", inviteCode.trim().toUpperCase())
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Code d'invitation introuvable.");
    const { error: membershipError } = await this.client
      .from("table_memberships")
      .upsert({ table_id: data.id, user_id: userId, role: "joueur" }, { onConflict: "table_id,user_id" });
    if (membershipError) throw membershipError;
    return {
      id: data.id,
      name: data.name,
      inviteCode: data.invite_code,
      ownerId: data.owner_id,
      updatedAt: data.updated_at,
    };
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

  subscribe(callback: () => void): () => void {
    const channel: RealtimeChannel = this.client
      .channel("capture-styler-tables")
      .on("postgres_changes", { event: "*", schema: "public", table: "tables" }, callback)
      .on("postgres_changes", { event: "*", schema: "public", table: "table_memberships" }, callback)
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
