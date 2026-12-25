# Migrations de la base

Chaque changement de la base est un fichier numéroté ici, appliqué dans l'ordre et jamais modifié une fois appliqué
(DOCUMENT_CODAGE.md, annexe M.3). Chaque fichier peut être rejoué sans erreur.

- Appliquer : coller le fichier dans l'éditeur SQL de Supabase, ou `supabase db push` avec la CLI.
- `0001_schema_initial.sql` est la base telle qu'elle était le 25/12/2026 ; une base qui existe déjà l'a ; il ne se rejoue pas (à n'appliquer qu'à une base vide).
- `../schema.sql` reste la base complète, pour installer une base neuve en une fois : tout ajout ici y est aussi recopié.
- Avant chaque migration, faire une sauvegarde (`supabase db dump`), à ne jamais mettre dans ce dépôt public.
- `0005_connexion_par_pseudonyme.sql` remplace Supabase Auth par des comptes tenus dans la base (pseudonyme, mot de passe haché, sessions) et ferme tout accès direct aux tables : le site ne passe plus que par des fonctions qui reçoivent le jeton de session. `../schema.sql` n'est pas encore refait : d'ici là, une base neuve s'installe en appliquant 0001 à 0005 dans l'ordre.
- Depuis 0005, le site n'appelle que des fonctions : toute nouvelle fonction se termine par `revoke all on function … from public, anon, authenticated;`, puis ne donne `grant execute` qu'aux fonctions que le site appelle. Sans ce `revoke`, PostgreSQL laisse n'importe qui l'exécuter.
