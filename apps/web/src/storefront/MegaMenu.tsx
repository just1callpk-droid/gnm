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
    let timer: number | undefined;
    const open = (index: number) => {
      window.clearTimeout(timer);
      setVisible(shell, true);
      setVisible(overlay, true);
      panels.forEach((panel, panelIndex) => setVisible(panel, panelIndex === index));
    };
    const close = () => {
      timer = window.setTimeout(() => {
        setVisible(shell, false);
        setVisible(overlay, false);
        panels.forEach((panel) => setVisible(panel, false));
      }, 120);
    };
    const listeners: Array<() => void> = [];
    items.forEach((item, index) => {
      if (index >= panels.length) return;
      const enter = () => open(index);
      item.addEventListener('mouseenter', enter);
      item.addEventListener('focus', enter);
      item.addEventListener('mouseleave', close);
      listeners.push(() => {
        item.removeEventListener('mouseenter', enter);
        item.removeEventListener('focus', enter);
        item.removeEventListener('mouseleave', close);
      });
    });
    const keep = () => window.clearTimeout(timer);
    shell.addEventListener('mouseenter', keep);
    shell.addEventListener('mouseleave', close);
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', escape);
    return () => {
      listeners.forEach((remove) => remove());
      shell.removeEventListener('mouseenter', keep);
      shell.removeEventListener('mouseleave', close);
      document.removeEventListener('keydown', escape);
      window.clearTimeout(timer);
    };
  }, [rootId]);
  return null;
}
