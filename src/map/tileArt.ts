import type { SeasonLetter } from "../data/seasonForms";
import type { TileId } from "../domain/map/tiles";

/**
 * The drawings of the tiles of the maps (V0, step 7), ours, in the spirit of the games on two screens: 16 pixels wide, a letter for a
 * colour, « . » for the first colour of the drawing, or for the ground around when the tile stands on it (`over`). The colours of what
 * grows follow the season.
 */
export const TILE = 16;

export interface Art {
  rows: readonly string[];
  /** A colour by letter: « #rrggbb », « #rrggbbaa », or the name of a colour of the season. */
  colors: Readonly<Record<string, string>>;
}

/** What grows, by season: the grass (g), the leaves (l), the tall grass (h), the mown lawn (m), from the lightest to the darkest. */
export const SEASONS: Readonly<Record<SeasonLetter, Readonly<Record<string, string>>>> = {
  P: {
    g1: "#b4e67a", g2: "#8fd662", g3: "#68b94a", g4: "#479036", l1: "#c2ec84", l2: "#7ecb55", l3: "#4da43c", l4: "#28702c",
    h1: "#aee670", h2: "#5cba46", h3: "#369232", h4: "#206a26", m1: "#a2de72", m2: "#8fd262", f1: "#f4718c", f2: "#fad748",
  },
  E: {
    g1: "#9cd868", g2: "#76c450", g3: "#54a43e", g4: "#397e2e", l1: "#92d65c", l2: "#4eac44", l3: "#2e8434", l4: "#195a24",
    h1: "#96d85a", h2: "#46a63c", h3: "#2a7e2c", h4: "#185a20", m1: "#8ace5c", m2: "#78c04e", f1: "#ee5a5a", f2: "#f8c838",
  },
  A: {
    g1: "#dcd27a", g2: "#c2b858", g3: "#a09442", g4: "#786a2e", l1: "#fad264", l2: "#ea9634", l3: "#c26424", l4: "#7c381a",
    h1: "#e6c864", h2: "#bc9438", h3: "#8c6a28", h4: "#5e461c", m1: "#cec66a", m2: "#beb45a", f1: "#c8503c", f2: "#f0a83c",
  },
  H: {
    g1: "#f6fafc", g2: "#dce8ec", g3: "#b4cad0", g4: "#86a4ac", l1: "#ffffff", l2: "#cfe2ea", l3: "#6e9a90", l4: "#3a6058",
    h1: "#f0f8f8", h2: "#a8c8b8", h3: "#6c9a84", h4: "#456c5a", m1: "#e8f0f2", m2: "#d8e4e8", f1: "#a8c4f0", f2: "#ffffff",
  },
};

const GRASS = { ".": "g2", a: "g1", b: "g3" };
const STONE = { a: "#d6cec6", b: "#aea69e", c: "#867e76", d: "#564e46", s: "#00000040" };
const LEAVES = { a: "l1", b: "l2", c: "l3", d: "l4", t: "#9a6a40", u: "#74492a", s: "#00000040" };

const grass = (rows: readonly string[]): Art => ({ rows, colors: GRASS });

/** The tall grass: clumps of blades eight pixels wide, those of the line below half a clump further. */
const CLUMP = ["...a....", "...ab..a", "a..ab.ab", "ab.abcab", "abcabcab", "bbcbbcbb", "cbbccbbc", "dccddccd"];
const TALL: Art = {
  rows: [...CLUMP.map((row) => row + row), ...CLUMP.map((row) => (row.slice(4) + row.slice(0, 4)).repeat(2))],
  colors: { ".": "g3", a: "h1", b: "h2", c: "h3", d: "h4" },
};

/** Each tile, with its variants if it has some: one is drawn by its place. A tree stands a half tile higher than its own. */
export const TILE_ART: Readonly<Record<Exclude<TileId, "cloture" | "rails" | "pont">, readonly Art[]>> = {
  herbe: [
    grass([
      "................", "................", "....a...........", "...aba..........",
      "................", "...........a....", "..........aba...", "................",
      "................", ".a..............", "aba.......a.....", ".........aba....",
      "................", ".....a..........", "....aba.........", "................",
    ]),
    grass([
      "................", "..........a.....", ".........aba....", "................",
      "................", "..a.............", ".aba............", "................",
      "................", ".............a..", "............aba.", "................",
      "....a...........", "...aba..........", "................", "................",
    ]),
    grass([
      "................", ".a..............", "..b........a....", "..........b.....",
      "................", ".....a..........", "....aba.........", "................",
      "............a...", "...........aba..", "................", "..a.............",
      ".aba............", "................", ".........a......", "........aba.....",
    ]),
  ],
  fleurs: [{
    rows: [
      "................", "..r.......y.....", ".rwr.....ywy....", "..r.......y.....",
      "...b.......b....", "................", "......y.........", ".....ywy....r...",
      "......y....rwr..", ".......b....r...", ".............b..", "..r.............",
      ".rwr....y.......", "..r....ywy......", "...b....y.......", ".........b......",
    ],
    colors: { ...GRASS, r: "f1", y: "f2", w: "#fffbe8" },
  }],
  hautes: [TALL],
  chemin: [{
    rows: [
      "................", "....d...........", "...........l....", "..........lld...",
      "................", ".l..............", ".............d..", "......d.........",
      "................", "..d.......l.....", ".........lld....", "................",
      ".....l..........", "....lld......d..", "................", "................",
    ],
    colors: { ".": "#e6cf98", l: "#f6e8bc", d: "#cbac74" },
  }],
  paves: [{
    rows: [
      "aaaaaaabaaaaaaab", "a......ba......b", "a......ba......b", "a......ba......b",
      "a......ba......b", "a......ba......b", "a......ba......b", "bbbbbbbbbbbbbbbb",
      "aaabaaaaaaabaaaa", "...ba......ba...", "...ba......ba...", "...ba......ba...",
      "...ba......ba...", "...ba......ba...", "...ba......ba...", "bbbbbbbbbbbbbbbb",
    ],
    colors: { ".": "#c9c8d2", a: "#dddce4", b: "#a5a3b2" },
  }],
  sable: [{
    rows: [
      "................", "...l............", "..........d.....", "................",
      ".....d..........", ".............l..", "................", ".l..............",
      "........l.......", "...............d", "..d.............", "................",
      "............d...", "......l.........", "................", ".............l..",
    ],
    colors: { ".": "#f2e2a8", l: "#fff6cc", d: "#dcc684" },
  }],
  plancher: [{
    rows: [
      "llllllllllllllll", "................", "................", "dddddddddddddddd",
      "lllllllldlllllll", "........d.......", "........d.......", "dddddddddddddddd",
      "llllllllllllllll", "................", "................", "dddddddddddddddd",
      "llldllllllllllll", "...d............", "...d............", "dddddddddddddddd",
    ],
    colors: { ".": "#c9945e", l: "#dbaa76", d: "#9c673a" },
  }],
  meuble: [{
    rows: [
      "llllllllllllllll", "..l.....l....l..", "......d.....d...", "dddddddddddddddd",
      "llllllllllllllll", "l.....l.....l...", "...d.....d......", "dddddddddddddddd",
      "llllllllllllllll", "....l.....l.....", ".d.....d.....d..", "dddddddddddddddd",
      "llllllllllllllll", ".l.....l......l.", ".....d.....d....", "dddddddddddddddd",
    ],
    colors: { ".": "#9a643c", l: "#b67e52", d: "#764a2a" },
  }],
  terrier: [{
    rows: [
      "................", ".....dddddd.....", "...ddeeeeeedd...", "..deeeffffeeed..",
      ".deefkkkkkkfeed.", ".defkkkkkkkkfed.", "deefkkkkkkkkfeed", "deefkkkkkkkkfeed",
      "deefkkkkkkkkfeed", "deeefkkkkkkfeeed", ".deeeffffffeeed.", ".ddeeeeeeeeeedd.",
      "..dddeeeeeeddd..", ".....dddddd.....", "................", "................",
    ],
    colors: { e: "#bc8c54", f: "#8c5e32", d: "#6a4424", k: "#2a1810" },
  }],
  grotte: [{
    rows: [
      "................", "...d............", "..dld...........", "................",
      "..........d.....", ".........dld....", "................", "................",
      ".....d..........", "....dld.........", "................", ".............d..",
      "............dld.", "................", ".d..............", "dld.............",
    ],
    colors: { ".": "#b29c86", d: "#97806a", l: "#c9b59f" },
  }],
  neige: [{
    rows: [
      "................", "....s...........", "................", "...........ss...",
      "................", "................", ".ss.............", ".........s......",
      "................", "................", ".....ss.........", "..............s.",
      "................", "..s.............", ".........ss.....", "................",
    ],
    colors: { ".": "#f3f7fd", s: "#d3e0f0" },
  }],
  glace: [{
    rows: [
      "................", "...l........l...", "..l........l....", ".l........l.....",
      "l........l......", "........l.......", "................", ".....d..........",
      "....d........l..", "...d........l...", "..d........l....", "..........l.....",
      ".........l......", ".....l..........", "....l...........", "...l............",
    ],
    colors: { ".": "#b6e1f6", l: "#eefbff", d: "#8ec6e6" },
  }],
  boue: [{
    rows: [
      "................", ".....dddd.......", "....dlllld......", "....dllllld.....",
      ".....ddddd......", "................", ".d..............", ".............dd.",
      "................", "..........ddd...", ".........dllld..", "..dd.....dllld..",
      "..........ddd...", "................", ".....d..........", "................",
    ],
    colors: { ".": "#8c6e4e", d: "#6e5239", l: "#8597a0" },
  }],
  pelouse: [{ rows: Array.from({ length: TILE }, () => "aaaaaaaabbbbbbbb"), colors: { a: "m1", b: "m2" } }],
  eau: [{
    rows: [
      "................", "..hhhh..........", ".h....h.........", "................",
      "................", "..........hhhh..", ".........h....h.", "................",
      "................", "................", "....hhhh........", "...h....h.......",
      "................", "................", "............hhh.", "...........h...h",
    ],
    colors: { ".": "#5c9ce8", h: "#9ecbf8" },
  }],
  lave: [{
    rows: [
      "................", "..yyy.......dd..", ".y...y.....d..d.", ".......d........",
      "....dddd....yy..", "...d.......y..y.", "................", ".dd.............",
      "d..d....yyy.....", ".......y...y....", "................", "....dd.......dd.",
      "...d..d.....d..d", ".yy.............", "y..y.....yy.....", "........y..y....",
    ],
    colors: { ".": "#ee5c1e", y: "#ffd650", d: "#aa2e12" },
  }],
  arbre: [{
    rows: [
      ".....dddddd.....", "...ddbbbbbbdd...", "..dbbaaabbbbbd..", ".dbbaaaabbbbbbd.",
      ".dbaaaabbbbbbcd.", "dbbaaabbbbcbbbcd", "dbbbabbbcbbbbccd", "dbbbbbbbbbbcbccd",
      "dcbbcbbbbbbbbccd", "dcbbbbbcbbbbcccd", "dccbbbbbbbbcbccd", ".dcccbbbcbbcccd.",
      ".dccccbbbccccdd.", "..dcccccccccdd..", "...ddddccdddd...", "......dttud.....",
      "......dttud.....", "......dttud.....", "....ssdttudss...", "...sssdtttudss..",
      "....ssssssss....", "......ssss......", "................", "................",
    ],
    colors: LEAVES,
  }],
  buisson: [{
    rows: [
      "................", "................", "................", ".....dddddd.....",
      "...ddbbbbbbdd...", "..dbbaaabbbbbd..", ".dbbaaabbbbbbcd.", ".dbaaabbbcbbbcd.",
      "dbbabbbbbbbbbccd", "dbbbbbcbbbbbbccd", "dcbbbbbbbbcbcccd", "dccbbcbbbbbbcccd",
      ".dcccbbbcbccccd.", "..ddcccccccccd..", "...sddddddddds..", "....ssssssss....",
    ],
    colors: LEAVES,
  }],
  rocher: [{
    rows: [
      "................", "................", ".....dddddd.....", "...ddaaabbbdd...",
      "..daaaabbbbbcd..", ".daaaabbbbbbccd.", ".daaabbbbbbbccd.", "daaabbbbbbbbbccd",
      "daabbbbbbcbbbccd", "dabbbbcbbbbbcccd", "dbbbbbbbbbbccccd", "dcbbcbbbbbcccccd",
      ".dcbbbbbccccccd.", "..ddccccccccdd..", "..ssddddddddss..", "....ssssssss....",
    ],
    colors: STONE,
  }],
  eboulis: [{
    rows: [
      "................", "....dddd........", "...daabbd..ddd..", "..daabbbcddaabd.",
      "..dabbbccddabbcd", "..dbbbcccddbbccd", "...dcccdd..dccd.", "....dddsss..dds.",
      ".ddd.....dddd...", "daabd...daabbd..", "dabbcd.daabbbcd.", "dbbccd.dabbbccd.",
      ".dccd..dbbbcccd.", "..dds...dccccds.", ".....sssddddss..", "................",
    ],
    colors: STONE,
  }],
  tombe: [{
    rows: [
      "................", ".....dddddd.....", "....daabbbbd....", "...daabbbbbcd...",
      "...dabbkbbbcd...", "...dabkkkbbcd...", "...dabbkbbbcd...", "...dabbkbbbcd...",
      "...dabbbbbbcd...", "...dabkkkkbcd...", "...dabbbbbbcd...", "...dabkkkbbcd...",
      "..edabbbbbbcde..", "..eeddddddddee..", "..sseeeeeeeess..", "....ssssssss....",
    ],
    colors: { ...STONE, k: "#6c645c", e: "#7c7268" },
  }],
  falaise: [{
    rows: [
      "aaaaaaaaaaaaaaaa", "bbbabbbbbbabbbbb", "bbbbbbbbbbbbbbbb", "bbbbbcbbbbbbbcbb",
      "bcbbbccbbbbbccbb", "bccbbcccbcbbcccb", "cccbccccbccbcccc", "ddccddddcdddcddd",
      "aaaaaaaaaaaaaaaa", "bbbbbbabbbbbbbab", "bbbbbbbbbbbbbbbb", "bbcbbbbbbbcbbbbb",
      "bbccbbbbcbccbbcb", "cbcccbbccbcccbcc", "ccccccbccccccccc", "ddcdddddddcddddd",
    ],
    colors: { a: "#d8b286", b: "#b88f60", c: "#96714a", d: "#6e5034" },
  }],
  paroi: [
    // Seen from the front, where the ground is below it; then its top.
    {
      rows: [
        "aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb", "bbabbbbbabbbbbab", "bbabbcbbabbcbbab",
        "bbabbcbbabbcbbab", "bcabbcbbacbcbbab", "bcbbbccbbcbccbbb", "bcbbbccbbcbccbbb",
        "bccbbccbbccccbbc", "bccbbccbbccccbcc", "bccbcccbcccccbcc", "cccccccccccccccc",
        "cccccdcccdcccccc", "cdccdddccddcccdc", "ddcdddddddddcddd", "dddddddddddddddd",
      ],
      colors: { a: "#a08a78", b: "#806a5a", c: "#64503f", d: "#463629" },
    },
    {
      rows: [
        "................", "...e............", "................", "..........e.....",
        "................", "................", ".e..............", "................",
        ".............e..", "................", ".....e..........", "................",
        "................", "..........e.....", "..e.............", "................",
      ],
      colors: { ".": "#3e3129", e: "#4e4036" },
    },
  ],
};

/** A wooden sign, on the ground around. */
export const SIGN: Art = {
  rows: [
    "................", "..dddddddddddd..", ".dllllllllllllld", ".dlkkklkkklkkwwd",
    ".dlwwwwwwwwwwwwd", ".dlkkkkklkkkkwwd", ".dlwwwwwwwwwwwwd", ".dlkkklkkkkkwwwd",
    ".duuuuuuuuuuuuud", "..ddddddddddddd.", "......dwud......", "......dwud......",
    "......dwud......", "....ssdwudss....", "....ssssssss....", "................",
  ],
  colors: { d: "#5e3c20", l: "#e2b47c", w: "#c9945e", u: "#9c673a", k: "#7a5230", s: "#00000040" },
};
