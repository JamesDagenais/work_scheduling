<script lang="ts">
  // Hour account per person for the month: contract hours, what counts, this month's change and
  // the balance carried on – in euros too, because built-up hours are paid out or given back later.
  import type { TeamBalance } from "../domain/monitor";
  import { formatHours, formatSignedHours } from "../domain/time";
  import { signedEuro } from "./money";

  let { balances, tolerance, hasSalaries }: { balances: TeamBalance; tolerance: number; hasSalaries: boolean } = $props();

  const r1 = (h: number) => Math.round(h * 10) / 10;
</script>

<section class="card" aria-label="Stundenkonten">
  <div class="head">
    <h2>Stundenkonten</h2>
    <p class="muted">Plus- und Minusstunden am Monatsende. Erlaubt sind ±{formatHours(tolerance)} Std. (Einstellungen).</p>
  </div>
  <div class="scroll">
    <table class="list">
      <thead>
        <tr>
          <th>Person</th>
          <th class="num">Soll</th>
          <th class="num">Ist</th>
          <th class="num">Monat</th>
          <th class="num">Konto</th>
          {#if hasSalaries}<th class="num">≈ Wert</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each balances.people as p (p.employee.id)}
          <tr class:outside={p.outside}>
            <td>{p.employee.name}</td>
            <td class="num">{formatHours(r1(p.account.target))}</td>
            <td class="num">{formatHours(r1(p.account.credited))}</td>
            <td class="num">{formatSignedHours(r1(p.account.diff))}</td>
            <td class="num strong" data-testid="balance-{p.employee.id}">{formatSignedHours(r1(p.account.balance))}</td>
            {#if hasSalaries}<td class="num">{p.value === null ? "–" : signedEuro(p.value)}</td>{/if}
          </tr>
        {/each}
      </tbody>
      <tfoot>
        <tr>
          <td>Team</td>
          <td class="num"></td>
          <td class="num"></td>
          <td class="num">{formatSignedHours(r1(balances.people.reduce((s, p) => s + p.account.diff, 0)))}</td>
          <td class="num strong" data-testid="balance-team">{formatSignedHours(r1(balances.balance))}</td>
          {#if hasSalaries}<td class="num">{signedEuro(balances.value)}</td>{/if}
        </tr>
      </tfoot>
    </table>
  </div>
  <p class="muted small">Ist = geplante Stunden + Sonn-/Feiertagszuschlag + Urlaub/Krankheit. Wert = Stunden × Kosten pro Vertragsstunde der Person.</p>
</section>

<style>
  section { display: flex; flex-direction: column; gap: 10px; }
  .head p { margin: 4px 0 0; font-size: 13px; }
  .scroll { overflow-x: auto; }
  table { font-size: 13px; font-variant-numeric: tabular-nums; }
  .num { text-align: right; white-space: nowrap; }
  .strong { font-weight: 700; }
  tr.outside td { background: var(--warn-soft); color: var(--warn); font-weight: 600; }
  tfoot td { font-weight: 700; border-top: 2px solid var(--line); border-bottom: 0; }
  p.small { margin: 0; }
</style>
