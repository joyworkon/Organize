import { describe, expect, it } from "vitest";
import { BACKUP_TABLES, inspectBackupV2 } from "./schema";
import { prepareRestorePayload } from "./restore";
import { earlyVersions, historicalVersions, historyFile } from "./history-fixture";

describe.each([...earlyVersions, ...historicalVersions])("历史备份 v$version · $tables.length 张表", (shape) => {
  it.each([false, true])("有内容 %s，预检不改原件，二次预检和重映射不丢表", (filled) => {
    const raw = historyFile(shape, filled);
    const before = JSON.stringify(raw);
    Object.freeze(raw.data);
    Object.freeze(raw.manifest.counts);
    const result = inspectBackupV2(raw);
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    expect(JSON.stringify(raw)).toEqual(before);
    expect(result.backup.version).toBe(shape.version);
    expect(inspectBackupV2(before)).toEqual(result);
    expect(inspectBackupV2(JSON.stringify(result.backup))).toEqual(result);
    const { data } = prepareRestorePayload(result.backup);
    for (const table of BACKUP_TABLES) {
      const rows = raw.data[table] ?? [];
      expect(result.backup.data[table]).toEqual(rows);
      expect(result.backup.manifest.counts[table]).toBe(rows.length);
      expect(data[table]).toHaveLength(rows.length);
    }
    if (filled) {
      expect(data.notes[0].id).not.toBe(raw.data.notes[0].id);
      expect(data.note_tags[0]).toEqual({ note_id: data.notes[0].id, tag_id: data.tags[0].id });
    }
  });

  it("已收录的每张表单缺数据、单缺计数或数目不符都应拒绝", () => {
    for (const table of shape.tables) {
      const noData = historyFile(shape, false);
      delete noData.data[table];
      expect(inspectBackupV2(noData).ok, "data." + table).toBe(false);
      const noCount = historyFile(shape, false);
      delete noCount.manifest.counts[table];
      expect(inspectBackupV2(noCount).ok, "counts." + table).toBe(false);
      const wrong = historyFile(shape, false);
      wrong.manifest.counts[table] = 1;
      expect(inspectBackupV2(wrong).ok, "wrong." + table).toBe(false);
    }
  });
});

it.each(historicalVersions)("v$version 缺少本版原有表及计数不能被当作旧文件", (shape) => {
  const raw = historyFile(shape, false);
  // v2 的两张数据库表同时新增，v3 最初即有五张工作台表。
  const required = shape.version === 3 ? "task_templates" : shape.tables.at(-1)!;
  delete raw.data[required];
  delete raw.manifest.counts[required];
  expect(inspectBackupV2(raw).ok).toBe(false);
});

it("早期 v2、v3 不能跳过中间已出现的表，不能吞掉新版表中的非空数据", () => {
  for (const [shape, required] of [[historicalVersions[0], "synced_blocks"], [historicalVersions[1], "countdown_days"]] as const) {
    const raw = historyFile(shape, false);
    delete raw.data[required];
    delete raw.manifest.counts[required];
    expect(inspectBackupV2(raw).ok).toBe(false);
  }
  const raw = historyFile(earlyVersions[0], false);
  raw.manifest.counts.canvas_documents = 1;
  expect(inspectBackupV2(raw).ok).toBe(false);
  delete raw.manifest.counts.canvas_documents;
  raw.data.canvas_documents = [{ title: "损坏的画布" }];
  expect(inspectBackupV2(raw).ok).toBe(false);
});
