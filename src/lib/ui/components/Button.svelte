<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";

  type Variant = "primary" | "secondary" | "ghost" | "icon";

  let {
    variant = "secondary",
    class: className = "",
    children,
    type = "button",
    ...rest
  }: {
    variant?: Variant;
    class?: string;
    children?: Snippet;
    type?: "button" | "submit" | "reset";
  } & Omit<HTMLButtonAttributes, "children" | "class" | "type"> = $props();
</script>

<button
  class={[
    `control btn btn-${variant}`,
    variant === "primary" && "control-primary",
    className,
  ]}
  {type}
  {...rest}
>
  {@render children?.()}
</button>

<style>
  .btn-ghost,
  .btn-icon {
    color: var(--foreground-mid);
  }

  .btn-ghost:hover:not(:disabled),
  .btn-icon:hover:not(:disabled) {
    color: var(--foreground-color);
  }

  .btn-icon {
    width: var(--control-height);
    padding: 0;
  }
</style>
