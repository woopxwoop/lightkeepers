<script lang="ts">
  import { appPath, rosterPath } from "#lib/ui/nav-links.js";
  import { resolve } from "$app/paths";
  import { showRosterSetup } from "#lib/stores/roster.js";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import IconDiscord from "#lib/ui/icons/IconDiscord.svelte";
  import IconMonitor from "#lib/ui/icons/IconMonitor.svelte";
  import { DISCORD_INVITE_URL } from "#lib/site.js";
  import { siteAssetUrl } from "#lib/utils.js";

  const abyssPath = resolve("tools/abyss");
  const stygianPath = resolve("tools/stygian");
  const pullsPath = resolve("tools/pulls");
  const auditPath = resolve("tools/audit");
  const teamsPath = resolve("teams");
  const charactersPath = resolve("characters");

  type FeatureCard = {
    href: string;
    label: string;
    description: string;
    banner: string;
    preload?: "hover";
    spotlight?: boolean;
    gated?: boolean;
  };

  const charactersCard: FeatureCard = {
    href: charactersPath,
    label: "Characters",
    description: "Mark who you own and see their builds.",
    banner: siteAssetUrl("xiao"),
  };

  let features = $derived.by((): FeatureCard[] => [
    // Newcomers start here, in roster edit mode.
    ...($showRosterSetup
      ? [{ ...charactersCard, href: rosterPath, spotlight: true }]
      : []),
    {
      href: abyssPath,
      label: "Spiral Abyss",
      description: "Your best teams this cycle.",
      banner: siteAssetUrl("abyss_banner"),
      preload: "hover",
      gated: $showRosterSetup,
    },
    {
      href: stygianPath,
      label: "Stygian Onslaught",
      description: "Your best teams this cycle.",
      banner: siteAssetUrl("stygian_banner"),
      preload: "hover",
      gated: $showRosterSetup,
    },
    {
      href: pullsPath,
      label: "Pull Suggestions",
      description: "Who would improve your teams.",
      banner: siteAssetUrl("heizou"),
      gated: $showRosterSetup,
    },
    {
      href: auditPath,
      label: "Build Audit",
      description: "Who needs levels or talents next.",
      banner: siteAssetUrl("faruzan_banner"),
      gated: $showRosterSetup,
    },
    {
      href: teamsPath,
      label: "Teams",
      description: "Compare how strong teams are at different pull costs.",
      banner: siteAssetUrl("kazuha"),
    },
    ...($showRosterSetup ? [] : [charactersCard]),
  ]);

  /** First card banner — preload for LCP when the grid is above the fold. */
  let preloadBanner = $derived(features[0]?.banner ?? "");
</script>

<svelte:head>
  {#if preloadBanner}
    <link rel="preload" as="image" href={preloadBanner} />
  {/if}
</svelte:head>

<PageShell class="home-page gap-10">
  <header class="hero">
    <p class="eyebrow">Genshin Impact meta resources</p>
    <h1 class="hook">
      Find your best<br />
      <span class="hook-accent">teams, builds, and pulls.</span>
    </h1>
    <a
      class="hero-link"
      href={DISCORD_INVITE_URL}
      target="_blank"
      rel="noopener noreferrer"
    >
      <IconDiscord size={18} />
      <span>Join the Discord</span>
      <span class="hero-link-hint">support, feedback, & updates</span>
    </a>
    <!-- A line under Discord on phones, a card beside the headline from 1024px. -->
    <a class="hero-link app-link" href={appPath}>
      <IconMonitor size={18} />
      <span>Desktop app</span>
      <span class="hero-link-hint">open beta for Windows</span>
      <!-- Lazy, so phones never load it. -->
      <img
        src="/desktop-app/home-card.webp"
        width="1000"
        height="340"
        alt=""
        loading="lazy"
        fetchpriority="low"
      />
    </a>
  </header>

  <div class="feature-grid">
    {#each features as feature (feature.href)}
      <a
        href={feature.href}
        class={[
          "feature-card group",
          feature.spotlight && "feature-card--spotlight",
          feature.gated && "feature-card--gated",
        ]}
        data-sveltekit-preload-data={feature.preload}
      >
        {#if feature.banner}
          <div
            class="feature-art"
            style="background-image: url('{feature.banner}');"
          ></div>
        {/if}
        <div class="feature-scrim"></div>

        <div class="feature-body">
          {#if feature.spotlight}
            <span class="eyebrow feature-gate-cue">New? Start here</span>
          {:else if feature.gated}
            <span class="eyebrow feature-gate-cue">Needs roster</span>
          {/if}
          <span class="feature-label">
            {feature.label}
            <span class="feature-arrow" aria-hidden="true">→</span>
          </span>
          <p class="feature-desc">{feature.description}</p>
        </div>
      </a>
    {/each}
  </div>
</PageShell>

<style>
  .hero {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .hook {
    font-family: var(--font-display);
    font-size: clamp(2rem, 4.5vw, 3.25rem);
    font-weight: 700;
    line-height: 1.08;
    letter-spacing: -0.02em;
    color: var(--display-color);
  }

  /* app.css sets a global span font-size clamp — keep hero spans at h1 size */
  .hook span {
    font-size: inherit;
  }

  .hook-accent {
    color: var(--accent-2);
  }

  .hero-link {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    width: fit-content;
    margin-top: var(--space-1);
    font-family: var(--font-display);
    font-size: var(--text-md);
    font-weight: 500;
    color: var(--foreground-color);
    text-decoration: none;
    transition: color var(--control-duration) var(--control-ease);
  }

  .hero-link:hover {
    color: var(--accent-2);
  }

  .hero-link-hint {
    font-family: var(--font-body);
    font-size: var(--text-sm);
    font-weight: 400;
    color: var(--foreground-mid);
  }

  .hero-link:hover .hero-link-hint {
    color: inherit;
  }

  .app-link {
    margin-top: calc(-1 * var(--space-2));
  }

  .app-link img {
    display: none;
  }

  @media (min-width: 1024px) {
    /* As wide as a card in the grid below, and only as tall as the hero. */
    .app-link {
      position: absolute;
      inset: 0 0 0 auto;
      flex-direction: column;
      align-items: flex-start;
      justify-content: flex-end;
      gap: 0;
      width: calc((100% - 2 * var(--space-3)) / 3);
      margin: 0;
      padding: var(--space-4);
      overflow: hidden;
      border-radius: var(--radius-lg);
      background: var(--surface-raised);
      font-size: var(--text-base);
      font-weight: 600;
    }

    .app-link:hover {
      color: var(--foreground-color);
    }

    .app-link > :global(svg) {
      display: none;
    }

    .app-link .hero-link-hint::first-letter {
      text-transform: uppercase;
    }

    .app-link img {
      --picture-left: max(10.75rem, 40%);
      display: block;
      position: absolute;
      top: 1.1rem;
      left: var(--picture-left);
      width: calc(100% - var(--picture-left));
      height: calc(100% - 1.1rem);
      max-width: none;
      border-radius: var(--radius-md) 0 0 0;
      object-fit: cover;
      object-position: left top;
      opacity: 0.85;
      transition: opacity var(--motion-duration-slow) var(--motion-ease);
    }

    .app-link:hover img {
      opacity: 1;
    }
  }

  .feature-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-3);
  }

  @media (min-width: 640px) {
    .feature-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (min-width: 1024px) {
    .feature-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .feature-card {
    position: relative;
    display: block;
    min-height: 11rem;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: var(--surface-raised);
    border: var(--border-width) solid transparent;
    text-decoration: none;
    transition:
      border-color var(--motion-duration) var(--motion-ease),
      opacity var(--motion-duration) var(--motion-ease),
      transform var(--motion-duration) var(--motion-ease);
  }

  .feature-card:hover {
    transform: translateY(-2px);
  }

  .feature-card--spotlight {
    border-color: var(--accent-1);
    box-shadow:
      0 10px 28px rgba(0, 0, 0, 0.35),
      0 2px 8px rgba(0, 0, 0, 0.2);
  }

  .feature-card--spotlight:hover {
    border-color: var(--accent-1);
  }

  @media (min-width: 640px) {
    .feature-card--spotlight {
      grid-column: 1 / -1;
      aspect-ratio: 3 / 1;
      min-height: 9rem;
    }

    .feature-card--spotlight .feature-body {
      min-height: 0;
    }
  }

  .feature-art {
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: center;
    opacity: 0.72;
    transition:
      opacity var(--motion-duration-slow) var(--motion-ease),
      transform var(--motion-duration-slow) var(--motion-ease-out),
      filter var(--motion-duration-slow) var(--motion-ease);
  }

  .feature-card:hover .feature-art {
    opacity: 0.85;
    transform: scale(1.03);
  }

  .feature-card--gated .feature-art {
    opacity: 0.42;
    filter: grayscale(0.25);
  }

  .feature-card--gated:hover .feature-art {
    opacity: 0.55;
    filter: grayscale(0.15);
  }

  .feature-card--gated .feature-desc {
    color: color-mix(in srgb, var(--foreground-mid) 70%, transparent);
  }

  .feature-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to top,
      color-mix(in srgb, var(--background-color) 85%, transparent) 0%,
      color-mix(in srgb, var(--background-color) 40%, transparent) 42%,
      color-mix(in srgb, var(--background-color) 8%, transparent) 72%,
      transparent 100%
    );
  }

  .feature-body {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    height: 100%;
    min-height: 11rem;
    padding: var(--space-4);
    gap: var(--space-1);
  }

  .feature-label {
    font-family: var(--font-display);
    font-size: var(--text-base);
    font-weight: 600;
    color: var(--foreground-color);
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .feature-gate-cue {
    align-self: flex-start;
    color: var(--accent-1);
  }

  .feature-arrow {
    font-size: var(--text-md);
    color: var(--accent-1);
    opacity: 0;
    transform: translateX(-4px);
    transition:
      opacity var(--control-duration) var(--control-ease),
      transform var(--control-duration) var(--control-ease);
  }

  .feature-card:hover .feature-arrow {
    opacity: 1;
    transform: translateX(0);
  }

  .feature-desc {
    font-size: var(--text-sm);
    line-height: 1.45;
    color: var(--foreground-mid);
  }

  @media (prefers-reduced-motion: reduce) {
    .feature-card,
    .feature-art,
    .feature-arrow,
    .app-link img {
      transition: none;
    }

    .feature-card:hover {
      transform: none;
    }

    .feature-card:hover .feature-art {
      transform: none;
    }

    .feature-card:hover .feature-arrow {
      transform: none;
    }
  }
</style>
