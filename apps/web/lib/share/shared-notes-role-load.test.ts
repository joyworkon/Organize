import { describe, expect, it } from "vitest";

import {
  loadSharedNoteRoles,
  resolveSharedNoteRole,
  sharedNotesRoleLoadError,
  SHARED_NOTE_ROLE_UNVERIFIED_LABEL,
  SHARED_NOTES_ROLE_LOAD_ERROR_MESSAGE,
} from "./shared-notes-role-load";

describe("resolveSharedNoteRole", () => {
  it("成功返回 owner 时原样采用且标为已验证", () => {
    expect(resolveSharedNoteRole({ data: "owner", error: null })).toEqual({
      myRole: "owner",
      roleUnverified: false,
    });
  });

  it("成功返回 editor 时原样采用且标为已验证", () => {
    expect(resolveSharedNoteRole({ data: "editor", error: null })).toEqual({
      myRole: "editor",
      roleUnverified: false,
    });
  });

  it("error 真值时安全兜底 viewer 并标为未验证", () => {
    expect(
      resolveSharedNoteRole({ data: "editor", error: { message: "permission denied" } })
    ).toEqual({ myRole: "viewer", roleUnverified: true });
  });

  it("data 为 null 即使没有 error 也标为未验证", () => {
    expect(resolveSharedNoteRole({ data: null, error: null })).toEqual({
      myRole: "viewer",
      roleUnverified: true,
    });
  });

  it("非法字符串角色按未验证处理", () => {
    expect(resolveSharedNoteRole({ data: "superadmin", error: null })).toEqual({
      myRole: "viewer",
      roleUnverified: true,
    });
  });

  it("抛出的异常对象作为 error 传入时同样兜底 viewer", () => {
    expect(resolveSharedNoteRole({ data: null, error: new Error("network down") })).toEqual({
      myRole: "viewer",
      roleUnverified: true,
    });
  });
});

describe("sharedNotesRoleLoadError", () => {
  it("任一条目未验证时返回统一提示", () => {
    expect(
      sharedNotesRoleLoadError([{ roleUnverified: false }, { roleUnverified: true }])
    ).toBe(SHARED_NOTES_ROLE_LOAD_ERROR_MESSAGE);
  });

  it("全部已验证时返回 null", () => {
    expect(
      sharedNotesRoleLoadError([{ roleUnverified: false }, { roleUnverified: false }])
    ).toBeNull();
  });

  it("空数组返回 null", () => {
    expect(sharedNotesRoleLoadError([])).toBeNull();
  });
});

describe("SHARED_NOTE_ROLE_UNVERIFIED_LABEL", () => {
  it("未验证角标文案为「权限未加载」", () => {
    expect(SHARED_NOTE_ROLE_UNVERIFIED_LABEL).toBe("权限未加载");
  });
});

describe("loadSharedNoteRoles", () => {
  it("100 篇只请求一次，结果按 ID 对齐，缺失行及非法角色标记未验证", async () => {
    const ids = Array.from({ length: 100 }, (_, i) => String(i));
    const calls: string[] = [];
    const roles = await loadSharedNoteRoles(async (name, params) => {
      calls.push(name);
      expect(params).toEqual({ p_note_ids: ids });
      return { data: [{ note_id: "2", access_role: "editor" }, { note_id: "1", access_role: "other" }], error: null };
    }, ids);
    expect(calls).toEqual(["shared_note_roles"]);
    expect(roles[2]).toEqual({ myRole: "editor", roleUnverified: false });
    expect(roles[1]).toEqual({ myRole: "viewer", roleUnverified: true });
    expect(roles[0]).toEqual({ myRole: "viewer", roleUnverified: true });
  });

  it("仅缺少 104 时回退，旧库限制并发并保留逐条失败语义", async () => {
    let run = 0;
    let peak = 0;
    const ids = Array.from({ length: 101 }, (_, i) => String(i));
    const roles = await loadSharedNoteRoles(async (name, params) => {
      if (name === "shared_note_roles") return { data: null, error: { code: "PGRST202" } };
      run++;
      peak = Math.max(peak, run);
      await Promise.resolve();
      run--;
      if (params.p_resource_id === "5") throw new Error("断网");
      return { data: "editor", error: null };
    }, ids);
    expect(peak).toBeLessThanOrEqual(6);
    expect(roles[5]).toEqual({ myRole: "viewer", roleUnverified: true });
    expect(roles[100]).toEqual({ myRole: "editor", roleUnverified: false });
  });

  it("权限错误或断网不放大请求，按批次安全降级", async () => {
    let calls = 0;
    const roles = await loadSharedNoteRoles(async () => {
      if (++calls === 1) return { data: null, error: { code: "42501" } };
      throw new Error("断网");
    }, Array.from({ length: 101 }, (_, i) => String(i)));
    expect(calls).toBe(2);
    expect(roles).toHaveLength(101);
    expect(roles.every((r) => r.roleUnverified && r.myRole === "viewer")).toBe(true);
  });
});
