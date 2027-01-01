<script lang="ts">
  import { resolve } from "$app/paths";
  import { DISCORD_INVITE_URL } from "#lib/site.js";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import { achievementsPath, battlesPath } from "#lib/ui/nav-links.js";
  import { getSiteBackgroundUrl } from "#lib/utils.js";
  import PickupClip from "./PickupClip.svelte";

  const downloadPath = resolve("app/download");

  /** One feature each, as on the site: heading, sentence, picture, its text. */
  const pages = [
    {
      title: "Your best endgame teams",
      text: "Abyss and Stygian teams from your roster, and whether your cast can enter Theater.",
      shot: "endgame",
      alt: "The app's Endgame page, with an Abyss team for each half",
    },
    {
      title: "Audit your builds",
      text: "See who needs levels or talents next, and add them to Goals.",
      shot: "audit",
      alt: "The app's Audit page, with Furina's level and talents to raise",
    },
    {
      title: "Codes in one place",
      text: "Redeem them from the app, or copy one while you play.",
      shot: "codes",
      alt: "The app's list of codes, with example codes and their rewards",
    },
  ];

  const synced: { name: string; what: string; href?: string }[] = [
    {
      name: "Characters",
      what: "With their weapons and artifacts, each time you log in.",
    },
    {
      name: "Materials",
      what: "What you have for upgrades, and Mora, while you play.",
    },
    {
      name: "Achievements",
      what: "What you've finished, and how far along the rest are.",
      href: achievementsPath,
    },
    {
      name: "Battles",
      what: "The teams you win with in Abyss, Stygian and Theater. You can turn this off in the app's Settings.",
      href: battlesPath,
    },
    { name: "Resin", what: "On your desktop only. It's never uploaded." },
  ];
</script>

{#snippet download()}
  <a class="download" href={downloadPath} data-sveltekit-reload>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4v11m-5-5 5 5 5-5M5 20h14" />
    </svg>
    Download for Windows
  </a>
{/snippet}

<div
  class="art"
  aria-hidden="true"
  style="background-image: url('{getSiteBackgroundUrl()}')"
></div>

<PageShell class="app-page">
  <header class="hero">
    <h1>Lightkeepers Desktop App</h1>
    <div class="get">
      {@render download()}
      <span class="quiet">Open beta · Free, about 6 MB</span>
    </div>
    <p>
      Unofficial. It reads your account data and never changes the game.
      <a class="text-link" href="#safe">Is it safe to use?</a>
    </p>
    <p>
      It's in open beta: ready to use, but still changing. If something breaks,
      tell us
      <a
        class="text-link"
        href={DISCORD_INVITE_URL}
        target="_blank"
        rel="noopener noreferrer">on Discord</a
      >.
    </p>
  </header>

  <img
    class="shot"
    src="/desktop-app/characters.webp"
    width="2080"
    height="1080"
    alt="The app's Characters page, with Furina's recommended builds open"
  />

  <section class="feature">
    <div>
      <h2>See your progress as you farm</h2>
      <p class="quiet">
        Pick up something you need and the count shows over the game.
      </p>
    </div>
    <PickupClip />
  </section>

  <section>
    <h2>See what's left to farm without leaving the game</h2>
    <p class="quiet">
      Press Alt + ` in the game to see what's left and which domains are open
      today.
    </p>
    <img
      class="shot"
      src="/desktop-app/planner.webp"
      width="2080"
      height="1080"
      loading="lazy"
      alt="The app's Goals page, with the materials three characters still need"
    />
  </section>

  {#each pages as { title, text, shot, alt } (shot)}
    <section class="feature">
      <div>
        <h2>{title}</h2>
        <p class="quiet">{text}</p>
      </div>
      <img
        class="shot"
        src="/desktop-app/{shot}.webp"
        width="1706"
        height="1080"
        loading="lazy"
        {alt}
      />
    </section>
  {/each}

  <section class="sync">
    <div>
      <h2>No more typing in your roster</h2>
      <dl>
        {#each synced as { name, what, href } (name)}
          <div>
            <dt>
              {#if href}<a class="text-link" {href}>{name}</a>{:else}{name}{/if}
            </dt>
            <dd>{what}</dd>
          </div>
        {/each}
      </dl>
    </div>
    <div
      class="resin"
      role="img"
      aria-label="Desktop resin panel showing 142 of 200"
    >
      <img src="/desktop-app/resin.webp" width="50" height="50" alt="" />
      <span>
        <span><b>142</b> / 200</span>
        <span class="resin-bar"></span>
        <small>Full in 7h 44m</small>
      </span>
    </div>
  </section>

  <section id="safe">
    <h2>Is it safe to use?</h2>
    <div class="columns">
      <div>
        <h3>It only reads</h3>
        <p>
          It listens to data the game sends and receives. It never touches its
          files or memory, or plays for you.
        </p>
      </div>
      <div>
        <h3>Could I get banned?</h3>
        <p>
          We haven't heard of anyone being banned for using a tool like this,
          but we can't promise it won't happen.
        </p>
        <p>You can always enter your roster on the site instead.</p>
      </div>
    </div>
  </section>

  <section>
    <h2>Set up once</h2>
    <ol class="columns">
      <li>
        <h3>Install the app</h3>
        <p>
          Windows asks for administrator access. The app needs it to read game
          traffic.
        </p>
      </li>
      <li>
        <h3>Connect your account</h3>
        <p>Press Connect in the app and allow it in your browser.</p>
      </li>
      <li>
        <h3>Log in to Genshin</h3>
        <p>Open the app first. It asks before the first upload.</p>
      </li>
    </ol>
  </section>

  <section class="questions">
    <h2>Questions</h2>
    <details open>
      <summary>What happens to the roster I already have?</summary>
      <p>
        Each upload replaces it, and your saved materials, with what's in your
        game.
      </p>
      <p>
        To keep your own material counts, turn off Sync materials in the app.
      </p>
    </details>
    <details>
      <summary>What stays on my PC?</summary>
      <p>Your UID, resin, Primogems, food and quest items.</p>
      <p>
        The app's key is kept in Windows Credential Manager and sent only to
        Lightkeepers.
      </p>
      <p>
        The app also saves your goals and the materials they need, so you can
        see them offline.
      </p>
      <p>Disconnecting deletes that copy.</p>
    </details>
    <details>
      <summary>Why does Windows warn me about the installer?</summary>
      <p>
        The installer isn't signed with a certificate Windows knows, so it says
        "Unknown publisher".
      </p>
      <p>
        Only download the app from this page. If Windows blocks it, choose More
        info, then Run anyway.
      </p>
    </details>
    <details>
      <summary>How do I update it?</summary>
      <p>It updates itself after you close the game.</p>
    </details>
    <details>
      <summary>Does it work on Mac, phone or console?</summary>
      <p>
        No, only when you play on Windows. You can still enter your roster on
        the site.
      </p>
    </details>
  </section>

  <div class="get">
    {@render download()}
    <span class="quiet">Not affiliated with or endorsed by HoYoverse.</span>
  </div>
</PageShell>

<style>
  /* The lighthouse at the top of the page, brighter than the site backdrop. */
  .art {
    position: absolute;
    inset: 0 0 auto;
    z-index: -5;
    height: 46rem;
    background: center top / cover no-repeat;
    opacity: 0.45;
    mask-image: linear-gradient(black 35%, transparent);
    pointer-events: none;
  }

  :global(.app-page) {
    max-width: 76rem;
    gap: clamp(4.5rem, 11vh, 7rem);
    line-height: 1.55;
  }

  h1,
  h2,
  h3 {
    font-family: var(--font-display);
    text-wrap: balance;
  }

  h1 {
    font-size: clamp(2.25rem, 5vw, 3.75rem);
    font-weight: 700;
    line-height: 1.05;
    color: var(--display-color);
    letter-spacing: -0.02em;
  }

  h2 {
    margin-bottom: var(--space-3);
    font-size: clamp(1.5rem, 2.6vw, 2.1rem);
    font-weight: 600;
    line-height: 1.15;
    color: var(--display-color);
  }

  h3 {
    font-size: 1.1rem;
    font-weight: 600;
  }

  .hero {
    display: grid;
    gap: 1.35rem;
    justify-items: start;
    padding-top: 1.5rem;
    /* Pulls the first screenshot closer than the sections after it. */
    margin-bottom: -2.5rem;
  }

  .quiet {
    color: var(--foreground-mid);
  }

  .get {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.9rem 1.4rem;
  }

  .download {
    display: inline-flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.85rem 1.35rem;
    border-radius: var(--radius-lg);
    background: var(--accent-1);
    color: var(--background-color);
    font-size: 1.05rem;
    font-weight: 700;
    transition: var(--control-transition);
  }

  .download:hover {
    background: color-mix(in srgb, var(--accent-1) 88%, white);
  }

  .download svg {
    width: 1.2rem;
    height: 1.2rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .shot {
    width: 100%;
    height: auto;
    border: 1px solid var(--board-border-subtle);
    border-radius: var(--radius-lg);
    box-shadow: 0 40px 90px rgb(0 0 0 / 0.6);
  }

  /* On a phone the whole window is too small to read: show its left side. */
  @media (max-width: 640px) {
    .shot {
      aspect-ratio: 4 / 3;
      object-fit: cover;
      object-position: left;
    }
  }

  section:not(.feature) .shot {
    margin-top: 1.75rem;
  }

  .feature,
  .sync {
    display: grid;
    gap: 2rem;
    align-items: center;
  }

  dl > div {
    display: grid;
    padding: 0.9rem 0;
    border-top: 1px solid var(--board-border-subtle);
  }

  dt,
  summary {
    font-weight: 700;
  }

  dd,
  .columns p,
  details p {
    color: var(--foreground-mid);
  }

  /* The app's own panel, from its resin.css. */
  .resin {
    display: grid;
    grid-template-columns: 50px 1fr;
    align-items: center;
    gap: 12px;
    width: 15.5rem;
    padding: 14px 18px 14px 12px;
    border: 1px solid var(--board-border-subtle);
    border-radius: 14px;
    background: #131316;
    color: #b6b6bb;
  }

  .resin > span {
    display: grid;
    gap: 5px;
    line-height: 1.1;
  }

  .resin b {
    color: #f4f1e8;
    font-size: 1.5rem;
  }

  .resin-bar {
    height: 4px;
    border-radius: 4px;
    background: linear-gradient(to right, #8db4ff 71%, #38373e 71%);
  }

  #safe {
    scroll-margin-top: calc(var(--nav-height) + 1rem);
  }

  .columns {
    display: grid;
    gap: 2rem;
    margin-top: 1.5rem;
  }

  .columns > * {
    display: grid;
    align-content: start;
    gap: 0.4rem;
  }

  ol {
    counter-reset: step;
  }

  ol li::before {
    content: counter(step);
    counter-increment: step;
    font: 700 2rem/1 var(--font-display);
  }

  .questions {
    width: min(100%, 46rem);
  }

  details {
    border-top: 1px solid var(--board-border-subtle);
  }

  summary {
    padding: 1rem 0;
    cursor: pointer;
  }

  details p {
    padding-bottom: 1rem;
  }

  @media (min-width: 800px) {
    .feature {
      grid-template-columns: 1fr 1.35fr;
      gap: 4rem;
    }

    .sync {
      grid-template-columns: 1.6fr 1fr;
      gap: 4rem;
    }

    .resin {
      justify-self: center;
    }

    dl > div {
      grid-template-columns: 9.5rem 1fr;
      gap: 1rem;
    }

    .columns {
      grid-template-columns: repeat(3, 1fr);
    }

    #safe .columns {
      grid-template-columns: repeat(2, 1fr);
      gap: 4rem;
    }
  }
</style>
