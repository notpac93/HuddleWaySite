import { fade, slide } from 'svelte/transition';

function motionAllowed(node: HTMLElement) {
  return node.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: no-preference)').matches === true;
}

export function scoreRow(node: HTMLElement) {
  return slide(node, { duration: motionAllowed(node) ? 150 : 0 });
}

export function scoreFade(node: HTMLElement) {
  return fade(node, { duration: motionAllowed(node) ? 150 : 0 });
}

export function scoreValue(node: HTMLElement, value: number | string) {
  let animation: Animation | undefined;

  return {
    update(next: number | string) {
      if (next === value) return;
      value = next;
      animation?.cancel();
      if (motionAllowed(node)) {
        animation = node.animate?.(
          [{ transform: 'scale(1.08)', opacity: 0.75 }, { transform: 'scale(1)', opacity: 1 }],
          { duration: 160, easing: 'ease-out' },
        );
      }
    },
    destroy() { animation?.cancel(); },
  };
}
