<script lang="ts">
  import type { Snippet } from "svelte";
  import { store } from "./store.svelte";

  let { children }: { children: Snippet } = $props();

  const TABS = [
    { id: "plan", label: "Plan" },
    { id: "costs", label: "Auswertung" },
  ] as const;
</script>

<div class="bar no-print">
  <span class="brand"><span class="logo">D</span><span class="name">{store.plain.shopName || "Dienstplan"}</span></span>
  <nav class="tabs" aria-label="Ansicht">
    {#each TABS as t (t.id)}
      <button class:active={store.tab === t.id} aria-current={store.tab === t.id ? "page" : undefined} onclick={() => (store.tab = t.id)}>{t.label}</button>
    {/each}
  </nav>
  {@render children()}
</div>

<style>
  .bar {
    position: sticky; top: 0; z-index: 20; height: var(--bar-h); display: flex; align-items: center; gap: 10px;
    padding: 0 16px; background: var(--surface); border-bottom: 1px solid var(--line);
  }
  .brand { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 15px; margin-right: 6px; min-width: 0; }
  .logo { width: 26px; height: 26px; border-radius: 8px; background: var(--accent); color: var(--on-accent); display: grid; place-items: center; font-size: 13px; flex: none; }
  .name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 200px; }
  .tabs { display: flex; gap: 2px; padding: 3px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--line); margin-right: 6px; }
  .tabs button { border: 0; background: none; padding: 5px 12px; border-radius: 7px; font-size: 13px; color: var(--muted); }
  .tabs button:hover:not(:disabled) { color: var(--text); }
  .tabs button.active { background: var(--surface); color: var(--text); box-shadow: 0 1px 2px rgb(16 40 34 / 0.12); }
  @media (max-width: 1050px) {
    .bar { gap: 6px; padding: 0 10px; }
    .name { display: none; }
    .brand, .tabs { margin-right: 0; }
    .tabs button { padding: 5px 9px; }
  }
</style>
