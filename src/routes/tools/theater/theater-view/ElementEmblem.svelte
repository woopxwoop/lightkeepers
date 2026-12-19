<script lang="ts">
  import { elementColor } from "#lib/characters/element-colors.js";
  import { getElementIcon } from "#lib/utils.js";

  let { element }: { element: string } = $props();
</script>

<span
  class="emblem"
  role="img"
  aria-label={element}
  title={element}
  style:background={elementColor(element)}
  style:--element-icon="url('{getElementIcon(element)}')"
></span>

<style>
  .emblem {
    display: inline-block;
    width: 1.15rem;
    height: 1.15rem;
    flex-shrink: 0;
    mask: var(--element-icon) center / contain no-repeat;
  }
</style>
