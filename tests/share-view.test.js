import test from 'node:test';
import assert from 'node:assert/strict';
import { initShareFeature } from '../editor/share.js';

function preview(t, query, createProjectFromShare) {
  const handlers = {};
  const confirm = { addEventListener: (type, fn) => { handlers[type] = fn; } };
  const shareButton = {
    disabled: false,
    addEventListener: (_, fn) => { handlers.share = fn; },
    setAttribute() {}, removeAttribute() {},
    classList: { remove() {} },
  };
  const window = {
    location: new URL('https://himais0giiiin.github.io/easy-bdc/editor/?' + query + '#preview'),
    history: { replaceState: (_, __, url) => { window.location = url; } },
  };
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.origin === window.location.origin) return new Response(null, { status: 404 });
    assert.equal(url.href, 'https://share.himais0giiiin.com/share/data/legacy1');
    return Response.json({ share: 'stored-share' });
  });
  const document = {
    getElementById: id => ({ shareImportConfirmBtn: confirm, shareBtn: shareButton })[id] ?? null,
    addEventListener() {},
  };
  globalThis.document = document;
  globalThis.window = window;
  t.after(() => { delete globalThis.document; delete globalThis.window; });

  const imported = [];
  const workspace = {};
  const storage = {
    importMinified: async encoded => { imported.push(encoded); return true; },
    exportText: () => '{"copy":true}',
    exportMinified: () => 'A'.repeat(17000),
  };
  const share = initShareFeature({ workspace, storage, createProjectFromShare });
  return { share, imported, window, confirm: () => handlers.click(), publish: () => handlers.share() };
}

test('an ID loads the share and editing creates a single copy without reimporting', async t => {
  const copies = [];
  const view = preview(t, 'shareId=legacy1&_v=version2', state => copies.push(state));
  assert.equal(await view.share.applySharedLayoutFromQuery(), true);
  assert.equal(view.share.isShareViewMode(), true);
  assert.deepEqual(view.imported, ['stored-share']);
  view.confirm();
  view.confirm();
  assert.deepEqual(copies, ['{"copy":true}']);
  assert.deepEqual(view.imported, ['stored-share']);
  assert.equal(view.share.isShareViewMode(), false);
  assert.equal(view.window.location.search, '?_v=version2');
  assert.equal(view.window.location.hash, '#preview');
});

test('legacy inline links open and a failed copy keeps the read-only preview', async t => {
  let attempts = 0;
  const view = preview(t, 'share=legacy%2Bdata', () => {
    if (++attempts === 1) throw new Error('quota');
  });
  assert.equal(await view.share.applySharedLayoutFromQuery(), true);
  assert.deepEqual(view.imported, ['legacy+data']);
  assert.equal(globalThis.fetch.mock.callCount(), 0);

  view.confirm();
  assert.equal(view.share.isShareViewMode(), true);
  assert.equal(view.window.location.search, '?share=legacy%2Bdata');
  view.confirm();
  assert.equal(attempts, 2);
  assert.equal(view.share.isShareViewMode(), false);
});

test('a large project uses a shortener that supports fetching by ID', async t => {
  const view = preview(t, '', () => {});
  const origins = [];
  globalThis.fetch.mock.mockImplementation(async endpoint => {
    const { origin } = new URL(endpoint);
    origins.push(origin);
    return Response.json(origin === view.window.location.origin
      ? { url: origin + '/legacy1' }
      : { url: origin + '/newShare', shareId: 'newShare' });
  });
  await view.publish();
  assert.deepEqual(origins, [view.window.location.origin, 'https://share.himais0giiiin.com']);
});
