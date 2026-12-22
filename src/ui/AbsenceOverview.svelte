<script lang="ts">
  // Vacation and sick days per person: this month, this year, and vacation still open.
  import type { AbsenceYear } from "../domain/monitor";
  import { euro } from "./money";

  let { rows, year, absenceCost, hasSalaries }: { rows: AbsenceYear[]; year: string; absenceCost: number; hasSalaries: boolean } = $props();

  const total = (pick: (r: AbsenceYear) => number) => rows.reduce((s, r) => s + pick(r), 0);
  const monthDays = $derived(total((r) => r.monthVacation + r.monthSick));
</script>

<section class="card" aria-label="Urlaub und Krankheit">
  <div class="head">
    <h2>Urlaub und Krankheit</h2>
    <p class="muted">
      Diesen Monat {monthDays} {monthDays === 1 ? "Tag" : "Tage"}{hasSalaries ? ` · ${euro(absenceCost)} bezahlte Abwesenheit` : ""}.
      Gezählt werden Tage, an denen Urlaub Stunden gutschreibt; eingetragener Urlaub zählt als genommen. Resturlaub = Urlaubstage pro Jahr (bei der Person) minus eingetragener Urlaub.
    </p>
  </div>
  <div class="scroll">
    <table class="list">
      <thead>
        <tr>
          <th>Person</th>
          <th class="num">Urlaub Monat</th>
          <th class="num">Krank Monat</th>
          <th class="num">Urlaub {year}</th>
          <th class="num">Resturlaub</th>
          <th class="num">Krank {year}</th>
        </tr>
      </thead>
      <tbody>
        {#each rows as r (r.employee.id)}
          <tr>
            <td>{r.employee.name}</td>
            <td class="num">{r.monthVacation || "–"}</td>
            <td class="num">{r.monthSick || "–"}</td>
            <td class="num">{r.vacationTaken}</td>
            <td class="num strong" class:over={r.vacationLeft !== null && r.vacationLeft < 0} data-testid="vacation-left-{r.employee.id}">{r.vacationLeft ?? "–"}</td>
            <td class="num">{r.sickDays}</td>
          </tr>
        {/each}
      </tbody>
      <tfoot>
        <tr>
          <td>Team</td>
          <td class="num">{total((r) => r.monthVacation)}</td>
          <td class="num">{total((r) => r.monthSick)}</td>
          <td class="num">{total((r) => r.vacationTaken)}</td>
          <td class="num">{total((r) => r.vacationLeft ?? 0)}</td>
          <td class="num">{total((r) => r.sickDays)}</td>
        </tr>
      </tfoot>
    </table>
  </div>
</section>

<style>
  section { display: flex; flex-direction: column; gap: 10px; }
  .head p { margin: 4px 0 0; font-size: 13px; }
  .scroll { overflow-x: auto; }
  table { font-size: 13px; font-variant-numeric: tabular-nums; }
  .num { text-align: right; white-space: nowrap; }
  .strong { font-weight: 700; }
  .over { color: var(--error); }
  tfoot td { font-weight: 700; border-top: 2px solid var(--line); border-bottom: 0; }
</style>
