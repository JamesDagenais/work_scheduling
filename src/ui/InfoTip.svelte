<script lang="ts">
  // Small "i" button with an explanation. Opens on hover or keyboard focus, a click keeps it open
  // (so links inside it can be reached), Escape or clicking elsewhere closes it.
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  let { label, children }: { label: string; children: Snippet } = $props();

  const WIDTH = 310;
  let open = $state(false);
  let pinned = $state(false);
  /** "start": the box extends to the right of the button; "end": to the left (when there is no room on the right). */
  let side = $state<"start" | "end">("start");
  let root: HTMLElement | undefined = $state();
  let button: HTMLButtonElement | undefined = $state();
  const id = `tip-${Math.random().toString(36).slice(2, 9)}`;

  function show() {
    if (!open && button) {
      const r = button.getBoundingClientRect();
      side = r.left - 10 + WIDTH <= document.documentElement.clientWidth - 8 ? "start" : "end";
    }
    open = true;
  }

  function close() {
    open = false;
    pinned = false;
  }

  function toggle() {
    pinned = !pinned;
    if (pinned) show();
    else open = false;
  }
</script>

<svelte:window
  onkeydown={(e) => e.key === "Escape" && open && close()}
  onpointerdown={(e) => pinned && root && !root.contains(e.target as Node) && close()}
/>

<span class="wrap" role="group" bind:this={root}
  onpointerenter={show}
  onpointerleave={() => !pinned && (open = false)}
  onfocusin={show}
  onfocusout={(e) => root && !root.contains(e.relatedTarget as Node) && close()}>
  <button class="tipbtn" bind:this={button} aria-label={label} aria-expanded={open} aria-controls={id} onclick={toggle}><Icon name="info" size={15} /></button>
  {#if open}
    <div class="tip {side}" {id} role="dialog" aria-label={label} style:width="{WIDTH}px">
      <div class="box">{@render children()}</div>
    </div>
  {/if}
</span>

<style>
  .wrap { position: relative; display: inline-flex; vertical-align: middle; }
  .tipbtn { border: 0; background: none; padding: 2px; border-radius: 50%; color: var(--muted); }
  .tipbtn:hover:not(:disabled), .tipbtn[aria-expanded="true"] { color: var(--accent); background: var(--accent-soft); }
  /* Below the sticky top bar (z-index 20). The padding is an invisible bridge, so the pointer can move from the button into the box. */
  .tip { position: absolute; top: 100%; z-index: 15; padding-top: 6px; max-width: calc(100vw - 24px); }
  .tip.start { left: -10px; }
  .tip.end { right: -10px; }
  .box {
    background: var(--surface); border: 1px solid var(--line); border-radius: 12px; box-shadow: var(--shadow-pop);
    padding: 12px 14px; font-size: 12.5px; font-weight: 400; color: var(--text); line-height: 1.45; text-align: left;
  }
</style>
