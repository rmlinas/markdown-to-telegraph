import test from 'node:test';
import assert from 'node:assert/strict';
import { markdownToNodes as parse, buildTelegraphPayload as build, createTelegraphPage as send } from './index.mjs';

test('skip metadata and comments', () => {
  assert.deepEqual(parse('---\nx: 1\n---\n# One\n<!-- note -->\n### Two').map(x => x.tag), ['h3', 'h4']);
});
test('rows use column names once', () => {
  assert.deepEqual(parse('| A | B |\n|---|---|\n| 1 | 2 |'), [{tag:'p', children:['A: 1; B: 2']}]);
});
test('keep ordinary pipes', () => assert.equal(parse('| abc')[0].children[0], '| abc'));
test('list kinds stay separate', () => assert.deepEqual(parse('- **A**\n1. B').map(x => x.tag), ['ul','ol']));
test('inline formatting and links', () => {
  const nodes = parse('*A* **B** [C](https://example.org)')[0].children;
  assert.deepEqual(nodes.filter(x => x.tag).map(x => x.tag), ['em','strong','a']);
  assert.equal(parse('[Note](file:///tmp/a)')[0].children[0], 'Note');
});
test('image or alt text', () => {
  assert.equal(parse('![A](https://example.org/a.jpg)')[0].tag, 'figure');
  assert.equal(parse('![B](a.webp)')[0].children[0], 'B');
});
test('UTF-8 byte budget', () => assert.throws(() => parse('雪'.repeat(22000)), /64 KiB/));
test('title required', () => assert.throws(() => build({title:' '}), /Title/));
const payload = build({title:'Notes', content:'One', token:'test-only'});
test('offline transport', async () => {
  const page = await send({payload, fetchImpl:async (_, options) => {
    assert.equal(options.body.get('access_token'), 'test-only');
    assert.equal(options.method, 'POST');
    return Response.json({ok:true,result:{path:'notes'}});
  }});
  assert.equal(page.url,'https://telegra.ph/notes');
});
test('never echo service response or request in errors', async () => {
  await assert.rejects(send({payload,fetchImpl:async () => Response.json({ok:false,error:'test-only'})}), /^Error: Page creation failed \(HTTP 200\)\.$/);
});
