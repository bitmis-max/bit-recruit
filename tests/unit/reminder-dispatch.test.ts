import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import nodeModule from "node:module";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReminderRow } from "../../src/lib/tasks/reminders.ts";

// Code trong src import không ghi đuôi (Next tự hiểu), Node thì cần: thêm ".ts" lúc nạp.
// registerHooks có sẵn trong Node từ 22.15, bản @types/node đang cài chưa khai báo.
type Next = (spec: string, context: { parentURL?: string }) => unknown;
const { registerHooks } = nodeModule as unknown as { registerHooks: (hooks: { resolve: (spec: string, context: { parentURL?: string }, next: Next) => unknown }) => void };
registerHooks({ resolve: (spec, context, next) => next(context.parentURL?.includes("/src/lib/") && spec.startsWith(".") && !spec.endsWith(".ts") ? `${spec}.ts` : spec, context) });
const { sendReminderMails } = await import("../../src/lib/tasks/dispatch.ts");

// Database giả: một dòng giao việc, chỉ hiểu update kèm điều kiện như Postgres (khớp mốc cũ mới ghi).
let mark: string | null = null;
const admin = {
  from: () => ({
    update: (values: { reminded_before_at: string | null }) => {
      const checks: (() => boolean)[] = [];
      const run = async () => {
        const hit = checks.every((check) => check());
        if (hit) mark = values.reminded_before_at;
        return { data: hit ? [{ task_id: "t1" }] : [], error: null };
      };
      const add = (column: string, value: unknown) => { if (column === "reminded_before_at") checks.push(() => mark === value); return query; };
      const query = { eq: add, is: add, select: () => run(), then: (done: (value: unknown) => unknown, fail: (error: unknown) => unknown) => run().then(done, fail) };
      return query;
    },
  }),
} as unknown as SupabaseClient;

// Gmail giả: đếm lần gọi, không ra mạng.
let calls = 0;
let gmail: () => Promise<Response> = async () => Response.json({ id: "x" });
const original = { fetch: globalThis.fetch, error: console.error };
globalThis.fetch = async (url) => {
  assert.match(String(url), /^https:\/\/gmail\.googleapis\.com\//);
  calls += 1;
  return gmail();
};
console.error = () => undefined;
after(() => { globalThis.fetch = original.fetch; console.error = original.error; });
beforeEach(() => { mark = null; calls = 0; });

const ctx = { sender: { accessToken: "gia", from: "a@local.test" }, clubName: "CLB", baseUrl: "http://localhost" };
const row = (): ReminderRow => ({ taskId: "t1", memberId: "m1", title: "Việc", dueAt: "2026-12-31T10:00:00Z", email: "b@local.test", fullName: "Nguyễn Văn A", remindedBeforeAt: mark, remindedOverdueAt: null });

test("hai lượt nhắc cùng lúc chỉ gửi một thư", async () => {
  gmail = async () => Response.json({ id: "x" });
  for (const start of [null, "2026-12-01T00:00:00.123456+00:00"]) {
    mark = start; calls = 0;
    const [first, second] = [row(), row()]; // cùng đọc trước khi ai kịp giữ chỗ
    const results = await Promise.all([sendReminderMails(admin, ctx, [first], []), sendReminderMails(admin, ctx, [second], [])]);
    assert.equal(calls, 1);
    assert.deepEqual(results.map((result) => result.sent).sort(), [0, 1]);
    assert.notEqual(mark, start);
  }
});

test("không rõ thư đã đi chưa thì giữ mốc, tránh gửi trùng", async () => {
  for (const answer of [async () => { throw new TypeError("fetch failed"); }, async () => new Response("{}", { status: 503 })]) {
    mark = null; calls = 0; gmail = answer;
    assert.deepEqual(await sendReminderMails(admin, ctx, [row()], []), { sent: 0, failed: 1, deferred: 0 });
    assert.equal(calls, 1);
    assert.notEqual(mark, null);
  }
});

test("Gmail từ chối (403) thì trả mốc cũ để nhắc lại được", async () => {
  gmail = async () => new Response("{}", { status: 403 });
  for (const start of [null, "2026-12-01T00:00:00+00:00"]) {
    mark = start;
    assert.deepEqual(await sendReminderMails(admin, ctx, [row()], []), { sent: 0, failed: 1, deferred: 0 });
    assert.equal(mark, start);
  }
});
