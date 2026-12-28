<script lang="ts">
  import { getSiteBackgroundUrl, getUiAssetUrl } from "#lib/utils.js";

  const NEEDED = 168;
  const START = 164;
  let held = $state(START);
  let done = $derived(held >= NEEDED);
</script>

<section class="demo">
  <div class="text">
    <h2>See your progress as you farm</h2>
    <p>Pick up something you need and the count shows over the game.</p>
    <button onclick={() => (held = done ? START : held + 1)}>
      {done ? "Start again" : "Pick up a Qingxin"}
    </button>
  </div>
  <div class="scene" style="--art: url('{getSiteBackgroundUrl()}')">
    <div class="card" role="status">
      <img src={getUiAssetUrl("UI_ItemIcon_100031")} alt="" />
      <span>Qingxin <em>{done ? "Reached" : "+1"}</em></span>
      <span class="count"><b>{held}</b> / {NEEDED}</span>
      <span class="bar" style="--part: {held / NEEDED}"></span>
    </div>
  </div>
</section>

<style>
  .demo {
    display: grid;
    gap: 2rem;
    align-items: center;
  }

  .text {
    display: grid;
    gap: var(--space-3);
    justify-items: start;
  }

  h2 {
    font-family: var(--font-display);
    font-size: clamp(1.5rem, 2.6vw, 2.1rem);
    font-weight: 600;
    line-height: 1.15;
    color: var(--display-color);
    text-wrap: balance;
  }

  p {
    color: var(--foreground-mid);
  }

  button {
    padding: 0.65rem 1rem;
    border-radius: var(--radius-lg);
    background: var(--control-fill);
    font-weight: 600;
    transition: var(--control-transition);
  }

  button:hover {
    background: var(--control-fill-hover);
  }

  .scene {
    position: relative;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: var(--art) 60% 70% / 150%;
  }

  /* The app's own card, from its overlay.css. */
  .card {
    position: absolute;
    top: 8%;
    left: 50%;
    display: grid;
    grid-template-columns: 52px 1fr auto;
    align-items: center;
    column-gap: 0.8rem;
    width: min(23rem, 88%);
    padding: 0.7rem 0.95rem;
    border-radius: 0.9rem;
    background: rgb(12 12 15 / 0.88);
    color: #f5f5f6;
    font-variant-numeric: tabular-nums;
    transform: translateX(-50%);
  }

  .card img {
    grid-row: 1 / 3;
    width: 52px;
    height: 52px;
  }

  em {
    color: #9fe0a8;
    font-style: normal;
    font-weight: 700;
  }

  .count {
    color: #b6b6bb;
    white-space: nowrap;
  }

  .count b {
    color: #f4f1e8;
    font-size: 1.25rem;
  }

  .bar {
    grid-column: 2 / 4;
    height: 5px;
    border-radius: 5px;
    background: linear-gradient(#f3e6c9, #f3e6c9) no-repeat left /
      calc(var(--part) * 100%) 100% #34333a;
    transition: background-size 0.25s ease-out;
  }

  @media (min-width: 800px) {
    .demo {
      grid-template-columns: 1fr 1.35fr;
      gap: 4rem;
    }
  }
</style>
