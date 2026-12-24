<script lang="ts">
  /** The phone drawer, shortened. Only `onadd` is new, for one account. */
  import ModalSheet from "#lib/ui/components/ModalSheet.svelte";
  import ProfileAvatar from "#lib/ui/components/ProfileAvatar.svelte";
  import { navSections, settingsPath } from "#lib/ui/nav-links.js";

  let {
    open = $bindable(false),
    onadd,
  }: { open?: boolean; onadd?: () => void } = $props();

  const close = () => (open = false);
</script>

<ModalSheet {open} onclose={close} label="Menu" size="side">
  <a class="user" href={settingsPath}>
    <ProfileAvatar size="2.25rem" />
    <span class="title">Lumine</span>
  </a>
  <nav aria-label="Primary">
    {#each navSections as section (section.id)}
      <a href={section.links[0].path}>
        <span class="title">{section.label}</span>
        <span class="hint">{section.hint}</span>
      </a>
    {/each}
  </nav>
  {#if onadd}
    <button
      type="button"
      onclick={() => {
        close();
        onadd();
      }}>Add game account</button
    >
  {/if}
</ModalSheet>

<style>
  a,
  button {
    border-radius: var(--radius-md);
    color: var(--foreground-mid);
    font-family: var(--font-display);
    text-decoration: none;
  }

  a:hover,
  button:hover {
    background: var(--control-fill-hover);
  }

  .user {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.65rem 0.75rem;
    background: var(--control-fill);
  }

  .title {
    color: var(--foreground-color);
    font-weight: 600;
  }

  .hint {
    font-family: var(--font-body);
    font-size: var(--text-sm);
  }

  nav {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  nav a {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding: 0.75rem 0.85rem;
  }

  button {
    min-height: 2.75rem;
    padding: 0 0.85rem;
    border: none;
    background: none;
    font-size: var(--text-sm);
    text-align: left;
    cursor: pointer;
  }
</style>
