import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import ApplyForm from "../../../../components/ApplyForm";
import { ApplyAside } from "../../../../components/apply/ApplyAside";
import { PageTransition } from "../../../../components/site/PageTransition";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";
import type { ApplicationForm, FormQuestion } from "../../../../lib/recruitment/types";
import { choosableSessions, type PublicSession } from "../../../../lib/recruitment/pipeline";

function ApplyShell({ children }: { children: ReactNode }) {
  return <PageTransition><main data-chapter="red" className="apply">{children}</main></PageTransition>;
}

export default async function ApplyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return <ApplyShell><ApplyAside /><div className="apply-main"><p className="site-notice site-notice-warm">Chưa cấu hình kết nối Supabase. Vui lòng thử lại sau.</p></div></ApplyShell>;
  }

  const { data: position } = await supabase
    .from("recruitment_positions")
    .select("id,name,description,campaign_id,recruitment_campaigns!inner(status,start_date,end_date,club_id)")
    .eq("id", id)
    .eq("recruitment_campaigns.status", "open")
    .maybeSingle();

  if (!position) notFound();
  const campaign = Array.isArray(position.recruitment_campaigns)
    ? position.recruitment_campaigns[0]
    : position.recruitment_campaigns;
  const now = new Date().getTime();
  if ((campaign?.start_date && new Date(campaign.start_date).getTime() > now) ||
      (campaign?.end_date && new Date(campaign.end_date).getTime() < now)) notFound();

  let form: ApplicationForm | null = null;
  let questions: FormQuestion[] = [];
  let interviewSessions: PublicSession[] = [];
  const { data: formData } = await supabase.from("application_forms")
    .select("id,name,description")
    .eq("position_id", position.id)
    .maybeSingle();
  form = formData as ApplicationForm | null;
  if (form) {
    const { data: questionData } = await supabase.from("form_questions")
      .select("id,question_text,question_type,field_key,options,is_required,order_index")
      .eq("form_id", form.id)
      .order("order_index");
    questions = (questionData ?? []) as FormQuestion[];
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (supabaseUrl && serviceRoleKey) {
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    // Chỉ ca vòng 1: vòng sau do Ban tuyển xếp. Link họp và ghi chú không đưa ra trang công khai.
    const { data: sessionRows } = await admin.from("interview_sessions")
      .select("id,start_time,end_time,location,capacity,interview_assignments(status)")
      .eq("position_id", position.id).eq("round", 1).gte("end_time", new Date().toISOString())
      .order("start_time").order("location").order("id");
    interviewSessions = choosableSessions(sessionRows ?? []);
  }

  const heading = { id: position.id, name: position.name, description: form?.description };
  return (
    <ApplyShell>
      {!form ? <>
        <ApplyAside position={heading} />
        <div className="apply-main"><p role="alert" className="site-notice site-notice-warm">Ban này chưa được liên kết với biểu mẫu ứng tuyển. Vui lòng liên hệ ban tuyển thành viên.</p></div>
      </> : <ApplyForm position={heading} questions={questions} interviewSessions={interviewSessions} />}
    </ApplyShell>
  );
}
