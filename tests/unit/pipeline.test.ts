import { test } from "node:test";
import assert from "node:assert/strict";
import { choosableSessions, countByStatus, formatAnswer, groupSessionsByDay, nextStatus, preferredSessionId, rankCandidates, readyForNextRound, usedSeats } from "../../src/lib/recruitment/pipeline.ts";

const seat = (session_id: string, application_id: string, result = "pending", status = "scheduled") => ({ session_id, application_id, result, status });
const app = (id: string, status = "interview", position_id = "p1", admitted_member_id: string | null = null) => ({ id, status, position_id, admitted_member_id });
const rounds = new Map([["s1", { round: 1 }], ["s1b", { round: 1 }], ["s2", { round: 2 }]]);

test("nextStatus và countByStatus", () => {
  assert.equal(nextStatus("submitted"), "screening");
  assert.equal(nextStatus("passed"), null);
  assert.equal(nextStatus("failed"), null);
  const counts = countByStatus([{ status: "submitted" }, { status: "submitted" }, { status: "failed" }]);
  assert.deepEqual([counts.submitted, counts.failed, counts.withdrawn], [2, 1, 0]);
});

test("formatAnswer: nhiều lựa chọn không hiện ngoặc JSON", () => {
  assert.equal(formatAnswer({ answer_text: null, answer_json: ["A", "B"] }), "A, B");
  assert.equal(formatAnswer({ answer_text: "", answer_json: null }), "—");
  assert.equal(formatAnswer({ answer_text: "Chào", answer_json: ["x"] }), "Chào");
});

test("preferredSessionId đọc cả mảng lẫn chuỗi JSON", () => {
  const row = (answer_json: unknown) => [{ question_text: " Thời gian có thể tham gia phỏng vấn ", answer_json }];
  assert.equal(preferredSessionId(row(["s1"])), "s1");
  assert.equal(preferredSessionId(row('["s1"]')), "s1");
  assert.equal(preferredSessionId(row("hỏng")), null);
  assert.equal(preferredSessionId(undefined), null);
});

test("usedSeats: người vắng không chiếm chỗ", () => {
  assert.equal(usedSeats([{ status: "scheduled" }, { status: "attended" }, { status: "absent" }, { status: "rescheduled" }]), 2);
});

test("groupSessionsByDay: sắp tới trước, đã qua sau, cùng ngày chung nhóm", () => {
  const at = (id: string, day: number, hour: number) => ({ id, start_time: new Date(2027, 0, day, hour).toISOString(), end_time: new Date(2027, 0, day, hour + 1).toISOString() });
  const groups = groupSessionsByDay([at("old", 1, 9), at("late", 6, 14), at("early", 6, 9), at("older", 0, 9), at("next", 7, 9)], new Date(2027, 0, 3).getTime());
  assert.deepEqual(groups.map((group) => group.sessions.map((session) => session.id)), [["early", "late"], ["next"], ["old"], ["older"]]);
  assert.deepEqual(groups.map((group) => group.past), [false, false, true, true]);
});

test("rankCandidates vòng 2: người đã chọn ca vòng 1 vẫn xếp được, người Đạt vòng 1 đứng đầu", () => {
  const seats = [seat("s1", "a", "fail"), seat("s1", "b", "pass")];
  const result = rankCandidates([app("a"), app("b"), app("c")], { id: "s2", position_id: "p1", round: 2 }, seats, rounds, () => "s1");
  assert.deepEqual(result.map((row) => [row.application.id, row.reason]), [["b", "passed"], ["a", null], ["c", null]]);
});

test("rankCandidates vòng 1: ưu tiên người chọn ca này, người đã có ca khác xuống cuối, bỏ đơn đã kết thúc", () => {
  const applications = [app("x"), app("y"), app("z"), app("in"), app("fail", "failed"), app("out", "withdrawn"), app("done", "passed", "p1", "m1"), app("other", "interview", "p2")];
  const result = rankCandidates(applications, { id: "s1", position_id: "p1", round: 1 }, [seat("s1", "in"), seat("s1b", "x")], rounds, (id) => id === "z" ? "s1" : null);
  assert.deepEqual(result.map((row) => row.application.id), ["z", "y", "x"]);
  assert.equal(result[2].otherSessionId, "s1b");
});

test("readyForNextRound: chỉ người Đạt chưa có ca vòng sau", () => {
  const seats = [seat("s1", "a", "pass"), seat("s1", "b", "pass"), seat("s1", "c", "fail"), seat("s2", "b")];
  assert.deepEqual(readyForNextRound({ id: "s1", round: 1 }, seats, rounds), ["a"]);
});

test("choosableSessions: giữ hai phòng cùng giờ, bỏ ca đầy, không lộ sức chứa", () => {
  const row = (id: string, capacity: number | null, statuses: string[]) => ({ id, start_time: "2027-01-05T02:00:00Z", end_time: "2027-01-05T03:00:00Z", location: `Phòng ${id}`, capacity, interview_assignments: statuses.map((status) => ({ status })) });
  const result = choosableSessions([row("a", 2, ["scheduled", "absent"]), row("b", null, ["scheduled"]), row("full", 1, ["attended"])]);
  assert.deepEqual(result.map((item) => item.id), ["a", "b"]);
  assert.deepEqual(Object.keys(result[0]).sort(), ["end_time", "id", "location", "start_time"]);
});
