/**
 * 067 空房间播种协议。DB 有快照时，在租约胜者播种或收到对端内容前锁编辑。
 * “房间为空”按 Y.XmlFragment 是否有节点判断，已同步的空段落也是有效内容。
 * grant 只允许写入一次，wait 重试可跨过服务端的 8 秒租期；deny 不是播种许可，
 * 文档仍空时继续等同步并提示。内容到达即退出仲裁，后续编辑/重连不重复播种。
 */
export interface CollabSeedEditorLike {
  /** 房间文档是否为空（每次读取取实时值） */
  readonly isEmpty: boolean;
  readonly isDestroyed: boolean;
  /** 播种写入：emitUpdate=false 对应 setContent 第二参（不产生 onUpdate/保存） */
  setContent(content: Record<string, unknown>, emitUpdate: boolean): void;
  /** 订阅/退订文档更新（远端同步与本地输入都会触发） */
  onUpdate(fn: () => void): void;
  offUpdate(fn: () => void): void;
}

export interface CollabSeedProviderLike {
  readonly isSynced: boolean;
  onSynced(fn: () => void): void;
  offSynced(fn: () => void): void;
  onStateless(fn: (message: { payload: string }) => void): void;
  offStateless(fn: (message: { payload: string }) => void): void;
  sendStateless(payload: string): void;
}

export interface CollabSeedCallbacks {
  /** 阻塞态变化：true = 播种未定形（DB 有内容 + 房间还空） */
  onBlockedChange(blocked: boolean): void;
  /** deny 后观察窗内内容仍未到达：UI 提示刷新（笔记内容没有丢失） */
  onDenyTimeout(): void;
}

export interface CollabSeedControllerOptions {
  editor: CollabSeedEditorLike;
  provider: CollabSeedProviderLike;
  /** DB 加载时的原始内容快照；null = 空笔记（不阻塞、不申请） */
  seedContent: Record<string, unknown> | null;
  callbacks: CollabSeedCallbacks;
  /** 默认全局定时器；测试可注入 fake */
  timers?: {
    setTimeout(handler: () => void, timeoutMs: number): ReturnType<typeof setTimeout>;
    clearTimeout(handle: ReturnType<typeof setTimeout>): void;
  };
  /** seed-wait 重问次数上限（默认 4）与间隔（默认 2500ms） */
  waitRetryLimit?: number;
  waitRetryDelayMs?: number;
  /** deny 或重问封顶后等待内容到达的观察窗（默认 12000ms） */
  denyWatchDelayMs?: number;
}

export interface CollabSeedController {
  /** 解绑事件并清理定时器（对应原 effect cleanup，含阻塞态复位） */
  detach(): void;
}

export function createCollabSeedController(
  options: CollabSeedControllerOptions
): CollabSeedController {
  const { editor, provider, seedContent, callbacks } = options;
  const timers = options.timers ?? {
    setTimeout: (handler: () => void, timeoutMs: number) => setTimeout(handler, timeoutMs),
    clearTimeout: (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle),
  };
  const waitRetryLimit = options.waitRetryLimit ?? 4;
  const waitRetryDelayMs = options.waitRetryDelayMs ?? 2_500;
  const denyWatchDelayMs = options.denyWatchDelayMs ?? 12_000;

  let waits = 0;
  let finished = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let watchTimer: ReturnType<typeof setTimeout> | null = null;
  let watching = false;

  const cancelTimers = () => {
    if (retryTimer !== null) timers.clearTimeout(retryTimer);
    if (watchTimer !== null) timers.clearTimeout(watchTimer);
    retryTimer = watchTimer = null;
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    cancelTimers();
    provider.offSynced(onSynced);
    provider.offStateless(onStateless);
    editor.offUpdate(onDocUpdate);
    callbacks.onBlockedChange(false);
  };
  const requestSeed = () => {
    retryTimer = null;
    if (finished || editor.isDestroyed) return;
    if (!editor.isEmpty) return finish();
    if (provider.isSynced) provider.sendStateless(JSON.stringify({ t: "seed-req" }));
  };
  function onSynced() {
    cancelTimers();
    watching = false;
    waits = 0;
    requestSeed();
  }
  function onDocUpdate() {
    if (!finished && !editor.isDestroyed && !editor.isEmpty) finish();
  }
  function watchForContent() {
    if (watching) return;
    watching = true;
    cancelTimers();
    watchTimer = timers.setTimeout(() => {
      watchTimer = null;
      if (finished || editor.isDestroyed) return;
      if (!editor.isEmpty) finish();
      else callbacks.onDenyTimeout();
    }, denyWatchDelayMs);
  }
  function onStateless({ payload }: { payload: string }) {
    if (finished || editor.isDestroyed) return;
    let msg: { t?: string } | null;
    try {
      msg = JSON.parse(payload);
    } catch {
      return;
    }
    if (!editor.isEmpty) return finish();
    if (msg?.t === "seed-grant" && seedContent) {
      editor.setContent(seedContent, false);
      finish();
    } else if (msg?.t === "seed-wait" && retryTimer === null && !watching) {
      if (waits >= waitRetryLimit) return watchForContent();
      waits += 1;
      retryTimer = timers.setTimeout(requestSeed, waitRetryDelayMs);
    } else if (msg?.t === "seed-deny") {
      watchForContent();
    }
  }

  if (!seedContent || !editor.isEmpty) {
    callbacks.onBlockedChange(false);
    return { detach() {} };
  }
  callbacks.onBlockedChange(true);
  provider.onSynced(onSynced);
  provider.onStateless(onStateless);
  editor.onUpdate(onDocUpdate);
  if (provider.isSynced) onSynced();
  return { detach: finish };
}
