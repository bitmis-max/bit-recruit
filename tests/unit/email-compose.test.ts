import { test } from "node:test";
import assert from "node:assert/strict";
import { checkComposeBeforeSend, htmlHasContent, interpolateSubject, interpolateSvgTemplate, interpolateTemplate } from "../../src/lib/email/template.ts";

test("htmlHasContent: bỏ thẻ rỗng và &nbsp;", () => {
  assert.equal(htmlHasContent("<p>&nbsp;</p><br>"), false);
  assert.equal(htmlHasContent("<p>Xin chào</p>"), true);
  assert.equal(htmlHasContent('<img src="a.png">'), true);
});

test("checkComposeBeforeSend: chặn tiêu đề/nội dung rỗng và quá lớn", () => {
  assert.match(checkComposeBeforeSend("  ", "<p>a</p>") ?? "", /Tiêu đề/);
  assert.match(checkComposeBeforeSend("a", "<p> </p>") ?? "", /Nội dung/);
  assert.match(checkComposeBeforeSend("x".repeat(301), "<p>a</p>") ?? "", /300/);
  assert.match(checkComposeBeforeSend("a", "x".repeat(500 * 1024 + 1)) ?? "", /500 KB/);
  assert.equal(checkComposeBeforeSend("Chào {{Name}}", "<p>Hi</p>"), null);
});

import { buildImageAttachment } from "../../src/lib/email/template.ts";

test("buildImageAttachment: luôn có contentType image/*", () => {
  const base = { name: "a", mimeType: "", source: "data:image/jpeg;base64,AAAA", isSvg: false };
  assert.equal(buildImageAttachment(base).contentType, "image/jpeg");
  assert.equal(buildImageAttachment({ ...base, name: "logo.webp", source: "AAAA" }).contentType, "image/webp");
  assert.equal(buildImageAttachment({ ...base, name: "noext", source: "AAAA" }).contentType, "image/png");
  assert.equal(buildImageAttachment({ ...base, mimeType: "image/gif" }).contentType, "image/gif");
  assert.equal(buildImageAttachment({ name: "x.svg", mimeType: "", source: "", isSvg: true, svgText: "<svg/>" }).contentType, "image/svg+xml");
});

test("biến trong thư: tên cột có dấu, khoảng trắng, khác hoa/thường; thiếu cột thì để trống", () => {
  const record = { "Họ tên": "Trần O'Bình & Bạn", " Lớp ": "K28", name: "An" };
  assert.equal(interpolateTemplate("<p>Chào {{Họ tên}}, lớp {{ lớp }}</p>", record), "<p>Chào Trần O&#039;Bình &amp; Bạn, lớp K28</p>");
  assert.equal(interpolateTemplate("{{Họ&nbsp;tên}}|{{Name}}|{{không có}}", record), "Trần O&#039;Bình &amp; Bạn|An|");
  assert.equal(interpolateTemplate("{{Họ tên}}".normalize("NFD"), record), "Trần O&#039;Bình &amp; Bạn");
  assert.equal(interpolateSubject("Mời {{Họ tên}}", record), "Mời Trần O'Bình & Bạn");
  assert.equal(interpolateSubject("{{a}}", { a: "dòng 1\r\nBcc: x@y.vn" }), "dòng 1 Bcc: x@y.vn");
  assert.equal(interpolateSvgTemplate("<style>a{fill:red}</style><text>{Họ tên}</text>", { "Họ tên": "<Bo>" }), "<style>a{fill:red}</style><text>&lt;Bo&gt;</text>");
});
