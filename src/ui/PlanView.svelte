<script lang="ts">
  import { store } from "./store.svelte";
  import AppBar from "./AppBar.svelte";
  import PlanGrid from "./PlanGrid.svelte";
  import IssuesPanel from "./IssuesPanel.svelte";
  import Modal from "./Modal.svelte";
  import Icon from "./Icon.svelte";
  import FileMenu from "./FileMenu.svelte";
  import PersonPanel from "./PersonPanel.svelte";
  import ChatPanel from "./ChatPanel.svelte";
  import { addMonths, formatHours, formatSignedHours, monthLabel } from "../domain/time";
  import { generateSchedule } from "../domain/scheduler";
  import { applySchedule, clearMonth, closeMonth, reopenMonth } from "../domain/actions";
  import { monthAccount } from "../domain/hours";
  import { assistant } from "./assistant.svelte";

  let planDialog = $state(false);
  let clearDialog = $state(false);
  let closeDialog = $state(false);
  let reopenDialog = $state(false);

  const plan = $derived(store.plain.months[store.month]);
  const assignments = $derived(plan?.assignments ?? []);
  const unlockedCount = $derived(assignments.filter((a) => !a.locked).length);
  const lockedCount = $derived(assignments.length - unlockedCount);
  const closed = $derived(store.monthClosed);
  const hasTeam = $derived(store.visibleEmployees.length > 0);
  const person = $derived(store.selected && store.employee(store.selected) ? store.selected : null);

  // The side panel stays next to the plan as long as every column keeps a readable width
  // (depends on the team size); only then it moves below, and a chosen person opens on top of the plan.
  let windowWidth = $state(window.innerWidth);
  const stacked = $derived(windowWidth < 420 + store.visibleEmployees.length * 60);

  function onPlanClick() {
    if (store.plain.employees.filter((e) => e.active).length === 0) {
      store.notify("Bitte zuerst das Team anlegen.", "error");
      return;
    }
    if (unlockedCount > 0) planDialog = true;
    else runPlanner("locked");
  }

  function runPlanner(keep: "locked" | "all") {
    planDialog = false;
    const month = store.month;
    store.busy = `${monthLabel(month)} wird geplant …`;
    // Let the overlay appear before the (few seconds of) calculation starts.
    setTimeout(() => {
      try {
        const result = generateSchedule(store.plain, month, { seed: Math.floor(Math.random() * 1e9), keep });
        store.update((d) => applySchedule(d, month, result.assignments));
        if (result.errors === 0) {
          store.notify(`Plan erstellt – keine Fehler${result.warnings ? `, ${result.warnings} Hinweis${result.warnings === 1 ? "" : "e"}` : ""}.`, "success");
        } else {
          store.selected = null;
          store.notify(`Plan erstellt, aber ${result.errors} Fehler ließen sich nicht vermeiden – siehe Liste rechts.`, "error");
        }
      } catch (e) {
        store.notify(`Planung fehlgeschlagen: ${e instanceof Error ? e.message : e}`, "error");
      } finally {
        store.busy = "";
      }
    }, 60);
  }

  function clearPlan() {
    clearDialog = false;
    store.update((d) => clearMonth(d, store.month, true));
  }

  function confirmClose() {
    closeDialog = false;
    store.update((d) => closeMonth(d, store.month));
    store.notify(`${monthLabel(store.month)} abgeschlossen. Die Salden werden in den nächsten Monat übertragen.`, "success");
  }

  function confirmReopen() {
    reopenDialog = false;
    store.update((d) => reopenMonth(d, store.month));
  }

  /** Short summary for the status button in the top bar. */
  const status = $derived.by(() => {
    const { errors, warnings } = store.check;
    if (assignments.length === 0) return { kind: "neutral", text: "Noch nicht geplant" };
    if (errors === 0 && warnings === 0) return { kind: "ok", text: "Alles in Ordnung" };
    const parts: string[] = [];
    if (errors) parts.push(`${errors} Fehler`);
    if (warnings) parts.push(`${warnings} Hinweis${warnings === 1 ? "" : "e"}`);
    return { kind: errors ? "error" : "warn", text: parts.join(" · ") };
  });

  const accounts = $derived(store.visibleEmployees.map((e) => ({ emp: e, acc: monthAccount(store.plain, store.month, e) })));

  const LEGEND = [
    { cls: "early", label: "Früh" },
    { cls: "mid", label: "Mitte" },
    { cls: "late", label: "Spät" },
    { cls: "student", label: "Aushilfe" },
    { cls: "vacation", label: "Urlaub" },
    { cls: "sick", label: "Krank" },
    { cls: "offwish", label: "Frei-Wunsch" },
  ];
</script>

<AppBar>
  <span class="monthnav">
    <button class="iconbtn" aria-label="Vorheriger Monat" onclick={() => (store.month = addMonths(store.month, -1))}><Icon name="left" /></button>
    <h1>{monthLabel(store.month)}</h1>
    <button class="iconbtn" aria-label="Nächster Monat" onclick={() => (store.month = addMonths(store.month, 1))}><Icon name="right" /></button>
  </span>
  {#if closed}<span class="badge ok"><Icon name="lock" size={13} />Abgeschlossen</span>{/if}
  <span class="spacer"></span>
  {#if hasTeam}
    <button class="status {status.kind}" data-testid="check-status" title="Prüfung anzeigen" onclick={() => (store.selected = null)}>
      <Icon name={status.kind === "ok" ? "check" : "alert"} size={16} />{status.text}
    </button>
  {/if}
  <button class="primary" disabled={closed || !hasTeam} onclick={onPlanClick}><Icon name="spark" /> Plan erstellen</button>
  <span class="tools">
    <button class="iconbtn" disabled={!store.canUndo} aria-label="Rückgängig" title="Rückgängig (Strg+Z)" onclick={() => store.undo()}><Icon name="undo" /></button>
    <button class="iconbtn" disabled={!store.canRedo} aria-label="Wiederholen" title="Wiederholen (Strg+Y)" onclick={() => store.redo()}><Icon name="redo" /></button>
    <button class="iconbtn" aria-label="Drucken" title="Drucken" onclick={() => window.print()}><Icon name="print" /></button>
    <button class="iconbtn" aria-label="Einstellungen" title="Einstellungen" onclick={() => store.openSettings()}><Icon name="settings" /></button>
    <FileMenu>
      {#snippet children(close)}
        {#if closed}
          <button role="menuitem" onclick={() => { close(); reopenDialog = true; }}>Monat wieder öffnen</button>
        {:else}
          <button role="menuitem" onclick={() => { close(); closeDialog = true; }}>Monat abschließen …</button>
          <button role="menuitem" class="danger" disabled={unlockedCount === 0} onclick={() => { close(); clearDialog = true; }}>Plan leeren …</button>
        {/if}
      {/snippet}
    </FileMenu>
  </span>
</AppBar>

<svelte:window bind:innerWidth={windowWidth} />

<div class="screen" class:with-drawer={hasTeam} class:stacked>
  <div class="main">
    <div class="print-title">
      <h1>Personaleinsatzplan {monthLabel(store.month)}</h1>
      {#if store.plain.shopName}<div>{store.plain.shopName}</div>{/if}
    </div>
    <PlanGrid readonly={closed} />
    {#if hasTeam}
      <div class="legend no-print">
        {#each LEGEND as l (l.cls)}<span><i class={l.cls}></i>{l.label}</span>{/each}
        <span>{closed ? "Monat abgeschlossen – nur lesen" : "Feld anklicken = Schicht eintragen"}</span>
      </div>
    {/if}
  </div>
  {#if hasTeam}
    <aside class="drawer no-print">
      <section class="drawer-top" class:person={!!person}>
        {#if person}
          {#key person}<PersonPanel employeeId={person} />{/key}
        {:else}
          <IssuesPanel />
        {/if}
      </section>
      <section class="drawer-chat" class:chatting={assistant.entries.length > 0}><ChatPanel /></section>
    </aside>
  {/if}
</div>

{#if planDialog}
  <Modal title="Plan erstellen" onclose={() => (planDialog = false)} width={520}>
    <p>Für {monthLabel(store.month)} gibt es bereits {unlockedCount} nicht gesperrte Schicht{unlockedCount === 1 ? "" : "en"}{lockedCount ? ` und ${lockedCount} gesperrte` : ""}.</p>
    <p class="muted small">Tipp: Schichten, die so bleiben sollen, vorher per Klick auf die Zelle sperren 🔒.</p>
    {#snippet actions()}
      <button onclick={() => (planDialog = false)}>Abbrechen</button>
      <button onclick={() => runPlanner("all")}>Nur Lücken füllen</button>
      <button class="primary" onclick={() => runPlanner("locked")}>Neu planen (Gesperrte behalten)</button>
    {/snippet}
  </Modal>
{/if}

{#if clearDialog}
  <Modal title="Plan leeren" onclose={() => (clearDialog = false)}>
    <p>Alle nicht gesperrten Schichten im {monthLabel(store.month)} werden entfernt. Urlaub, Krankheit und Wünsche bleiben erhalten.</p>
    {#snippet actions()}
      <button onclick={() => (clearDialog = false)}>Abbrechen</button>
      <button class="danger" onclick={clearPlan}>Leeren</button>
    {/snippet}
  </Modal>
{/if}

{#if closeDialog}
  <Modal title="{monthLabel(store.month)} abschließen" onclose={() => (closeDialog = false)} width={640}>
    {#if store.check.errors > 0}
      <p class="warn-box">Der Plan enthält noch {store.check.errors} Fehler. Sie können trotzdem abschließen, z. B. wenn der Plan der tatsächlich gearbeiteten Zeit entspricht.</p>
    {/if}
    <p>Bitte prüfen, ob der Plan den <b>tatsächlich gearbeiteten</b> Stunden entspricht. Danach wird der Monat gesperrt und der neue Saldo in den nächsten Monat übertragen.</p>
    <table class="list">
      <thead><tr><th>Mitarbeiter</th><th>Soll</th><th>Ist</th><th>Differenz</th><th>Übertrag</th><th>Neuer Saldo</th></tr></thead>
      <tbody>
        {#each accounts as { emp, acc } (emp.id)}
          <tr>
            <td>{emp.name}</td>
            <td>{formatHours(acc.target)}</td>
            <td>{formatHours(acc.credited)}</td>
            <td>{formatSignedHours(acc.diff)}</td>
            <td>{formatSignedHours(acc.carryIn)}</td>
            <td><strong>{formatSignedHours(acc.balance)}</strong></td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#snippet actions()}
      <button onclick={() => (closeDialog = false)}>Abbrechen</button>
      <button class="primary" onclick={confirmClose}>Monat abschließen</button>
    {/snippet}
  </Modal>
{/if}

{#if reopenDialog}
  <Modal title="Monat wieder öffnen" onclose={() => (reopenDialog = false)}>
    <p>Der Monat wird wieder bearbeitbar. Änderungen wirken sich auf den Übertrag in den Folgemonat aus, bis er erneut abgeschlossen wird.</p>
    {#snippet actions()}
      <button onclick={() => (reopenDialog = false)}>Abbrechen</button>
      <button class="primary" onclick={confirmReopen}>Wieder öffnen</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .monthnav { display: flex; align-items: center; gap: 2px; }
  .monthnav h1 { min-width: 130px; text-align: center; font-size: 15px; }
  .spacer { flex: 1; }
  .status { border: 0; border-radius: 999px; padding: 7px 12px; font-size: 13px; background: var(--surface-2); color: var(--muted); }
  .status.ok { background: var(--ok-soft); color: var(--ok); }
  .status.warn { background: var(--warn-soft); color: var(--warn); }
  .status.error { background: var(--error-soft); color: var(--error); }
  .status:hover:not(:disabled) { color: inherit; filter: brightness(0.97); }
  .tools { display: flex; align-items: center; gap: 2px; }

  .screen { background: var(--surface); min-height: calc(100vh - var(--bar-h)); }
  .screen.with-drawer { display: grid; grid-template-columns: minmax(0, 1fr) clamp(300px, 27vw, 380px); }
  .main { min-width: 0; padding: 8px clamp(8px, 1.2vw, 16px) 24px; }
  .drawer {
    border-left: 1px solid var(--line); background: var(--surface-2);
    position: sticky; top: var(--bar-h); height: calc(100vh - var(--bar-h));
    display: flex; flex-direction: column;
  }
  /*
   * Check results (or the chosen person) on top, the chat assistant below. The top takes the height it
   * needs and only scrolls when the list is long; the chat fills the rest and shrinks to its input line
   * (see the container queries in ChatPanel) before a person's details would have to scroll.
   */
  .drawer-top { flex: 0 1 auto; min-height: 0; overflow: auto; padding: 16px 18px; }
  .drawer-chat {
    flex: 1 0 min(300px, 45%); container: chat / size;
    padding: 12px 18px 14px; border-top: 1px solid var(--line); display: flex; flex-direction: column;
  }
  .drawer-top.person + .drawer-chat { flex-basis: 128px; }
  @media (max-height: 640px) {
    .drawer-top { padding: 10px 14px; }
    .drawer-chat { padding: 10px 14px; }
    .drawer-top.person + .drawer-chat, .drawer-chat:not(.chatting) { flex-basis: 112px; }
  }
  @media (max-height: 480px) {
    .drawer-top.person + .drawer-chat { flex-basis: 48px; }
  }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 14px; padding: 12px 4px 0; color: var(--muted); font-size: 12px; }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .legend i { width: 12px; height: 12px; border-radius: 4px; display: inline-block; }
  .legend i.early { background: var(--early); }
  .legend i.mid { background: var(--mid); }
  .legend i.late { background: var(--late); }
  .legend i.student { background: var(--student); }
  .legend i.vacation { background: var(--vacation); }
  .legend i.sick { background: var(--sick); }
  .legend i.offwish { background: repeating-linear-gradient(135deg, var(--surface-2) 0 3px, var(--surface) 3px 6px); border: 1px dashed var(--line-strong); }
  .warn-box { background: var(--warn-soft); color: var(--warn); padding: 10px 12px; border-radius: var(--radius); }
  .print-title { display: none; }

  .stacked.with-drawer { display: block; }
  .stacked .drawer { position: static; height: auto; border-left: 0; border-top: 1px solid var(--line); }
  .stacked .drawer-chat, .stacked .drawer-top.person + .drawer-chat { flex: none; height: 520px; }
  .stacked .drawer-top.person {
    position: fixed; top: var(--bar-h); right: 0; z-index: 15; width: min(360px, 100vw); max-height: calc(100vh - var(--bar-h));
    background: var(--surface-2); border-left: 1px solid var(--line); box-shadow: var(--shadow-pop);
  }
  @media (max-width: 1050px) {
    .monthnav h1 { min-width: 110px; }
    .status { padding: 7px 9px; }
    .tools { gap: 0; }
  }
  @media (max-width: 760px) {
    .status { display: none; }
  }

  @media print {
    @page { size: A4 portrait; margin: 10mm; }
    .screen, .screen.with-drawer { display: block; min-height: 0; }
    .main { padding: 0; }
    .print-title { display: block; text-align: center; margin-bottom: 3mm; font-size: 9pt; }
    .print-title h1 { font-size: 13pt; }
  }
</style>
