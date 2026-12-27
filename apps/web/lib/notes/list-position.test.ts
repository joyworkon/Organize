import { afterEach, describe, expect, it } from "vitest";
import { bindNoteListOwner, useNoteListSession } from "./list-position";

const session = () => useNoteListSession.getState().current;
const position = {
  search: "雨中散步", selectedTagIds: ["tag"], activeGroup: "park",
  view: "list" as const, sortBy: "title" as const, sortOrder: "asc" as const, limit: 120, scrollY: 720,
};

describe("列表位置只归属于当前会话", () => {
  afterEach(() => bindNoteListOwner(null));

  it("同一账号的令牌刷新保留位置，退出后即使重新登录本人也不会回显", () => {
    bindNoteListOwner("one");
    session()!.position = position;
    bindNoteListOwner("one");
    expect(session()?.position).toEqual(position);
    bindNoteListOwner(null);
    expect(session()).toBeNull();
    bindNoteListOwner("one");
    expect(session()?.position).toBeUndefined();
  });

  it("旧页晚到的滚动事件写不进另一个账号", () => {
    bindNoteListOwner("one");
    const previous = session()!;
    bindNoteListOwner("two");
    previous.position = position;
    expect(session()).toEqual({ ownerId: "two" });
    bindNoteListOwner("one");
    expect(session()?.position).toBeUndefined();
  });
});
