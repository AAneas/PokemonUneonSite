# Migrations de la base

Chaque changement de la base est un fichier numéroté ici, appliqué dans l'ordre et jamais modifié une fois appliqué
(DOCUMENT_CODAGE.md, annexe M.3). Chaque fichier peut être rejoué sans erreur.

- Appliquer : coller le fichier dans l'éditeur SQL de Supabase, ou `supabase db push` avec la CLI.
- `0001_schema_initial.sql` est la base telle qu'elle était le 25/12/2026 ; une base qui existe déjà l'a ; il ne se rejoue pas (à n'appliquer qu'à une base vide).
- `../schema.sql` est la base complète, pour installer un projet neuf en une fois : il est écrit par `npm run schema:sql`, qui y met toutes les migrations dans l'ordre. À relancer après chaque nouvelle migration ; `npm run test:db` vérifie qu'il est à jour et qu'il donne la même base que les migrations.
- Avant chaque migration, faire une sauvegarde (`supabase db dump`), à ne jamais mettre dans ce dépôt public.
- `0005_connexion_par_pseudonyme.sql` remplace Supabase Auth par des comptes tenus dans la base (pseudonyme, mot de passe haché, sessions) et ferme tout accès direct aux tables : le site ne passe plus que par des fonctions qui reçoivent le jeton de session.
- `0006_pseudonymes_mots_de_passe_et_sessions.sql` complète ces comptes : pseudonyme libre, unique sans tenir compte des majuscules, des accents ni des espaces ; mot de passe facultatif ; sessions d'un an, prolongées à chaque visite ; « Mot de passe oublié » (demande valable une semaine, mot de passe temporaire écrit par un meneur d'une table du compte, ou par n'importe quel meneur du site quand le compte n'a aucun meneur dans ses tables, à changer à la connexion) ; changement de pseudonyme par le joueur, ou par un meneur de sa table ; suppression du compte, parties sans meneur et leur reprise par un meneur du site. Le site publié après elle ne fonctionne pas sans elle : l'appliquer avant de le publier.
- Depuis 0005, le site n'appelle que des fonctions : toute nouvelle fonction se termine par `revoke all on function … from public, anon, authenticated;`, puis ne donne `grant execute` qu'aux fonctions que le site appelle. Sans ce `revoke`, PostgreSQL laisse n'importe qui l'exécuter.
- Essayer : `npm run test:db` rejoue toutes les migrations, dans l'ordre, dans une base PostgreSQL en mémoire (PGlite), puis y essaie les fonctions et le site lui-même ; rien n'y touche la vraie base. À relancer après tout changement d'une migration, et avant de l'appliquer.
