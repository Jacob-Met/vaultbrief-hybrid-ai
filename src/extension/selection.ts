export interface SelectionMessage { type: 'VAULTBRIEF_SELECTION'; text: string; windowId: number }
interface Notice { type: 'VAULTBRIEF_SELECTION_AVAILABLE'; windowId: number }
interface Pending { message: SelectionMessage; timeout: ReturnType<typeof setTimeout> }

/** A one-time, per-window handoff. Only the ready panel receives document text. */
export function selectionHandoff(openPanel: (windowId: number) => Promise<void>, announce: (notice: Notice) => Promise<unknown>) {
  const pending = new Map<number,Pending>();
  function take(windowId: number) {
    const entry = pending.get(windowId);
    if (!entry) return null;
    pending.delete(windowId);
    clearTimeout(entry.timeout);
    return entry.message;
  }
  function offer(windowId: number, text: string) {
    if (!text.trim() || text.length > 1_000_000) return;
    take(windowId);
    const timeout = setTimeout(() => take(windowId),30_000);
    pending.set(windowId,{message:{type:'VAULTBRIEF_SELECTION',text,windowId},timeout});
    // Open immediately while Chrome recognizes the context-menu user gesture.
    void openPanel(windowId).then(() => {
      if (pending.get(windowId)?.timeout !== timeout) return;
      // A panel that has not mounted yet will pull the message on startup.
      return announce({type:'VAULTBRIEF_SELECTION_AVAILABLE',windowId}).catch(() => undefined);
    }).catch(() => {if (pending.get(windowId)?.timeout === timeout) take(windowId);});
  }
  return { offer, take };
}
