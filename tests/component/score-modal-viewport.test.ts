import { afterEach, describe, expect, it, vi } from 'vitest';
import { scoreModalViewport } from '../../src/lib/ui/scoreModalViewport';
import { scoreModalScroll } from '../../src/lib/ui/scoreModalScroll';
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('score dialog keyboard viewport', () => {
  it('follows keyboard resizing and panning without replacing the focused input', () => {
    const viewport = Object.assign(new EventTarget(), { height: 740, offsetTop: 0 });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1; });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.stubGlobal('visualViewport', viewport);
    const overlay = document.createElement('div'), input = document.createElement('input');
    overlay.append(input); document.body.append(overlay);
    input.value = 'Sharks'; input.focus(); input.setSelectionRange(2, 2);
    const action = scoreModalViewport(overlay);
    viewport.height = 350; viewport.offsetTop = 92;
    viewport.dispatchEvent(new Event('resize')); viewport.dispatchEvent(new Event('scroll'));
    expect(overlay.style.getPropertyValue('--score-modal-height')).toBe('350px');
    expect(overlay.style.getPropertyValue('--score-modal-top')).toBe('92px');
    expect(document.activeElement).toBe(input); expect(input.selectionStart).toBe(2);
    action.destroy(); viewport.height = 600; viewport.dispatchEvent(new Event('resize'));
    expect(overlay.style.getPropertyValue('--score-modal-height')).toBe('350px');
    overlay.remove();
  });

  it('keeps the overlay anchored when the full-size viewport reports a transient offset', () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1; });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const overlay = document.createElement('div');
    const action = scoreModalViewport(overlay);
    viewport.offsetTop = 22;
    viewport.dispatchEvent(new Event('scroll'));
    expect(overlay.style.getPropertyValue('--score-modal-top')).toBe('0px');
    viewport.scale = 2;
    viewport.dispatchEvent(new Event('resize'));
    expect(overlay.style.getPropertyValue('--score-modal-top')).toBe('22px');
    action.destroy();
  });
});

describe('score dialog touch scrolling', () => {
  function setup(scrollHeight: number, scrollTop = 0) {
    const overlay = document.createElement('div');
    const panel = document.createElement('div');
    panel.className = 'score-modal';
    overlay.append(panel);
    Object.defineProperties(panel, {
      clientHeight: { value: 200 }, scrollHeight: { value: scrollHeight },
    });
    panel.scrollTop = scrollTop;
    const action = scoreModalScroll(overlay);
    return { overlay, panel, action };
  }

  function swipe(target: HTMLElement, x: number, y: number) {
    target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [{ clientX: 0, clientY: 0 } as Touch] }));
    const move = new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [{ clientX: x, clientY: y } as Touch] });
    target.dispatchEvent(move);
    return move.defaultPrevented;
  }

  it('stops vertical swipes in a short editor or on its backdrop and preserves horizontal swipes', () => {
    const { overlay, panel, action } = setup(200);
    expect(swipe(panel, 0, 20)).toBe(true);
    expect(swipe(panel, 0, -20)).toBe(true);
    expect(swipe(overlay, 0, 20)).toBe(true);
    expect(swipe(panel, 30, 5)).toBe(false);
    action.destroy();
    expect(swipe(panel, 0, 20)).toBe(false);
  });

  it('allows the editor to scroll inside its bounds and stops swipes past either edge', () => {
    const { panel, action } = setup(600, 100);
    expect(swipe(panel, 0, 20)).toBe(false);
    expect(swipe(panel, 0, -20)).toBe(false);
    panel.scrollTop = 0;
    expect(swipe(panel, 0, 20)).toBe(true);
    expect(swipe(panel, 0, -20)).toBe(false);
    panel.scrollTop = 400;
    expect(swipe(panel, 0, -20)).toBe(true);
    expect(swipe(panel, 0, 20)).toBe(false);
    action.destroy();
  });
});
