<script lang="ts">
  import { dev } from "$app/env";
  import { goalsSync, revealGoalsConflict } from "#lib/app/goals-sync.js";
  import { rosterSync } from "#lib/app/roster-sync.js";
  import { authClient } from "#lib/auth-client.js";
  import Button from "#lib/ui/components/Button.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import ProfileAvatar from "#lib/ui/components/ProfileAvatar.svelte";
  import IconDiscord from "#lib/ui/icons/IconDiscord.svelte";
  import IconGoogle from "#lib/ui/icons/IconGoogle.svelte";
  import { settingsPath } from "#lib/ui/nav-links.js";
  import SettingsSection from "./SettingsSection.svelte";
  import SyncKeyRow from "./SyncKeyRow.svelte";
  import SyncRow from "./SyncRow.svelte";

  const session = authClient.useSession();

  const providers = [
    { id: "google", label: "Continue with Google", icon: IconGoogle },
    { id: "discord", label: "Continue with Discord", icon: IconDiscord },
  ] as const;
</script>

<SettingsSection
  id="account"
  title="Sign-in & sync"
  lede={$session.data
    ? undefined
    : "Back up your roster and goals, and use them on other devices."}
>
  {#if $session.isPending}
    <LoadingState message="Loading…" />
  {:else if $session.data}
    <div class="user">
      <ProfileAvatar size="2.75rem" />
      <div class="user-text">
        <span class="user-name">{$session.data.user.name}</span>
        <span class="user-email">{$session.data.user.email}</span>
      </div>
      <Button onclick={() => void authClient.signOut()}>Sign out</Button>
    </div>
    <div class="sync-rows">
      <SyncRow label="Roster" sync={rosterSync()} />
      <SyncRow
        label="Planner goals"
        sync={goalsSync()}
        onchoose={revealGoalsConflict}
      />
      <!-- Dev only until the companion app, which uses the key, is released. -->
      {#if dev}
        {#key $session.data.user.id}
          <SyncKeyRow account={$session.data.user.id} />
        {/key}
      {/if}
    </div>
  {:else}
    <div class="providers">
      {#each providers as { id, label, icon: Icon } (id)}
        <button
          type="button"
          class="provider"
          onclick={() =>
            void authClient.signIn.social({
              provider: id,
              callbackURL: settingsPath,
            })}
        >
          <Icon size={18} />
          {label}
        </button>
      {/each}
    </div>
  {/if}
</SettingsSection>

<style>
  .user {
    display: flex;
    align-items: center;
    gap: 0.85rem;
  }

  .user-text {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-width: 0;
  }

  .user-name,
  .user-email {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .user-name {
    font-family: var(--font-display);
    font-weight: 500;
    color: var(--foreground-color);
  }

  .user-email {
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .sync-rows {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding-top: var(--space-4);
    border-top: var(--border-width) solid rgba(255, 255, 255, 0.08);
  }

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
