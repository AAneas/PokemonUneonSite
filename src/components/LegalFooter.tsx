/**
 * The small print at the bottom of the sign-in page and of « Mes tables »: copyright and personal data
 * (DOCUMENT_CODAGE.md, annexe M.1). The longer text opens on a click.
 */
export function LegalFooter() {
  return (
    <footer className="legal-footer">
      <p>
        Site de fans gratuit et non commercial, ni affilié à Nintendo, Creatures Inc., GAME FREAK et The Pokémon Company,
        ni approuvé par eux. Pokémon © Nintendo, Creatures Inc., GAME FREAK, The Pokémon Company.
      </p>
      <details>
        <summary>Mentions légales et données personnelles</summary>
        <h2>Droits d'auteur</h2>
        <ul>
          <li>Pokémon et les noms des personnages sont des marques de leurs propriétaires respectifs.</li>
          <li>
            Illustrations : lien d'origine d'illustrations des Pokémon d'Uneon accessibles depuis leur fiche ; illustrations
            officielles affichées depuis{" "}
            <a href="https://www.pokepedia.fr/" target="_blank" rel="noreferrer">Poképédia</a>.
          </li>
          <li>Drapeaux : police Twemoji Country Flags (code sous licence MIT, graphismes de Twemoji sous licence CC-BY 4.0).</li>
          <li>Emoji absents de l'appareil et drapeaux de Sercq et des îles Cocos : police Noto Color Emoji de Google (licence SIL OFL 1.1).</li>
        </ul>
        <h2>Données personnelles</h2>
        <ul>
          <li>
            Données gardées : pseudonyme, mot de passe (chiffré, jamais lisible), réglages du site, phobies cochées,
            personnages, Pokémon et parties. Aucune adresse e-mail.
          </li>
          <li>Les phobies ne sont visibles que de vous et, en récapitulatif, des meneurs de vos tables.</li>
          <li>Les données sont hébergées par Supabase ; elles ne sont ni vendues ni partagées.</li>
          <li>Moins de 15 ans : l'accord d'un parent est nécessaire pour créer un compte.</li>
          <li>
            Pour consulter, corriger ou supprimer vos données : écrivez dans la « Boîte à propositions » ou demandez à un
            meneur, qui transmet à l'administrateur.
          </li>
        </ul>
      </details>
    </footer>
  );
}
