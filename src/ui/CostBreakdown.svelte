<script lang="ts">
  // Where the fixed monthly cost goes: a thin segmented bar plus the figures beside it.
  import type { CostOverview } from "../domain/costs";
  import { euro } from "./money";

  let { overview, month }: { overview: CostOverview; month: string } = $props();

  const parts = $derived([
    { id: "work", label: "Geplante Schichten", value: overview.shifts - overview.bonus, color: "var(--viz-1)" },
    { id: "bonus", label: "Sonn- und Feiertagszuschlag", value: overview.bonus, color: "var(--viz-2)" },
    { id: "absence", label: "Urlaub und Krankheit", value: overview.absences, color: "var(--viz-3)" },
    { id: "rest", label: "Bezahlt, aber nicht verplant", value: Math.max(0, overview.rest), color: "var(--viz-rest)" },
  ]);
  const whole = $derived(parts.reduce((s, p) => s + p.value, 0));
  const share = (v: number) => (whole > 0 ? `${Math.round((v / whole) * 100)} %` : "–");
</script>

<section class="card" aria-label="Wohin das Geld geht">
  <h2>Wohin das Geld geht</h2>
  <p class="muted">{month} · {euro(overview.total)} Personalkosten</p>
  {#if whole > 0}
    <div class="seg" role="img" aria-label={parts.map((p) => `${p.label} ${euro(p.value)}`).join(", ")}>
      {#each parts.filter((p) => p.value >= 0.5) as p (p.id)}
        <i style:flex-grow={p.value} style:background={p.color} title="{p.label}: {euro(p.value)} ({share(p.value)})"></i>
      {/each}
    </div>
  {/if}
  <ul>
    {#each parts as p (p.id)}
      <li>
        <i style:background={p.color}></i>
        <span>{p.label}</span>
        <b>{euro(p.value)}</b>
        <small>{share(p.value)}</small>
      </li>
    {/each}
  </ul>
  {#if overview.rest < -overview.hourlyCost}
    <p class="note">{euro(-overview.rest)} mehr verplant als bezahlt – das sind Plusstunden, die später ausgeglichen werden.</p>
  {/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 12px; }
  p { margin: 0; font-size: 13px; }
  .seg { display: flex; gap: 2px; height: 8px; }
  .seg i { flex-basis: 0; border-radius: 999px; min-width: 4px; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  li { display: grid; grid-template-columns: 12px minmax(0, 1fr) auto 44px; align-items: center; gap: 10px; font-size: 13px; }
  li i { width: 12px; height: 12px; border-radius: 4px; }
  li b { font-weight: 600; font-variant-numeric: tabular-nums; }
  li small { color: var(--muted); text-align: right; font-variant-numeric: tabular-nums; }
  .note { color: var(--warn); }
</style>
