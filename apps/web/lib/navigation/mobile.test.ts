import { describe, expect, it } from "vitest";
import { collectionLocation, mobileCreateAction, mobileKeyboardOpen, mobileRoute, readMobileLocations } from "./mobile";

describe("mobile navigation routes", () => {
  it.each(["/tasks/calendar", "/tasks/countdown", "/tasks/lessons", "/tasks/search"])("keeps %s in the task workspace", (path) => {
    expect(mobileRoute(path)).toMatchObject({ section: "tasks", detail: false });
  });
  it.each(["/notes/a", "/library/a", "/tasks/a"])("gives %s its own detail toolbar", (path) => {
    expect(mobileRoute(path).detail).toBe(true);
  });
  it("recognizes the inline task detail without losing its collection", () => {
    const params = new URLSearchParams("scope=list&list=design&task=one");
    for (const page of ["/tasks", "/tasks/calendar"]) {
      expect(mobileRoute(page, params).detail).toBe(false);
      expect(mobileRoute(page, params, "one").detail).toBe(true);
      expect(mobileRoute(page, params, "two").detail).toBe(false);
    }
    expect(mobileRoute("/tasks/search", params, "one").detail).toBe(false);
    expect(collectionLocation("/tasks", params)).toBe("/tasks?scope=list&list=design");
    expect(params.get("task")).toBe("one");
  });
  it("maps the library memos view and legacy /memos to the memos section", () => {
    expect(mobileRoute("/library", new URLSearchParams("view=memos"))).toMatchObject({ section: "memos", title: "速记", detail: false });
    expect(mobileRoute("/memos")).toMatchObject({ section: "memos", title: "速记" });
    expect(mobileRoute("/library")).toMatchObject({ section: "library", title: "资料库" });
    expect(collectionLocation("/library", new URLSearchParams("view=memos"))).toBe("/library?view=memos");
    expect(mobileRoute("/library/item-1")).toMatchObject({ section: "library", detail: true });
  });
  it("does not accidentally classify similarly named routes", () => {
    expect(mobileRoute("/notes-archive").section).toBeNull();
    expect(mobileRoute("/tasks-old").section).toBeNull();
    expect(mobileRoute("/graph")).toMatchObject({ section: "notes", detail: false });
  });
  it("restores reading filters and uses explicit all-task scope on first visit", () => {
    expect(collectionLocation("/library", new URLSearchParams("status=reading&tags=design"))).toBe("/library?status=reading&tags=design");
    expect(collectionLocation("/tasks", new URLSearchParams())).toBe("/tasks?scope=all");
    expect(collectionLocation("/notes/one", new URLSearchParams())).toBeNull();
  });
});

describe("restoring mobile locations", () => {
  it("fails safely for corrupt or unavailable storage", () => {
    expect(readMobileLocations(null)).toEqual({});
    expect(readMobileLocations("{bad")).toEqual({});
    expect(readMobileLocations("[]")).toEqual({});
  });
  it("rejects external URLs, cross-section routes and details", () => {
    expect(readMobileLocations(JSON.stringify({ home: "//evil.test", library: "/\\evil.test", notes: "/notes/private-id", tasks: "/notes", memos: "javascript:alert(1)" }))).toEqual({});
  });
  it("retains the selected task list but removes a stale detail selection", () => {
    expect(readMobileLocations(JSON.stringify({ tasks: "/tasks?scope=list&list=design&task=old" }))).toEqual({ tasks: "/tasks?scope=list&list=design" });
  });
  it("阶段 C：速记返回到资料库视图；旧 /memos 位置经重定向仍可用", () => {
    expect(readMobileLocations(JSON.stringify({ memos: "/library?view=memos" }))).toEqual({ memos: "/library?view=memos" });
    expect(readMobileLocations(JSON.stringify({ memos: "/memos" }))).toEqual({ memos: "/memos" });
  });
});

describe("mobile keyboard detection", () => {
  it("recognizes a keyboard occupying the visible viewport", () => {
    expect(mobileKeyboardOpen(844, 500, 0, 1, true)).toBe(true);
  });
  it("does not confuse pinch zoom, browser chrome or an unfocused page with a keyboard", () => {
    expect(mobileKeyboardOpen(844, 500, 0, 2, true)).toBe(false);
    expect(mobileKeyboardOpen(844, 780, 0, 1, true)).toBe(false);
    expect(mobileKeyboardOpen(844, 500, 0, 1, false)).toBe(false);
    expect(mobileKeyboardOpen(844, 600, 150, 1, true)).toBe(false);
  });
});


describe("drawer shell route context", () => {
  it("labels the home and task tools without changing their return sections", () => {
    expect(mobileRoute("/")).toMatchObject({ title: "工作台", section: "home" });
    expect(mobileRoute("/tasks/calendar")).toMatchObject({ title: "日历", section: "tasks", detail: false });
    expect(mobileRoute("/tasks/countdown")).toMatchObject({ title: "倒数日", section: "tasks", detail: false });
    expect(mobileRoute("/tasks/lessons")).toMatchObject({ title: "经验", section: "tasks", detail: false });
    expect(mobileRoute("/lessons/one")).toMatchObject({ title: "经验", detail: true });
  });
  it("keeps collection and file views addressable without discarding their queries", () => {
    const params = new URLSearchParams("view=collections&collection=one&search=design");
    expect(mobileRoute("/library", params)).toMatchObject({ title: "集合", section: "library" });
    expect(collectionLocation("/library", params)).toBe("/library?view=collections&collection=one&search=design");
    expect(mobileRoute("/library", new URLSearchParams("view=files")).title).toBe("文件");
    expect(mobileRoute("/library", new URLSearchParams("view=memo"))).toMatchObject({ title: "速记", section: "memos" });
  });
  it("uses existing quick-add modes and leaves canvas creation to its own page", () => {
    expect(mobileCreateAction("/library", new URLSearchParams("view=reading"))).toEqual({ mode: "url", label: "保存链接" });
    expect(mobileCreateAction("/library", new URLSearchParams("view=memos"))).toEqual({ mode: "memo", label: "新建速记" });
    expect(mobileCreateAction("/notes")).toEqual({ mode: "note", label: "新建笔记" });
    expect(mobileCreateAction("/tasks/calendar")).toEqual({ mode: "calendar", label: "添加待办" });
    expect(mobileCreateAction("/tasks")).toEqual({ mode: "task", label: "添加待办" });
    expect(mobileCreateAction("/tasks/calendar", new URLSearchParams("scope=today"))?.mode).toBe("calendar");
    expect(mobileCreateAction("/tasks/lessons")?.mode).toBe("menu");
    expect(mobileCreateAction("/canvas")).toBeNull();
    expect(mobileCreateAction("/canvas/one")).toBeNull();
  });
});
