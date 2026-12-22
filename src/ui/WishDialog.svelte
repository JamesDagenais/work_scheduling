<script lang="ts">
  import { store } from "./store.svelte";
  import Modal from "./Modal.svelte";
  import type { Weekday, Wish, WishKind } from "../domain/types";
  import { deleteWish, upsertWish } from "../domain/actions";
  import { formatTime, parseTime, WEEKDAY_SHORT } from "../domain/time";
  import { isAbsence, WISH_KIND_LABELS, wishedShift } from "../domain/wishes";

  let { wish, isNew, onclose }: { wish: Wish; isNew: boolean; onclose: () => void } = $props();

  const KIND_ORDER: WishKind[] = ["off", "vacation", "sick", "notAfter", "notBefore", "earlyShift", "midShift", "lateShift", "wantsWork"];
  const WEEK: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

  // svelte-ignore state_referenced_locally
  let draft = $state<Wish>(structuredClone(wish));
  // svelte-ignore state_referenced_locally
  let draftTime = $state(wish.time !== null ? formatTime(wish.time) : "17:00");
  let formError = $state("");

  function save() {
    const w = $state.snapshot(draft) as Wish;
    if (!w.from || !w.to) {
      formError = "Bitte einen Zeitraum angeben.";
      return;
    }
    if (w.to < w.from) {
      formError = "„Bis“ darf nicht vor „Von“ liegen.";
      return;
    }
    if (w.kind === "notBefore" || w.kind === "notAfter") {
      const t = parseTime(draftTime);
      if (t === null) {
        formError = "Bitte eine gültige Uhrzeit angeben.";
        return;
      }
      w.time = t;
    } else {
      w.time = null;
    }
    if (isAbsence(w.kind)) w.hard = true;
    store.update((x) => upsertWish(x, w));
    onclose();
  }

  function remove() {
    store.update((x) => deleteWish(x, wish.id));
    onclose();
  }

  function toggleDay(d: Weekday, on: boolean) {
    draft.weekdays = on ? [...draft.weekdays, d] : draft.weekdays.filter((x) => x !== d);
  }
</script>

<Modal title={isNew ? "Wunsch hinzufügen" : "Wunsch bearbeiten"} {onclose} width={560}>
  <div class="form">
    <label class="field wide"><span>Person</span>
      <select bind:value={draft.employeeId}>
        {#each store.plain.employees.filter((e) => e.active || e.id === draft.employeeId) as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
      </select>
    </label>
    <label class="field wide"><span>Art</span>
      <select bind:value={draft.kind}>
        {#each KIND_ORDER as k (k)}<option value={k}>{WISH_KIND_LABELS[k]}</option>{/each}
      </select>
      {#if wishedShift(draft.kind)}
        <small class="muted">{draft.from === draft.to ? "Die Person arbeitet an diesem Tag, und zwar in dieser Schicht." : "Wenn die Person in diesem Zeitraum arbeitet, dann nur in dieser Schicht. Freie Tage bleiben möglich."}</small>
      {/if}
    </label>
    <label class="field"><span>Von</span><input type="date" bind:value={draft.from} onchange={() => draft.to < draft.from && (draft.to = draft.from)} /></label>
    <label class="field"><span>Bis</span><input type="date" bind:value={draft.to} /></label>
    {#if draft.kind === "notBefore" || draft.kind === "notAfter"}
      <label class="field"><span>{draft.kind === "notBefore" ? "Frühester Beginn" : "Spätestes Ende"}</span><input type="text" inputmode="numeric" placeholder="hh:mm" bind:value={draftTime} /></label>
    {/if}
    <div class="wide">
      <div class="field"><span>Nur an diesen Wochentagen (optional)</span></div>
      <div class="row">
        {#each WEEK as d (d)}
          <label class="check"><input type="checkbox" checked={draft.weekdays.includes(d)} onchange={(e) => toggleDay(d, (e.target as HTMLInputElement).checked)} /> {WEEKDAY_SHORT[d]}</label>
        {/each}
      </div>
    </div>
    {#if !isAbsence(draft.kind)}
      <div class="wide row">
        <label class="check"><input type="radio" name="hard" checked={draft.hard} onchange={() => (draft.hard = true)} /> Verbindlich</label>
        <label class="check"><input type="radio" name="hard" checked={!draft.hard} onchange={() => (draft.hard = false)} /> Wenn möglich</label>
      </div>
    {/if}
    <label class="field wide"><span>Notiz</span><input bind:value={draft.note} placeholder="z. B. Arzttermin" /></label>
    {#if formError}<p class="err wide">{formError}</p>{/if}
  </div>
  {#snippet actions()}
    {#if !isNew}<button class="danger push" onclick={remove}>Löschen</button>{/if}
    <button onclick={onclose}>Abbrechen</button>
    <button class="primary" onclick={save}>Speichern</button>
  {/snippet}
</Modal>

<style>
  .form { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 16px; }
  .wide { grid-column: 1 / -1; }
  .check { display: flex; align-items: center; gap: 5px; }
  .err { color: var(--error); margin: 0; }
  .push { margin-right: auto; }
  .form input:not([type="checkbox"]):not([type="radio"]), .form select { width: 100%; }
</style>
