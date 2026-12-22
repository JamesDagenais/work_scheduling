<script lang="ts">
  export type IconName =
    | "left" | "right" | "plus" | "print" | "settings" | "undo" | "redo" | "more"
    | "x" | "check" | "alert" | "spark" | "trash" | "user" | "lock" | "unlock" | "info" | "chat" | "send";

  let { name, size = 18 }: { name: IconName; size?: number } = $props();
</script>

<svg class="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
  stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
  {#if name === "left"}<path d="M15 6l-6 6 6 6" />
  {:else if name === "right"}<path d="M9 6l6 6-6 6" />
  {:else if name === "plus"}<path d="M12 5v14M5 12h14" />
  {:else if name === "print"}<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3" /><rect x="7" y="14" width="10" height="7" rx="1" />
  {:else if name === "settings"}<path d="M4 6h10M4 12h4M12 12h8M4 18h12" /><circle cx="17" cy="6" r="2.2" /><circle cx="10" cy="12" r="2.2" /><circle cx="19" cy="18" r="2.2" />
  {:else if name === "undo"}<path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 010 11H11" />
  {:else if name === "redo"}<path d="M15 14l5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 000 11H13" />
  {:else if name === "more"}<circle cx="5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="19" cy="12" r="1.3" />
  {:else if name === "x"}<path d="M6 6l12 12M18 6L6 18" />
  {:else if name === "check"}<path d="M5 12.5l4.5 4.5L19 7.5" />
  {:else if name === "alert"}<circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.3" />
  {:else if name === "spark"}<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" />
  {:else if name === "trash"}<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  {:else if name === "lock"}<rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" />
  {:else if name === "unlock"}<rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 017.5-2" />
  {:else if name === "info"}<circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6v.3" />
  {:else if name === "chat"}<path d="M5 5h14a2 2 0 012 2v8a2 2 0 01-2 2h-7l-4.5 3.5V17H5a2 2 0 01-2-2V7a2 2 0 012-2z" /><path d="M8 10h8M8 13h5" />
  {:else if name === "send"}<path d="M4 12l16-8-6 16-2.5-6.5L4 12z" /><path d="M11.5 13.5L20 4" />
  {:else if name === "user"}<circle cx="12" cy="8" r="4" /><path d="M4 21c1-4.4 4.2-6.5 8-6.5s7 2.1 8 6.5" />
  {/if}
</svg>

<style>
  .icon { flex: none; }
</style>
