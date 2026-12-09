/// <reference types="@vitest/browser-playwright" />
import { describe, it, expect, afterEach, vi } from 'vitest';
import '../../src/components/DimensionTimeline.js';

/** A test DOM such as jsdom has no `ResizeObserver` — the timeline still mounts, renders and detaches. */
describe('where ResizeObserver is missing', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it('mounts with its canvas, and detaches', async () => {
    vi.stubGlobal('ResizeObserver', undefined);
    // An exception in `connectedCallback` is reported to the window, not to the caller.
    const errors: string[] = [];
    const onError = (e: ErrorEvent) => {
      errors.push(e.message);
      e.preventDefault();
    };
    window.addEventListener('error', onError);
    try {
      const el = document.createElement('d-dimension-timeline') as HTMLElement & { updateComplete: Promise<unknown> };
      document.body.appendChild(el);
      await expect(el.updateComplete).resolves.toBeDefined();
      expect(el.shadowRoot!.querySelector('d-timeline-canvas')).not.toBeNull();
      expect(() => el.remove()).not.toThrow();
      expect(errors).toEqual([]);
    } finally {
      window.removeEventListener('error', onError);
    }
  });
});
