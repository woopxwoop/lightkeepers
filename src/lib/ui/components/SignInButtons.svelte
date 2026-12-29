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
      class="control provider"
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
    flex: 1 1 14rem;
    min-height: 2.75rem;
    gap: 0.65rem;
  }
</style>
