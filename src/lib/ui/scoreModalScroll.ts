export function scoreModalScroll(node: HTMLElement) {
  let gesture: {
    panel: HTMLElement | null;
    startX: number;
    startY: number;
    lastY: number;
    axis?: 'horizontal' | 'vertical';
  } | null = null;

  function start(event: TouchEvent) {
    const touch = event.touches[0];
    if (event.touches.length !== 1 || !(event.target instanceof Element)) {
      gesture = null;
      return;
    }
    gesture = {
      panel: event.target.closest<HTMLElement>('.score-modal'),
      startX: touch.clientX,
      startY: touch.clientY,
      lastY: touch.clientY,
    };
  }

  function move(event: TouchEvent) {
    if (!gesture || event.touches.length !== 1) return;

    const { clientX, clientY } = event.touches[0];
    if (!gesture.axis) {
      const horizontal = Math.abs(clientX - gesture.startX);
      const vertical = Math.abs(clientY - gesture.startY);
      if (Math.max(horizontal, vertical) < 4) return;
      gesture.axis = horizontal > vertical ? 'horizontal' : 'vertical';
    }
    if (gesture.axis !== 'vertical') return;

    const scrollDelta = gesture.lastY - clientY;
    gesture.lastY = clientY;
    if (scrollDelta === 0) return;

    const panel = gesture.panel;
    const limit = panel ? panel.scrollHeight - panel.clientHeight : 0;
    if (!panel || limit <= 1 || (scrollDelta < 0 ? panel.scrollTop <= 0 : panel.scrollTop >= limit - 1)) {
      // Stop WebKit handing a swipe at an edge to the page or native WebView.
      if (event.cancelable) event.preventDefault();
    }
  }

  node.addEventListener('touchstart', start, { passive: true });
  node.addEventListener('touchmove', move, { passive: false });
  return { destroy() {
    node.removeEventListener('touchstart', start);
    node.removeEventListener('touchmove', move);
  } };
}
