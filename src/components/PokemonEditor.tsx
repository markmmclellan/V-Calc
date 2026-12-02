import { useRef, useState } from 'react';
import { toID } from '@smogon/calc';
import { isProtean, lastRespectsPower } from '../lib/calc';

const ALL_TYPES = ['Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting', 'Poison', 'Ground', 'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy'];
import { metaFor, type BattleFormat, type Meta } from '../lib/data';
import {
  baseStatsOf,
  calcStats,
  gen,
  moveInfo,
  natureMods,
  natureNames,
  SP_MAX,
  SP_TOTAL,
  spTotal,
  STAT_KEYS,
  STAT_LABEL,
  type BoostTable,
  type PokemonSet,
  type Status,
  type StatKey,
} from '../lib/model';
import { abilitiesOf } from '../lib/abilities';
import { baseForMega, megaFor, withItem } from '../lib/showdown';
import { describeEffect, statEffect } from '../lib/statMoves';
import { smogonUrl } from '../lib/smogon';
import PresetBar from './PresetBar';
import TypeBadges from './TypeBadges';
import Sprite from './Sprite';
import UsagePanel from './UsagePanel';

interface Props {
  set: PokemonSet;
  onChange: (s: PokemonSet) => void;
  meta: Meta | null;
  format: BattleFormat;
  /** Current weather (Growth is stronger in the sun). */
  weather?: string;
  /** Apply a status move's stat changes to the right Pokémon. Returns why it did nothing, if it didn't. */
  onStatMove?: (move: string) => string | undefined;
  /** The Doubles partner on the field, if any (Commander / Order Up). */
  partner?: PokemonSet;
}

/** Megas whose base form can have Flash Fire: the boost carries over when they Mega Evolve (Champions). */
const FLASH_FIRE_MEGAS = ['Heatran-Mega', 'Chandelure-Mega'];

const STATUSES: [Status, string][] = [
  ['', 'Healthy'],
  ['brn', 'Burned'],
  ['par', 'Paralyzed'],
  ['psn', 'Poisoned'],
  ['tox', 'Badly poisoned'],
  ['slp', 'Asleep'],
  ['frz', 'Frozen'],
];
const BOOST_KEYS: (keyof BoostTable)[] = ['atk', 'def', 'spa', 'spd', 'spe'];

/** Number input that lets you clear and retype; commits each valid value, and resets its draft on blur. */
function NumInput({ value, min, max, onCommit, className }: { value: number; min: number; max: number; onCommit: (n: number) => void; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      className={className}
      min={min}
      max={max}
      value={draft ?? String(value)}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = parseFloat(e.target.value);
        if (Number.isFinite(n)) onCommit(Math.max(min, Math.min(max, n)));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

export default function PokemonEditor({ set, onChange, meta, format, weather, onStatMove, partner }: Props) {
  // brief feedback next to the stat-move button that was just clicked
  const [flash, setFlash] = useState<{ slot: number; text: string; ok: boolean } | null>(null);
  const flashTimer = useRef<number>(undefined);
  const useStatMove = (slot: number, move: string) => {
    const reason = onStatMove?.(move);
    setFlash({ slot, text: reason ?? 'Applied ✓', ok: !reason });
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), reason ? 3500 : 1200);
  };
  const species = gen.species.get(toID(set.species));
  const stats = calcStats(set.species, set.nature, set.sp);
  const base = baseStatsOf(set.species);
  const { plus, minus } = natureMods(set.nature);
  const total = spTotal(set.sp);
  const abilities = abilitiesOf(set.species);
  const entry = meta ? metaFor(meta, set.species) : undefined;
  // what the "Ability active" checkbox means for this Pokémon
  const toggle =
    set.ability === 'Disguise'
      ? { label: 'Disguise broken', title: 'Tick once the Disguise has been broken (the first hit is no longer blocked)' }
      : set.ability === 'Commander'
        ? { label: 'Inside Dondozo', title: "Commander: Tatsugiri is inside its Dondozo partner. It can't be hit (attacks go to Dondozo) and can't move. Use the Commander button to give Dondozo +2 to every stat." }
        : FLASH_FIRE_MEGAS.includes(set.species)
          ? { label: 'Flash Fire active (from before Mega Evolving)', title: 'In Champions a Flash Fire boost the Pokémon had before Mega Evolving stays on the Mega (x1.5 Fire moves)' }
          : { label: 'Ability active', title: 'For abilities that need to be active (e.g. Flash Fire, Protosynthesis)' };
  const canCommand = set.ability === 'Commander' && !set.abilityOn && partner?.species === 'Dondozo' && !!onStatMove;

  const maxHP = stats?.hp ?? 1;
  const curHP = Math.max(1, Math.round((maxHP * set.hpPercent) / 100));
  const hpColor = set.hpPercent > 50 ? 'var(--good)' : set.hpPercent > 20 ? 'var(--warn)' : 'var(--bad)';

  const patch = (p: Partial<PokemonSet>) => onChange({ ...set, ...p });

  const setSpecies = (name: string) => {
    const s = gen.species.get(toID(name));
    if (!s) return patch({ species: name }); // let the user keep typing
    const abs = abilitiesOf(s.name);
    patch({ species: s.name, ability: abs.includes(set.ability) ? set.ability : abs[0] ?? '', proteanType: undefined });
  };

  /** Mirror Showdown: holding a Mega Stone switches to (or from) the Mega form. */
  const setItem = (item: string) => onChange(withItem(set, item));

  /** Holding a Mega Stone lets the user choose whether the Pokemon has Mega Evolved yet. */
  const megaState = (() => {
    const cur = baseForMega(set.species);
    const baseName = cur?.base ?? set.species;
    const megaName = set.item ? megaFor(baseName, set.item) : undefined;
    if (!megaName || !gen.species.get(toID(megaName))) return null;
    return { baseName, megaName, isMega: !!cur };
  })();

  const toggleMega = (on: boolean) => {
    if (!megaState) return;
    const next = on ? megaState.megaName : megaState.baseName;
    const abs = abilitiesOf(next);
    patch({ species: next, ability: on ? abs[0] ?? set.ability : abs.includes(set.ability) ? set.ability : abs[0] ?? '' });
  };

  const setSP = (k: StatKey, raw: number) => {
    const others = total - set.sp[k];
    const v = Math.max(0, Math.min(SP_MAX, SP_TOTAL - others, Number.isFinite(raw) ? Math.floor(raw) : 0));
    patch({ sp: { ...set.sp, [k]: v } });
  };

  return (
    <section className="panel editor">
      <header className="ed-head">
        <Sprite species={set.species} size={48} />
        <div className="ed-title">
          <div className="name-row">
            <input
              className="species-input"
              list="dl-species"
              value={set.species}
              onChange={(e) => setSpecies(e.target.value)}
              spellCheck={false}
            />
            {species && (
              <a
                className="dex-link"
                href={smogonUrl(set.species)}
                target="_blank"
                rel="noopener noreferrer"
                title={`Open the Smogon Champions analysis for ${set.species}`}
              >
                Smogon ↗
              </a>
            )}
            {megaState && (
              <button
                type="button"
                className={'mega-btn' + (megaState.isMega ? ' on' : '')}
                aria-pressed={megaState.isMega}
                onClick={() => toggleMega(!megaState.isMega)}
                title={megaState.isMega ? 'Mega Evolved (click to revert to base form)' : 'Not Mega Evolved yet (click to Mega Evolve)'}
              >
                <img src="https://play.pokemonshowdown.com/sprites/misc/mega.png" width={16} height={16} alt="Mega" />
              </button>
            )}
          </div>
          <div className="types-row">
            <TypeBadges types={isProtean(set.ability) && set.proteanType ? [set.proteanType] : (species?.types as string[] | undefined)} />
            <PresetBar set={set} onChange={onChange} />
          </div>
        </div>
      </header>

      <div className="grid2">
        <label>
          Item
          <input list="dl-items" value={set.item} onChange={(e) => setItem(e.target.value)} spellCheck={false} />
        </label>
        <label>
          Ability
          <select value={set.ability} onChange={(e) => patch({ ability: e.target.value })}>
            {!abilities.includes(set.ability) && <option value={set.ability}>{set.ability || '—'}</option>}
            {abilities.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <label>
          Nature
          <select value={set.nature} onChange={(e) => patch({ nature: e.target.value })}>
            {natureNames.map((n) => {
              const m = natureMods(n);
              return (
                <option key={n} value={n}>
                  {n}
                  {m.plus ? ` +${STAT_LABEL[m.plus]} −${STAT_LABEL[m.minus!]}` : ''}
                </option>
              );
            })}
          </select>
        </label>
        <label>
          Status
          <select value={set.status} onChange={(e) => patch({ status: e.target.value as Status })}>
            {STATUSES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </div>

      <h3>
        Stat Points{' '}
        <span className={'sp-total' + (total > SP_TOTAL ? ' over' : '')}>
          {total}/{SP_TOTAL}
        </span>
      </h3>
      <div className="sp-table">
        {STAT_KEYS.map((k) => (
          <div key={k} className="sp-row">
            <span className={'sp-label' + (plus === k ? ' plus' : minus === k ? ' minus' : '')}>
              {STAT_LABEL[k]}
              {plus === k ? '+' : minus === k ? '−' : ''}
            </span>
            <span className="base">{base?.[k] ?? '–'}</span>
            <input
              type="range"
              min={0}
              max={SP_MAX}
              value={set.sp[k]}
              onChange={(e) => setSP(k, +e.target.value)}
            />
            <input
              type="number"
              min={0}
              max={SP_MAX}
              value={set.sp[k]}
              onChange={(e) => setSP(k, +e.target.value)}
            />
            {(() => {
              // Like Showdown: the total includes stat stages, green when raised, red when lowered.
              const n = k === 'hp' ? 0 : set.boosts[k];
              const raw = stats?.[k];
              if (raw === undefined) return <span className="final">–</span>;
              const shown = n > 0 ? Math.floor((raw * (2 + n)) / 2) : n < 0 ? Math.floor((raw * 2) / (2 - n)) : raw;
              return (
                <span className={'final' + (n > 0 ? ' up' : n < 0 ? ' down' : '')} title={n ? `${raw} before ${n > 0 ? '+' : ''}${n}` : undefined}>
                  {shown}
                </span>
              );
            })()}
          </div>
        ))}
      </div>

      <h3>Moves</h3>
      <div className="moves">
        {set.moves.map((m, i) => {
          const mv = m ? moveInfo(m) : undefined;
          const effect = mv && onStatMove ? statEffect(mv.name, { types: (species?.types ?? []) as string[], weather, partner }) : null;
          return (
            <div key={i} className="move-row">
              <input
                list="dl-moves"
                value={m}
                placeholder={`Move ${i + 1}`}
                spellCheck={false}
                onChange={(e) => {
                  const moves = [...set.moves];
                  moves[i] = e.target.value;
                  patch({ moves });
                }}
              />
              {mv && (
                <span className={`type t-${mv.type.toLowerCase()}`} title={mv.category}>
                  {mv.type}
                </span>
              )}
              {mv && mv.category !== 'Status' && <span className="bp">{lastRespectsPower(mv.name, set)?.basePower ?? (mv.bp || '—')}</span>}
              {effect && (
                <button
                  type="button"
                  className={'stat-move' + (flash?.slot === i ? (flash.ok ? ' done' : ' failed') : '')}
                  onClick={() => useStatMove(i, mv!.name)}
                  title={`Apply ${mv!.name}'s stat changes (${describeEffect(effect)}) to the Battle state below${effect.chance ? ` — it only happens ${effect.chance}% of the time, so press this when it did` : mv!.category === 'Status' ? '' : ' — press after it hits'}`}
                >
                  {flash?.slot === i ? flash.text : describeEffect(effect)}
                </button>
              )}
              {!(mv && mv.category === 'Status') && (
              <label className="crit" title="Calculate as a critical hit">
                <input
                  type="checkbox"
                  checked={set.critMoves[i] ?? false}
                  onChange={(e) => {
                    const critMoves = [...set.critMoves];
                    critMoves[i] = e.target.checked;
                    patch({ critMoves });
                  }}
                />
                Crit
              </label>
              )}
            </div>
          );
        })}
      </div>

      <h3>Battle state</h3>
      <div className="boosts">
        {BOOST_KEYS.map((k) => (
          <label key={k}>
            {STAT_LABEL[k]}
            <select value={set.boosts[k]} onChange={(e) => patch({ boosts: { ...set.boosts, [k]: +e.target.value } })}>
              {Array.from({ length: 13 }, (_, i) => 6 - i).map((v) => (
                <option key={v} value={v}>
                  {v > 0 ? `+${v}` : v}
                </option>
              ))}
            </select>
          </label>
        ))}
        {isProtean(set.ability) ? (
          <label
            className="inline"
            title={`${set.ability} changes its type to its move's type once per switch-in. Not used yet: every move gets STAB (whichever it uses first). Used: it is now that one type, and only moves of that type get STAB. A single-type Pokémon using its own type does not use it up.`}
          >
            {set.ability}
            <select value={set.proteanType ?? ''} onChange={(e) => patch({ proteanType: e.target.value || undefined })}>
              <option value="">not used yet</option>
              {ALL_TYPES.map((t) => (
                <option key={t} value={t}>
                  now {t}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="check" title={toggle.title}>
            <input type="checkbox" checked={set.abilityOn} onChange={(e) => patch({ abilityOn: e.target.checked })} />
            {toggle.label}
          </label>
        )}
        {canCommand && (
          <button
            type="button"
            className={'stat-move' + (flash?.slot === -1 ? (flash.ok ? ' done' : ' failed') : '')}
            onClick={() => useStatMove(-1, 'Commander')}
            title="Commander: Tatsugiri jumps into its Dondozo partner. Dondozo gets +2 to every stat, and Tatsugiri is marked as inside it."
          >
            {flash?.slot === -1 ? flash.text : 'Commander: Dondozo all +2'}
          </button>
        )}
        {(set.ability === 'Supreme Overlord' || set.moves.includes('Last Respects')) && (
          <label className="inline" title="How many of your Pokémon have fainted: Supreme Overlord gives +10% power each (up to 5), Last Respects is 50 + 50 power each">
            Fainted allies
            <select value={set.alliesFainted ?? 0} onChange={(e) => patch({ alliesFainted: +e.target.value })}>
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="hp-row">
        <span className="hp-label">HP</span>
        <input
          type="range"
          className="hp-slider"
          aria-label="Current HP"
          min={1}
          max={maxHP}
          step={1}
          value={curHP}
          style={{ '--fill': `${set.hpPercent}%`, '--hp-color': hpColor } as React.CSSProperties}
          onChange={(e) => patch({ hpPercent: (+e.target.value / maxHP) * 100 })}
        />
        <span className="hp-edit">
          <NumInput
            className="hp-cur"
            value={curHP}
            min={1}
            max={maxHP}
            onCommit={(n) => patch({ hpPercent: (Math.round(n) / maxHP) * 100 })}
          />
          <span className="hint">/ {maxHP}</span>
          <NumInput
            className="hp-pct"
            value={Math.round(set.hpPercent)}
            min={1}
            max={100}
            onCommit={(n) => patch({ hpPercent: Math.round(n) })}
          />
          <span className="hint">%</span>
        </span>
      </div>

      <UsagePanel entry={entry} format={format} set={set} onChange={onChange} setItem={setItem} />
    </section>
  );
}
