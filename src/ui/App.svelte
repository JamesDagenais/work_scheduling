<script lang="ts">
  import { store } from "./store.svelte";
  import StartScreen from "./StartScreen.svelte";
  import PlanView from "./PlanView.svelte";
  import SettingsView from "./SettingsView.svelte";
  import CostView from "./CostView.svelte";
  import EmployeeDialog from "./EmployeeDialog.svelte";
  import WishDialog from "./WishDialog.svelte";

  function onkeydown(e: KeyboardEvent) {
    if (store.mode === "none") return;
    const target = e.target as HTMLElement;
    if (target.closest("input, textarea, select")) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      store.undo();
    } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
      e.preventDefault();
      store.redo();
    }
  }

  function onbeforeunload(e: BeforeUnloadEvent) {
    if (store.mode === "file" && store.hasPendingSave) {
      void store.save();
      e.preventDefault();
    }
  }
</script>

<svelte:window {onkeydown} {onbeforeunload} />

{#if store.mode === "none"}
  <StartScreen />
{:else}
  {#if store.mode === "local"}
    <div class="banner no-print">Nur in diesem Browser gespeichert. Bitte regelmäßig über „⋯“ eine Sicherung herunterladen.</div>
  {/if}
  <main>
    {#if store.tab === "settings"}<SettingsView />{:else if store.tab === "costs"}<CostView />{:else}<PlanView />{/if}
  </main>
  {#if store.employeeDraft}
    {#key store.employeeDraft}
      <EmployeeDialog employee={store.employeeDraft.employee} isNew={store.employeeDraft.isNew} onclose={() => (store.employeeDraft = null)} />
    {/key}
  {/if}
  {#if store.wishDraft}
    {#key store.wishDraft}
      <WishDialog wish={store.wishDraft.wish} isNew={store.wishDraft.isNew} onclose={() => (store.wishDraft = null)} />
    {/key}
  {/if}
{/if}

{#if store.notice}
  <div class="toast no-print {store.notice.kind}" role="status">{store.notice.text}</div>
{/if}

{#if store.busy}
  <div class="busy no-print"><div class="card">{store.busy}</div></div>
{/if}

<style>
  .toast {
    position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); z-index: 60;
    background: var(--text); color: #fff; padding: 10px 18px; border-radius: 10px; box-shadow: var(--shadow-pop); font-weight: 600;
    max-width: 640px;
  }
  .banner { background: var(--warn-soft); color: var(--warn); padding: 6px 16px; font-size: 13px; border-bottom: 1px solid #f0dca0; }
  .toast.success { background: var(--ok); }
  .toast.error { background: var(--error); }
  .busy { position: fixed; inset: 0; background: rgba(255, 255, 255, 0.6); display: flex; align-items: center; justify-content: center; z-index: 70; cursor: progress; }
  .busy .card { font-size: 15px; font-weight: 600; padding: 18px 28px; box-shadow: var(--shadow-pop); }
</style>
