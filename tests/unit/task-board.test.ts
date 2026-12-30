import { test } from "node:test";
import assert from "node:assert/strict";
import { dateTime, dueLabel, fromDueInput, groupByDue, toDueInput } from "../../src/lib/tasks/board.ts";

const now = Date.parse("2026-12-30T09:00:00+07:00");
const at = (value: string) => ({ due_at: `${value}+07:00` });

test("groupByDue: ba nhóm, việc gấp trước, bỏ nhóm rỗng", () => {
  const groups = groupByDue([at("2027-01-12T10:00:00"), at("2026-12-30T17:00:00"), at("2026-12-29T09:00:00"), at("2026-12-28T09:00:00")], now);
  assert.deepEqual(groups.map((group) => [group.key, group.tasks.length]), [["overdue", 2], ["soon", 1], ["later", 1]]);
  assert.equal(groups[0].tasks[0].due_at, "2026-12-28T09:00:00+07:00");
  assert.equal(groupByDue([at("2027-01-02T09:00:00")], now)[0].key, "soon"); // đúng 72 giờ
  assert.equal(groupByDue([at("2027-01-02T09:01:00")], now)[0].key, "later");
  assert.deepEqual(groupByDue([], now), []);
});

test("dueLabel: trễ và giờ hẹn theo giờ Việt Nam", () => {
  const label = (value: string) => dueLabel(`${value}+07:00`, now);
  assert.equal(label("2026-12-28T08:00:00"), "Trễ 2 ngày");
  assert.equal(label("2026-12-30T04:00:00"), "Trễ 5 giờ");
  assert.equal(label("2026-12-30T08:59:30"), "Trễ 1 phút");
  assert.equal(label("2026-12-30T17:00:00"), "17:00 hôm nay");
  assert.equal(label("2026-12-31T20:00:00"), "20:00 ngày mai");
  assert.equal(label("2027-01-01T10:00:00"), "10:00 Th 6, 01/01");
  assert.equal(label("2027-01-03T10:00:00"), "10:00 CN, 03/01");
  assert.equal(label("2027-01-12T10:00:00"), "12/01");
  assert.equal(label("2027-12-12T10:00:00"), "12/12/2027");
  assert.equal(dueLabel("2026-12-30T17:30:00Z", now), "00:30 ngày mai");
});

test("ô nhập hạn đổi qua lại không lệch giờ", () => {
  assert.equal(toDueInput("2026-12-31T18:00:00Z"), "2027-01-01T01:00");
  assert.equal(fromDueInput("2027-01-01T01:00"), "2026-12-31T18:00:00.000Z");
  assert.equal(fromDueInput(""), null);
  assert.equal(dateTime("2026-12-31T18:00:00Z"), "01:00 01/01/2027");
});
