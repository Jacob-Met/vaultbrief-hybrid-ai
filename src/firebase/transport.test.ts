import { expect, test } from 'bun:test';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAI, GoogleAIBackend, getGenerativeModel, InferenceMode } from 'firebase/ai';
import { prepareVerifiedEnvelope, shieldDocument } from '../privacy';
import { modelRequest } from './index';

test('installed Firebase AI SDK serializes exactly the verified preview', async () => {
  const shield = shieldDocument('The billing contact is mira@example.com. The agreement automatically renews.');
  const preview = JSON.stringify(modelRequest(prepareVerifiedEnvelope(shield, 'msa')));
  const app = initializeApp({apiKey:'fixture-key', projectId:'fixture-project', appId:'fixture-app'}, 'wire-fixture');
  const calls: {url:string; body:string}[] = [];
  const originalFetch = globalThis.fetch;
  // All fetches are intercepted. Unknown paths fail inside the fixture without network access.
  globalThis.fetch = Object.assign(async (input: RequestInfo | URL, options?: RequestInit) => {
    const request = new Request(input, options);
    const url = new URL(request.url);
    if (!url.pathname.endsWith(':generateContent')) throw new Error('Unexpected SDK request in fixture.');
    calls.push({url: request.url, body: await request.text()});
    return Response.json({candidates:[{index:0, finishReason:'STOP', content:{role:'model',parts:[{text:'fixture response'}]}}]});
  }, originalFetch);
  try {
    const model = getGenerativeModel(getAI(app, {backend:new GoogleAIBackend()}), {
      mode:InferenceMode.ONLY_IN_CLOUD, inCloudParams:{model:'fixture-model'}});
    const result = await model.generateContent(modelRequest(prepareVerifiedEnvelope(shield, 'msa')));
    expect(result.response.text()).toBe('fixture response');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body).toBe(preview);
    expect(calls[0]!.body).not.toContain('mira@example.com');
  } finally {
    globalThis.fetch = originalFetch;
    await deleteApp(app);
  }
});
