import Image from "next/image";
import { notFound } from "next/navigation";
import { cache } from "react";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { Icon } from "../admin/ui/Icon";
import { DeadlineClock } from "../home/Countdown";
import { pickOpenCampaign } from "../home/openCampaign";
import { SiteLink } from "../site/SiteLink";
import "./recruit.css";

type RecruitmentItem = {
  id: string;
  name: string;
  description: string | null;
  campaign_id: string;
  team_id: string | null;
  application_forms?: { id: string }[] | { id: string } | null;
  teams: { id: string; name: string }[] | { id: string; name: string } | null;
};
type RecruitmentCampaign = { id: string; name: string; description: string | null; end_date: string | null };

// Đồng hồ ở đầu trang và danh sách bên dưới cùng cần, nên cache để chỉ hỏi DB một lần.
const getOpenCampaigns = cache(async (clubId: string) => {
  const supabase = await createSupabaseServerClient();
  const now = new Date();
  if (!supabase) return { data: null, error: null, now };
  const nowIso = now.toISOString();
  const { data, error } = await supabase.from("recruitment_campaigns")
    .select("id,name,description,end_date")
    .eq("club_id", clubId)
    .eq("status", "open")
    .or(`start_date.is.null,start_date.lte.${nowIso}`)
    .or(`end_date.is.null,end_date.gte.${nowIso}`)
    .order("start_date", { ascending: false, nullsFirst: false });
  return { data: data as RecruitmentCampaign[] | null, error, now };
});

/** Đếm ngược ở đầu trang tuyển. Không có hạn thì không hiện gì; nhiều đợt cùng mở cũng không, vì một đồng hồ không rõ là của đợt nào. */
export async function ClubDeadline({ clubId }: { clubId: string }) {
  const { data, now } = await getOpenCampaigns(clubId);
  if (data?.length !== 1) return null;
  const { deadline } = pickOpenCampaign(data, now);
  return deadline && <DeadlineClock deadline={deadline} serverNow={now.getTime()} />;
}

export async function ClubRecruitmentPage({ clubId }: { clubId: string }) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return <RecruitNotice>Chưa cấu hình kết nối Supabase. Vui lòng thử lại sau.</RecruitNotice>;

  const { data: club, error: clubError } = await supabase.from("clubs")
    .select("id,name,description").eq("id", clubId).maybeSingle();
  if (clubError) {
    return <RecruitNotice alert>Không tải được thông tin CLB này. Bạn thử tải lại trang sau ít phút nhé.</RecruitNotice>;
  }
  if (!club) notFound();

  const { data: campaigns, error: campaignError } = await getOpenCampaigns(clubId);

  let items: RecruitmentItem[] = [];
  let errorMessage: string | null = campaignError
    ? "Không tải được đợt tuyển. Bạn thử tải lại trang sau ít phút nhé."
    : null;

  if (campaigns?.length) {
    const { data, error } = await supabase.from("recruitment_positions")
      .select("id,name,description,campaign_id,team_id,application_forms(id),teams(id,name)")
      .in("campaign_id", campaigns.map((campaign) => campaign.id))
      .order("name");
    items = (data ?? []) as RecruitmentItem[];
    if (error) errorMessage = "Không tải được danh sách ban đang tuyển. Bạn thử tải lại trang sau ít phút nhé.";
  }

  const grouped = new Map<string, { campaign: RecruitmentCampaign; teams: Map<string, { teamName: string; openings: RecruitmentItem[] }> }>();
  for (const item of items) {
    const team = Array.isArray(item.teams) ? item.teams[0] ?? null : item.teams;
    const campaign = campaigns!.find((row) => row.id === item.campaign_id)!;
    const campaignGroup = grouped.get(item.campaign_id) ?? { campaign, teams: new Map() };
    const key = item.team_id ?? `opening:${item.id}`;
    const group = campaignGroup.teams.get(key) ?? {
      teamName: team?.name ?? item.name,
      openings: [],
    };
    group.openings.push(item);
    campaignGroup.teams.set(key, group);
    grouped.set(item.campaign_id, campaignGroup);
  }

  if (errorMessage) return <RecruitNotice alert>{errorMessage}</RecruitNotice>;
  if (grouped.size === 0) {
    return (
      <section className="site-section recruit-empty">
        <Image src="/logo.png" alt="" width={260} height={260} className="site-logo" />
        <div>
          <p className="site-h2">CLB hiện chưa có ban nào mở tuyển.</p>
          <a className="site-btn" href="https://www.facebook.com/BIT.BAV" target="_blank" rel="noopener noreferrer">Theo dõi BIT trên Facebook<span className="sr-only"> (mở tab mới)</span></a>
        </div>
      </section>
    );
  }
  return (
    <div className="recruit-campaigns">
      {[...grouped.values()].map(({ campaign, teams }) => (
        <section key={campaign.id} aria-labelledby={`campaign-${campaign.id}`}>
          <header>
            <h2 id={`campaign-${campaign.id}`} className="site-h2 site-reveal">{campaign.name}</h2>
            {campaign.description && <p>{campaign.description}</p>}
          </header>
          <ul className="recruit-openings">
            {[...teams.values()].flatMap((team) => team.openings.map((opening) => <Opening key={opening.id} teamName={team.teamName} opening={opening} />))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Một vị trí: cả dòng là link sang đơn. Chưa có biểu mẫu thì là dòng chữ thường. */
function Opening({ teamName, opening }: { teamName: string; opening: RecruitmentItem }) {
  const content = <>
    <h3>{teamName}</h3>
    <div>
      {opening.name !== teamName && <b>{opening.name}</b>}
      {opening.description && <p>{opening.description}</p>}
    </div>
  </>;
  return (
    <li>
      {hasForm(opening)
        ? <SiteLink href={`/positions/${opening.id}/apply`}>{content}<span className="recruit-go">Ứng tuyển <Icon name="arrow-right" size={36} strokeWidth={2.6} strokeLinecap="butt" strokeLinejoin="miter" /></span></SiteLink>
        : <div className="recruit-closed">{content}<span className="recruit-go">Chưa nhận đơn</span></div>}
    </li>
  );
}

// Chưa có biểu mẫu thì ẩn nút Ứng tuyển. Thiếu dữ liệu embed (undefined) thì vẫn cho bấm.
function hasForm(item: RecruitmentItem) {
  if (item.application_forms === undefined) return true;
  return Array.isArray(item.application_forms) ? item.application_forms.length > 0 : item.application_forms !== null;
}

export function RecruitNotice({ alert = false, children }: { alert?: boolean; children: React.ReactNode }) {
  return <section className="site-section"><div role={alert ? "alert" : undefined} className={`site-notice ${alert ? "" : "site-notice-warm"}`}>{children}</div></section>;
}
