import { Generations, MEGA_STONES, toID } from '@smogon/calc';

/**
 * Regulation Set M-D (Dec 2 2026 - Mar 3 2027), added on top of @smogon/calc's Champions data until the library
 * ships it. The source is Pokémon Showdown's own Champions implementation (smogon/pokemon-showdown commits 273d6e7
 * "Champions v1.3.0 data", d5a4a8f "December 2026 balance changes" and a3f2e8a "ability changes").
 *
 * The new Pokémon, items and moves are unchanged from Scarlet/Violet in Champions, so they're taken from the
 * library's SV data. Anything @smogon/calc already has for Champions wins, so this does nothing once it updates.
 * The damage effects of the new items and abilities live in src/lib/vendor/champions.js (scripts/gen-champions.mjs).
 */
/**
 * Each newly legal Pokémon with its full ability list, from Showdown's Pokédex (the library's data only stores the
 * first ability). Mega Heatran (Water Compaction) and Mega Tatsugiri (Special Order) changed for Champions.
 */
const SPECIES: Record<string, string[]> = {
  'Porygon-Z': ['Adaptability', 'Download', 'Analytic'],
  Grumpig: ['Thick Fat', 'Own Tempo', 'Gluttony'],
  Flygon: ['Levitate'],
  Zangoose: ['Immunity', 'Toxic Boost'],
  Seviper: ['Shed Skin', 'Infiltrator'],
  Kecleon: ['Color Change', 'Protean'],
  Regirock: ['Clear Body', 'Sturdy'],
  Regice: ['Clear Body', 'Ice Body'],
  Registeel: ['Clear Body', 'Light Metal'],
  Latias: ['Levitate'],
  'Latias-Mega': ['Levitate'],
  Latios: ['Levitate'],
  'Latios-Mega': ['Levitate'],
  Heatran: ['Flash Fire', 'Flame Body'],
  'Heatran-Mega': ['Water Compaction'],
  Regigigas: ['Slow Start'],
  Cryogonal: ['Levitate'],
  Cobalion: ['Justified'],
  Terrakion: ['Justified'],
  Virizion: ['Justified'],
  'Greninja-Bond': ['Battle Bond'],
  Regieleki: ['Transistor'],
  Regidrago: ["Dragon's Maw"],
  Dondozo: ['Unaware', 'Oblivious', 'Water Veil'],
  Tatsugiri: ['Commander', 'Storm Drain'],
  'Tatsugiri-Droopy': ['Commander', 'Storm Drain'],
  'Tatsugiri-Stretchy': ['Commander', 'Storm Drain'],
  'Tatsugiri-Curly-Mega': ['Special Order'],
  'Tatsugiri-Droopy-Mega': ['Special Order'],
  'Tatsugiri-Stretchy-Mega': ['Special Order'],
  Flamigo: ['Scrappy', 'Tangled Feet', 'Costar'],
  Grafaiai: ['Unburden', 'Poison Touch', 'Prankster'],
};
/** The M-D Pokémon (Megas excluded), so they can be picked before op.gg has usage data for them. */
export const REGMD_SPECIES = Object.keys(SPECIES).filter((s) => !s.includes('-Mega'));

const ITEMS = [
  'Adrenaline Orb', 'Assault Vest', 'Choice Band', 'Choice Specs', 'Flame Orb', 'Mirror Herb', 'Toxic Orb',
  'Weakness Policy', 'Heatranite', 'Latiasite', 'Latiosite', 'Tatsugirinite',
];
const MOVES = [
  'Conversion', 'Conversion 2', 'Crush Grip', 'Doodle', 'Dragon Energy', 'Luster Purge', 'Magma Storm', 'Mist Ball',
  'Order Up', 'Thunder Cage',
];
/** New in Champions: +1 Sp. Atk on switch-in (Mega Tatsugiri). */
const NEW_ABILITIES = ['Special Order'];

type Table<T> = { get(id: string): T | undefined; [Symbol.iterator](): Iterator<T> };

function extend<T extends { id: string }>(base: Table<T>, extra: T[]): Table<T> {
  const byId = new Map(extra.filter((x) => !base.get(x.id)).map((x) => [x.id, x]));
  return {
    get: (id: string) => base.get(id) ?? byId.get(id),
    *[Symbol.iterator]() {
      yield* base as Iterable<T>;
      yield* byId.values();
    },
  };
}

type Gen = ReturnType<typeof Generations.get>;

/**
 * Greninja-Bond Mega Evolves with Greninjite into Greninja-Mega (Showdown 0f3a631, "Champions: Allow Greninja-Bond to
 * mega evolve"). The library's stone table is shared with its item data (Item.megaStone points at the same object), so
 * one entry covers megaFor(), the species list and the calc.
 */
function addMegaStones() {
  const stones = MEGA_STONES as Record<string, Record<string, string>>;
  if (stones.Greninjite && !stones.Greninjite['Greninja-Bond']) stones.Greninjite['Greninja-Bond'] = 'Greninja-Mega';
}

export function withRegMD(base: Gen): Gen {
  addMegaStones();
  const sv = Generations.get(9);
  const pick = <T,>(table: { get(id: string): T | undefined }, names: string[]) =>
    names.map((n) => table.get(toID(n))).filter((x): x is T => !!x);
  const species = pick(sv.species, Object.keys(SPECIES)).map(
    (s) => ({ ...s, abilities: Object.fromEntries(SPECIES[s.name].map((a, i) => [i, a])) }) as typeof s,
  );
  const allAbilities = [...new Set(Object.values(SPECIES).flat())].filter((a) => !NEW_ABILITIES.includes(a));
  const abilities = [
    ...pick(sv.abilities, allAbilities),
    ...NEW_ABILITIES.map((name) => ({ kind: 'Ability' as const, id: toID(name), name })),
  ];
  const g = Object.create(Object.getPrototypeOf(base)) as Gen;
  Object.assign(g, base, {
    species: extend(base.species as never, species as never),
    items: extend(base.items as never, pick(sv.items, ITEMS) as never),
    moves: extend(base.moves as never, pick(sv.moves, MOVES) as never),
    abilities: extend(base.abilities as never, abilities as never),
  });
  return g;
}
