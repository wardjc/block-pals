export interface PwaUpdateContext {
  status: 'current' | 'installing' | 'waiting' | 'activating' | 'controlling' | 'reloading';
  starting: boolean;
  interacted: boolean;
  hidden: boolean;
  hiddenSaveSucceeded: boolean;
  blockingOverlay: boolean;
}

export function decidePwaUpdate(context: PwaUpdateContext): 'apply' | 'reload' | null {
  const safe = context.hidden
    ? context.hiddenSaveSucceeded
    : context.starting && !context.interacted;
  if (!safe || context.blockingOverlay) return null;
  if (context.status === 'waiting') return 'apply';
  if (context.status === 'controlling') return 'reload';
  return null;
}

export function shouldHoldPwaLoading(
  context: PwaUpdateContext,
  online: boolean,
  initialCheckPending: boolean,
  remainingMs: number,
): boolean {
  if (!online || remainingMs <= 0 || !context.starting || context.hidden
    || context.interacted || context.blockingOverlay) return false;
  if (context.status === 'current') return initialCheckPending;
  return true;
}
