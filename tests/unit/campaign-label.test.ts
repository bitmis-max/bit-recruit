import { test } from "node:test";
import assert from "node:assert/strict";
import { getCampaignLabel } from "../../src/lib/recruitment/campaign-selection.ts";

const now = Date.parse("2026-12-10T12:00:00Z");
const label = (status: string, start_date: string | null = null, end_date: string | null = null) => getCampaignLabel({ status, start_date, end_date }, now);

test("đợt mở theo ngày: quá hạn, chưa đến ngày mở, đang mở", () => {
  assert.equal(label("open", null, "2026-12-10T11:00:00Z").label, "Đã quá hạn");
  assert.equal(label("open", null, "2026-12-10T11:00:00Z").tone, "warning");
  assert.equal(label("open", "2026-12-11T00:00:00Z").label, "Chưa đến ngày mở");
  assert.equal(label("open").label, "Đang mở");
  assert.equal(label("open").timing, "Không đặt hạn");
});

test("thời gian còn lại", () => {
  assert.match(label("open", null, "2026-12-15T13:00:00Z").timing, /^Còn 5 ngày/);
  assert.match(label("open", null, "2026-12-10T15:30:00Z").timing, /^Còn 3 giờ/);
  assert.match(label("open", null, "2026-12-10T12:10:00Z").timing, /^Còn dưới 1 giờ/);
});

test("trạng thái khác giữ nhãn, không xét ngày", () => {
  assert.equal(label("draft", null, "2026-01-01T00:00:00Z").label, "Nháp");
  assert.equal(label("closed").label, "Đã đóng");
  assert.equal(label("done").label, "Hoàn tất");
});
