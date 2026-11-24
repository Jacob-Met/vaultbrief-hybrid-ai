import {expect,test} from 'bun:test';
import {join} from 'node:path';

test('four offline and mocked SDK audits protect sample identifiers across setup and generation',() => {
  const run = Bun.spawnSync([process.execPath,join(import.meta.dir,'verify-provider.mjs')]);
  if (run.exitCode !== 0) throw new Error(run.stderr.toString() || run.stdout.toString());
  expect(JSON.parse(run.stdout.toString())).toMatchObject({
    offlineSamples:4,maskedSdkRequests:4,checkedIdentifiers:34,externalProviderCalls:0
  });
});
