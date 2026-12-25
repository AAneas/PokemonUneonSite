export const TYPE_NAMES = [
  "Normal",
  "Feu",
  "Eau",
  "Électrique",
  "Plante",
  "Glace",
  "Combat",
  "Poison",
  "Sol",
  "Vol",
  "Psy",
  "Insecte",
  "Roche",
  "Spectre",
  "Dragon",
  "Ténèbres",
  "Acier",
  "Fée",
];

type AttackEffect = {
  superEffective?: string[];
  resisted?: string[];
  ineffective?: string[];
};

const EFFECTS: Record<string, AttackEffect> = {
  Normal: { resisted: ["Roche", "Acier"], ineffective: ["Spectre"] },
  Feu: { superEffective: ["Plante", "Glace", "Insecte", "Acier"], resisted: ["Feu", "Eau", "Roche", "Dragon"] },
  Eau: { superEffective: ["Feu", "Sol", "Roche"], resisted: ["Eau", "Plante", "Dragon"] },
  Électrique: { superEffective: ["Eau", "Vol"], resisted: ["Électrique", "Plante", "Dragon"], ineffective: ["Sol"] },
  Plante: { superEffective: ["Eau", "Sol", "Roche"], resisted: ["Feu", "Plante", "Poison", "Vol", "Insecte", "Dragon", "Acier"] },
  Glace: { superEffective: ["Plante", "Sol", "Vol", "Dragon"], resisted: ["Feu", "Eau", "Glace", "Acier"] },
  Combat: { superEffective: ["Normal", "Glace", "Roche", "Ténèbres", "Acier"], resisted: ["Poison", "Vol", "Psy", "Insecte", "Fée"], ineffective: ["Spectre"] },
  Poison: { superEffective: ["Plante", "Fée"], resisted: ["Poison", "Sol", "Roche", "Spectre"], ineffective: ["Acier"] },
  Sol: { superEffective: ["Feu", "Électrique", "Poison", "Roche", "Acier"], resisted: ["Plante", "Insecte"], ineffective: ["Vol"] },
  Vol: { superEffective: ["Plante", "Combat", "Insecte"], resisted: ["Électrique", "Roche", "Acier"] },
  Psy: { superEffective: ["Combat", "Poison"], resisted: ["Psy", "Acier"], ineffective: ["Ténèbres"] },
  Insecte: { superEffective: ["Plante", "Psy", "Ténèbres"], resisted: ["Feu", "Combat", "Poison", "Vol", "Spectre", "Acier", "Fée"] },
  Roche: { superEffective: ["Feu", "Glace", "Vol", "Insecte"], resisted: ["Combat", "Sol", "Acier"] },
  Spectre: { superEffective: ["Psy", "Spectre"], resisted: ["Ténèbres"], ineffective: ["Normal"] },
  Dragon: { superEffective: ["Dragon"], resisted: ["Acier"], ineffective: ["Fée"] },
  Ténèbres: { superEffective: ["Psy", "Spectre"], resisted: ["Combat", "Ténèbres", "Fée"] },
  Acier: { superEffective: ["Glace", "Roche", "Fée"], resisted: ["Feu", "Eau", "Électrique", "Acier"] },
  Fée: { superEffective: ["Combat", "Dragon", "Ténèbres"], resisted: ["Feu", "Poison", "Acier"] },
};

/**
 * The nineteenth type of the project. It is not in the eighteen above: the Pokédex names it "Inconnu" to players.
 * Workbook, 💥Combats, N1:P157: it hits each of the eighteen types twice as hard and takes half from each.
 */
export const DIVINE_TYPE = "Divin";

/**
 * What an attack of a type does to a Pokémon of one type: 0, 0.5, 1 or 2 (workbook, 💥Combats, N1:P157).
 * A type the table does not hold ("Stellaire", a type left empty) gives and takes 1.
 *
 * TODO (Téracristallisation): "Stellaire" is a real type, the twentieth (DOCUMENT_CODAGE.md, annexe I.6). It
 * takes 1 from everything, except 1.5 from a Terastallized Pokémon, and gives 1 to everything, except 2 to a
 * Terastallized Pokémon. Whether a Pokémon is Terastallized is not known here yet: this function will need it.
 */
export function typeMultiplier(attackingType: string, defendingType: string): number {
  if (attackingType === DIVINE_TYPE) return defendingType in EFFECTS ? 2 : 1;
  const effect = EFFECTS[attackingType];
  if (!effect) return 1;
  if (defendingType === DIVINE_TYPE) return 0.5;
  if (effect.ineffective?.includes(defendingType)) return 0;
  if (effect.superEffective?.includes(defendingType)) return 2;
  if (effect.resisted?.includes(defendingType)) return 0.5;
  return 1;
}

/** The same against every type of a Pokémon: 0, 0.25, 0.5, 1, 2 or 4 with two types. */
export function typeMultiplierAgainst(attackingType: string, defendingTypes: readonly string[]): number {
  return defendingTypes.reduce((result, defendingType) => result * typeMultiplier(attackingType, defendingType), 1);
}

export interface TypeMatchup {
  type: string;
  multiplier: number;
}

export function getTypeMatchups(defendingTypes: string[]) {
  const matchups: TypeMatchup[] = TYPE_NAMES.map((attackingType) => {
    const effect = EFFECTS[attackingType];
    const multiplier = defendingTypes.reduce((result, defendingType) => {
      if (effect.ineffective?.includes(defendingType)) return 0;
      if (effect.superEffective?.includes(defendingType)) return result * 2;
      if (effect.resisted?.includes(defendingType)) return result * 0.5;
      return result;
    }, 1);
    return { type: attackingType, multiplier };
  });

  return {
    weaknesses: matchups.filter(({ multiplier }) => multiplier > 1),
    resistances: matchups.filter(({ multiplier }) => multiplier > 0 && multiplier < 1),
    immunities: matchups.filter(({ multiplier }) => multiplier === 0),
  };
}
