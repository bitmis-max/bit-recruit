import Image from "next/image";
import { cache, Suspense } from "react";
import { Icon } from "../components/admin/ui/Icon";
import { PhotoWall } from "../components/home/PhotoWall";
import { RegisterStrip, RegisterStripFallback } from "../components/home/RegisterStrip";
import { TeamPicker } from "../components/home/TeamPicker";
import { pickOpenCampaign, type OpenCampaignState } from "../components/home/openCampaign";
import { Cube } from "../components/site/Cube";
import { PageTransition } from "../components/site/PageTransition";
import { SiteLink } from "../components/site/SiteLink";
import { createSupabaseServerClient } from "../lib/supabase/server";
import "../components/home/home.css";

const wallPhotos = [
  { src: "/hero/2.png", alt: "Thành viên BIT Gen 16", position: "50% 75%" },
  { src: "/hero/3.jpg", alt: "Hoạt động nghiên cứu khoa học của BIT", position: "60% 80%" },
  { src: "/hero/1.jpg", alt: "Thành viên CLB BIT trong buổi gặp mặt", position: "48% 60%" },
  { src: "/hero/4.png", alt: "Thành viên BIT tại giải đấu esports", position: "50% 60%" },
  { src: "/hero/5.jpg", alt: "Buổi trao đổi và làm việc của các thành viên BIT", position: "60% 50%" },
];

const aboutFacts = [["2010", "Năm thành lập"], ["Học tập", "Chia sẻ kiến thức"], ["Sáng tạo", "Cùng làm điều mới"]];
const aboutValues = ["Học hỏi không ngừng", "Kết nối chân thành", "Phát triển cùng nhau"];

// Ba chỗ trên trang cùng cần (nút đầu trang, chọn ban, dải cuối): cache để mỗi lượt xem chỉ hỏi DB một lần.
const getHomeData = cache(async () => {
  const now = new Date();
  const none: OpenCampaignState = { open: false, deadline: null };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { campaign: none, teams: [], serverNow: now.getTime() };

  const { data: club } = await supabase.from("clubs")
    .select("id")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!club) return { campaign: none, teams: [], serverNow: now.getTime() };

  const nowIso = now.toISOString();
  const [{ data: campaigns }, { data: teamRows }] = await Promise.all([
    supabase.from("recruitment_campaigns")
      .select("end_date")
      .eq("club_id", club.id)
      .eq("status", "open")
      .or(`start_date.is.null,start_date.lte.${nowIso}`)
      .order("start_date", { ascending: false, nullsFirst: false })
      .limit(20),
    supabase.from("teams").select("id,name,duties,fit_for").eq("club_id", club.id).order("name"),
  ]);

  const teams = ((teamRows ?? []) as { id: string; name: string; duties: string[] | null; fit_for: string | null }[])
    .map((team) => ({ id: team.id, name: team.name, duties: (team.duties ?? []).filter((duty) => duty.trim()), fitFor: team.fit_for?.trim() ?? "" }))
    .filter((team) => team.fitFor);
  return { campaign: pickOpenCampaign(campaigns, now), teams, serverNow: now.getTime() };
});

async function RegisterButton() {
  const { campaign } = await getHomeData();
  return campaign.open && <SiteLink href="/positions" className="site-btn site-btn-light">Đăng ký ngay <Icon name="arrow-right" size={22} strokeWidth={2.6} /></SiteLink>;
}

async function HomeTeams() {
  const { teams } = await getHomeData();
  return teams.length > 1 && <TeamPicker teams={teams} />;
}

async function HomeStrip() {
  const { campaign, serverNow } = await getHomeData();
  return <RegisterStrip campaign={campaign} serverNow={serverNow} />;
}

export default function HomePage() {
  return (
    <PageTransition>
      <main data-chapter="blue">
        <section className="home-hero">
          <div>
            <h1 className="site-h1 site-rise"><span><span>CLB Tin học Ngân&nbsp;hàng</span></span> <span><span style={{ "--i": 1 } as React.CSSProperties}>BIT&nbsp;-&nbsp;BAV</span></span></h1>
            <p className="site-lead site-after">
              <span>Banking Information Technology</span>{" "}
              <span>Cùng học&nbsp;hỏi&nbsp;- Sáng&nbsp;tạo&nbsp;- Trưởng&nbsp;thành qua công&nbsp;nghệ.</span>
            </p>
            <div className="home-actions site-after">
              <SiteLink href="/clubs" className="site-btn">Giới thiệu <Icon name="arrow-right" size={22} strokeWidth={2.6} /></SiteLink>
              <Suspense fallback={null}><RegisterButton /></Suspense>
            </div>
          </div>
          <Cube
            top={{ src: "/hero/1.jpg", alt: "Thành viên CLB BIT trong buổi gặp mặt", position: "48% 60%", href: "/clubs", label: "Giới thiệu" }}
            left={{ src: "/hero/5.jpg", alt: "Buổi trao đổi và làm việc của các thành viên BIT", position: "52% 50%", href: "/positions", label: "Tuyển thành viên" }}
            right={{ src: "/hero/4.png", alt: "Thành viên BIT tại giải đấu esports", position: "46% 50%", href: "/events", label: "Sự kiện" }}
          />
        </section>

        <section id="gioi-thieu" className="site-section home-about">
          <h2 className="site-h2 site-reveal">Một cộng đồng công nghệ luôn chuyển động</h2>
          <div className="home-about-copy">
            <p className="site-reveal">
              Trực thuộc <strong>Hội Sinh viên Học viện Ngân hàng</strong>, hoạt động dưới sự bảo trợ chuyên môn của <strong>Khoa Công nghệ thông tin và Kinh tế số</strong>, CLB Tin học Ngân hàng BIT là nơi sinh viên cùng khám phá và ứng dụng công nghệ vào thực tế.
            </p>
            <p className="site-reveal">
              Với sứ mệnh kết nối những bạn trẻ yêu công nghệ, BIT tạo nên một môi trường để mỗi thành viên học hỏi, thử sức với ý tưởng mới và phát triển năng lực của mình qua từng dự án, hoạt động và sự kiện.
            </p>
          </div>
          <dl className="home-facts site-reveal">
            {aboutFacts.map(([fact, note]) => <div key={fact}><dt>{note}</dt><dd className="site-h3">{fact}</dd></div>)}
          </dl>
          <ul className="home-values">
            {aboutValues.map((value) => <li key={value} className="site-reveal"><mark>{value}</mark></li>)}
          </ul>
        </section>

        <Suspense fallback={<div className="home-pick" />}><HomeTeams /></Suspense>

        <section className="home-meet">
          <figure className="home-meet-photo"><Image src="/hero/2.png" alt="Thành viên Gen 16 trong buổi gặp mặt đầu tiên" fill sizes="(max-width: 900px) 100vw, 50vw" /></figure>
          <div className="home-meet-copy">
            <h2 className="site-h2 site-reveal">Sự kiện tuyển CTV <span className="whitespace-nowrap">Gen 17</span></h2>
            <p className="site-lead">Mỗi mùa tuyển thành viên là khởi đầu cho những tình bạn, ý tưởng và trải nghiệm mới tại BIT.</p>
            <h3 className="site-h3">Bắt đầu từ một cuộc gặp</h3>
            <p>Sự kiện tuyển cộng tác viên là dịp để các bạn sinh viên làm quen với BIT, gặp gỡ những người bạn cùng sở thích và tìm hiểu cách CLB học tập, làm việc.</p>
            <p>Từ vòng đơn đến những buổi sinh hoạt đầu tiên, mỗi bước đều mở ra cơ hội để bạn thử sức, đóng góp và phát triển cùng cộng đồng.</p>
            <SiteLink href="/positions" className="site-btn">Tìm hiểu cơ hội tham gia <Icon name="arrow-right" size={22} strokeWidth={2.6} /></SiteLink>
          </div>
        </section>

        <section className="site-section">
          <div className="home-wall-head">
            <h2 className="site-h2 site-reveal">Ảnh hoạt động của CLB</h2>
            <p>Những khoảnh khắc trên hành trình trở thành một phần của BIT</p>
          </div>
          <PhotoWall photos={wallPhotos} />
        </section>

        <section className="site-section home-legacy">
          <h2 className="site-h2 site-reveal">Thanh xuân được tạo nên từ những điều cùng&nbsp;làm.</h2>
          <p className="site-lead site-reveal">Được thành lập ngày 28 - 04 - 2010, BIT đã trở thành một phần trong thanh xuân của nhiều thế hệ sinh viên Khoa Công nghệ thông tin và Kinh tế số. Cùng nhau, chúng mình học công nghệ, tổ chức hoạt động và lưu lại những kỷ niệm đáng nhớ.</p>
        </section>

        <Suspense fallback={<RegisterStripFallback />}><HomeStrip /></Suspense>
      </main>
    </PageTransition>
  );
}
