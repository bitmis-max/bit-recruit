type CampaignOption = {
  id: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
};

function campaignTime(value: string | null, fallback: string) {
  const time = Date.parse(value ?? fallback);
  return Number.isNaN(time) ? 0 : time;
}

export function getNearestCampaignId(campaigns: CampaignOption[], now = Date.now()) {
  const active = campaigns.filter((campaign) =>
    campaign.status === "open"
    && (!campaign.start_date || Date.parse(campaign.start_date) <= now)
    && (!campaign.end_date || Date.parse(campaign.end_date) >= now),
  );
  if (active.length) {
    return [...active].sort((a, b) => campaignTime(b.start_date, b.created_at) - campaignTime(a.start_date, a.created_at))[0].id;
  }

  const upcoming = campaigns.filter((campaign) => campaign.status === "open" && campaign.start_date && Date.parse(campaign.start_date) > now);
  if (upcoming.length) {
    return [...upcoming].sort((a, b) => campaignTime(a.start_date, a.created_at) - campaignTime(b.start_date, b.created_at))[0].id;
  }

  return [...campaigns].sort((a, b) => campaignTime(b.start_date, b.created_at) - campaignTime(a.start_date, a.created_at))[0]?.id ?? "";
}

/** Nhãn hiển thị của đợt tuyển. Đợt "open" còn phải xét ngày; không đổi dữ liệu. */
export function getCampaignLabel(campaign: Pick<CampaignOption, "status" | "start_date" | "end_date">, now = Date.now()) {
  const day = (value: string) => new Date(value).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
  const { status, start_date: start, end_date: end } = campaign;
  const deadline = end ? `Hạn ${day(end)}` : "Không đặt hạn";
  if (status !== "open") {
    const label = status === "draft" ? "Nháp" : status === "closed" ? "Đã đóng" : "Hoàn tất";
    return { label, tone: "neutral" as const, timing: deadline };
  }
  if (end && Date.parse(end) < now) return { label: "Đã quá hạn", tone: "warning" as const, timing: `Hết hạn từ ${day(end)}` };
  if (start && Date.parse(start) > now) return { label: "Chưa đến ngày mở", tone: "neutral" as const, timing: `Mở ngày ${day(start)}` };
  if (!end) return { label: "Đang mở", tone: "success" as const, timing: deadline };
  const hours = Math.floor((Date.parse(end) - now) / 3_600_000);
  const left = hours >= 24 ? `Còn ${Math.floor(hours / 24)} ngày` : hours >= 1 ? `Còn ${hours} giờ` : "Còn dưới 1 giờ";
  return { label: "Đang mở", tone: "success" as const, timing: `${left} · ${deadline.toLowerCase()}` };
}
