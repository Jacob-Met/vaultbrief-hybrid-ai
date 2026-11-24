import {expect, test} from 'bun:test';
import {selectionHandoff} from '../src/extension/selection';

test('only the target window can pull its selection and broadcasts omit text', async () => {
  const notices: unknown[] = [];
  const handoff = selectionHandoff(async () => {},async notice => {notices.push(notice);});
  handoff.offer(5,'Private excerpt');
  await Promise.resolve();
  expect(notices).toEqual([{type:'VAULTBRIEF_SELECTION_AVAILABLE',windowId:5}]);
  expect(handoff.take(4)).toBeNull();
  expect(handoff.take(5)).toEqual({type:'VAULTBRIEF_SELECTION',text:'Private excerpt',windowId:5});
  expect(handoff.take(5)).toBeNull();
});
test('a stale panel-open failure cannot erase a later selection in the same window', async () => {
  let rejectFirst: (reason: Error) => void = () => {};
  let first = true;
  const handoff = selectionHandoff(() => {
    if (!first) return Promise.resolve();
    first = false;
    return new Promise<void>((_,reject) => {rejectFirst=reject;});
  },async () => {});
  handoff.offer(7,'Old text');
  handoff.offer(7,'Current text');
  rejectFirst(new Error('Panel closed'));
  await Promise.resolve(); await Promise.resolve();
  expect(handoff.take(7)?.text).toBe('Current text');
});
