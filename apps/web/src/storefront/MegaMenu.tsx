'use client';

import { useEffect } from 'react';

const HIDDEN = ['opacity-0', 'invisible', 'pointer-events-none', '-translate-y-2'];

/**
 * The captured header ships its mega-menu panels hidden; FNP's own script opened them.
 * This restores hover behaviour: nav items with a chevron map, in order, to the panels.
 */
export function MegaMenu({ rootId }: { rootId: string }) {
  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root) return;
    const items = [...root.querySelectorAll<HTMLAnchorElement>('a[id^="nav-item-"]')].filter((item) => item.querySelector('svg'));
    const shell = root.querySelector<HTMLElement>('div.fixed.left-0.right-0.bg-white.z-20');
    const overlay = root.querySelector<HTMLElement>('div.fixed.inset-x-0');
    const panels = shell ? [...shell.querySelectorAll<HTMLElement>(':scope > div > div.absolute.inset-0')] : [];
    if (!shell || panels.length === 0) return;

    const setVisible = (element: HTMLElement | null, visible: boolean) => {
      if (!element) return;
      for (const name of HIDDEN) element.classList.toggle(name, !visible);
      element.classList.toggle('opacity-100', visible);
      element.classList.toggle('visible', visible);
    };
    // The panels sit at top: var(--header-height). FNP's script set it; we measure our own header,
    // which grows when the nav wraps, so the panel always starts just below the nav row.
    const placeBelowHeader = () => {
      const bottom = Math.max(0, Math.round(root.getBoundingClientRect().bottom));
      root.style.setProperty('--header-height', `${bottom}px`);
      shell.style.maxHeight = `${Math.max(200, window.innerHeight - bottom)}px`;
      shell.style.overflowY = 'auto';
    };
    placeBelowHeader();
    const resize = new ResizeObserver(placeBelowHeader);
    resize.observe(root);
    window.addEventListener('resize', placeBelowHeader);
    let timer: number | undefined;
    let current = -1;
    const open = (index: number) => {
      window.clearTimeout(timer);
      placeBelowHeader();
      current = index;
      setVisible(shell, true);
      setVisible(overlay, true);
      panels.forEach((panel, panelIndex) => setVisible(panel, panelIndex === index));
    };
    const close = () => {
      timer = window.setTimeout(() => {
        current = -1;
        setVisible(shell, false);
        setVisible(overlay, false);
        panels.forEach((panel) => setVisible(panel, false));
      }, 120);
    };
    const listeners: Array<() => void> = [];
    // Touch screens have no hover: the first tap opens the item's panel, a second tap follows the link.
    let lastPointer = 'mouse';
    const notePointer = (event: PointerEvent) => {
      lastPointer = event.pointerType;
    };
    items.forEach((item, index) => {
      if (index >= panels.length) return;
      const enter = () => {
        if (lastPointer !== 'touch') open(index);
      };
      const tap = (event: MouseEvent) => {
        if (lastPointer !== 'touch' || current === index) return;
        event.preventDefault();
        open(index);
      };
      item.addEventListener('pointerdown', notePointer);
      item.addEventListener('mouseenter', enter);
      item.addEventListener('focus', enter);
      item.addEventListener('mouseleave', close);
      item.addEventListener('click', tap);
      listeners.push(() => {
        item.removeEventListener('pointerdown', notePointer);
        item.removeEventListener('mouseenter', enter);
        item.removeEventListener('focus', enter);
        item.removeEventListener('mouseleave', close);
        item.removeEventListener('click', tap);
      });
    });
    const outside = (event: PointerEvent) => {
      if (current < 0 || !(event.target instanceof Node)) return;
      if (shell.contains(event.target) || items.some((item) => item.contains(event.target as Node))) return;
      close();
    };
    document.addEventListener('pointerdown', outside);
    listeners.push(() => document.removeEventListener('pointerdown', outside));
    const keep = () => window.clearTimeout(timer);
    shell.addEventListener('mouseenter', keep);
    shell.addEventListener('mouseleave', close);
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', escape);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', placeBelowHeader);
      listeners.forEach((remove) => remove());
      shell.removeEventListener('mouseenter', keep);
      shell.removeEventListener('mouseleave', close);
      document.removeEventListener('keydown', escape);
      window.clearTimeout(timer);
    };
  }, [rootId]);
  return null;
}
