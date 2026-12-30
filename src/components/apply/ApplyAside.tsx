import type { ReactNode } from "react";
import { Icon } from "../admin/ui/Icon";
import { CubeMark } from "../site/CubeMark";
import { SiteLink } from "../site/SiteLink";
import "./apply.css";

/** Cột đỏ cam của trang nộp đơn. `intro` = hiện cả lời dẫn và mô tả (điện thoại chỉ hiện ở bước đầu cho gọn). */
export function ApplyAside({ position, filled = 0, intro = true, done = false, children }: { position?: { name: string; description?: string | null }; filled?: number; intro?: boolean; done?: boolean; children?: ReactNode }) {
  return <aside className="apply-aside" data-intro={intro || undefined}><div className="apply-pin">
    {!done && <SiteLink href="/positions" className="apply-back"><Icon name="arrow-left" size={20} strokeWidth={2.2} />Quay lại các ban đang tuyển</SiteLink>}
    <CubeMark filled={filled} />
    <div className="apply-title">
      <h1 className="site-h1">Đơn ứng tuyển</h1>
      {position && <p className="apply-position"><small>VỊ TRÍ ỨNG TUYỂN</small><b>{position.name}</b></p>}
      {children}
    </div>
    {!done && <div className="apply-intro">
      <p>Hãy cho chúng mình biết thêm về bạn qua biểu mẫu bên dưới nhé.</p>
      {position?.description && <p className="whitespace-pre-wrap">{position.description}</p>}
    </div>}
  </div></aside>;
}
