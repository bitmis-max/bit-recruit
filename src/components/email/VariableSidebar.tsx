"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { Button } from "../admin/ui/Button";
import { inputClass } from "../admin/ui/Field";

type VariableSidebarProps = {
  variables: string[];
  dataValues: Record<string, string>;
  values: Record<string, string>;
  onValuesChange: (values: Record<string, string>) => void;
  onInsert: (variable: string) => void;
};

const cellInputClass = `${inputClass} lg:min-h-8! lg:py-1! lg:text-[14px]! read-only:cursor-default read-only:bg-canvas read-only:text-muted`;

/** Biến động dưới ô soạn thư: hàng nút chèn luôn hiện, bảng giá trị và ô thêm biến mở khi cần. */
export function VariableSidebar({ variables, dataValues, values, onValuesChange, onInsert }: VariableSidebarProps) {
  const [customVariables, setCustomVariables] = useState<string[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("mailmerge.sidebarVariables");
        if (stored) return JSON.parse(stored) as string[];
      } catch { /* Ignore invalid local storage data. */ }
    }
    return ["name", "email", "company", "phone", "code"];
  });
  const [newVarName, setNewVarName] = useState("");

  useEffect(() => {
    try { localStorage.setItem("mailmerge.sidebarVariables", JSON.stringify(customVariables)); } catch { /* không lưu được thì bỏ qua */ }
  }, [customVariables]);

  const variablesList = useMemo(() => Array.from(new Set([...variables, ...customVariables])), [customVariables, variables]);

  const handleAdd = (event: React.FormEvent) => {
    event.preventDefault();
    const clean = newVarName.trim().replace(/[{}]/g, "");
    if (!clean) return;
    if (!customVariables.includes(clean)) setCustomVariables((current) => [...current, clean]);
    setNewVarName("");
  };

  const handleDelete = useCallback((variable: string) => {
    setCustomVariables((current) => current.filter((item) => item !== variable));
  }, []);

  return <div role="group" aria-label="Biến động">
    <p className="text-[14px]"><span className="font-semibold">Biến động</span> <span className="text-muted">Bấm tên biến để chèn vào thư.</span></p>
    {variablesList.length ? <div className="-mx-0.5 mt-2 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto p-0.5 max-lg:max-h-44">
      {variablesList.map((variable) => <button key={variable} type="button" onClick={() => onInsert(variable)} title="Chèn biến vào email" className="h-8 max-w-full truncate rounded-lg border border-line-strong bg-white px-2.5 text-[14px] font-semibold transition hover:border-[#8fa2be] hover:bg-canvas active:scale-[.97] focus-visible:outline-2 focus-visible:outline-primary max-lg:h-11">{`{{${variable}}}`}</button>)}
    </div> : <p className="mt-2 text-xs text-muted">Chưa có biến nào.</p>}
    <details className="mt-3">
      <summary className="inline-flex cursor-pointer items-center rounded text-[14px] font-semibold text-primary hover:text-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-lg:min-h-11">Nhập giá trị</summary>
      <p className="mt-1 text-xs text-muted">Nhập giá trị để thay biến trong tiêu đề và nội dung email.</p>
      <div className="mt-2 max-h-72 overflow-auto border-y border-line">
        <table className="w-full table-fixed text-left text-[14px]">
          <thead className="text-[13px] text-muted"><tr><th className="w-2/5 py-2 pr-2 font-medium">Biến</th><th className="py-2 font-medium">Giá trị</th><th className="w-10 py-2 max-lg:w-12"><span className="sr-only">Xóa</span></th></tr></thead>
          <tbody className="divide-y divide-line">
            {variablesList.map((variable) => { const fromData = variables.includes(variable); return <tr key={variable}>
              <td title={variable} className="truncate py-1.5 pr-2 font-medium">{variable}</td>
              <td className="py-1.5"><input type="text" aria-label={`Giá trị cho ${variable}`} value={fromData ? dataValues[variable] ?? "" : values[variable] ?? ""} readOnly={fromData} onChange={(event) => onValuesChange({ ...values, [variable]: event.target.value })} placeholder={fromData ? "Lấy từ dữ liệu" : "Nhập giá trị"} className={cellInputClass} /></td>
              <td className="py-1.5 pl-1">{customVariables.includes(variable) && <Button variant="ghost" size="sm" icon="close" onClick={() => handleDelete(variable)} aria-label={`Xóa biến ${variable}`} />}</td>
            </tr>; })}
            {!variablesList.length && <tr><td colSpan={3} className="py-4 text-muted">Chưa có biến nào.</td></tr>}
          </tbody>
        </table>
      </div>
      <form onSubmit={handleAdd} className="mt-3 flex gap-2">
        <input type="text" value={newVarName} onChange={(event) => setNewVarName(event.target.value)} placeholder="Tên biến mới..." aria-label="Tên biến mới" className={`${inputClass} min-w-0 flex-1`} />
        <Button type="submit" icon="plus">Thêm biến</Button>
      </form>
    </details>
  </div>;
}
