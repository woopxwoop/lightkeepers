<script lang="ts">
  /** The desktop app opens this page to ask for access (ADR-0037). */
  import { page } from "$app/state";
  import {
    allowApp,
    appAddress,
    ConnectError,
    connectPath,
    connectRequest,
    MAX_APP_NAME_LENGTH,
  } from "#lib/app/app-connect.js";
  import { signOut } from "#lib/app/sign-out.js";
  import { authClient } from "#lib/auth-client.js";
  import Button from "#lib/ui/components/Button.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SignInButtons from "#lib/ui/components/SignInButtons.svelte";

  import { appPath } from "#lib/ui/nav-links.js";

  const session = authClient.useSession();
  const request = $derived(connectRequest(page.url.searchParams));
  const user = $derived($session.data?.user);

  let name = $derived(request?.name ?? "");
  let busy = $state(false);
  let error = $state("");

  /** Back to the app. This page's address is spent, so Back skips it. */
  function answer(result: { code: string } | { error: "denied" }) {
    if (request) location.replace(appAddress(request, result));
  }

  async function allow(event: SubmitEvent) {
    event.preventDefault();
    if (!request || !user) return;
    busy = true;
    error = "";
    try {
      answer({ code: await allowApp(user.id, name.trim(), request) });
    } catch (err) {
      console.error("Connect app:", err);
      error =
        err instanceof ConnectError && err.status === 409
          ? err.message
          : "Couldn’t connect. Try again.";
      busy = false;
    }
  }
</script>

<PageShell class="gap-6">
  <div class="connect">
    <h1 class="page-title">Connect the app</h1>
    {#if !request}
      <p>
        Press Connect in the
        <a class="text-link" href={appPath}>Lightkeepers Desktop App</a> to open this
        page.
      </p>
    {:else if $session.isPending}
      <LoadingState message="Loading…" />
    {:else if !user}
      <p>Sign in to choose which account the app uses.</p>
      <SignInButtons callbackURL={connectPath(page.url.pathname, request)} />
    {:else}
      <div class="account">
        <div class="who">
          <span class="user-name">{user.name}</span>
          <span class="user-email">{user.email}</span>
        </div>
        <Button disabled={busy} onclick={() => void signOut()}>
          Switch account
        </Button>
      </div>
      <p>
        The app can update your roster, materials, achievements, battles,
        planner goals and ignored characters. It can’t sign in as you.
      </p>
      <form onsubmit={(event) => void allow(event)}>
        <label>
          Name this computer
          <input
            bind:value={name}
            required
            maxlength={MAX_APP_NAME_LENGTH}
            autocomplete="off"
          />
        </label>
        <div class="actions">
          <Button disabled={busy} onclick={() => answer({ error: "denied" })}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={busy}>Allow</Button>
        </div>
      </form>
      {#if error}<p role="alert">{error}</p>{/if}
    {/if}
  </div>
</PageShell>

<style>
  .connect {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    width: min(100%, 28rem);
    margin: 0 auto;
  }

  p,
  label {
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .account {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }

  .who {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .who span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .user-name {
    font-family: var(--font-display);
    font-weight: 500;
  }

  .user-email {
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  form,
  label {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  form {
    gap: 1.25rem;
  }

  input {
    padding: 0.55rem 0.7rem;
    border: none;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    color: var(--foreground-color);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.6rem;
  }
</style>
