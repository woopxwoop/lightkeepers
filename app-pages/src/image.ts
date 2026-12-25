/** An image that can't load shows the logo, like the planner's materials. */
export function fallback({ currentTarget }: Event) {
  const image = currentTarget as HTMLImageElement;
  image.onerror = null;
  image.src = "lightkeepers-mark.png";
}
