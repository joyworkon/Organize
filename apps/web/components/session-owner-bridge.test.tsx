// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { useNoteListSession } from "@/lib/notes/list-position";
import { SessionOwnerBridge } from "./session-owner-bridge";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  subscribe: vi.fn(),
  rebindOwner: vi.fn(),
  clearForSignOut: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { getSession: mocks.getSession, onAuthStateChange: mocks.subscribe } }),
}));
vi.mock("@/lib/notes/open-tabs-store", () => ({ useOpenTabsStore: { getState: () => mocks } }));
vi.mock("@/lib/search/recent-searches", () => ({
  bindRecentSearchesOwner: vi.fn(), unbindRecentSearchesOwner: vi.fn(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  useNoteListSession.setState({ current: undefined });
  vi.clearAllMocks();
});

it.each(["SIGNED_OUT", "SIGNED_IN"] as const)("慢启动的旧会话不能盖过 %s，退出或换人后缓存归属保持一致", async (event) => {
  let finish!: (value: unknown) => void;
  mocks.getSession.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  mocks.subscribe.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  const root = createRoot(document.createElement("div"));
  try {
    await act(async () => root.render(<SessionOwnerBridge />));
    const emit = mocks.subscribe.mock.calls[0][0];
    const initial = { user: { id: "previous" } };
    const signedIn = event === "SIGNED_IN";
    await act(async () => emit(event, signedIn ? { user: { id: "current" } } : null));
    await act(async () => finish({ data: { session: initial } }));
    expect(useNoteListSession.getState().current).toEqual(signedIn ? { ownerId: "current" } : null);
    await act(async () => emit("INITIAL_SESSION", initial));
    expect(mocks.rebindOwner).not.toHaveBeenCalledWith("previous");
    expect(useNoteListSession.getState().current).toEqual(signedIn ? { ownerId: "current" } : null);
  } finally {
    act(() => root.unmount());
  }
});
