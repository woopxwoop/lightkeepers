<script lang="ts">
  /** Edit the theme's colors with a picker or a hex code. */
  import { slide } from "svelte/transition";
  import {
    animationsEnabled,
    DEFAULT_DARK_COLORS,
    displayPreferences,
    normalizeHexColor,
    setDisplayPreferences,
    THEME_COLOR_KEYS,
    type ThemeColorKey,
  } from "#lib/stores/preferences.js";
  import Button from "#lib/ui/components/Button.svelte";

  const LABELS: Record<ThemeColorKey, string> = {
    "background-color": "Background",
    "foreground-color": "Text",
    "background-mid": "Panels",
    "foreground-mid": "Secondary text",
    "accent-1": "Accent 1",
    "accent-2": "Accent 2",
    "accent-3": "Accent 3",
  };

  const HEX_COLOR_RE =
    /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

  const colorOf = (key: ThemeColorKey) =>
    $displayPreferences.themeColors?.[key] ?? DEFAULT_DARK_COLORS[key];

  function setColor(key: ThemeColorKey, value: string): boolean {
    if (!HEX_COLOR_RE.test(value)) return false;
    const themeColors: Partial<Record<ThemeColorKey, string>> = {
      ...$displayPreferences.themeColors,
      [key]: normalizeHexColor(value),
    };
    setDisplayPreferences({ themeColors });
    return true;
  }

  function applyTyped(input: HTMLInputElement, key: ThemeColorKey) {
    const typed = input.value.trim();
    const hex = typed.startsWith("#") ? typed : `#${typed}`;
    if (!setColor(key, hex)) input.value = colorOf(key);
  }
</script>

<div
  class="theme-colors"
  transition:slide={{ duration: $animationsEnabled ? 200 : 0 }}
>
  {#each THEME_COLOR_KEYS as key (key)}
    <div class="theme-color">
      <input
        type="color"
        value={colorOf(key).slice(0, 7)}
        aria-label="{LABELS[key]} color"
        oninput={(event) => setColor(key, event.currentTarget.value)}
      />
      <span class="theme-color-label">{LABELS[key]}</span>
      <input
        type="text"
        value={colorOf(key)}
        aria-label="{LABELS[key]} hex code"
        spellcheck="false"
        onblur={(event) => applyTyped(event.currentTarget, key)}
        onkeydown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
    </div>
  {/each}
  <div class="theme-actions">
    <Button
      disabled={!$displayPreferences.themeColors}
      onclick={() => setDisplayPreferences({ themeColors: null })}
      >Reset to defaults</Button
    >
  </div>
</div>

<style>
  .theme-colors {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
    gap: 0.6rem 1.5rem;
  }

  .theme-color {
    display: flex;
    align-items: center;
    gap: 0.65rem;
  }

  .theme-color-label {
    flex: 1 1 auto;
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  input[type="color"] {
    width: 2rem;
    height: 2rem;
    padding: 0;
    border: var(--border-width) solid rgba(255, 255, 255, 0.24);
    border-radius: var(--radius-md);
    background: none;
    cursor: pointer;
  }

  input[type="color"]::-webkit-color-swatch-wrapper {
    padding: 0;
  }

  input[type="color"]::-webkit-color-swatch {
    border: none;
    border-radius: calc(var(--radius-md) - 1px);
  }

  input[type="text"] {
    width: 6.5rem;
    padding: 0.35rem 0.5rem;
    border: var(--border-width) solid rgba(255, 255, 255, 0.2);
    border-radius: var(--radius-sm);
    background: var(--background-color);
    color: var(--foreground-color);
    font-family: ui-monospace, monospace;
    font-size: var(--text-sm);
  }

  .theme-actions {
    grid-column: 1 / -1;
    display: flex;
    justify-content: flex-end;
  }
</style>
