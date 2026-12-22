<script lang="ts">
  // Average cost of an open day per weekday, from the current plan (one series, one colour).
  import type { CostOverview } from "../domain/costs";
  import { formatHours, WEEKDAY_LONG, WEEKDAY_SHORT } from "../domain/time";
  import { euro } from "./money";

  let { overview, planned }: { overview: CostOverview; planned: boolean } = $props();

  const rows = $derived(overview.byWeekday.map((w) => ({ ...w, perDay: w.openDays ? w.cost / w.openDays : 0 })));
  const max = $derived(Math.max(1, ...rows.map((r) => r.perDay)));
  let hover = $state<number | null>(null);
  /** Tallest bar in px; the value label sits on top of each bar. */
  const BAR_MAX = 110;
  const describe = (r: (typeof rows)[number]) =>
    `${WEEKDAY_LONG[r.weekday]}: Ø ${euro(r.perDay)} pro Tag, ${r.openDays} Tage geöffnet, ${formatHours(Math.round(r.hours * 10) / 10)} Std., ${euro(r.cost)} gesamt`;
</script>

<section class="card" aria-label="Kosten pro Wochentag">
  <h2>Kosten pro Öffnungstag</h2>
  <p class="muted">Durchschnitt nach Wochentag, laut Plan (Sonntage inkl. Zuschlag)</p>
  {#if !planned}
    <p class="none">Für diesen Monat gibt es noch keinen Plan.</p>
  {:else}
    <div class="chart">
      {#each rows as r, i (r.weekday)}
        <div class="col">
          <button class="hit" aria-label={describe(r)}
            onpointerenter={() => (hover = i)} onpointerleave={() => (hover = null)} onfocus={() => (hover = i)} onblur={() => (hover = null)}>
            <span class="val">{r.openDays ? euro(r.perDay) : "zu"}</span>
            <i style:height="{(r.perDay / max) * BAR_MAX}px"></i>
          </button>
          <span class="wd">{WEEKDAY_SHORT[r.weekday]}</span>
          {#if hover === i && r.openDays}
            <div class="tip" class:left={i < 2} class:right={i > 4} role="tooltip"><b>{euro(r.perDay)}</b> Ø pro {WEEKDAY_LONG[r.weekday]}<br /><span>{r.openDays} Tage · {formatHours(Math.round(r.hours * 10) / 10)} Std. · {euro(r.cost)} gesamt</span></div>
          {/if}
        </div>
      {/each}
    </div>
    <details>
      <summary>Als Tabelle</summary>
      <table class="list">
        <thead><tr><th>Tag</th><th>Geöffnet</th><th>Stunden</th><th>Kosten</th><th>Ø pro Tag</th></tr></thead>
        <tbody>
          {#each rows as r (r.weekday)}
            <tr><td>{WEEKDAY_LONG[r.weekday]}</td><td>{r.openDays}</td><td>{formatHours(Math.round(r.hours * 10) / 10)}</td><td>{euro(r.cost)}</td><td>{r.openDays ? euro(r.perDay) : "–"}</td></tr>
          {/each}
        </tbody>
      </table>
    </details>
  {/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 12px; }
  p { margin: 0; font-size: 13px; }
  .none { color: var(--muted); }
  .chart { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); align-items: end; border-bottom: 1px solid var(--line); margin-bottom: 22px; }
  .col { position: relative; display: flex; flex-direction: column; align-items: center; }
  .val { font-size: 11.5px; font-weight: 600; color: var(--text); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .hit { border: 0; background: none; padding: 4px 2px 0; width: 100%; height: 140px; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px; border-radius: 6px 6px 0 0; }
  .hit:hover:not(:disabled) { background: var(--surface-2); }
  .hit i { display: block; width: 24px; max-width: 100%; background: var(--viz-1); border-radius: 4px 4px 0 0; min-height: 2px; }
  .hit:hover i, .hit:focus-visible i { filter: brightness(1.12); }
  .wd { position: absolute; bottom: -22px; font-size: 12px; color: var(--muted); font-weight: 600; }
  .tip {
    position: absolute; bottom: calc(100% - 20px); left: 50%; transform: translateX(-50%); z-index: 5; white-space: nowrap;
    background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-pop); border-radius: 10px; padding: 8px 10px; font-size: 12px; pointer-events: none;
  }
  .tip.left { left: 0; transform: none; }
  .tip.right { left: auto; right: 0; transform: none; }
  .tip b { font-size: 14px; }
  .tip span { color: var(--muted); }
  details { font-size: 13px; }
  summary { cursor: pointer; color: var(--muted); font-weight: 600; font-size: 12.5px; }
  table { margin-top: 8px; font-size: 12.5px; font-variant-numeric: tabular-nums; }
</style>
