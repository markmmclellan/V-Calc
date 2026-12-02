// Dev helper: Regulation M-D additions (src/lib/regmd.ts) work in the damage calc.
import { toID } from '@smogon/calc';
import { blankField, calcMove } from '../src/lib/calc.ts';
import { blankSet, gen } from '../src/lib/model.ts';
import { megaFor } from '../src/lib/showdown.ts';
import { applyStatEffect, isCommanding, statEffect } from '../src/lib/statMoves.ts';
import { applyFixes } from '../src/lib/reference.ts';
import fs from 'fs';

let fails = 0;
const check = (label, ok, detail = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', label, detail); };
const mk = (species, o = {}) => ({ ...blankSet(species), nature: 'Serious', ...o, sp: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...o.sp } });
const field = { ...blankField(), gameType: 'Singles' };

for (const s of ['Heatran', 'Heatran-Mega', 'Dondozo', 'Tatsugiri', 'Tatsugiri-Droopy-Mega', 'Latias-Mega', 'Latios-Mega', 'Flygon', 'Regieleki', 'Greninja-Bond', 'Grafaiai'])
  check(`species ${s}`, !!gen.species.get(toID(s)));
for (const i of ['Choice Band', 'Choice Specs', 'Assault Vest', 'Weakness Policy', 'Mirror Herb', 'Flame Orb', 'Toxic Orb', 'Adrenaline Orb', 'Heatranite', 'Latiasite', 'Latiosite', 'Tatsugirinite'])
  check(`item ${i}`, !!gen.items.get(toID(i)));
for (const m of ['Magma Storm', 'Order Up', 'Dragon Energy', 'Mist Ball', 'Luster Purge', 'Thunder Cage', 'Crush Grip'])
  check(`move ${m}`, !!gen.moves.get(toID(m)));
check('Mega Heatran has Water Compaction', gen.species.get('heatranmega').abilities[0] === 'Water Compaction');
check('Mega Tatsugiri has Special Order', gen.species.get('tatsugiricurlymega').abilities[0] === 'Special Order' && !!gen.abilities.get('specialorder'));
check('existing Champions data untouched', gen.species.get('garchomp').baseStats.atk === 130 && !!gen.items.get('focussash'));
check('the lists include the new ones', [...gen.species].some((s) => s.name === 'Heatran') && [...gen.items].some((i) => i.name === 'Choice Band'));
check('Heatranite makes Mega Heatran', megaFor('Heatran', 'Heatranite') === 'Heatran-Mega');
check('Tatsugirinite works for Droopy', megaFor('Tatsugiri-Droopy', 'Tatsugirinite') === 'Tatsugiri-Droopy-Mega');

// items do something now
const target = mk('Dondozo');
const quake = (o) => calcMove(mk('Garchomp', { sp: { atk: 32 }, ...o }), target, 'Earthquake', false, field);
const plain = quake({}), band = quake({ item: 'Choice Band' });
check('Choice Band is x1.5', band.max > plain.max * 1.45 && band.max < plain.max * 1.55, `${plain.max} -> ${band.max}`);
const specs = (it) => calcMove(mk('Heatran', { sp: { spa: 32 }, item: it }), mk('Garchomp'), 'Magma Storm', false, field);
check('Choice Specs is x1.5 (Magma Storm)', specs('Choice Specs').max > specs('').max * 1.45, `${specs('').max} -> ${specs('Choice Specs').max}`);
const av = (it) => calcMove(mk('Heatran', { sp: { spa: 32 } }), mk('Dondozo', { item: it }), 'Flash Cannon', false, field);
check('Assault Vest cuts special damage', av('Assault Vest').max < av('').max * 0.7, `${av('').max} -> ${av('Assault Vest').max}`);

// Toxic Boost x2 in Champions
const zang = (status, ability = 'Toxic Boost') => calcMove(mk('Zangoose', { ability, status, sp: { atk: 32 } }), mk('Dondozo'), 'Close Combat', false, field);
const base = zang(''), boosted = zang('tox'), poisonHeal = zang('tox', 'Immunity');
check('Toxic Boost: no boost when healthy', base.max === poisonHeal.max);
check('Toxic Boost: x2 when poisoned', Math.abs(boosted.max / base.max - 2) < 0.03, `${base.max} -> ${boosted.max} (x${(boosted.max / base.max).toFixed(3)})`);
check('Toxic Boost: special moves unchanged', calcMove(mk('Zangoose', { ability: 'Toxic Boost', status: 'tox' }), mk('Dondozo'), 'Shadow Ball', false, field).max === calcMove(mk('Zangoose', { ability: 'Toxic Boost' }), mk('Dondozo'), 'Shadow Ball', false, field).max);
const facade = (status) => calcMove(mk('Zangoose', { ability: 'Toxic Boost', status, sp: { atk: 32 } }), mk('Dondozo'), 'Facade', false, field).max;
// burned Facade is 140 BP with no attack drop, so poisoned should be that x2
check('Toxic Boost + Facade: x2 on top of Facade', Math.abs(facade('psn') / facade('brn') - 2) < 0.05, `${facade('brn')} -> ${facade('psn')}`);
// abilities of the new Pokemon
const elec = (ability) => calcMove(mk('Regieleki', { ability, sp: { spa: 32 } }), mk('Dondozo'), 'Thunderbolt', false, field).max;
check('Transistor x1.3', Math.abs(elec('Transistor') / elec('Levitate') - 1.3) < 0.04, `${elec('Levitate')} -> ${elec('Transistor')}`);
const maw = (ability) => calcMove(mk('Regidrago', { ability, sp: { spa: 32 } }), mk('Dondozo'), 'Dragon Energy', false, field).max;
check("Dragon's Maw x1.5", Math.abs(maw("Dragon's Maw") / maw('Levitate') - 1.5) < 0.04, `${maw('Levitate')} -> ${maw("Dragon's Maw")}`);
const gigas = (on) => calcMove(mk('Regigigas', { ability: 'Slow Start', abilityOn: on, sp: { atk: 32 } }), mk('Dondozo'), 'Body Slam', false, field).max;
check('Slow Start halves Attack when on', Math.abs(gigas(true) / gigas(false) - 0.5) < 0.04, `${gigas(false)} -> ${gigas(true)}`);
const dl = calcMove(mk('Porygon-Z', { ability: 'Download', sp: { spa: 32 } }), mk('Regirock'), 'Tri Attack', false, field);
check('Download gives +1 SpA vs Regirock', /\+1/.test(dl.desc), dl.desc);

// Flash Fire kept through Mega Evolution
const ff = (species, ability, on) => calcMove(mk(species, { ability, abilityOn: on, sp: { spa: 32 } }), mk('Dondozo'), 'Flamethrower', false, field).max;
check('Mega Heatran: Flash Fire from before Mega Evolving is x1.5', Math.abs(ff('Heatran-Mega', 'Water Compaction', true) / ff('Heatran-Mega', 'Water Compaction', false) - 1.5) < 0.04, `${ff('Heatran-Mega', 'Water Compaction', false)} -> ${ff('Heatran-Mega', 'Water Compaction', true)}`);
check('Mega Chandelure too', ff('Chandelure-Mega', 'Infiltrator', true) > ff('Chandelure-Mega', 'Infiltrator', false) * 1.4);
check('other Megas are not affected', ff('Charizard-Mega-Y', 'Drought', true) === ff('Charizard-Mega-Y', 'Drought', false));

// Commander / Order Up
const tats = (species, on = true) => mk(species, { ability: 'Commander', abilityOn: on });
const zozo = mk('Dondozo', { ability: 'Unaware' });
const cmd = applyStatEffect({ me: tats('Tatsugiri', false), ally: zozo, effect: statEffect('Commander', { types: [] }) });
check('Commander: Dondozo gets +2 to every stat', cmd.ok && Object.values(cmd.ally.boosts).every((v) => v === 2), JSON.stringify(cmd.ally?.boosts));
check('Commander needs a partner', !applyStatEffect({ me: tats('Tatsugiri', false), effect: statEffect('Commander', { types: [] }) }).ok);
check('Order Up: no boost without a commanding Tatsugiri', statEffect('Order Up', { types: ['Water'], partner: tats('Tatsugiri', false) }) === null);
check('Order Up: Curly -> +1 Atk', statEffect('Order Up', { types: ['Water'], partner: tats('Tatsugiri') })?.self?.atk === 1);
check('Order Up: Droopy -> +1 Def', statEffect('Order Up', { types: ['Water'], partner: tats('Tatsugiri-Droopy') })?.self?.def === 1);
check('Order Up: Stretchy -> +1 Spe', statEffect('Order Up', { types: ['Water'], partner: tats('Tatsugiri-Stretchy') })?.self?.spe === 1);
check('Mega Tatsugiri (Special Order) does not command', !isCommanding(mk('Tatsugiri-Curly-Mega', { ability: 'Special Order', abilityOn: true })));

// Rock Slide's flinch chance (Smogon still says 30%)
const ref = applyFixes(JSON.parse(fs.readFileSync('public/data/smogon.json', 'utf8')));
const rs = ref.moves.find((m) => m.name === 'Rock Slide');
check('Rock Slide: 20% flinch, 95% accuracy', /20%/.test(rs.description) && rs.accuracy === 95, rs.description);

console.log(fails ? `\n${fails} failed` : '\nall passed');
