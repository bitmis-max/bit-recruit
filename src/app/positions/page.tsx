import { cache, Suspense } from "react";
import { CountdownClock } from "../../components/home/Countdown";
import { ClubDeadline, ClubRecruitmentPage, RecruitNotice } from "../../components/recruitment/ClubRecruitmentPage";
import { RecruitmentHero } from "../../components/recruitment/RecruitmentHero";
import { PageTransition } from "../../components/site/PageTransition";
import { createSupabaseServerClient } from "../../lib/supabase/server";

const getClub = cache(async () => {
  const supabase = await createSupabaseServerClient();
  return supabase && supabase.from("clubs")
    .select("id").order("created_at", { ascending: true }).limit(1).maybeSingle();
});

async function PositionsDeadline() {
  const club = (await getClub())?.data;
  return club && <ClubDeadline clubId={club.id} />;
}

async function PositionsContent() {
  const result = await getClub();
  if (!result) return <RecruitNotice>Chưa cấu hình kết nối Supabase. Hãy kiểm tra tệp <code>.env.local</code>.</RecruitNotice>;
  if (result.error) return <RecruitNotice alert>Không tải được CLB BIT để hiển thị đợt tuyển.</RecruitNotice>;
  if (!result.data) return <RecruitNotice>Chưa có dữ liệu CLB. Hãy thêm CLB BIT trước khi mở đợt tuyển.</RecruitNotice>;
  return <ClubRecruitmentPage clubId={result.data.id} />;
}

export default function PositionsRoute() {
  return (
    <PageTransition>
      <main data-chapter="red">
        <RecruitmentHero>
          <Suspense fallback={<div className="invisible"><CountdownClock seconds={0} /></div>}><PositionsDeadline /></Suspense>
        </RecruitmentHero>
        <Suspense fallback={<div className="min-h-[60svh]" />}><PositionsContent /></Suspense>
      </main>
    </PageTransition>
  );
}
