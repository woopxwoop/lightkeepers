<script lang="ts">
  /** Sign in with Google or Discord, then return to `callbackURL`. */
  import { authClient } from "#lib/auth-client.js";
  import IconDiscord from "#lib/ui/icons/IconDiscord.svelte";
  import IconGoogle from "#lib/ui/icons/IconGoogle.svelte";

  let { callbackURL }: { callbackURL: string } = $props();

  const providers = [
    { id: "google", label: "Continue with Google", icon: IconGoogle },
    { id: "discord", label: "Continue with Discord", icon: IconDiscord },
  ] as const;
</script>

<div class="providers">
  {#each providers as { id, label, icon: Icon } (id)}
    <button
      type="button"
      class="provider"
      onclick={() =>
        void authClient.signIn.social({ provider: id, callbackURL })}
    >
      <Icon size={18} />
      {label}
    </button>
  {/each}
</div>

<style>
  .providers {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
  }

  .provider {
    display: flex;
    flex: 1 1 14rem;
    align-items: center;
    justify-content: center;
    gap: 0.65rem;
    min-height: 2.75rem;
    padding: 0 1rem;
    border: none;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    color: var(--foreground-color);
    font-family: var(--font-display);
    font-size: 0.9rem;
    font-weight: 500;
    cursor: pointer;
    transition: var(--control-transition);
  }

  .provider:hover {
    background: var(--control-fill-hover);
  }
</style>
