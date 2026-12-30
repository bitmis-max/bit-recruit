import { Suspense } from "react";
import { CountdownClock } from "../../../components/home/Countdown";
import { ClubDeadline, ClubRecruitmentPage } from "../../../components/recruitment/ClubRecruitmentPage";
import { RecruitmentHero } from "../../../components/recruitment/RecruitmentHero";
import { PageTransition } from "../../../components/site/PageTransition";

type Params = { params: Promise<{ clubId: string }> };

async function DeadlineContent({ params }: Params) {
  return <ClubDeadline clubId={(await params).clubId} />;
}

async function ClubContent({ params }: Params) {
  return <ClubRecruitmentPage clubId={(await params).clubId} />;
}

export default function ClubPage({ params }: Params) {
  return (
    <PageTransition>
      <main data-chapter="red">
        <RecruitmentHero>
          <Suspense fallback={<div className="invisible"><CountdownClock seconds={0} /></div>}><DeadlineContent params={params} /></Suspense>
        </RecruitmentHero>
        <Suspense fallback={<div className="min-h-[60svh]" />}><ClubContent params={params} /></Suspense>
      </main>
    </PageTransition>
  );
}
