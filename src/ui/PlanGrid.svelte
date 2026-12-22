<script lang="ts">
  import { store } from "./store.svelte";
  import CellEditor from "./CellEditor.svelte";
  import type { Assignment, Employee, ISODate, Wish } from "../domain/types";
  import type { Violation } from "../domain/checker";
  import { dayInfo, shiftType, type DayInfo } from "../domain/calendar";
  import { absenceOn, monthAccount, type AbsenceKind } from "../domain/hours";
  import { daysOfMonth, formatHours, formatSignedHours, shiftLabel, WEEKDAY_SHORT } from "../domain/time";
  import { describeViolation } from "../domain/messages";
  import { describeWish, isAbsence, wishApplies } from "../domain/wishes";
  import { describeFixedTimes, worksOn } from "../domain/availability";
  import { clearCell, moveShift, placeTemplate, setAbsence } from "../domain/actions";
  import { DRAG_TYPE, readDrag, startDrag } from "./drag";
    import Icon from "./Icon.svelte";

  let { readonly = false }: { readonly?: boolean } = $props();

  const key = (employeeId: string, date: ISODate) => `${employeeId}|${date}`;

  const data = $derived(store.plain);
  const days: DayInfo[] = $derived(daysOfMonth(store.month).map((d) => dayInfo(data, d)));
  const emps = $derived(store.visibleEmployees);

  const shifts = $derived.by(() => {
    const map = new Map<string, Assignment[]>();
    for (const a of data.months[store.month]?.assignments ?? []) {
      const k = key(a.employeeId, a.date);
      map.set(k, [...(map.get(k) ?? []), a]);
    }
    return map;
  });

  const cellInfo = $derived.by(() => {
    const absences = new Map<string, AbsenceKind>();
    const wishes = new Map<string, Wish[]>();
    for (const e of emps) {
      const own = data.wishes.filter((w) => w.employeeId === e.id);
      for (const d of days) {
        const k = key(e.id, d.date);
        const abs = absenceOn(own, e.id, d.date);
        if (abs) absences.set(k, abs);
        const applying = own.filter((w) => !isAbsence(w.kind) && wishApplies(w, d.date));
        if (applying.length) wishes.set(k, applying);
      }
    }
    return { absences, wishes };
  });

  /** Violations sorted to where they are shown: a cell, a day row or an employee column. */
  const issues = $derived.by(() => {
    const cell = new Map<string, Violation[]>();
    const emp = new Map<string, Violation[]>();
    /** Everything on a date, for the row highlight and the day's dot. */
    const date = new Map<ISODate, Violation[]>();
    const push = <K,>(m: Map<K, Violation[]>, k: K, v: Violation) => m.set(k, [...(m.get(k) ?? []), v]);
    for (const v of store.check.violations) {
      if (v.date) push(date, v.date, v);
      if (v.date && v.employeeId) push(cell, key(v.employeeId, v.date), v);
      if (!v.date && v.employeeId) push(emp, v.employeeId, v);
    }
    return { cell, emp, date };
  });

  const accounts = $derived(new Map(emps.map((e) => [e.id, monthAccount(data, store.month, e)])));

  const severity = (list: Violation[] | undefined) =>
    !list?.length ? "" : list.some((v) => v.severity === "error") ? "error" : "warning";

  function category(a: Assignment, d: DayInfo): string {
    if (store.employee(a.employeeId)?.kind === "student") return "student";
    return shiftType(a, d);
  }

  /** A day-off wish on an otherwise empty cell is shown as a striped "Frei". */
  /** Cells a suggested fix would change. */
  const suggested = $derived.by(() => {
    const s = store.suggestion;
    return new Set(s && s.month === store.month ? s.changes.map((c) => key(c.employeeId, c.date)) : []);
  });

  const isOffWish = (wishes: Wish[] | undefined) => !!wishes?.some((w) => w.kind === "off");
  /** Other wishes (times, wants to work) get a small marker. */
  const markerWishes = (wishes: Wish[] | undefined, empty: boolean) =>
    (wishes ?? []).filter((w) => !(empty && w.kind === "off"));

  function tooltip(emp: Employee, d: DayInfo, list: Assignment[], abs: AbsenceKind | undefined, wishes: Wish[] | undefined, viol: Violation[] | undefined): string {
    const lines = [`${emp.name} – ${WEEKDAY_SHORT[d.weekday]} ${d.date.slice(8)}.${d.date.slice(5, 7)}.`];
    for (const a of list) lines.push(`Schicht ${shiftLabel(a.start, a.end)}${a.locked ? " (gesperrt)" : ""}`);
    if (abs) lines.push(abs === "vacation" ? "Urlaub" : "Krank");
    if (!worksOn(emp, d)) lines.push(`Arbeitet nur ${describeFixedTimes(emp)}`);
    for (const w of wishes ?? []) lines.push(`Wunsch: ${describeWish(w)}${w.note ? ` – ${w.note}` : ""}${w.hard ? "" : " (wenn möglich)"}`);
    for (const v of viol ?? []) lines.push(`${v.severity === "error" ? "Fehler" : "Hinweis"}: ${describeViolation(v, data)}`);
    return lines.join("\n");
  }

  // ---- drag & drop ----
  let dragOver = $state("");

  function onDragOver(e: DragEvent, k: string) {
    if (readonly || !e.dataTransfer?.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    // Palette items only allow "copy"; asking for "move" would make the browser refuse the drop.
    e.dataTransfer.dropEffect = e.ctrlKey || e.dataTransfer.effectAllowed === "copy" ? "copy" : "move";
    dragOver = k;
  }

  function onDrop(e: DragEvent, employeeId: string, d: DayInfo) {
    e.preventDefault();
    dragOver = "";
    if (readonly) return;
    const drag = readDrag(e);
    if (!drag) return;
    if (!d.hours && drag.type !== "absence") {
      store.notify("An diesem Tag ist der Laden geschlossen.", "error");
      return;
    }
    if (drag.type === "shift") store.update((x) => moveShift(x, drag.id, employeeId, d.date, e.ctrlKey));
    else if (drag.type === "template") store.update((x) => { placeTemplate(x, employeeId, d.date, drag.id); });
    else store.update((x) => setAbsence(x, employeeId, d.date, drag.kind));
  }

  // ---- cell editor ----
  let editing = $state<{ employeeId: string; date: ISODate; rect: DOMRect } | null>(null);

  function openEditor(e: MouseEvent | KeyboardEvent, employeeId: string, date: ISODate) {
    if (readonly) return;
    editing = { employeeId, date, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() };
  }

  function onCellKey(ev: KeyboardEvent, employeeId: string, date: ISODate) {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      openEditor(ev, employeeId, date);
    } else if ((ev.key === "Delete" || ev.key === "Backspace") && !readonly) {
      ev.preventDefault();
      store.update((x) => clearCell(x, employeeId, date));
    }
  }

  const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

  // ---- adding people ----
  const inactive = $derived(data.employees.filter((e) => !e.active && !emps.some((v) => v.id === e.id)));
  let addMenu = $state(false);

  function onAdd() {
    if (inactive.length) addMenu = !addMenu;
    else store.addEmployee();
  }

  function reactivate(id: string) {
    addMenu = false;
    store.update((d) => { const e = d.employees.find((x) => x.id === id); if (e) e.active = true; });
    store.selected = id;
  }
</script>

{#if emps.length === 0}
  <div class="empty-team">
    <span class="empty-icon"><Icon name="user" size={26} /></span>
    <h2>Noch kein Team</h2>
    <p class="muted">Leg zuerst alle Personen mit ihren Monatsstunden an. Danach erstellt die App den Plan.</p>
    <button class="primary" onclick={() => store.addEmployee()}><Icon name="plus" size={16} /> Person hinzufügen</button>
  </div>
{:else}
<table class="grid">
  <thead>
    <tr>
      <th class="day"><span class="muted">Tag</span></th>
      {#each emps as e (e.id)}
        {@const acc = accounts.get(e.id)!}
        {@const hoursIssue = issues.emp.has(e.id)}
        <th class="emp">
          <button class="person" class:sel={store.selected === e.id} title="{e.name}: {formatHours(acc.credited)} von {formatHours(acc.target)} Std."
            onclick={() => (store.selected = store.selected === e.id ? null : e.id)}>
            <span class="avatar" class:training={e.inTraining} title={e.inTraining ? "In Einarbeitung" : undefined}>{e.short}</span>
            <span class="first">{firstName(e.name)}</span>
            <span class="hbar" class:bad={hoursIssue}><i style:width="{acc.target > 0 ? Math.min(100, (acc.credited / acc.target) * 100) : 0}%"></i></span>
          </button>
        </th>
      {/each}
      <th class="addcol no-print">
        <div class="add-wrap">
          <button class="iconbtn" aria-label="Person hinzufügen" title="Person hinzufügen" onclick={onAdd}><Icon name="plus" /></button>
          {#if addMenu}
            <div class="backdrop" role="presentation" onclick={() => (addMenu = false)}></div>
            <div class="add-menu" role="menu">
              <button role="menuitem" onclick={() => { addMenu = false; store.addEmployee(); }}><Icon name="plus" size={16} /> Neue Person</button>
              {#each inactive as e (e.id)}
                <button role="menuitem" onclick={() => reactivate(e.id)}><Icon name="user" size={16} /> {e.name} wieder aktivieren</button>
              {/each}
            </div>
          {/if}
        </div>
      </th>
    </tr>
  </thead>
  <tbody>
    {#each days as d (d.date)}
      {@const dayIssues = issues.date.get(d.date)}
      {@const daySev = d.hours ? severity(dayIssues) : ""}
      <tr id="row-{d.date}" class:weekend={d.weekday === 0 || d.weekday === 6} class:holiday={!!d.holiday || !!d.special} class:closed={!d.hours} class:row-error={daySev === "error"}>
        <th class="day {daySev}" scope="row"
          title={[d.special?.name ?? d.holiday?.name ?? "", ...(dayIssues ?? []).map((v) => describeViolation(v, data))].filter(Boolean).join("\n")}>
          <span class="wd">{WEEKDAY_SHORT[d.weekday]}</span><b class="num">{Number(d.date.slice(8))}</b>
          {#if d.holiday || d.special}<span class="star" aria-label="Feiertag">★</span>{/if}
          {#if daySev}<span class="dot {daySev} no-print" aria-label={daySev === "error" ? "Fehler" : "Hinweis"}></span>{/if}
        </th>
        {#each emps as e (e.id)}
          {@const k = key(e.id, d.date)}
          {@const list = shifts.get(k) ?? []}
          {@const abs = cellInfo.absences.get(k)}
          {@const wishes = cellInfo.wishes.get(k)}
          {@const viol = issues.cell.get(k)}
          {@const empty = !list.length && !abs}
          {@const offWish = empty && isOffWish(wishes)}
          {@const markers = markerWishes(wishes, empty)}
          <td
            class="cell {list[0] ? category(list[0], d) : ''} {abs ?? ''} {severity(viol)}"
            class:over={dragOver === k}
            class:selcol={store.selected === e.id}
            class:suggested={suggested.has(k)}
            class:readonly
            class:unavailable={!worksOn(e, d)}
            data-cell={k}
            title={tooltip(e, d, list, abs, wishes, viol)}
            tabindex={readonly ? -1 : 0}
            role="gridcell"
            ondragover={(ev) => onDragOver(ev, k)}
            ondragleave={() => dragOver === k && (dragOver = "")}
            ondrop={(ev) => onDrop(ev, e.id, d)}
            onclick={(ev) => openEditor(ev, e.id, d.date)}
            onkeydown={(ev) => onCellKey(ev, e.id, d.date)}
          >
            <div class="slot" class:empty={empty && !offWish} class:offwish={offWish}>
              {#each list as a (a.id)}
                <span class="shift" draggable={!readonly} role="button" tabindex="-1"
                  ondragstart={(ev) => { ev.stopPropagation(); startDrag(ev, { type: "shift", id: a.id }); }}
                >{shiftLabel(a.start, a.end)}{#if a.locked}<span class="lock" aria-label="gesperrt"><Icon name="lock" size={11} /></span>{/if}</span>
              {/each}
              {#if abs}<span class="abs">{abs === "vacation" ? "Urlaub" : "Krank"}</span>{/if}
              {#if offWish}<span class="offwish-label">Frei</span>{:else if empty}<span class="free">F</span>{/if}
              {#if markers.length}<span class="wish" class:soft={!markers.some((w) => w.hard)}></span>{/if}
            </div>
          </td>
        {/each}
        <td class="addcol no-print"></td>
      </tr>
    {/each}
  </tbody>
  <tfoot>
    <tr>
      <th class="day">Soll</th>
      {#each emps as e (e.id)}<td>{formatHours(accounts.get(e.id)!.target)}</td>{/each}
      <td class="addcol no-print"></td>
    </tr>
    <tr>
      <th class="day">Ist</th>
      {#each emps as e (e.id)}
        {@const viol = issues.emp.get(e.id)}
        <td class={severity(viol)} title={(viol ?? []).map((v) => describeViolation(v, data)).join("\n")}><strong>{formatHours(accounts.get(e.id)!.credited)}</strong></td>
      {/each}
      <td class="addcol no-print"></td>
    </tr>
    <tr class="balance">
      <th class="day" title="Saldo inklusive Übertrag aus dem Vormonat">Saldo</th>
      {#each emps as e (e.id)}<td>{formatSignedHours(accounts.get(e.id)!.balance)}</td>{/each}
      <td class="addcol no-print"></td>
    </tr>
  </tfoot>
</table>
{/if}

{#if editing}
  <CellEditor employeeId={editing.employeeId} date={editing.date} anchor={editing.rect} onclose={() => (editing = null)} />
{/if}

<style>
  .grid { border-collapse: separate; border-spacing: 0; width: 100%; font-variant-numeric: tabular-nums; }
  /* Dragging shifts must never select text instead. */
  .grid thead, .grid tbody { user-select: none; -webkit-user-select: none; }
  th, td { padding: 2px 3px; border-bottom: 1px solid var(--line); text-align: center; }

  /* header: one column per person */
  thead th { position: sticky; top: var(--bar-h); z-index: 2; background: var(--surface); padding: 8px 3px 6px; vertical-align: bottom; }
  th.emp { min-width: 76px; }
  .person { flex-direction: column; gap: 3px; width: 100%; border: 0; background: none; padding: 6px 4px; border-radius: 10px; font-weight: 600; }
  .person:hover:not(:disabled), .person.sel { background: var(--accent-soft); color: var(--text); }
  .avatar { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 700; background: var(--accent-soft); color: var(--accent); }
  .person:hover .avatar, .person.sel .avatar { background: var(--accent); color: var(--on-accent); }
  .avatar.training { outline: 2px dashed var(--accent); outline-offset: 2px; }
  .first { font-size: 12.5px; max-width: 84px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hbar { display: block; height: 4px; width: 44px; border-radius: 4px; background: var(--line); overflow: hidden; }
  .hbar i { display: block; height: 100%; background: var(--accent); border-radius: 4px; }
  .hbar.bad i { background: var(--error); }
  th.addcol, td.addcol { width: 44px; min-width: 44px; }
  .add-wrap { position: relative; display: flex; justify-content: center; padding-bottom: 14px; }
  .backdrop { position: fixed; inset: 0; z-index: 30; }
  .add-menu {
    position: absolute; top: calc(100% - 8px); left: 0; z-index: 31; min-width: 240px; text-align: left;
    background: var(--surface); border: 1px solid var(--line); border-radius: 12px; box-shadow: var(--shadow-pop);
    padding: 6px; display: flex; flex-direction: column;
  }
  .add-menu button { justify-content: flex-start; border: 0; background: none; padding: 8px 10px; }
  .add-menu button:hover:not(:disabled) { background: var(--surface-2); color: var(--text); }

  /* day column */
  th.day { width: 76px; padding: 0 10px 0 8px; text-align: left; white-space: nowrap; font-weight: 400; }
  tbody th.day { position: relative; }
  thead th.day { vertical-align: bottom; padding-bottom: 12px; font-size: 12px; }
  .wd { display: inline-block; width: 24px; color: var(--muted); font-size: 12px; }
  .num { font-size: 15px; font-weight: 600; }
  tr.weekend th.day { background: var(--surface-2); }
  tr.holiday .wd, .star { color: var(--holiday); }
  .star { font-size: 11px; margin-left: 2px; }
  th.day.error .num { color: var(--error); }
  .dot { position: absolute; right: 8px; top: 50%; margin-top: -3.5px; width: 7px; height: 7px; border-radius: 50%; }
  .dot.error { background: var(--error); }
  .dot.warning { background: var(--warn-line); }

  /* cells: a rounded block inside each table cell */
  .cell { cursor: pointer; outline: none; }
  .cell.readonly { cursor: default; }
  .cell.selcol { background: #f4f9f7; }
  tr.row-error > th.day, tr.row-error > td { background: #fdf3f2; }
  .slot {
    position: relative; min-height: 32px; border-radius: 8px; border: 1px solid transparent;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    font-size: 12.5px; font-weight: 600; line-height: 1.2; white-space: nowrap;
  }
  .cell.early .slot { background: var(--early); color: var(--early-fg); }
  .cell.mid .slot { background: var(--mid); color: var(--mid-fg); }
  .cell.late .slot { background: var(--late); color: var(--late-fg); }
  .cell.student .slot { background: var(--student); color: var(--student-fg); }
  .cell.vacation .slot { background: var(--vacation); color: var(--vacation-fg); }
  .cell.sick .slot { background: var(--sick); color: var(--sick-fg); }
  .slot.offwish { background: repeating-linear-gradient(135deg, var(--surface-2) 0 6px, var(--surface) 6px 12px); border: 1px dashed var(--line-strong); color: var(--muted); }
  .free { display: none; }
  .cell:not(.readonly):hover .slot.empty, .cell:focus-visible .slot.empty { border: 1px dashed var(--line-strong); }
  .cell:not(.readonly):hover .slot.empty::after, .cell:focus-visible .slot.empty::after { content: "+"; color: var(--muted); font-size: 16px; font-weight: 500; }
  .cell:not(.readonly):hover .slot:not(.empty) { filter: brightness(0.97); }
  .cell:focus-visible .slot { box-shadow: 0 0 0 2px var(--accent); }
  .cell.error .slot { box-shadow: inset 0 0 0 2px var(--error); }
  .cell.warning .slot { box-shadow: inset 0 0 0 2px var(--warn-line); }
  .cell.suggested .slot { outline: 2px dashed var(--accent); outline-offset: -1px; }
  .cell.over .slot { background: var(--accent-soft) !important; border: 1px dashed var(--accent); }
  tr.closed .cell .slot.empty, .cell.unavailable .slot.empty { background: repeating-linear-gradient(45deg, var(--surface-2) 0 4px, var(--surface) 4px 8px); }
  .shift { cursor: grab; padding: 6px 4px; flex: 1; align-self: stretch; display: flex; align-items: center; justify-content: center; gap: 3px; }
  .shift:active { cursor: grabbing; }
  .cell.readonly .shift { cursor: default; }
  .lock { display: inline-flex; opacity: 0.75; }
  .wish { position: absolute; top: 4px; right: 4px; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
  .wish.soft { background: var(--warn-line); }

  /* footer: hours per person */
  tfoot th, tfoot td { border-bottom: 0; padding: 6px 3px; font-size: 12.5px; }
  tfoot tr:first-child th, tfoot tr:first-child td { border-top: 2px solid var(--line); }
  tfoot th.day { color: var(--muted); font-weight: 600; font-size: 12px; }
  tfoot td { color: var(--muted); }
  tfoot td strong { color: var(--text); }
  tfoot td.error strong { color: var(--error); }
  tfoot td.error { background: var(--error-soft); border-radius: 8px; }
  tfoot tr.balance td { font-weight: 600; color: var(--text); }

  .empty-team { padding: 64px 24px; text-align: center; max-width: 520px; margin: 0 auto; display: flex; flex-direction: column; align-items: center; gap: 10px; }
  .empty-icon { width: 56px; height: 56px; border-radius: 50%; background: var(--accent-soft); color: var(--accent); display: grid; place-items: center; margin-bottom: 4px; }
  .empty-team p { margin: 0 0 8px; max-width: 40ch; }

  :global(tr.flash) th, :global(tr.flash) td { animation: flash 1.6s ease-out; }
  @keyframes flash { 0%, 40% { background-color: #fff2b3; } }

  /* Narrow window (e.g. a laptop with high scaling): slimmer columns, so the side panel stays next to the plan. */
  @media screen and (max-width: 1200px) {
    th, td { padding-inline: 2px; }
    th.emp { min-width: 58px; }
    th.day { width: 62px; padding: 0 4px; }
    .wd { width: 20px; }
    .dot { right: 3px; }
    .star { margin: 0; font-size: 9px; }
    .first { max-width: 60px; font-size: 11.5px; }
    .slot { font-size: 11.5px; letter-spacing: -0.01em; }
    .shift { padding-inline: 1px; }
    th.addcol, td.addcol { width: 34px; min-width: 34px; }
  }

  /* Print: the whole month on one A4 portrait page (277 mm usable height). */
  @media print {
    .grid { font-size: 8.5pt; print-color-adjust: exact; -webkit-print-color-adjust: exact; break-inside: avoid; table-layout: fixed; }
    thead th { position: static; padding: 0.8mm 0.4mm; }
    thead th.day { padding: 0 1mm 0.8mm; font-size: 8pt; }
    th, td { padding: 0.35mm 0.4mm; }
    th.day { width: 14mm; padding: 0 1mm; }
    .wd { width: 5.5mm; font-size: 7.5pt; }
    .num { font-size: 9pt; }
    tbody tr { height: 6.6mm; }
    .slot { min-height: 0; height: 5.8mm; border-radius: 1mm; box-shadow: none !important; font-weight: 500; font-size: 8.5pt; }
    .shift { padding: 0; }
    .free { display: inline; color: #777; font-weight: 400; }
    .wish, .lock, .first, .hbar { display: none; }
    .person { padding: 0; gap: 0; }
    .avatar { width: auto; height: auto; background: none !important; color: inherit !important; font-size: 9pt; }
    th.emp { min-width: 0; }
    .cell.selcol, tr.row-error > th.day, tr.row-error > td { background: none; }
    tr.weekend th.day { background: #f1f3f2; }
    tfoot th, tfoot td { padding: 0.6mm 0.4mm; font-size: 8pt; }
    tfoot td.error { background: none; }
  }
</style>
