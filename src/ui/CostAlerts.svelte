<script lang="ts">
  // "Im Blick behalten": the few things on the cost side that need the manager's attention.
  import type { CostAlert } from "../domain/monitor";
  import Icon from "./Icon.svelte";

  let { alerts }: { alerts: CostAlert[] } = $props();
</script>

<section class="card" aria-label="Im Blick behalten">
  <h2>Im Blick behalten</h2>
  {#if alerts.length === 0}
    <p class="ok"><Icon name="check" size={16} /> Alles im grünen Bereich: keine Stundenkonten außerhalb der Grenze, kein offener Urlaub.</p>
  {:else}
    <ul>
      {#each alerts as a (a.id)}
        <li class={a.severity}>
          <Icon name={a.severity === "warn" ? "alert" : "info"} size={16} />
          <span>{a.text}</span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 10px; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  li, .ok { display: flex; align-items: flex-start; gap: 8px; margin: 0; padding: 8px 10px; border-radius: 10px; font-size: 13px; line-height: 1.4; }
  li :global(svg), .ok :global(svg) { flex: none; margin-top: 1px; }
  li.warn { background: var(--warn-soft); color: var(--warn); font-weight: 600; }
  li.info { background: var(--surface-2); color: var(--text); }
  .ok { background: var(--ok-soft); color: var(--ok); font-weight: 600; }
</style>
