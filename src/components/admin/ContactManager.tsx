"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { ClubContact } from "../../lib/club-contact";
import { getSupabaseClient } from "../../lib/supabase/client";
import { friendlyError } from "../../lib/ui/friendly-error";
import { useCurrentAdminClub } from "./AdminClubContext";
import { requestJson } from "./adminClient";
import { Button } from "./ui/Button";
import { Field, inputClass } from "./ui/Field";
import { Notice } from "./ui/Notice";
import { PageHeader } from "./ui/PageHeader";
import { Toast } from "./ui/Toast";

type Form = Record<keyof ClubContact, string>;
const formOf = (row: ClubContact): Form => ({ phone: row.phone ?? "", name: row.name ?? "", address: row.address ?? "", email: row.email ?? "" });

/** Thông tin liên hệ hiện ở chân các trang công khai. */
export function ContactManager() {
  const { id: clubId } = useCurrentAdminClub();
  const [saved, setSaved] = useState<Form | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // Các trang công khai chỉ hiện CLB tạo đầu tiên (xem getClubContact).
  const [shown, setShown] = useState(true);

  const load = useCallback(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !clubId) return;
    void Promise.all([
      supabase.from("clubs").select("phone:contact_phone,name:contact_name,address:contact_address,email:contact_email").eq("id", clubId).single(),
      supabase.from("clubs").select("id").order("created_at").limit(1).maybeSingle(),
    ]).then(([{ data, error: queryError }, { data: first }]) => {
      if (queryError) { setLoadError(friendlyError(queryError, "Không tải được thông tin liên hệ. Vui lòng thử lại.")); return; }
      const next = formOf(data as ClubContact);
      setSaved(next); setForm(next); setLoadError(""); setShown(!first || first.id === clubId);
    });
  }, [clubId]);
  useEffect(load, [load]);

  const changed = !!form && !!saved && (Object.keys(form) as (keyof Form)[]).some((key) => form[key].trim() !== saved[key]);
  const bind = (key: keyof Form) => ({ value: form?.[key] ?? "", onChange: (event: { target: { value: string } }) => setForm((row) => row && { ...row, [key]: event.target.value }), className: inputClass });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    const result = await requestJson<{ data: ClubContact }>("/api/admin/contact", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clubId, ...form }),
    }, "Không lưu được thông tin liên hệ. Vui lòng thử lại.");
    setBusy(false);
    if (!result.ok || !result.data.data) { setError(result.error); return; }
    const next = formOf(result.data.data);
    setSaved(next); setForm(next); setNotice("Đã lưu thay đổi.");
  }

  return <section>
    <PageHeader title="Thông tin liên hệ" description="Hiện ở chân các trang công khai. Ô nào để trống thì chân trang không hiện dòng đó." />
    {!shown && <Notice tone="warning">Các trang công khai đang hiện thông tin của CLB được tạo đầu tiên, nên chân trang chưa dùng thông tin của CLB này.</Notice>}
    {loadError ? <Notice tone="error" action={<Button size="sm" onClick={load}>Tải lại</Button>}>{loadError}</Notice>
      : !form ? <div role="status" className="max-w-xl space-y-4"><span className="sr-only">Đang tải thông tin liên hệ…</span>{[0, 1, 2, 3].map((row) => <div key={row} className="h-16 animate-pulse rounded-lg bg-wash" />)}</div>
      : <form onSubmit={save} className="max-w-xl space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Hotline"><input type="tel" inputMode="tel" autoComplete="off" maxLength={20} placeholder="0325302188" {...bind("phone")} /></Field>
          <Field label="Người phụ trách hotline"><input autoComplete="off" maxLength={60} placeholder="Miss.Nhu" {...bind("name")} /></Field>
        </div>
        <Field label="Địa chỉ"><input autoComplete="off" maxLength={200} {...bind("address")} /></Field>
        <Field label="Email"><input type="email" autoComplete="off" maxLength={120} {...bind("email")} /></Field>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex gap-2 pt-1">
          <Button type="submit" variant="primary" loading={busy} disabled={!changed}>{busy ? "Đang lưu…" : "Lưu"}</Button>
          {changed && !busy && <Button onClick={() => { setForm(saved); setError(""); }}>Hủy</Button>}
        </div>
      </form>}
    {notice && <Toast onClose={() => setNotice("")}>{notice}</Toast>}
  </section>;
}
