/** What a game master ticks of what the table discovered (migration 0010): it opens first Pokémon to its players. */
export const DISCOVERIES: ReadonlyArray<{ key: string; label: string }> = [
  { key: "sinnoh", label: "La table est allée à Sinnoh (formes de Sinnoh)" },
  { key: "S704", label: "Mucuscule de Sinnoh éclos ou rencontré" },
  { key: "U328K", label: "Kraknoix de Kalos éclos ou rencontré" },
  // Questionnaire 138 (migration 0013): the game is over, the encounters of after the game open to the players.
  { key: "apres-jeu", label: "🏁 Partie terminée : les rencontres d'après-jeu s'ouvrent aux joueurs" },
  // Questionnaire 99 (migration 0015): the bracelet then allows one transformation of each kind a fight.
  { key: "distorsion", label: "🌀 Monde Distorsion atteint : le bracelet permet une transformation de chaque sorte par combat" },
];
