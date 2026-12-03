'use client';

import { Fragment, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { DOCK, isActive, isStack, type NavLink, type NavStack } from './nav';

/** Peak icon scale under the pointer, and how far (px) the magnification reaches. */
const MAX_SCALE = 1.75;
const REACH = 150;

/**
 * macOS-style dock: the icons near the pointer grow (cosine falloff on the
 * distance to each icon's centre) and push their neighbours apart.
 * Scales are written straight to a CSS variable, so hovering never re-renders React.
 */
export function Dock() {
  const path = usePathname();
  const shelfRef = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const [openStack, setOpenStack] = useState<string | null>(null);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  useEffect(() => {
    if (!openStack) return;
    const onPointer = (e: PointerEvent) => {
      if (!shelfRef.current?.contains(e.target as Node)) setOpenStack(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenStack(null);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [openStack]);

  function magnify(x: number | null) {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      for (const el of shelfRef.current?.querySelectorAll<HTMLElement>('[data-dock-item]') ?? []) {
        let scale = 1;
        if (x !== null) {
          const r = el.getBoundingClientRect();
          const d = Math.abs(x - (r.left + r.width / 2));
          if (d < REACH) scale = 1 + ((MAX_SCALE - 1) * (1 + Math.cos((Math.PI * d) / REACH))) / 2;
        }
        el.style.setProperty('--s', scale.toFixed(3));
      }
    });
  }

  return (
    <nav className="dock" aria-label="Main navigation">
      <div
        ref={shelfRef}
        className="dock__shelf"
        onPointerMove={(e) => e.pointerType === 'mouse' && magnify(e.clientX)}
        onPointerLeave={() => magnify(null)}
      >
        {/* Glass sits on a sibling layer, not an ancestor, so stack popovers can blur the page behind them. */}
        <div className="dock__glass glass glass-refract" aria-hidden />
        {DOCK.map((group, gi) => (
          <Fragment key={gi}>
            {gi > 0 && <span className="dock__separator" aria-hidden />}
            {group.map((entry) =>
              isStack(entry) ? (
                <DockStack
                  key={entry.label}
                  stack={entry}
                  path={path}
                  open={openStack === entry.label}
                  onToggle={() => setOpenStack((s) => (s === entry.label ? null : entry.label))}
                  onClose={() => setOpenStack(null)}
                />
              ) : (
                <DockLink key={entry.href} item={entry} active={isActive(path, entry.href)} />
              ),
            )}
          </Fragment>
        ))}
      </div>
    </nav>
  );
}

function DockIcon({ icon: Icon, tile }: { icon: NavLink['icon']; tile: string }) {
  return (
    <span className="dock__icon" style={{ background: tile }}>
      <Icon className="dock__glyph" strokeWidth={1.9} aria-hidden />
    </span>
  );
}

function DockLink({ item, active }: { item: NavLink; active: boolean }) {
  return (
    <div data-dock-item className={clsx('dock__item', active && 'dock__item--active')}>
      <span className="dock__label" aria-hidden>
        {item.label}
      </span>
      <Link
        href={item.href}
        className="dock__tile"
        aria-label={item.label}
        aria-current={active ? 'page' : undefined}
      >
        <DockIcon icon={item.icon} tile={item.tile} />
      </Link>
      <span className="dock__indicator" aria-hidden />
    </div>
  );
}

function DockStack({
  stack,
  path,
  open,
  onToggle,
  onClose,
}: {
  stack: NavStack;
  path: string;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const active = stack.items.some((i) => isActive(path, i.href));
  return (
    <div
      data-dock-item
      className={clsx(
        'dock__item dock__item--stack',
        active && 'dock__item--active',
        open && 'dock__item--open',
      )}
    >
      <span className="dock__label" aria-hidden>
        {stack.label}
      </span>
      {open && (
        <div id={id} className="dock-stack glass glass-refract">
          <div className="dock-stack__title">{stack.label}</div>
          <ul className="dock-stack__list">
            {stack.items.map((item) => {
              const current = isActive(path, item.href);
              return (
                <li key={item.href} className="dock-stack__item">
                  <Link
                    href={item.href}
                    onClick={onClose}
                    aria-current={current ? 'page' : undefined}
                    className={clsx('dock-stack__link', current && 'dock-stack__link--active')}
                  >
                    <span className="dock-stack__icon" style={{ background: item.tile }}>
                      <item.icon strokeWidth={2} aria-hidden />
                    </span>
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <button
        type="button"
        className="dock__tile"
        aria-label={stack.label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={onToggle}
      >
        <DockIcon icon={stack.icon} tile={stack.tile} />
      </button>
      <span className="dock__indicator" aria-hidden />
    </div>
  );
}
