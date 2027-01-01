/** Calls once the pictures in view are there and the page is quiet. Returns how to call it off. */
export function whenDrawn(then: () => void) {
  let off = false;
  requestAnimationFrame(async () => {
    const coming = [...document.images].filter(
      (image) => !image.complete && image.loading !== "lazy" && image.checkVisibility(),
    );
    const settled = (image: HTMLImageElement) =>
      new Promise<unknown>((done) => {
        image.addEventListener("load", done, { once: true });
        image.addEventListener("error", done, { once: true });
      });
    await Promise.all(coming.map(settled));
    requestIdleCallback(() => off || then());
  });
  return () => void (off = true);
}
