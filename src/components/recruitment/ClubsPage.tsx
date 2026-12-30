import Image from "next/image";
import { Suspense } from "react";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { RegisterStrip } from "../home/RegisterStrip";
import { pickOpenCampaign, type OpenCampaignState } from "../home/openCampaign";
import { PageTransition } from "../site/PageTransition";
import { ClubTeams, type ClubTeam } from "./ClubTeams";
import "./clubs.css";

async function ClubsLoadedSections() {
  const supabase = await createSupabaseServerClient();
  let teams: ClubTeam[] = [];
  let loadError = false;
  let campaign: OpenCampaignState = { open: false, deadline: null };
  const now = new Date();

  if (supabase) {
    const { data: club, error: clubError } = await supabase.from("clubs")
      .select("id")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (clubError) {
      loadError = true;
    } else if (club) {
      const [teamResult, campaignResult] = await Promise.all([
        supabase.from("teams").select("id,name,description,image_url,duties,fit_for").eq("club_id", club.id).order("name"),
        supabase.from("recruitment_campaigns").select("end_date").eq("club_id", club.id).eq("status", "open")
          .or(`start_date.is.null,start_date.lte.${now.toISOString()}`)
          .order("start_date", { ascending: false, nullsFirst: false }).limit(20),
      ]);
      teams = (teamResult.data ?? []) as ClubTeam[];
      loadError = Boolean(teamResult.error);
      campaign = pickOpenCampaign(campaignResult.data, now);
    } else {
      loadError = true;
    }
  } else {
    loadError = true;
  }

  return (
    <>
      <ClubTeams teams={teams} loadError={loadError} />
      <RegisterStrip campaign={campaign} serverNow={now.getTime()} />
    </>
  );
}

export function ClubsPage() {
  return (
    <PageTransition>
      <main data-chapter="blue">
        <header className="clubs-head">
          <h1 className="site-h1 site-rise"><span><span>Nhiều ban, một bản giao hưởng</span></span></h1>
          <p className="site-lead site-after">Được thành lập vào năm 2010, trải qua hơn 15 năm hoạt động và phát triển, BIT được vận hành bởi các ban thành viên cùng phối hợp trong học tập, tổ chức hoạt động và phát triển cộng đồng.</p>
        </header>
        <figure className="clubs-photo"><Image src="/hero/2.png" alt="Các thành viên CLB Tin học Ngân hàng BIT" width={1920} height={1080} preload sizes="96vw" /></figure>
        <Suspense fallback={<div className="min-h-svh" />}><ClubsLoadedSections /></Suspense>
      </main>
    </PageTransition>
  );
}
