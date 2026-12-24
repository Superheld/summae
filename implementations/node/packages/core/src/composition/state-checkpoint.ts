/**
 * The state of live objects, taken once and put back in place (IMPL-049).
 *
 * A database forgets a rolled-back write by itself. An object in this process does not: an entry
 * that was marked reversed, a tax profile that gained a segment, a period that was closed all keep
 * the change when the operation that made it fails afterwards. This takes the fields of such an
 * object before the operation touches it and assigns them back if it does not go through.
 *
 * **Generic on purpose.** The alternative is a `checkpoint()` method on every mutable class, and
 * the defect that invites is the field somebody adds later and forgets there — invisible until an
 * operation fails halfway. Copying *every* own field cannot forget one. Collections are copied one
 * level deep because they are mutated in place; what is inside them is either immutable or an
 * entity that is taken in its own right (`FiscalYear` hands its periods over next to itself).
 *
 * In place, not by replacement: a caller holding the object keeps holding the one that is in the
 * books.
 */
export class StateCheckpoint {
  private readonly restorers = new Map<object, () => void>();

  static of(...targets: Array<object | null>): StateCheckpoint {
    const checkpoint = new StateCheckpoint();
    for (const target of targets) checkpoint.take(target);
    return checkpoint;
  }

  /** Takes the object's state, once — a second call for the same object keeps the first answer. */
  take(target: object | null): void {
    if (target === null || this.restorers.has(target)) return;

    const fields = target as Record<string, unknown>;
    const taken = Object.keys(fields).map((key) => [key, copy(fields[key])] as const);
    this.restorers.set(target, () => {
      for (const [key, value] of taken) fields[key] = value;
    });
  }

  restore(): void {
    for (const restore of this.restorers.values()) restore();
  }
}

function copy(value: unknown): unknown {
  if (Array.isArray(value)) return [...(value as unknown[])];
  if (value instanceof Map) return new Map(value as Map<unknown, unknown>);
  if (value instanceof Set) return new Set(value as Set<unknown>);
  return value;
}
