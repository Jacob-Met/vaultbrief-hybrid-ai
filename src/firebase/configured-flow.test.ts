import { expect, test } from 'bun:test';
import { join } from 'node:path';
const fixtureConfig = {FIREBASE_API_KEY:'fixture-key', FIREBASE_PROJECT_ID:'fixture-project', FIREBASE_APP_ID:'1:123:web:fixture',
  FIREBASE_AUTH_DOMAIN:'fixture-project.firebaseapp.com', FIREBASE_APPCHECK_DEBUG_TOKEN:'fixture-debug', FIREBASE_ALLOW_CLOUD:'true',
  FIREBASE_ALLOW_METADATA_SYNC:'true'};

test('configured SDK flow confines model input and metadata and respects cancellation during setup', async () => {
  const build = await Bun.build({entrypoints:[join(import.meta.dir, 'fixture-runner.ts')], target:'browser',
    define:{__VAULTBRIEF_CONFIG__:JSON.stringify(fixtureConfig)}});
  if (!build.success || !build.outputs[0]) throw new Error(build.logs.join('\n'));
  const source = await build.outputs[0].text();
  const run = async (args:string[]) => {
    const child = Bun.spawn([process.execPath, '-', ...args], {stdin:new Blob([source]),stdout:'pipe',stderr:'pipe'});
    const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited]);
    if (code) throw new Error('Fixture failed: ' + stderr);
    return JSON.parse(stdout.trim().split('\n').at(-1)!);
  };
  const complete = await run(['--repeat']);
  expect(complete.calls.filter((path:string) => path.endsWith('accounts:signUp'))).toHaveLength(1);
  expect(complete.calls.filter((path:string) => path.endsWith(':commit'))).toHaveLength(2);
  expect(complete.calls.filter((path:string) => path.endsWith(':generateContent'))).toHaveLength(2);
  expect(complete.route).toBe('cloud');
  expect(complete.unexpected).toEqual([]);
  expect(complete.rawMatches).toBe(0);
  expect(complete.exact).toBe(true);
  expect(complete.scope).toBe(true);
  expect(complete.serverTime).toBe('createdAt');
  expect(Number(complete.highestRiskScore)).toBe(70);
  expect(complete.fields).toEqual(['cautionCount','criticalCount','highestRiskScore','riskCount','route','schemaVersion','tokenCount']);
  expect(complete.leakedMemo).toBe(false);
  const hybridCloud = await run(['--hybrid-cloud']);
  expect(hybridCloud.route).toBe('cloud');
  expect(hybridCloud.hybridTag).toBe(true);
  expect(hybridCloud.wire).toEqual(['prepared','sent']);
  expect(hybridCloud.exact).toBe(true);
  const hybridDevice = await run(['--hybrid-device']);
  expect(hybridDevice.route).toBe('on-device');
  expect(hybridDevice.wire).toEqual(['prepared','on-device']);
  expect(hybridDevice.calls.some((path:string) => /:(?:generateContent|commit)$/.test(path))).toBe(false);
  expect(hybridDevice.promptCount).toBe(1);
  expect(hybridDevice.instructionInSetup).toBe(true);
  expect(hybridDevice.rawPromptMatches).toBe(false);
  for (const [scenario, wire, creates, sdk] of [
    ['--device-only', ['prepared','on-device'], 1, true],
    ['--airplane', ['prepared'], 1, false],
    ['--native-fallback', ['prepared'], 2, true],
    ['--sdk-adapter-missing', ['prepared'], 1, false]
  ] as const) {
    const local = await run([scenario]);
    expect(local.route).toBe('on-device');
    expect(local.calls).toEqual([]);
    expect(local.wire).toEqual([...wire]);
    expect(local.promptCount).toBe(1);
    expect(local.createCount).toBe(creates);
    expect(local.instructionInSetup).toBe(sdk);
    expect(local.rawPromptMatches).toBe(false);
  }
  const cancelled = await run(['--cancel']);
  expect(cancelled.route).toBe('aborted');
  expect(cancelled.calls).toHaveLength(1);
  expect(cancelled.calls[0]).toEndWith(':exchangeDebugToken');
  expect(cancelled.exact).toBe(false);
}, 15_000);
