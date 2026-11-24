type SelectionMessage = { type: 'VAULTBRIEF_SELECTION'; text: string; windowId: number };
interface ExtensionAPI {
  runtime: {
    id: string;
    onInstalled: {addListener(fn: () => void): void};
    onMessage: {addListener(fn: (msg: {type?: string; windowId?: number}, sender: {id?:string; url?:string}, respond: (value: SelectionMessage | null) => void) => void): void};
    getURL(path: string): string;
    sendMessage(msg: SelectionMessage): Promise<unknown>;
  };
  sidePanel: {setPanelBehavior(opts: {openPanelOnActionClick: boolean}): Promise<void>; open(opts: {windowId: number}): Promise<void>};
  contextMenus: {
    create(opts: {id:string; title:string; contexts:['selection']}): void;
    onClicked: {addListener(fn: (info: {menuItemId: string | number; selectionText?: string},tab?: {windowId?:number}) => void):void};
  };
}
declare const chrome: ExtensionAPI;
const menuId = 'vaultbrief-review-selection';
const pending = new Map<number,SelectionMessage>();
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({id:menuId,title:'Review selection in VaultBrief',contexts:['selection']});
  void chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true});
});
chrome.contextMenus.onClicked.addListener((info,tab) => {
  if (info.menuItemId !== menuId || !info.selectionText?.trim() || tab?.windowId === undefined) return;
  const windowId = tab.windowId;
  const selection: SelectionMessage = {type:'VAULTBRIEF_SELECTION',text:info.selectionText,windowId};
  pending.set(windowId, selection);
  // Open while Chrome still recognizes the context menu click as a user gesture.
  void chrome.sidePanel.open({windowId}).then(async () => {
    const ack = await chrome.runtime.sendMessage(selection).catch(() => undefined);
    if (ack && pending.get(windowId) === selection) pending.delete(windowId);
  }).catch(() => { if (pending.get(windowId) === selection) pending.delete(windowId); });
  setTimeout(() => { if (pending.get(windowId) === selection) pending.delete(windowId); }, 30000);
});
chrome.runtime.onMessage.addListener((msg,sender,respond) => {
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('sidepanel.html') ||
      msg?.type !== 'VAULTBRIEF_PANEL_READY' || typeof msg.windowId !== 'number') return;
  const selection = pending.get(msg.windowId); pending.delete(msg.windowId);
  respond(selection ?? null);
});
export {};
