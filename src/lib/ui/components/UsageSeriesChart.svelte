<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CharacterUsageSeriesPoint } from "#lib/definitions.js";
  import type { CharacterUsageSeriesPointAbyss } from "#lib/definitions.js";
  import { versionLabel } from "#lib/characters/character-analytics-view.js";

  type Point = CharacterUsageSeriesPoint | CharacterUsageSeriesPointAbyss;

  let {
    points = [],
    detailed = false,
    tooltip,
    highlight = null,
    class: className = "",
  }: {
    points?: Point[];
    /**
     * Analytics look: usage plus a dashed ownership line, every version
     * labelled, the latest value marked. Off = the compact sparkline.
     */
    detailed?: boolean;
    tooltip?: Snippet<[SVGCircleElement, string, string, string]>;
    /** Version to call out (Peak / Low hover): index into `points`. */
    highlight?: { index: number; label: string } | null;
    class?: string;
  } = $props();

  const uid = $props.id();
  const areaGradId = `usage-area-${uid}`;

  const W = 640;
  let H = $derived(detailed ? 220 : 192);
  let PAD = $derived(
    detailed
      ? { top: 26, right: 40, bottom: 8, left: 36 }
      : { top: 14, right: 8, bottom: 12, left: 36 },
  );
  let innerW = $derived(W - PAD.left - PAD.right);
  let innerH = $derived(H - PAD.top - PAD.bottom);

  const finite = (v: number | null | undefined) =>
    typeof v === "number" && Number.isFinite(v) ? v : 0;

  let values = $derived(points.map((p) => finite(p.usage_rate)));
  let owned = $derived(points.map((p) => finite(p.ownership_rate)));

  let yMax = $derived.by(() => {
    const peak = Math.max(0, ...values, ...(detailed ? owned : []));
    if (peak <= 0) return 100;
    const step = peak <= 20 ? 5 : peak <= 50 ? 10 : 20;
    return Math.min(100, Math.ceil(peak / step) * step);
  });

  const xAt = (i: number) =>
    points.length <= 1
      ? PAD.left + innerW / 2
      : PAD.left + (i / (points.length - 1)) * innerW;
  const yAt = (v: number) => PAD.top + innerH - (v / yMax) * innerH;

  let coords = $derived(
    values.map((v, i) => ({ x: xAt(i), y: yAt(v), v, point: points[i]! })),
  );

  const pathOf = (cs: { x: number; y: number }[]) =>
    cs
      .map(
        (c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)} ${c.y.toFixed(1)}`,
      )
      .join(" ");

  let linePath = $derived(coords.length === 0 ? "" : pathOf(coords));
  let ownedPath = $derived(
    detailed && owned.length > 0
      ? pathOf(owned.map((v, i) => ({ x: xAt(i), y: yAt(v) })))
      : "",
  );

  let areaPath = $derived(
    coords.length === 0
      ? ""
      : `${linePath} L${coords[coords.length - 1]!.x.toFixed(1)} ${(PAD.top + innerH).toFixed(1)} L${coords[0]!.x.toFixed(1)} ${(PAD.top + innerH).toFixed(1)} Z`,
  );

  /** Interior grid only — baseline carries zero. */
  let yTicks = $derived.by(() => {
    const ticks: number[] = [];
    const step = yMax <= 20 ? 5 : yMax <= 50 ? 10 : 20;
    for (let t = step; t <= yMax; t += step) ticks.push(t);
    return ticks;
  });

  let firstLabel = $derived(points[0] ? labelFor(points[0]) : "");
  let lastLabel = $derived(
    points.length > 1 ? labelFor(points[points.length - 1]!) : "",
  );

  let dot = $state<SVGCircleElement>();
  let hoverIndex = $state<number | null>(null);
  let hover = $derived(
    hoverIndex === null || !coords[hoverIndex] ? null : coords[hoverIndex],
  );
  let latest = $derived(coords.at(-1) ?? null);
  let called = $derived(
    highlight && coords[highlight.index] ? coords[highlight.index]! : null,
  );
  /** Column width for the highlight band. */
  let step = $derived(
    points.length > 1 ? innerW / (points.length - 1) : innerW,
  );

  /**
   * X-axis thinning: label every `xStride`-th version, counted back from the
   * latest so it always shows. The stride comes from the rendered width, so
   * long Abyss series on narrow screens don't overlap. A called-out version
   * always shows and hides neighbours it would collide with.
   */
  const LABEL_PX_PER_CHAR = 6.5; // ~0.6875rem tabular body text
  const LABEL_GAP_PX = 10;
  let labelsWidth = $state(0);
  let xStride = $derived.by(() => {
    const n = points.length;
    if (n <= 1 || labelsWidth <= 0) return 1;
    const longest = Math.max(...points.map((p) => labelFor(p).length));
    const need = longest * LABEL_PX_PER_CHAR + LABEL_GAP_PX;
    const slot = (labelsWidth * (innerW / W)) / (n - 1);
    return Math.max(1, Math.ceil(need / slot));
  });
  let calledIndex = $derived(called ? highlight!.index : -1);

  function showXLabel(i: number): boolean {
    const last = points.length - 1;
    if (i === calledIndex) return true;
    if (calledIndex >= 0 && Math.abs(i - calledIndex) < xStride) return false;
    if (i === last) return true;
    return (last - i) % xStride === 0;
  }

  /** Percent of the drawn box, so HTML labels track the scaled SVG. */
  const pctX = (x: number) => `${((x / W) * 100).toFixed(3)}%`;
  const pctY = (y: number) => `${((y / H) * 100).toFixed(3)}%`;

  function labelFor(point: Point): string {
    return versionLabel(point);
  }

  function formatRate(v: number): string {
    return `${v.toFixed(1)}%`;
  }

  function onMove(event: PointerEvent) {
    if (coords.length === 0) return;
    const svg = event.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * W;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const d = Math.abs(coords[i]!.x - x);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    hoverIndex = best;
  }

  function onLeave() {
    hoverIndex = null;
  }
</script>

{#if points.length === 0}
  <p class="chart-empty">No usage data for this character yet.</p>
{:else}
  <div class="chart-wrap {className}" class:detailed>
    <div class="plot">
      <svg
        class="chart"
        viewBox="0 0 {W} {H}"
        aria-hidden="true"
        focusable="false"
        onpointermove={onMove}
        onpointerleave={onLeave}
      >
        <defs>
          <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
            <stop class="area-stop-top" offset="0%" />
            <stop class="area-stop-bot" offset="100%" />
          </linearGradient>
        </defs>

        {#if called}
          <rect
            class="band"
            x={called.x - step / 2}
            y={PAD.top - 18}
            width={step}
            height={innerH + 18}
            rx="6"
          />
        {/if}

        {#each yTicks as tick}
          {@const y = yAt(tick)}
          <line class="grid" x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} />
          <text class="tick" x={PAD.left - 6} y={y + 3} text-anchor="end"
            >{tick}</text
          >
        {/each}

        <line
          class="baseline"
          x1={PAD.left}
          x2={W - PAD.right}
          y1={PAD.top + innerH}
          y2={PAD.top + innerH}
        />

        <path class="area" d={areaPath} fill="url(#{areaGradId})" />
        {#if ownedPath}
          <path class="owned" d={ownedPath} fill="none" />
        {/if}
        <path class="line" d={linePath} fill="none" />

        {#if hover}
          <line
            class="crosshair"
            x1={hover.x}
            x2={hover.x}
            y1={PAD.top}
            y2={PAD.top + innerH}
          />
          <circle
            bind:this={dot}
            class="dot"
            cx={hover.x}
            cy={hover.y}
            r="3.5"
          />
        {/if}
        {#if called}
          <circle class="dot dot-big" cx={called.x} cy={called.y} r="5.5" />
        {:else if detailed && latest && !hover}
          <circle class="dot" cx={latest.x} cy={latest.y} r="4" />
        {:else if coords.length === 1 && !hover}
          {@const c = coords[0]!}
          <circle class="dot" cx={c.x} cy={c.y} r="3.5" />
        {/if}
      </svg>

      <!-- SVG coordinates keep labels aligned without inline CSS in the desktop app. -->
      {#if detailed}
        {@const point = called ?? (!hover && latest)}
        {#if point}
          <svg class="annotation" aria-hidden="true">
            <foreignObject
              x={pctX(point.x)}
              y={pctY(point.y)}
              width="1"
              height="1"
              overflow="visible"
            >
              <span class="callout"
                >{formatRate(point.v)}{called
                  ? ` · ${highlight!.label}`
                  : ""}</span
              >
            </foreignObject>
          </svg>
        {/if}
      {/if}
    </div>

    <table class="visually-hidden">
      <caption>Usage rate by version</caption>
      <thead>
        <tr>
          <th scope="col">Version</th>
          <th scope="col">Usage rate</th>
          {#if detailed}<th scope="col">Ownership rate</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each points as point, i (point.version_number)}
          <tr>
            <th scope="row">{labelFor(point)}</th>
            <td>{formatRate(values[i] ?? 0)}</td>
            {#if detailed}<td>{formatRate(owned[i] ?? 0)}</td>{/if}
          </tr>
        {/each}
      </tbody>
    </table>

    {#if detailed}
      <svg class="x-labels" aria-hidden="true" bind:clientWidth={labelsWidth}>
        {#each coords as c, i (c.point.version_number)}
          {#if showXLabel(i)}
            <text
              class="x-label"
              class:is-end={i === coords.length - 1}
              class:is-called={called === c}
              x={pctX(c.x)}
              y="1em"
              text-anchor="middle">{labelFor(c.point)}</text
            >
          {/if}
        {/each}
      </svg>
      <div class="legend" aria-hidden="true">
        <span class="key key-usage">Usage</span>
        <span class="key key-owned">Ownership</span>
      </div>
    {:else}
      <div class="range" title="{firstLabel} → {lastLabel || firstLabel}">
        <span class="range-start">{firstLabel}</span>
        {#if lastLabel}
          <span class="range-sep" aria-hidden="true"></span>
          <span class="range-end">{lastLabel}</span>
        {/if}
      </div>
    {/if}

    {#if hover && tooltip && dot}
      {@render tooltip(
        dot,
        labelFor(hover.point),
        formatRate(hover.v),
        formatRate(owned[hoverIndex!] ?? 0),
      )}
    {:else if hover && !tooltip}
      <div class="tooltip">
        <span class="tooltip-ver">{labelFor(hover.point)}</span>
        <span class="tooltip-val">{formatRate(hover.v)}</span>
        {#if detailed}
          <span class="tooltip-ver"
            >{formatRate(owned[hoverIndex!] ?? 0)} own</span
          >
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .chart-wrap {
    position: relative;
    width: 100%;
    container-type: inline-size;
  }

  .plot {
    position: relative;
  }

  .chart {
    display: block;
    width: 100%;
    height: auto;
    touch-action: none;
  }

  .grid {
    stroke: color-mix(in srgb, var(--foreground-color) 6%, transparent);
    stroke-width: 1;
  }

  .baseline {
    stroke: color-mix(in srgb, var(--foreground-color) 16%, transparent);
    stroke-width: 1;
  }

  .tick {
    fill: color-mix(in srgb, var(--foreground-mid) 85%, transparent);
    font-family: var(--font-body);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .area-stop-top {
    stop-color: var(--accent-1);
    stop-opacity: 0.22;
  }

  .area-stop-bot {
    stop-color: var(--accent-1);
    stop-opacity: 0;
  }

  .line {
    stroke: var(--accent-1);
    stroke-width: 1.5;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  .dot {
    fill: var(--accent-1);
    stroke: var(--background-mid);
    stroke-width: 2;
  }

  .crosshair {
    stroke: color-mix(in srgb, var(--foreground-color) 14%, transparent);
    stroke-width: 1;
  }

  /* Detailed (Analytics) look: data hue instead of gold. */
  .detailed .area-stop-top {
    stop-color: var(--data-1);
    stop-opacity: 0.26;
  }

  .detailed .area-stop-bot {
    stop-color: var(--data-1);
  }

  .detailed .line {
    stroke: var(--data-1);
    stroke-width: 2.25;
  }

  .detailed .dot {
    fill: var(--data-1);
  }

  .owned {
    stroke: var(--data-2);
    stroke-width: 1.5;
    stroke-dasharray: 5 4;
    opacity: 0.75;
  }

  .band {
    fill: color-mix(in srgb, var(--foreground-color) 7%, transparent);
  }

  .dot-big {
    stroke-width: 2.5;
  }

  .annotation {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }

  .callout {
    position: absolute;
    transform: translate(-50%, calc(-100% - 0.55rem));
    padding: 0.1rem 0.4rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--background-mid) 88%, transparent);
    color: var(--foreground-color);
    font-family: var(--font-display);
    font-size: var(--text-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
  }

  .x-labels {
    display: block;
    width: 100%;
    overflow: visible;
    height: 1.1rem;
    margin-top: 0.3rem;
  }

  .x-label {
    fill: color-mix(in srgb, var(--foreground-mid) 80%, transparent);
    font-size: 0.6875rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .x-label.is-end,
  .x-label.is-called {
    fill: var(--foreground-color);
    font-weight: 600;
  }

  .legend {
    display: flex;
    gap: var(--space-4);
    margin-top: 0.4rem;
    padding-left: 5.625%;
    color: var(--foreground-mid);
    font-size: var(--text-xs);
  }

  .key {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .key::before {
    content: "";
    width: 1.1rem;
    height: 0;
    border-top: 2px solid var(--data-1);
  }

  .key-owned::before {
    border-top: 2px dashed var(--data-2);
  }

  .range {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    margin-top: 0.45rem;
    /* Match SVG PAD.left (36/640 viewBox units). */
    padding-left: 5.625%;
    color: color-mix(in srgb, var(--foreground-mid) 90%, transparent);
    font-size: 0.65rem;
    letter-spacing: 0.01em;
    min-width: 0;
  }

  .range-start,
  .range-end {
    flex: 1 1 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .range-end {
    text-align: right;
  }

  .range-sep {
    flex-shrink: 0;
    width: 1.25rem;
    height: 1px;
    background: color-mix(in srgb, var(--foreground-color) 18%, transparent);
  }

  .tooltip {
    position: absolute;
    top: 0.25rem;
    right: 0.25rem;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.1rem;
    max-width: min(14rem, calc(100% - 2.5rem));
    padding: 0.4rem 0.55rem;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--background-mid) 94%, transparent);
    box-shadow: 0 0 0 1px
      color-mix(in srgb, var(--foreground-color) 10%, transparent);
    pointer-events: none;
  }

  .tooltip-ver {
    color: var(--foreground-mid);
    font-size: 0.6875rem;
    line-height: 1.25;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
  }

  .tooltip-val {
    color: var(--foreground-color);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
  }

  .chart-empty {
    margin: 0;
    color: var(--foreground-mid);
    font-size: var(--text-sm);
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
</style>
