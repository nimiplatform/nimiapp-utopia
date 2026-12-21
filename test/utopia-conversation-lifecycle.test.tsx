import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import type { NimiLocalAppClient } from '@nimiplatform/sdk';
import type { NimiLifeSpaceResident, NimiLifeSpaceSnapshot } from '@nimiplatform/sdk/app';
import type { AppConversationEntrySession } from '@nimiplatform/kit/features/chat/headless';

const { JSDOM } = createRequire(import.meta.url)('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://component.invalid', pretendToBeVisual: true });
for (const name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'Element', 'Node', 'NodeFilter', 'EventTarget', 'Event', 'CustomEvent', 'MutationObserver', 'getComputedStyle']) {
  Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
}
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const { act, StrictMode, useState } = await import('react');
const { createRoot } = await import('react-dom/client');
const { ResidentDetailAndDraft, activateFormalSessionFromDraft, createZeroSideEffectDraftState, editZeroSideEffectDraftText } = await import('../src/panels/ResidentDetailAndDraft.js');
const { HorizonTopBar } = await import('../src/panels/HorizonTopBar.js');
const { RelocationAndPackDrawer } = await import('../src/panels/RelocationAndPackDrawer.js');
type Draft = ReturnType<typeof createZeroSideEffectDraftState>;

function deferred() {
  let resolve!: () => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

const resident = { agentHandle: 'agent-test' as NimiLifeSpaceResident['agentHandle'], displayName: '伙伴', solitary: false };
const snapshot = { residents: [resident], sharedActivities: [], publicParticipation: true, habitat: { personalQuarter: { name: "私舍" } } } as unknown as NimiLifeSpaceSnapshot;
const client = {} as NimiLocalAppClient;

test('Resident details keep habitat controls, Home and a local draft without local partner access', async () => {
  const introductions: string[] = [];
  const intents: unknown[] = [];
  const home: unknown[] = [];
  const chatRequests: unknown[] = [];
  const partnerClient = {
    agents: {
      async getIntroduction({ agentHandle }: { agentHandle: string }) {
        introductions.push(agentHandle);
        return { worldName: '松林', questionTopics: [], voicePreviewUrl: 'https://example.invalid/voice' };
      },
    },
  } as unknown as NimiLocalAppClient;
  const initial = activateFormalSessionFromDraft(
    createZeroSideEffectDraftState(resident, '还没寄出的问候'), 'send-now', [resident],
  ).next;
  function Harness({ localAgents }: { localAgents: boolean }) {
    const [draft, setDraft] = useState<Draft | null>(initial);
    return (
      <ResidentDetailAndDraft
        client={partnerClient}
        localAgents={localAgents}
        snapshot={snapshot}
        busy={false}
        draftState={draft}
        onDraftStateChange={setDraft}
        onApplyIntent={async (intent) => { intents.push(intent); }}
        onOpenHomePartnerManagement={(input) => { home.push(input); }}
        onOpenPartnerConversation={(input) => { chatRequests.push(input); }}
        sessionFactory={() => { throw new Error('A local draft must never start a conversation'); }}
      />
    );
  }
  const root = createRoot(document.getElementById('root')!);
  const render = (localAgents: boolean) => act(async () => {
    root.render(<StrictMode><Harness localAgents={localAgents} /></StrictMode>);
  });
  try {
    await render(false);
    assert.deepEqual(introductions, []);
    assert.match(document.body.textContent!, /现在.*刚刚.*接下来/);
    assert.doesNotMatch(document.body.textContent!, /递句话|打开聊天应用|读取衣柜中|声线/);
    const input = document.querySelector<HTMLTextAreaElement>('#utopia-zero-side-effect-draft')!;
    assert.equal(input.value, '还没寄出的问候');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!;
      setter.call(input, '待寄草稿');
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    await act(async () => {
      input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
      document.querySelector<HTMLButtonElement>('[aria-label="设置 伙伴 安静独处"]')!.click();
      document.querySelector<HTMLButtonElement>('[aria-label="开启街巷串门与相约小聚"]')!.click();
      document.querySelector<HTMLButtonElement>('[aria-label="在 Home 管理 伙伴"]')!.click();
    });
    assert.deepEqual(intents, [
      { kind: 'set-solitude', agentHandle: resident.agentHandle, solitary: true },
      { kind: 'set-public-participation', enabled: false },
    ]);
    assert.deepEqual(home, [{ displayName: resident.displayName, conversationAnchorId: null }]);
    assert.deepEqual(chatRequests, []);
    assert.deepEqual(introductions, []);

    await render(true);
    assert.deepEqual(introductions, [resident.agentHandle]);
    assert.match(document.body.textContent!, /松林/);
    assert.match(document.body.textContent!, /递句话/);
    const open = Array.from(document.querySelectorAll('button')).find((button) => button.textContent === '打开聊天应用');
    assert.ok(open);
    assert.match(document.body.textContent!, /便签会作为草稿带到默认聊天应用，不会自动发送/);
    await act(async () => { open.click(); });
    assert.deepEqual(chatRequests, [{ agentHandle: resident.agentHandle, mountedAnchorId: null, draftText: '待寄草稿' }]);
    assert.equal(input.value, '待寄草稿');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!;
      setter.call(input, '  ');
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    assert.doesNotMatch(document.body.textContent!, /带到默认聊天应用/);
    await render(false);
    assert.doesNotMatch(document.body.textContent!, /松林|声线|递句话|打开聊天应用/);
  } finally {
    await act(async () => { root.unmount(); });
  }
});

for (const scenario of ['pending-remount', 'settled-while-hidden', 'rejected-while-hidden', 'edit-while-hidden', 'retype-while-hidden', 'replace-draft', 'hide-before-ready', 'manual-send']) {
  test(`Real React effects preserve one send across unmount/remount: ${scenario}`, async () => {
    const gate = deferred();
    const ready = deferred();
    const calls: { requestId: string; parts: unknown }[] = [];
    const sessions: { disposed: boolean; sends: number }[] = [];
    const factory = () => {
      const owner = { disposed: false, sends: 0 }; sessions.push(owner);
      return {
        getState: () => ({ status: 'ready', messages: [], activeTurnId: null, error: null }),
        observe: () => () => {},
        loadReferences: () => scenario === 'hide-before-ready' ? ready.promise : Promise.resolve(),
        selectReference: () => Promise.resolve(),
        send: async (req: { requestId: string; parts: unknown }) => {
          assert.equal(owner.disposed, false, 'dispatch used a disposed session');
          owner.sends++; calls.push(req);
          await gate.promise;
          assert.equal(owner.disposed, false, 'session disposed before the accepted send settled');
        },
        dispose: async () => { owner.disposed = true; },
      } as unknown as AppConversationEntrySession;
    };
    let visible!: (value: boolean) => void;
    let changeDraft!: (value: Draft | ((previous: Draft | null) => Draft | null)) => void;
    let current: Draft | null = null;
    const initial = createZeroSideEffectDraftState(resident, '你好');
    const activated = activateFormalSessionFromDraft(initial, scenario === 'manual-send' ? 'expand-history' : 'send-now', [resident]).next!;
    const operationId = activated.sendOperation?.requestId;
    function Harness() {
      const [shown, setShown] = useState(true);
      const [draft, setDraft] = useState<Draft | null>(activated);
      current = draft; visible = setShown; changeDraft = setDraft;
      return shown ? <ResidentDetailAndDraft client={client} localAgents={true} snapshot={snapshot} busy={false}
        draftState={draft} onDraftStateChange={setDraft} onApplyIntent={async () => {}} sessionFactory={factory} /> : null;
    }
    const root = createRoot(document.getElementById('root')!);
    try {
      await act(async () => { root.render(<StrictMode><Harness /></StrictMode>); });
      if (scenario === 'manual-send') {
        assert.equal(calls.length, 0, 'expanding history sent a message');
        await act(async () => { document.querySelector('form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); });
      }
      assert.equal(calls.length, scenario === 'hide-before-ready' ? 0 : 1);
      if (operationId && calls[0]) assert.equal(calls[0].requestId, operationId);
      await act(async () => { visible(false); });
      const dispatchOwner = sessions.find((session) => session.sends > 0);
      if (dispatchOwner) assert.equal(dispatchOwner.disposed, false);
      if (scenario === 'edit-while-hidden') await act(async () => { changeDraft((draft) => editZeroSideEffectDraftText(draft!, '下一条草稿')); });
      if (scenario === 'retype-while-hidden') await act(async () => {
        changeDraft((draft) => editZeroSideEffectDraftText(draft!, ''));
        changeDraft((draft) => editZeroSideEffectDraftText(draft!, '你好'));
      });
      if (scenario === 'replace-draft') await act(async () => { changeDraft(createZeroSideEffectDraftState(resident, '你好')); });
      if (scenario === 'rejected-while-hidden') await act(async () => { gate.reject(new Error('unknown delivery outcome')); });
      else if (scenario !== 'pending-remount' && scenario !== 'manual-send') await act(async () => { gate.resolve(); });
      if (scenario === 'hide-before-ready') await act(async () => { ready.resolve(); });
      await act(async () => { visible(true); });
      assert.equal(calls.length, 1, 'remount replayed the operation with a second send');
      assert.deepEqual(calls[0]?.parts, [{ kind: 'text', text: '你好' }]);
      if (scenario === 'pending-remount' || scenario === 'manual-send') await act(async () => { gate.resolve(); });
      assert.equal(calls.length, 1);
      const expected = scenario === 'edit-while-hidden' ? '下一条草稿' : ['rejected-while-hidden', 'replace-draft', 'retype-while-hidden'].includes(scenario) ? '你好' : '';
      assert.equal((current as Draft | null)?.text, expected);
      assert.equal((current as Draft | null)?.sendOperation, null);
      if (scenario === 'rejected-while-hidden') assert.match(document.body.textContent!, /消息未获确认/);
    } finally {
      await act(async () => { ready.resolve(); gate.resolve(); root.unmount(); });
    }
    assert.ok(sessions.every((owner) => owner.disposed), 'session leaked after completion and unmount');
  });
}

test('Bootstrap failure settles sendOperation, preserves draft text, and reconnects without auto-resending', async () => {
  let failBootstrap = true;
  const calls: { requestId: string; parts: unknown }[] = [];
  const sessions: { disposed: boolean }[] = [];
  const factory = () => {
    const owner = { disposed: false };
    sessions.push(owner);
    return {
      getState: () => ({ status: 'ready', messages: [], activeTurnId: null, error: null }),
      observe: () => () => {},
      loadReferences: async () => {
        if (failBootstrap) throw new Error('home offline');
      },
      selectReference: async () => {},
      send: async (req: { requestId: string; parts: unknown }) => { calls.push(req); },
      dispose: async () => { owner.disposed = true; },
    } as unknown as AppConversationEntrySession;
  };

  let visible!: (value: boolean) => void;
  let current: Draft | null = null;
  const activated = activateFormalSessionFromDraft(createZeroSideEffectDraftState(resident, '保留我的草稿'), 'send-now', [resident]).next!;
  function Harness() {
    const [shown, setShown] = useState(true);
    const [draft, setDraft] = useState<Draft | null>(activated);
    current = draft;
    visible = setShown;
    return shown ? (
      <ResidentDetailAndDraft
        client={client}
        localAgents={true}
        snapshot={snapshot}
        busy={false}
        draftState={draft}
        onDraftStateChange={setDraft}
        onApplyIntent={async () => {}}
        onOpenPartnerConversation={async () => true}
        sessionFactory={factory}
      />
    ) : null;
  }

  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => { root.render(<StrictMode><Harness /></StrictMode>); });
    assert.equal(calls.length, 0);
    assert.equal((current as Draft | null)?.text, '保留我的草稿');
    assert.match(document.querySelector('.utopia-formal-chat-box')!.textContent!, /作为草稿带到默认聊天应用，不会自动发送/);
    assert.equal((current as Draft | null)?.sendOperation, null, 'bootstrap failure must settle sendOperation');
    assert.doesNotMatch(document.body.textContent!, /发送中…/, 'button must not stay stuck in sending state');

    // Remounting after recovery must NOT auto-fire the previously failed sendOperation
    failBootstrap = false;
    await act(async () => { visible(false); });
    await act(async () => { visible(true); });
    assert.equal(calls.length, 0, 'remount after bootstrap failure must not auto-send');

    // Explicit submit now succeeds cleanly once
    await act(async () => {
      document.querySelector('form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    });
    assert.equal(calls.length, 1);
    assert.equal((current as Draft | null)?.text, '');
    assert.doesNotMatch(document.querySelector('.utopia-formal-chat-box')!.textContent!, /带到默认聊天应用/);
  } finally {
    await act(async () => { root.unmount(); });
  }
  assert.ok(sessions.every((owner) => owner.disposed));
});

test('Non-throwing Kit session failed/stale state settles sendOperation, hides false ready text, and exposes retry button', async () => {
  let mode: 'failed' | 'stale' | 'ready' = 'failed';
  const calls: { requestId: string; parts: unknown }[] = [];
  const sessions: { disposed: boolean }[] = [];

  const factory = () => {
    const owner = { disposed: false };
    sessions.push(owner);
    let currentState = {
      status: 'loading' as 'loading' | 'failed' | 'stale' | 'ready',
      messages: [],
      activeTurnId: null,
      error: null as string | null,
    };
    const listeners = new Set<(s: typeof currentState) => void>();
    const publish = (next: typeof currentState) => {
      currentState = next;
      for (const fn of listeners) fn(currentState);
    };
    return {
      getState: () => currentState,
      observe: (fn: (s: typeof currentState) => void) => {
        listeners.add(fn);
        return () => { listeners.delete(fn); };
      },
      loadReferences: async () => {
        if (mode === 'failed') {
          // Real Kit behavior: resolves normally while publishing failed state!
          publish({ status: 'failed', messages: [], activeTurnId: null, error: '无法读取伙伴会话引用' });
        }
      },
      selectReference: async () => {
        if (mode === 'stale') {
          publish({ status: 'stale', messages: [], activeTurnId: null, error: '伙伴引用已过期，请刷新' });
          return;
        }
        publish({ status: 'ready', messages: [], activeTurnId: null, error: null });
      },
      send: async (req: { requestId: string; parts: unknown }) => { calls.push(req); },
      dispose: async () => { owner.disposed = true; },
    } as unknown as AppConversationEntrySession;
  };

  let current: Draft | null = null;
  const activated = activateFormalSessionFromDraft(
    createZeroSideEffectDraftState(resident, '你好呀'),
    'send-now',
    [resident],
  ).next!;

  function Harness() {
    const [draft, setDraft] = useState<Draft | null>(activated);
    current = draft;
    return (
      <ResidentDetailAndDraft
        client={client}
        localAgents={true}
        snapshot={snapshot}
        busy={false}
        draftState={draft}
        onDraftStateChange={setDraft}
        onApplyIntent={async () => {}}
        sessionFactory={factory}
      />
    );
  }

  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => { root.render(<StrictMode><Harness /></StrictMode>); });
    assert.equal(calls.length, 0);
    assert.equal((current as Draft | null)?.sendOperation, null, 'failed session state must settle pending sendOperation');
    assert.equal((current as Draft | null)?.text, '你好呀');
    assert.doesNotMatch(document.body.textContent!, /正式对话已连接/);
    assert.match(document.body.textContent!, /对话未就绪，可点击上方重试/);

    const retryBtn1 = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('重试连接'));
    assert.ok(retryBtn1, 'failed non-throwing session must render 重试连接 button');

    // Switch to 'stale' on selectReference and click retry
    mode = 'stale';
    await act(async () => { retryBtn1.click(); });
    assert.doesNotMatch(document.body.textContent!, /正式对话已连接/);
    const retryBtn2 = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('重试连接'));
    assert.ok(retryBtn2, 'stale non-throwing session must also render 重试连接 button');

    // Switch to 'ready' and click retry -> now connects cleanly!
    mode = 'ready';
    await act(async () => { retryBtn2.click(); });
    assert.match(document.body.textContent!, /正式对话已连接/);
  } finally {
    await act(async () => { root.unmount(); });
  }
  assert.ok(sessions.every((owner) => owner.disposed));
});

test('Doorstep formal conversation surfaces actionable alerts for missing model and insufficient capacity turn failures', async () => {
  const scenarios = [
    {
      reasonCode: 'AI_MODEL_NOT_READY',
      expected: /缺少合适的可用模型.*在 Home 管理/,
    },
    {
      reasonCode: 'context_capacity_exceeded',
      expected: /模型容量不足或请求受限.*在 Home 管理/,
    },
    {
      reasonCode: 'RESOURCE_EXHAUSTED',
      expected: /模型容量不足或请求受限.*在 Home 管理/,
    },
  ] as const;

  for (const item of scenarios) {
    const sessions: { disposed: boolean }[] = [];
    const factory = () => {
      const owner = { disposed: false };
      sessions.push(owner);
      const state = {
        status: 'ready' as const,
        messages: [
          { id: 'u1', role: 'user', text: '早安', status: 'complete' },
          { id: 'canonical-turn:t1', role: 'assistant', text: '', status: 'error' },
        ],
        activeTurnId: null,
        error: null,
        actionError: null,
        lastTurnFailure: {
          turnId: 't1',
          reasonCode: item.reasonCode,
          canRegenerate: true,
          hasReply: false,
        },
      };
      return {
        getState: () => state,
        observe: () => () => {},
        loadReferences: async () => {},
        selectReference: async () => {},
        send: async () => {},
        dispose: async () => { owner.disposed = true; },
      } as unknown as AppConversationEntrySession;
    };

    const activated = activateFormalSessionFromDraft(
      createZeroSideEffectDraftState(resident, '继续聊聊'),
      'expand-history',
      [resident],
    ).next!;

    const root = createRoot(document.getElementById('root')!);
    try {
      await act(async () => {
        root.render(
          <StrictMode>
            <ResidentDetailAndDraft
              client={client}
              localAgents={true}
              snapshot={snapshot}
              busy={false}
              draftState={activated}
              onDraftStateChange={() => {}}
              onApplyIntent={async () => {}}
              sessionFactory={factory}
            />
          </StrictMode>,
        );
      });
      const chatBox = document.querySelector('.utopia-formal-chat-box')!;
      assert.match(chatBox.textContent!, item.expected, `expected actionable alert for ${item.reasonCode}`);
      const renderedItems = chatBox.querySelectorAll('.utopia-chat-msg');
      assert.equal(renderedItems.length, 1, 'empty partial-error assistant row must not render a blank bubble');
      assert.match(renderedItems[0]!.textContent!, /早安/);
    } finally {
      await act(async () => { root.unmount(); });
    }
    assert.ok(sessions.every((owner) => owner.disposed));
  }
});

test('HorizonTopBar inline quick-dial confirmation and RelocationAndPackDrawer verified-usage guard & timezone disclosure', async (t) => {
  const { default: fs } = await import('node:fs/promises');
  const { default: path } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { validateUtopiaBundleParts, parseAndValidateUtopiaZip } = await import('../src/domain/bundle-validator.js');

  const testDir = path.dirname(fileURLToPath(import.meta.url));
  const seasideDir = path.resolve(testDir, '../public/builtin-packs/seaside-island');
  const rawManifest = JSON.parse(await fs.readFile(path.join(seasideDir, 'manifest.json'), 'utf8'));
  const rawHabitat = JSON.parse(await fs.readFile(path.join(seasideDir, 'habitat.json'), 'utf8'));
  const rawStage = JSON.parse(await fs.readFile(path.join(seasideDir, 'stage.json'), 'utf8'));
  const rawAssets = new Map<string, Uint8Array>();
  for (const name of await fs.readdir(path.join(seasideDir, 'assets'))) {
    rawAssets.set(`assets/${name}`, new Uint8Array(await fs.readFile(path.join(seasideDir, 'assets', name))));
  }
  const validatedSeaside = await validateUtopiaBundleParts({
    rawManifest,
    rawHabitat,
    rawStage,
    rawAssets,
    allowBuiltinNamespace: true,
  });
  const seasidePack = {
    source: 'builtin' as const,
    slug: 'seaside-island',
    manifest: validatedSeaside.manifest,
    habitat: validatedSeaside.habitat,
    stage: validatedSeaside.stage,
    contentDigest: validatedSeaside.contentDigest,
    installedAt: 'builtin',
    assetRoot: null,
    assetPaths: Array.from(validatedSeaside.assets.keys()),
  };

  const sampleBytes = new Uint8Array(await fs.readFile(path.resolve(testDir, '../public/samples/creator.autumn-farm.utopia')));
  const validatedSample = await parseAndValidateUtopiaZip(sampleBytes);
  const importedPack = {
    source: 'imported' as const,
    manifest: validatedSample.manifest,
    habitat: validatedSample.habitat,
    stage: validatedSample.stage,
    contentDigest: validatedSample.contentDigest,
    installedAt: '2026-11-15T09:00:00Z',
    assetRoot: 'bundles/content/00000000-0000-4000-8000-000000000001',
    assetPaths: Array.from(validatedSample.assets.keys()),
  };

  const tidePool = seasidePack.habitat.places.find((p) => p.openWhen.length > 0)!;
  const activeCompanion = {
    agentHandle: 'agent-tide' as NimiLifeSpaceResident['agentHandle'],
    displayName: '阿潮',
    solitary: false,
    current: {
      activityRef: 'act-tide',
      kind: 'explore',
      summary: '观察寄居蟹',
      placeId: tidePool.id,
      progress: 40,
      interaction: false,
    },
  } as unknown as NimiLifeSpaceResident;

  const utcSnapshot = {
    revision: 'rev-utc',
    observedAt: { seconds: '1794744600', nanos: 0 },
    habitatActivationId: 'act-utc',
    contentDigest: seasidePack.contentDigest,
    timezone: 'UTC',
    publicParticipation: true,
    habitat: seasidePack.habitat,
    parameterValues: {
      ...Object.fromEntries(seasidePack.habitat.parameters.map((p) => [p.key, p.defaultValue])),
      tide: 'low-tide',
    },
    openPlaceIds: seasidePack.habitat.places.map((p) => p.id),
    activeEvents: [],
    residents: [activeCompanion],
    occupancy: [{ placeId: tidePool.id, agentHandles: [activeCompanion.agentHandle] }],
    sharedActivities: [],
  } as unknown as NimiLifeSpaceSnapshot;

  const quickCalls: Array<{ key: string; value: string; revision: string }> = [];
  const relocateIntents: unknown[] = [];
  const relocationRevisions: string[] = [];
  const findButton = (text: string) => Array.from(document.body.querySelectorAll('button'))
    .find((button) => button.textContent?.trim() === text);
  const refreshed = { ...utcSnapshot, revision: '2', residents: [{ ...activeCompanion, displayName: '新伙伴' }] };

  const stubStorage = {
    json: {
      readJson: async () => ({
        value: {
          schemaVersion: '2.0',
          bundles: [
            {
              manifest: importedPack.manifest,
              habitat: importedPack.habitat,
              stage: importedPack.stage,
              contentDigest: importedPack.contentDigest,
              installedAt: importedPack.installedAt,
              assetRoot: importedPack.assetRoot,
              assetPaths: importedPack.assetPaths,
            },
          ],
        },
        sizeBytes: 128,
      }) as never,
      writeJson: async () => ({ value: null, sizeBytes: 4 }) as never,
    },
    assets: {
      list: async () => ({ assets: [], nextCursor: '' }),
      read: async () => ({ asset: {} as never, range: { offset: 0, length: 0, totalSize: 0 }, body: new Uint8Array(0) }) as never,
      write: async () => ({}) as never,
      move: async () => ({}) as never,
      remove: async () => ({ removed: true }),
    },
  };

  const root = createRoot(document.getElementById('root')!);
  try {
    // 1. HorizonTopBar warning pill requires inline confirmation before firing onQuickCycleParameter
    const renderBar = (snapshot: NimiLifeSpaceSnapshot) => act(async () => {
      root.render(
        <StrictMode>
          <HorizonTopBar
            snapshot={snapshot}
            daypart="day"
            nowMs={1794744600_000}
            frozen={false}
            audioMuted={true}
            hasAudioTrack={false}
            sidebarCollapsed={false}
            onQuickCycleParameter={(key, value, revision) => quickCalls.push({ key, value, revision })}
            onToggleAudioMute={() => {}}
            onOpenTuner={() => {}}
            onOpenPackLibrary={() => {}}
            onToggleSidebar={() => {}}
            onRetryRefresh={() => {}}
          />
        </StrictMode>,
      );
    });
    await renderBar(utcSnapshot);
    const warnPill = document.querySelector<HTMLButtonElement>('.utopia-horizon-pill.has-impact-warn');
    assert.ok(warnPill, 'Quick-dial pill with companion interruption must render warning badge');
    assert.match(warnPill.textContent ?? '', /将打断1人/);
    await act(async () => { warnPill.click(); });
    assert.equal(quickCalls.length, 0, 'Clicking warning pill must open inline confirmation before mutating');
    assert.match(document.body.textContent ?? '', /中断 阿潮 当前活动/);
    await t.test('A change to the affected residents invalidates the confirmation at the same settings revision', async () => {
      const oldConfirmation = findButton('确认切换')!;
      await renderBar({ ...utcSnapshot, residents: [{ ...activeCompanion, agentHandle: 'replacement' as NimiLifeSpaceResident['agentHandle'] }] });
      assert.equal(findButton('确认切换'), undefined);
      await act(async () => { oldConfirmation.click(); });
      assert.equal(quickCalls.length, 0);
      await renderBar(utcSnapshot);
      await act(async () => { warnPill.click(); });
    });
    await t.test('Quick switching requires a fresh review after the space revision changes', async () => {
      const oldConfirmation = findButton('确认切换');
      assert.ok(oldConfirmation);
      await renderBar(refreshed);
      assert.equal(findButton('确认切换'), undefined);
      assert.match(document.body.textContent ?? '', /住地已更新/);
      await act(async () => { oldConfirmation.click(); });
      assert.equal(quickCalls.length, 0);
      await act(async () => { warnPill.click(); });
      assert.match(document.body.textContent ?? '', /中断 新伙伴 当前活动/);
      await renderBar({ ...refreshed, observedAt: { seconds: '1794744615', nanos: 0 } });
      await act(async () => { findButton('确认切换')!.click(); });
      assert.deepEqual(quickCalls, [{ key: 'tide', value: 'high-tide', revision: '2' }]);
    });

    // 2. RelocationAndPackDrawer disables removal when snapshot is null
    await act(async () => {
      root.render(
        <StrictMode>
          <RelocationAndPackDrawer
            open={true}
            onClose={() => {}}
            snapshot={null}
            packs={[seasidePack, importedPack]}
            previewUrls={{}}
            storagePort={stubStorage}
            busy={false}
            onPacksChanged={async () => {}}
            onExecuteRelocation={async () => true}
          />
        </StrictMode>,
      );
    });
    const removeWithoutSnapBtn = Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.trim() === '移除');
    assert.ok(removeWithoutSnapBtn, 'Imported pack card must render 移除 button');
    assert.equal(removeWithoutSnapBtn.disabled, true, '移除 button must be disabled when snapshot is unavailable');
    assert.equal(removeWithoutSnapBtn.getAttribute('title'), '需先连接住地并确认使用状态，才能移除本地包');

    // 3. RelocationAndPackDrawer visibly discloses UTC -> local timezone update and respects unchecking
    const originalDtf = Intl.DateTimeFormat;
    Intl.DateTimeFormat = Object.assign(
      function (...args: Parameters<typeof originalDtf>) {
        const inst = new originalDtf(...args);
        if (!args[1]?.timeZone) {
          const baseOpts = inst.resolvedOptions();
          return Object.assign(inst, {
            resolvedOptions: () => ({ ...baseOpts, timeZone: 'Asia/Shanghai' }),
          });
        }
        return inst;
      },
      { supportedLocalesOf: originalDtf.supportedLocalesOf },
    ) as unknown as typeof Intl.DateTimeFormat;

    try {
      const renderDrawer = (snapshot: NimiLifeSpaceSnapshot) => act(async () => {
        root.render(
          <StrictMode>
            <RelocationAndPackDrawer
              open={true}
              onClose={() => {}}
              snapshot={snapshot}
              packs={[seasidePack, importedPack]}
              previewUrls={{}}
              storagePort={stubStorage}
              busy={false}
              onPacksChanged={async () => {}}
              onExecuteRelocation={async (intent, revision) => {
                relocateIntents.push(intent);
                relocationRevisions.push(revision);
                return false;
              }}
            />
          </StrictMode>,
        );
      });
      await renderDrawer(utcSnapshot);
      const prepareBtn = findButton('展卷迁居');
      assert.ok(prepareBtn, 'Non-active pack card must render relocation trigger');
      await act(async () => { prepareBtn.click(); });
      assert.match(document.body.textContent!, /提交迁居时的实际安排.*进行中的小聚将结束.*邀约和约定都会取消/);
      await t.test('A stale move cannot be confirmed after a space refresh', async () => {
        const oldConfirmation = findButton('确认迁入此洞天');
        assert.ok(oldConfirmation);
        await renderDrawer(refreshed);
        assert.equal(findButton('确认迁入此洞天'), undefined);
        assert.match(document.body.textContent ?? '', /住地已更新/);
        await act(async () => { oldConfirmation.click(); });
        assert.equal(relocateIntents.length, 0);
        await act(async () => { findButton('展卷迁居')!.click(); });
      });
      assert.match(document.body.textContent ?? '', /同步将账户住地时区从 UTC 更新为本机时区/);
      const tzCheckbox = document.body.querySelector<HTMLInputElement>('.utopia-relocate-tz-option input[type="checkbox"]');
      assert.ok(tzCheckbox);
      assert.equal(tzCheckbox.checked, true);

      const confirmRelocateBtn = Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.includes('确认迁入此洞天'));
      assert.ok(confirmRelocateBtn);
      await act(async () => {
        confirmRelocateBtn.click();
        await t.waitFor(() => assert.equal(relocateIntents.length, 1));
      });
      assert.equal((relocateIntents[0] as { timezone?: string }).timezone, 'Asia/Shanghai');

      await act(async () => { tzCheckbox.click(); });
      assert.equal(tzCheckbox.checked, false);
      await act(async () => {
        confirmRelocateBtn.click();
        await t.waitFor(() => assert.equal(relocateIntents.length, 2));
      });
      assert.equal('timezone' in (relocateIntents[1] as Record<string, unknown>), false);
      assert.deepEqual(relocationRevisions, ['2', '2']);

      await t.test('New shared activity while the imported pack is being checked fences the pending move', async () => {
        const started = deferred();
        const resume = deferred();
        const readIndex = stubStorage.json.readJson;
        stubStorage.json.readJson = async () => {
          started.resolve();
          await resume.promise;
          return readIndex();
        };
        await act(async () => { confirmRelocateBtn.click(); });
        await started.promise;
        const activity = {
          activityRef: 'new-shared', state: 'accepted',
          initiatorHandle: activeCompanion.agentHandle, recipientHandle: 'other',
          activityLabel: '散步', placeLabel: '海滩',
        } as unknown as NimiLifeSpaceSnapshot['sharedActivities'][number];
        await renderDrawer({ ...refreshed, sharedActivities: [activity] });
        await act(async () => { resume.resolve(); });
        await t.waitFor(() => assert.ok(findButton('展卷迁居') && !findButton('展卷迁居')!.disabled));
        assert.deepEqual(relocationRevisions, ['2', '2']);
        assert.equal(findButton('确认迁入此洞天'), undefined);
        await act(async () => { findButton('展卷迁居')!.click(); });
        await renderDrawer({ ...refreshed, sharedActivities: [activity], observedAt: { seconds: '1794744615', nanos: 0 } });
        assert.ok(findButton('确认迁入此洞天'));
        assert.match(document.body.textContent!, /提交迁居时的实际安排.*约定都会取消.*散步/);
        await renderDrawer({ ...refreshed, sharedActivities: [{ ...activity, state: 'active' }] });
        assert.equal(findButton('确认迁入此洞天'), undefined);
      });
    } finally {
      Intl.DateTimeFormat = originalDtf;
    }
  } finally {
    await act(async () => { root.unmount(); });
  }
});

test.after(() => { dom.window.close(); });
