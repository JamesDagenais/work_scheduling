<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  let { title, onclose, children, actions, width = 480 }: {
    title: string;
    onclose: () => void;
    children: Snippet;
    actions?: Snippet;
    width?: number;
  } = $props();

  function onkeydown(e: KeyboardEvent) {
    if (e.key === "Escape") onclose();
  }
</script>

<svelte:window {onkeydown} />

<div class="backdrop no-print" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="modal" role="dialog" aria-modal="true" aria-label={title} style:width="{width}px">
    <header>
      <h2>{title}</h2>
      <button class="iconbtn" aria-label="Schließen" onclick={onclose}><Icon name="x" /></button>
    </header>
    <div class="body">{@render children()}</div>
    {#if actions}<footer>{@render actions()}</footer>{/if}
  </div>
</div>

<style>
  .backdrop {
    position: fixed; inset: 0; background: rgba(16, 40, 34, 0.32);
    display: flex; align-items: flex-start; justify-content: center; padding-top: 10vh; z-index: 50;
  }
  .modal {
    background: var(--surface); border-radius: 16px; box-shadow: var(--shadow-pop);
    max-width: calc(100vw - 32px); max-height: 80vh; display: flex; flex-direction: column;
  }
  header { display: flex; justify-content: space-between; align-items: center; padding: 18px 20px 8px; }
  .body { padding: 8px 20px 18px; overflow: auto; }
  footer { display: flex; justify-content: flex-end; gap: 8px; padding: 14px 20px; border-top: 1px solid var(--line); }
</style>
