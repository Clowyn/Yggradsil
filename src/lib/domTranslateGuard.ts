const GUARD_SYMBOL = Symbol.for('yggdrasil.domTranslateGuardInstalled');

interface GuardedGlobal {
  [GUARD_SYMBOL]?: boolean;
}

function findDirectFontAncestor(parent: Node, node: Node): Node | null {
  let curr: Node | null = node.parentNode;
  while (curr && curr.nodeName === 'FONT' && curr.parentNode !== parent) {
    curr = curr.parentNode;
  }
  if (curr && curr.nodeName === 'FONT' && curr.parentNode === parent) {
    return curr;
  }
  return null;
}

/**
 * Prevents browser auto-translation extensions / iOS Safari & Chrome Google Translate
 * (which wrap bare text nodes inside `<font>` elements) from crashing React reconciliation
 * with `DOMException: NotFoundError: The object can not be found here.` on WebKit.
 */
export function installDomTranslateGuard(): void {
  if (typeof window === 'undefined' || typeof Node === 'undefined') return;

  const globalObj = window as unknown as GuardedGlobal;
  if (globalObj[GUARD_SYMBOL]) return;
  globalObj[GUARD_SYMBOL] = true;

  const originalRemoveChild = Node.prototype.removeChild;
  const originalInsertBefore = Node.prototype.insertBefore;

  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (!child || child.parentNode === this) {
      return originalRemoveChild.call(this, child) as T;
    }

    const wrappedFont = findDirectFontAncestor(this, child);
    if (wrappedFont) {
      originalRemoveChild.call(this, wrappedFont);
      return child;
    }

    if (import.meta.env?.DEV) {
      console.warn(
        '[DomTranslateGuard] Ignored removeChild on detached or translate-wrapped node.',
        { parent: this, child }
      );
    }
    return child;
  };

  Node.prototype.insertBefore = function <T extends Node>(
    this: Node,
    newNode: T,
    referenceNode: Node | null
  ): T {
    if (!referenceNode || referenceNode.parentNode === this) {
      return originalInsertBefore.call(this, newNode, referenceNode) as T;
    }

    const wrappedFont = findDirectFontAncestor(this, referenceNode);
    if (wrappedFont) {
      return originalInsertBefore.call(this, newNode, wrappedFont) as T;
    }

    if (import.meta.env?.DEV) {
      console.warn(
        '[DomTranslateGuard] Appended node after referenceNode was detached by browser translator.',
        { parent: this, referenceNode }
      );
    }
    return originalInsertBefore.call(this, newNode, null) as T;
  };
}
