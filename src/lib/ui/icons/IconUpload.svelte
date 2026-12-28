<script lang="ts">
  let { size = 24, class: cls = "" }: { size?: number; class?: string } =
    $props();
</script>

<svg
  viewBox="0 0 24 24"
  width={size}
  height={size}
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  class={cls}
  aria-hidden="true"
  xmlns="http://www.w3.org/2000/svg"
>
  <path d="M12 16V5m-5 5 5-5 5 5M5 20h14" />
</svg>
