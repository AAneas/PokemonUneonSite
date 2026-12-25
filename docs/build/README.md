# Source de DOCUMENT_CODAGE

Ne modifiez pas `DOCUMENT_CODAGE.md` ni `DOCUMENT_CODAGE.docx` à la main : ils sont produits par `npm run docs`.

## Fichiers

- `sources/*.md` : le texte, en Markdown, lu par ordre alphabétique.
- `docx-base/` : le document Word d'origine décompressé, sans ses images.
- `../document-codage-images/` : les images du document Word, remises dans `word/media` au moment de la construction.
- `build-docs.mjs` : le script, sans dépendance (Node 22 ou plus récent, pour `zlib.crc32`).

## Balises

Le texte hors balises va seulement dans le `.md` : il existe déjà dans le `.docx` d'origine.

Le texte entre balises va dans les deux fichiers. Chaque balise est seule sur sa ligne :

```
<!--docx after="début d'un paragraphe du docx d'origine"-->
… Markdown inséré après ce paragraphe …
<!--/docx-->
```

Variantes : `before="…"`, `replace="…"`, et `<!--docx delete="début" to="fin"-->` (sans contenu ni fermeture). L'ancre est comparée au début du texte des paragraphes du document d'origine, espaces normalisés.

Markdown reconnu dans les insertions : titres `#` à `####`, listes `-`, listes `1.`, tableaux, blocs de code, `**gras**`, `` `code` ``, liens internes `[texte](#ancre)` et ancres `<a id="ancre"></a>` (transformées en signets Word).
