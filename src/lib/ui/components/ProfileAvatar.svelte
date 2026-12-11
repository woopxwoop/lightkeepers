<script lang="ts">
  /** Signed-in user's picture, or a person icon. Decorative: label it nearby. */
  import { authClient } from "#lib/auth-client.js";
  import IconPerson from "#lib/ui/icons/IconPerson.svelte";

  let { size }: { size: string } = $props();

  const session = authClient.useSession();
</script>

<span class="profile-avatar" style:--avatar-size={size} aria-hidden="true">
  {#if $session.data?.user?.image}
    <img src={$session.data.user.image} alt="" referrerpolicy="no-referrer" />
  {:else}
    <IconPerson size={16} />
  {/if}
</span>

<style>
  .profile-avatar {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: var(--avatar-size);
    height: var(--avatar-size);
    border-radius: var(--radius-pill);
    overflow: hidden;
    background: var(--control-fill);
  }

  .profile-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
