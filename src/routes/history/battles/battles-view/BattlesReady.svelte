<script lang="ts">
  /** Signed out, loading and failed. Shows its content once battles load. */
  import type { Snippet } from "svelte";
  import { page } from "$app/state";
  import Button from "#lib/ui/components/Button.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import FromTheApp from "#lib/ui/components/FromTheApp.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import SignInButtons from "#lib/ui/components/SignInButtons.svelte";
  import { battlesState, type BattlesState } from "./battles-state.svelte.js";

  let {
    children,
  }: { children: Snippet<[NonNullable<BattlesState["saved"]>]> } = $props();

  const battles = battlesState();
</script>

{#if battles.saved}
  {@render children(battles.saved)}
{:else if battles.failed}
  <EmptyState message="Could not load your battles.">
    {#snippet action()}
      <Button onclick={battles.refresh}>Try again</Button>
    {/snippet}
  </EmptyState>
{:else if battles.signingIn || battles.account}
  <LoadingState message="Loading your battles…" />
{:else}
  <EmptyState>
    <p>Sign in to see your battles.</p>
    <FromTheApp />
    {#snippet action()}
      <SignInButtons callbackURL={page.url.pathname} />
    {/snippet}
  </EmptyState>
{/if}
