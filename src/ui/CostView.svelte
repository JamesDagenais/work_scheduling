<script lang="ts">
  // "Auswertung" (the costs tab): what the team costs and where the paid hours stand – hour accounts, their trend,
  // vacation and sick days, and what needs attention. What-if comes last. Salaries are password protected.
  import { untrack } from "svelte";
  import { store } from "./store.svelte";
  import AppBar from "./AppBar.svelte";
  import Icon from "./Icon.svelte";
  import FileMenu from "./FileMenu.svelte";
  import CostLock from "./CostLock.svelte";
  import SalaryPanel from "./SalaryPanel.svelte";
  import WhatIf from "./WhatIf.svelte";
  import CostBreakdown from "./CostBreakdown.svelte";
  import WeekdayChart from "./WeekdayChart.svelte";
  import CostAlerts from "./CostAlerts.svelte";
  import HourAccounts from "./HourAccounts.svelte";
  import BalanceTrend from "./BalanceTrend.svelte";
  import AbsenceOverview from "./AbsenceOverview.svelte";
  import { absenceYear, costAlerts, teamBalance, trend } from "../domain/monitor";
  import InfoTip from "./InfoTip.svelte";
  import { addMonths, formatHours, monthLabel } from "../domain/time";
  import { costOverview, leversOf, monthNeed, sameLevers, yearNeed, type Levers } from "../domain/costs";
  import { euro, euroCents } from "./money";

  const data = $derived(store.plain);
  const costs = $derived(store.costs);
  const year = $derived(Number(store.month.slice(0, 4)));
  const overview = $derived(costs ? costOverview(data, store.month, costs, store.visibleEmployees) : null);
  const hasSalaries = $derived(!!overview && overview.paidHours > 0);
  const planned = $derived((data.months[store.month]?.assignments ?? []).length > 0);
  const balances = $derived(teamBalance(data, store.month, store.visibleEmployees, costs));
  const history = $derived(trend(data, store.month, store.visibleEmployees, costs));
  const absences = $derived(absenceYear(data, store.month, store.visibleEmployees));
  const alerts = $derived(costAlerts(data, store.month, balances, absences));

  const need = $derived(monthNeed(data, store.month).creditedHours);
  const needYear = $derived(yearNeed(data, year));
  const contractHours = $derived(store.visibleEmployees.reduce((s, e) => s + e.monthlyHours, 0));
  const reserve = $derived(contractHours - need);
  const round = (h: number) => Math.round(h);
  const s = $derived(data.settings);
  const hrs = (min: number) => formatHours(min / 60);

  // What-if starts from the current settings and follows them while nothing has been changed.
  const base = $derived(leversOf(data));
  let levers = $state<Levers>(leversOf(store.plain));
  let lastBase = leversOf(store.plain);
  $effect(() => {
    const next = base;
    untrack(() => {
      if (sameLevers($state.snapshot(levers) as Levers, lastBase)) levers = structuredClone(next);
    });
    lastBase = next;
  });
</script>

<AppBar>
  <span class="monthnav">
    <button class="iconbtn" aria-label="Vorheriger Monat" onclick={() => (store.month = addMonths(store.month, -1))}><Icon name="left" /></button>
    <h1>{monthLabel(store.month)}</h1>
    <button class="iconbtn" aria-label="Nächster Monat" onclick={() => (store.month = addMonths(store.month, 1))}><Icon name="right" /></button>
  </span>
  <span class="spacer"></span>
  {#if costs && store.mode !== "demo"}
    <button class="ghost" onclick={() => store.lockCosts()}><Icon name="lock" size={16} /> Sperren</button>
  {/if}
  <span class="tools">
    <button class="iconbtn" aria-label="Einstellungen" title="Einstellungen" onclick={() => store.openSettings()}><Icon name="settings" /></button>
    <FileMenu />
  </span>
</AppBar>

{#if !costs}
  <CostLock />
{:else if overview}
  <div class="screen">
    <div class="main">
      <header>
        <h2>Personalkosten {monthLabel(store.month)}</h2>
        <p class="muted">Feste Monatsgehälter inkl. Arbeitgeberanteil. Stunden an Sonn- und Feiertagen zählen ×{String(data.settings.sundayHolidayFactor).replace(".", ",")}.</p>
      </header>

      {#if overview.missing.length > 0}
        <p class="missing">
          <Icon name="alert" size={16} />
          {#if hasSalaries}
            Für {overview.missing.map((e) => e.name.split(/\s+/)[0]).join(", ")} fehlt das Gehalt – die Euro-Beträge sind noch unvollständig.
          {:else}
            Rechts die Bruttogehälter eintragen, dann erscheinen alle Beträge in Euro.
          {/if}
        </p>
      {/if}

      <div class="kpis">
        <div class="tile">
          <span class="label">Personalkosten im Monat</span>
          <span class="value" data-testid="cost-total">{hasSalaries ? euro(overview.total) : "–"}</span>
          <span class="sub">inkl. Arbeitgeberanteil</span>
          {#if hasSalaries}<span class="sub">für {formatHours(overview.paidHours)} Vertragsstunden</span>{/if}
        </div>
        <div class="tile">
          <span class="label">Kosten pro Arbeitsstunde</span>
          <span class="value">{hasSalaries ? euroCents(overview.hourlyCost) : "–"}</span>
          <span class="sub">Durchschnitt aller Verträge</span>
        </div>
        <div class="tile">
          <span class="label">Kosten pro Öffnungsstunde</span>
          <span class="value">{hasSalaries && overview.openHours > 0 ? euroCents(overview.total / overview.openHours) : "–"}</span>
          <span class="sub">{formatHours(overview.openHours)} Std. geöffnet</span>
        </div>
        <div class="tile">
          <span class="label">
            Mindestbedarf
            <InfoTip label="Was heißt Mindestbedarf?">
              <p class="tip-lead">So wenige Stunden wie möglich, bei denen an jedem Tag alle Besetzungsregeln erfüllt sind:</p>
              <ul class="tip-rules">
                <li>Öffnungszeiten, {s.openerLeadMinutes} Min. Vorbereitung und {s.closerTrailMinutes} Min. Abschluss</li>
                <li>Laden nie unbesetzt, Übergabe mind. {s.minHandoverMinutes} Min. gemeinsam</li>
                <li>Höchstens {hrs(s.maxAloneMinutes)} Std. allein</li>
                <li>Ziel-Besetzung je Wochentag, max. {s.maxRegularStaffPerDay} Stammkräfte</li>
                <li>Nur Schichtvorlagen, nach Pausenabzug, Sonn- und Feiertage ×{String(s.sundayHolidayFactor).replace(".", ",")}</li>
              </ul>
              <p class="tip-note">Nicht enthalten: Urlaub, Krankheit, Wünsche, Ruhezeiten und Werkstudenten – dafür ist die Reserve da.</p>
              <button class="tip-link" onclick={() => store.openSettings("regeln")}>Regeln bearbeiten <Icon name="right" size={14} /></button>
            </InfoTip>
          </span>
          <span class="value" data-testid="need">{formatHours(round(need))} Std.</span>
          <span class="sub">von {formatHours(round(contractHours))} bezahlten Std.</span>
          {#if reserve >= 1}
            <span class="sub">Reserve {formatHours(round(reserve))} Std.{hasSalaries ? ` ≈ ${euro(reserve * overview.hourlyCost)}` : ""}</span>
          {:else if reserve <= -1}
            <span class="sub short">Es fehlen {formatHours(round(-reserve))} Std. im Team</span>
          {/if}
        </div>
      </div>

      <CostAlerts {alerts} />
      <HourAccounts {balances} tolerance={s.hoursToleranceHours} {hasSalaries} />
      <BalanceTrend months={history} {hasSalaries} />

      <div class="details">
        <CostBreakdown {overview} month={monthLabel(store.month)} />
        <WeekdayChart {overview} {planned} />
      </div>

      <AbsenceOverview rows={absences} year={String(year)} absenceCost={overview.absences} {hasSalaries} />

      <section aria-label="Was wäre wenn">
        <WhatIf bind:levers {base} baseMonth={need} baseYear={needYear} hourlyCost={overview.hourlyCost} {hasSalaries} />
      </section>
    </div>
    <aside class="drawer">
      <SalaryPanel {costs} />
    </aside>
  </div>
{/if}

<style>
  .monthnav { display: flex; align-items: center; gap: 2px; }
  .monthnav h1 { min-width: 130px; text-align: center; font-size: 15px; }
  .spacer { flex: 1; }
  .tools { display: flex; align-items: center; gap: 2px; }

  .screen { display: grid; grid-template-columns: minmax(0, 1fr) 340px; background: var(--bg); min-height: calc(100vh - var(--bar-h)); }
  .main { min-width: 0; padding: 20px 24px 40px; display: flex; flex-direction: column; gap: 16px; max-width: 1080px; }
  header p { margin: 4px 0 0; font-size: 13px; }
  .drawer {
    border-left: 1px solid var(--line); background: var(--surface); padding: 18px;
    position: sticky; top: var(--bar-h); height: calc(100vh - var(--bar-h)); overflow: auto;
  }
  .missing { display: flex; align-items: center; gap: 8px; margin: 0; padding: 10px 12px; border-radius: 10px; background: var(--warn-soft); color: var(--warn); font-size: 13px; font-weight: 600; }

  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
  .tile { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column; gap: 2px; }
  .tile .label { font-size: 12.5px; font-weight: 600; color: var(--muted); display: flex; align-items: center; gap: 4px; }
  .tile .value { font-size: 26px; font-weight: 700; letter-spacing: -0.015em; }
  .tile .sub { font-size: 12px; color: var(--muted); }
  .tile .sub.short { color: var(--warn); font-weight: 600; }
  .tip-lead { margin: 0 0 6px; font-weight: 600; }
  .tip-rules { margin: 0 0 8px; padding-left: 18px; display: flex; flex-direction: column; gap: 2px; }
  .tip-note { margin: 0 0 10px; color: var(--muted); }
  .tip-link { padding: 5px 10px; font-size: 12.5px; }
  .details { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }

  @media (max-width: 1100px) {
    .screen { display: block; }
    .drawer { position: static; height: auto; border-left: 0; border-top: 1px solid var(--line); }
  }
  @media (max-width: 760px) {
    .monthnav h1 { min-width: 110px; }
    .main { padding: 16px; }
  }
</style>
