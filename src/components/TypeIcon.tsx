const TYPE_ICON_URLS: Record<string, string> = {
  Normal: "https://www.pokepedia.fr/images/b/bf/Miniature_Type_Normal_EV.png",
  Combat: "https://www.pokepedia.fr/images/9/96/Miniature_Type_Combat_EV.png",
  Vol: "https://www.pokepedia.fr/images/9/99/Miniature_Type_Vol_EV.png",
  Poison: "https://www.pokepedia.fr/images/1/1c/Miniature_Type_Poison_EV.png",
  Sol: "https://www.pokepedia.fr/images/4/40/Miniature_Type_Sol_EV.png",
  Roche: "https://www.pokepedia.fr/images/f/fe/Miniature_Type_Roche_EV.png",
  Insecte: "https://www.pokepedia.fr/images/a/a9/Miniature_Type_Insecte_EV.png",
  Spectre: "https://www.pokepedia.fr/images/4/43/Miniature_Type_Spectre_EV.png",
  Acier: "https://www.pokepedia.fr/images/2/27/Miniature_Type_Acier_EV.png",
  Feu: "https://www.pokepedia.fr/images/c/c7/Miniature_Type_Feu_EV.png",
  Eau: "https://www.pokepedia.fr/images/3/3d/Miniature_Type_Eau_EV.png",
  Plante: "https://www.pokepedia.fr/images/d/d9/Miniature_Type_Plante_EV.png",
  Électrique: "https://www.pokepedia.fr/images/6/6d/Miniature_Type_%C3%89lectrik_EV.png",
  Psy: "https://www.pokepedia.fr/images/8/81/Miniature_Type_Psy_EV.png",
  Glace: "https://www.pokepedia.fr/images/e/e7/Miniature_Type_Glace_EV.png",
  Dragon: "https://www.pokepedia.fr/images/3/3d/Miniature_Type_Dragon_EV.png",
  Ténèbres: "https://www.pokepedia.fr/images/b/bc/Miniature_Type_T%C3%A9n%C3%A8bres_EV.png",
  Fée: "https://www.pokepedia.fr/images/5/58/Miniature_Type_F%C3%A9e_EV.png",
  Divin: "https://www.pokepedia.fr/images/0/0f/Miniature_Type_Inconnu_EV.png",
  Inconnu: "https://www.pokepedia.fr/images/0/0f/Miniature_Type_Inconnu_EV.png",
};

const UNKNOWN_TYPE_ICON = TYPE_ICON_URLS.Inconnu;

/**
 * The round logos of the types (Poképédia, « Icône Type X HOME », 64 × 64): a white symbol on the colour of the type,
 * for the rows too narrow for the usual pictures (demand of 27/12/2026). The unknown type has none: its usual picture.
 */
const TYPE_ROUND_URLS: Record<string, string> = {
  Normal: "https://www.pokepedia.fr/images/0/05/Ic%C3%B4ne_Type_Normal_HOME.png",
  Combat: "https://www.pokepedia.fr/images/2/25/Ic%C3%B4ne_Type_Combat_HOME.png",
  Vol: "https://www.pokepedia.fr/images/8/84/Ic%C3%B4ne_Type_Vol_HOME.png",
  Poison: "https://www.pokepedia.fr/images/4/45/Ic%C3%B4ne_Type_Poison_HOME.png",
  Sol: "https://www.pokepedia.fr/images/3/37/Ic%C3%B4ne_Type_Sol_HOME.png",
  Roche: "https://www.pokepedia.fr/images/2/27/Ic%C3%B4ne_Type_Roche_HOME.png",
  Insecte: "https://www.pokepedia.fr/images/6/62/Ic%C3%B4ne_Type_Insecte_HOME.png",
  Spectre: "https://www.pokepedia.fr/images/e/e2/Ic%C3%B4ne_Type_Spectre_HOME.png",
  Acier: "https://www.pokepedia.fr/images/0/0e/Ic%C3%B4ne_Type_Acier_HOME.png",
  Feu: "https://www.pokepedia.fr/images/2/23/Ic%C3%B4ne_Type_Feu_HOME.png",
  Eau: "https://www.pokepedia.fr/images/3/30/Ic%C3%B4ne_Type_Eau_HOME.png",
  Plante: "https://www.pokepedia.fr/images/0/0b/Ic%C3%B4ne_Type_Plante_HOME.png",
  Électrique: "https://www.pokepedia.fr/images/c/c5/Ic%C3%B4ne_Type_%C3%89lectrik_HOME.png",
  Psy: "https://www.pokepedia.fr/images/4/42/Ic%C3%B4ne_Type_Psy_HOME.png",
  Glace: "https://www.pokepedia.fr/images/1/19/Ic%C3%B4ne_Type_Glace_HOME.png",
  Dragon: "https://www.pokepedia.fr/images/5/5c/Ic%C3%B4ne_Type_Dragon_HOME.png",
  Ténèbres: "https://www.pokepedia.fr/images/d/d2/Ic%C3%B4ne_Type_T%C3%A9n%C3%A8bres_HOME.png",
  Fée: "https://www.pokepedia.fr/images/6/62/Ic%C3%B4ne_Type_F%C3%A9e_HOME.png",
};

/** Background colour of the picture of each type, for the frames of the rows and of the sheet. */
const TYPE_COLORS: Record<string, string> = {
  Normal: "#9fa19f",
  Combat: "#ff8000",
  Vol: "#81b9ef",
  Poison: "#9141cb",
  Sol: "#915121",
  Roche: "#afa981",
  Insecte: "#91a119",
  Spectre: "#704170",
  Acier: "#60a1b8",
  Feu: "#e62829",
  Eau: "#2980ef",
  Plante: "#3fa129",
  Électrique: "#fac000",
  Psy: "#ef4179",
  Glace: "#3fd8ff",
  Dragon: "#5060e1",
  Ténèbres: "#50413f",
  Fée: "#ef70ef",
  Divin: "#68998c",
  Inconnu: "#68998c",
};

export function getTypeColor(type: string): string {
  return TYPE_COLORS[type] ?? TYPE_COLORS.Inconnu;
}

/**
 * The type that stands for `type` in the filter: the types drawn with the picture of the unknown type
 * (Divin, Stellaire…) share one entry, "Inconnu".
 */
export function getTypeGroup(type: string): string {
  return TYPE_ICON_URLS[type] && TYPE_ICON_URLS[type] !== UNKNOWN_TYPE_ICON ? type : "Inconnu";
}

export function getTypeLabel(type: string, isMaster: boolean): string {
  return type === "Divin" && !isMaster ? "Inconnu" : type;
}

export function TypeIcon({ type, isMaster = false, round = false }: {
  type: string;
  isMaster?: boolean;
  /** The round logo of the type, where the usual picture would not hold. */
  round?: boolean;
}) {
  const label = getTypeLabel(type, isMaster);
  const roundSource = round ? TYPE_ROUND_URLS[type] : undefined;
  return (
    <img
      className={roundSource ? "pokemon-type-icon round" : "pokemon-type-icon"}
      src={roundSource ?? TYPE_ICON_URLS[type] ?? UNKNOWN_TYPE_ICON}
      alt=""
      title={label}
      aria-hidden="true"
    />
  );
}
