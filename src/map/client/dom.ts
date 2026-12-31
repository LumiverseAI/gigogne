/** An element of the page that is always there. */
export const byId = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;

export function newElement<T extends keyof HTMLElementTagNameMap>(
  tag: T,
  className: string,
  parent?: HTMLElement,
): HTMLElementTagNameMap[T] {
  const element = document.createElement(tag);
  element.className = className;
  parent?.append(element);
  return element;
}
