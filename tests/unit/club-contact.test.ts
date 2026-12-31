import { test } from "node:test";
import assert from "node:assert/strict";
import { parseClubContact } from "../../src/lib/club-contact.ts";

test("parseClubContact: gọn khoảng trắng, ô trống thành null, bỏ trường lạ", () => {
  assert.deepEqual(parseClubContact({ phone: " 0325302188 ", name: "Miss.  Nhu", address: "  ", email: undefined, role: "owner" }),
    { data: { phone: "0325302188", name: "Miss. Nhu", address: null, email: null } });
  assert.deepEqual(parseClubContact({ phone: 325302188, name: {}, address: null, email: [] }), { data: { phone: null, name: null, address: null, email: null } });
});

test("parseClubContact: chặn hotline, email sai dạng và nội dung quá dài", () => {
  for (const phone of ["gọi Nhu", "12345", "(((((((((", "javascript:1", "0".repeat(21)]) assert.ok("error" in parseClubContact({ phone }), phone);
  for (const phone of ["0325302188", "+84 325 302 188", "(024) 3852-6417"]) assert.ok("data" in parseClubContact({ phone }), phone);
  for (const email of ["bit.mis", "a@b", "a b@c.vn", `${"a".repeat(120)}@b.vn`]) assert.ok("error" in parseClubContact({ email }), email);
  assert.ok("error" in parseClubContact({ name: "a".repeat(61) }));
  assert.ok("error" in parseClubContact({ address: "a".repeat(201) }));
});
