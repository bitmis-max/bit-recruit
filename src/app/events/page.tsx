import { Suspense } from "react";
import Image from "next/image";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { RegisterStrip } from "../../components/home/RegisterStrip";
import { pickOpenCampaign, type OpenCampaignState } from "../../components/home/openCampaign";
import { EventsList, type ClubEvent } from "../../components/events/EventsList";
import { PageTransition } from "../../components/site/PageTransition";
import "../../components/events/events.css";

async function EventsLoadedSections() {
  const supabase = await createSupabaseServerClient();
  let events: ClubEvent[] = [];
  let loadError = !supabase;
  let campaign: OpenCampaignState = { open: false, deadline: null };
  const now = new Date();

  if (supabase) {
    const { data: club, error: clubError } = await supabase.from("clubs")
      .select("id")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (clubError || !club) {
      loadError = true;
    } else {
      const [eventResult, campaignResult] = await Promise.all([
        supabase.from("events")
          .select("id,title,description,image_url,sort_order")
          .eq("club_id", club.id)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: false }),
        supabase.from("recruitment_campaigns").select("end_date").eq("club_id", club.id).eq("status", "open")
          .or(`start_date.is.null,start_date.lte.${now.toISOString()}`)
          .order("start_date", { ascending: false, nullsFirst: false }).limit(20),
      ]);
      events = (eventResult.data ?? []) as ClubEvent[];
      loadError = Boolean(eventResult.error);
      campaign = pickOpenCampaign(campaignResult.data, now);
    }
  }

  return (
    <>
      {events.length ? <EventsList events={events} /> : (
        <section className="events-empty" aria-label="Danh sách sự kiện">
          <Image src="/logo.png" alt="" width={260} height={260} className="site-logo" />
          <p className="site-h2" role={loadError ? "alert" : undefined}>
            {loadError ? "Chưa tải được sự kiện." : "Chưa có sự kiện nào được đăng."}
          </p>
        </section>
      )}
      <RegisterStrip campaign={campaign} serverNow={now.getTime()} />
    </>
  );
}

export default function EventsPage() {
  return (
    <PageTransition>
      <main data-chapter="yellow">
        <header className="events-head">
          <h1 className="site-h1 site-rise"><span><span>BIT&apos;S EVENTS</span></span></h1>
        </header>
        <Suspense fallback={<div className="min-h-svh" />}><EventsLoadedSections /></Suspense>
      </main>
    </PageTransition>
  );
}
