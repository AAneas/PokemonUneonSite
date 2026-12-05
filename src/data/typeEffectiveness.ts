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
