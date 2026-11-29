/** Typed DOM lookups. Every id used by the scripts exists in index.html; a missing one is a bug, so it throws. */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} is missing from index.html`);
  return el as T;
}

/** Mark the button whose data-v equals `value` as pressed in a .seg button group. */
export function setSegment(group: HTMLElement, value: string): void {
  for (const b of Array.from(group.children)) {
    if (b instanceof HTMLElement) b.setAttribute('aria-pressed', String(b.dataset.v === value));
  }
}

/** Call `onPick(value)` when a button of a .seg group is clicked. */
export function onSegment(group: HTMLElement, onPick: (value: string) => void): void {
  group.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button');
    if (b && group.contains(b) && b.dataset.v !== undefined) onPick(b.dataset.v);
  });
}

/** Briefly add the class `on` (band labels blinking). */
const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
export function blink(el: HTMLElement, ms: number): void {
  el.classList.add('on');
  clearTimeout(timers.get(el));
  timers.set(
    el,
    setTimeout(() => el.classList.remove('on'), ms),
  );
}
