<script lang="ts">
  // The team's hour account at the end of each planned month (last 12 months): bars above the line
  // are overtime the shop owes, bars below are hours the team still owes. Details in the table.
  import type { TrendMonth } from "../domain/monitor";
  import { formatHours, formatSignedHours, monthLabel } from "../domain/time";
  import { euro, signedEuro } from "./money";

  let { months, hasSalaries }: { months: TrendMonth[]; hasSalaries: boolean } = $props();

  const r1 = (h: number) => Math.round(h * 10) / 10;
  const short = (m: string) => monthLabel(m).slice(0, 3) + " " + m.slice(2, 4);
  /** Half the plot height in px: bars grow up or down from the middle line. */
  const HALF = 60;
  const max = $derived(Math.max(5, ...months.map((m) => Math.abs(m.balance))));
  let hover = $state<number | null>(null);
  const describe = (m: TrendMonth) =>
    `${monthLabel(m.month)}: Teamkonto ${formatSignedHours(r1(m.balance))} Std.${hasSalaries ? ` (${signedEuro(m.balanceValue)})` : ""}, im Monat ${formatSignedHours(r1(m.diff))} Std.`;
</script>

<section class="card" aria-label="Verlauf">
  <h2>Verlauf Teamkonto</h2>
  <p class="muted">Summe aller Stundenkonten am Monatsende, letzte 12 Monate mit Plan. Über der Linie: Plusstunden, darunter: Minusstunden.</p>
  {#if months.length === 0}
    <p class="none">Noch kein Monat geplant.</p>
  {:else}
    <div class="chart" style:--half="{HALF}px" style:grid-template-columns="repeat({Math.max(months.length, 6)}, minmax(0, 1fr))">
      {#each months as m, i (m.month)}
        {@const h = (Math.abs(m.balance) / max) * HALF}
        <div class="col">
          <button class="hit" aria-label={describe(m)}
            onpointerenter={() => (hover = i)} onpointerleave={() => (hover = null)} onfocus={() => (hover = i)} onblur={() => (hover = null)}>
            <span class="up">
              {#if m.balance >= 0}<span class="val">{formatSignedHours(Math.round(m.balance))}</span><i class="plus" style:height="{h}px"></i>{/if}
            </span>
            <span class="down">
              {#if m.balance < 0}<i class="minus" style:height="{h}px"></i><span class="val">{formatSignedHours(Math.round(m.balance))}</span>{/if}
            </span>
          </button>
          <span class="mo">{short(m.month)}</span>
          {#if hover === i}
            <div class="tip" class:left={i < 2} class:right={i > months.length - 3} role="tooltip">
              <b>{formatSignedHours(r1(m.balance))} Std.</b>{hasSalaries ? ` ≈ ${signedEuro(m.balanceValue)}` : ""}<br />
              <span>{monthLabel(m.month)} · im Monat {formatSignedHours(r1(m.diff))} Std.</span>
            </div>
          {/if}
        </div>
      {/each}
    </div>
    {#if months.length === 1}<p class="muted small">Der Verlauf füllt sich mit jedem geplanten Monat.</p>{/if}
    <details>
      <summary>Als Tabelle, mit Zuschlag und Abwesenheiten</summary>
      <div class="scroll">
        <table class="list">
          <thead>
            <tr><th>Monat</th><th class="num">Gearbeitet</th><th class="num">So/Feiertag-Zuschlag</th><th class="num">Urlaub/Krank</th><th class="num">Im Monat</th><th class="num">Teamkonto</th></tr>
          </thead>
          <tbody>
            {#each months as m (m.month)}
              <tr>
                <td>{monthLabel(m.month)}</td>
                <td class="num">{formatHours(Math.round(m.workedHours))} Std.</td>
                <td class="num">{formatHours(Math.round(m.bonusHours))} Std.{hasSalaries ? ` · ${euro(m.bonusValue)}` : ""}</td>
                <td class="num">{formatHours(Math.round(m.absenceHours))} Std.{hasSalaries ? ` · ${euro(m.absenceValue)}` : ""}</td>
                <td class="num">{formatSignedHours(r1(m.diff))}</td>
                <td class="num"><b>{formatSignedHours(r1(m.balance))}</b>{hasSalaries ? ` · ${signedEuro(m.balanceValue)}` : ""}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </details>
  {/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 12px; }
  p { margin: 0; font-size: 13px; }
  .none { color: var(--muted); }
  .chart { display: grid; margin-bottom: 22px; }
  .col { position: relative; display: flex; flex-direction: column; align-items: center; }
  .hit { border: 0; background: none; padding: 0 2px; width: 100%; display: flex; flex-direction: column; border-radius: 6px; }
  .hit:hover { background: var(--surface-2); }
  .up, .down { height: calc(var(--half) + 18px); display: flex; flex-direction: column; align-items: center; gap: 3px; }
  .up { justify-content: flex-end; border-bottom: 1px solid var(--muted); }
  .down { justify-content: flex-start; }
  .val { font-size: 11.5px; font-weight: 600; color: var(--text); font-variant-numeric: tabular-nums; white-space: nowrap; }
  i { display: block; width: 22px; max-width: 100%; min-height: 2px; }
  i.plus { background: var(--viz-2); border-radius: 4px 4px 0 0; }
  i.minus { background: var(--viz-1); border-radius: 0 0 4px 4px; }
  .hit:hover i, .hit:focus-visible i { filter: brightness(1.12); }
  .mo { position: absolute; bottom: -22px; font-size: 12px; color: var(--muted); font-weight: 600; white-space: nowrap; }
  .tip {
    position: absolute; top: 10px; left: 50%; transform: translateX(-50%); z-index: 5; white-space: nowrap;
    background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-pop); border-radius: 10px; padding: 8px 10px; font-size: 12px; pointer-events: none;
  }
  .tip.left { left: 0; transform: none; }
  .tip.right { left: auto; right: 0; transform: none; }
  .tip b { font-size: 14px; }
  .tip span { color: var(--muted); }
  details { font-size: 13px; }
  summary { cursor: pointer; color: var(--muted); font-weight: 600; font-size: 12.5px; }
  .scroll { overflow-x: auto; }
  table { margin-top: 8px; font-size: 12.5px; font-variant-numeric: tabular-nums; }
  .num { text-align: right; white-space: nowrap; }
</style>
