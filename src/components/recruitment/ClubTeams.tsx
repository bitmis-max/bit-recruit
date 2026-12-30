import Image from "next/image";
import { StoredImage } from "../site/StoredImage";
import { TeamStack } from "./TeamStack";

export type ClubTeam = {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  duties: string[] | null;
  fit_for: string | null;
};

// Ban chưa có ảnh: xoay vòng ảnh hoạt động chung, ảnh đang dùng ở đầu trang (/hero/2.png) để sau cùng.
const fallbackPhotos = ["/hero/5.jpg", "/hero/3.jpg", "/hero/4.png", "/hero/2.png"];

function TeamBlock({ team, index }: { team: ClubTeam; index: number }) {
  const description = team.description?.trim() ?? "";
  const paragraphs = description ? description.split(/\n\s*\n/) : [];
  const duties = (team.duties ?? []).filter((duty) => duty.trim());
  const fitFor = team.fit_for?.trim() ?? "";
  // Có việc chính thì phần mô tả nằm hết trong phần mở rộng; chưa có thì khối hiện đoạn đầu mô tả.
  const showTeaser = duties.length === 0 && description !== "";
  const hasMore = description !== "" && (duties.length > 0 || paragraphs.length > 1 || description.length > 240);
  const isEmpty = !description && duties.length === 0 && !fitFor;
  const headingId = `team-title-${team.id}`;

  return (
    <>
      <span id={`team-${team.id}`} className="clubs-anchor" />
      <article className="clubs-team" aria-labelledby={headingId}>
        <div className="clubs-team-copy">
          <h3 id={headingId}>{team.name}</h3>

          {duties.length > 0 && (
            <ul className="site-hex-list" aria-label={`Việc chính của ${team.name}`}>
              {duties.map((duty, index) => <li key={`${index}-${duty}`}>{duty}</li>)}
            </ul>
          )}
          {showTeaser && <p className="clubs-team-teaser">{paragraphs[0]}</p>}
          {isEmpty && <p>Thông tin giới thiệu của ban sẽ được cập nhật tại đây.</p>}

          {(fitFor || hasMore) && (
            <div className="clubs-team-foot">
              {fitFor && <p><b>Hợp với bạn nếu…</b>{fitFor}</p>}
              {hasMore && (
                <details>
                  <summary className="site-link">
                    <span className="clubs-more-open">Xem giới thiệu đầy đủ</span>
                    <span className="clubs-more-close">Thu gọn</span>
                  </summary>
                  <p>{description}</p>
                </details>
              )}
            </div>
          )}
        </div>
        <figure>
          {team.image_url
            ? <StoredImage src={team.image_url} alt={`Ảnh ban ${team.name}`} fill sizes="(max-width: 900px) 100vw, 50vw" />
            : <Image src={fallbackPhotos[index % fallbackPhotos.length]} alt="" fill sizes="(max-width: 900px) 100vw, 50vw" />}
        </figure>
      </article>
    </>
  );
}

export function ClubTeams({ teams, loadError }: { teams: ClubTeam[]; loadError: boolean }) {
  return (
    <>
      <section id="cac-ban" className="site-section clubs-list-head" aria-labelledby="clubs-teams-title">
        <h2 id="clubs-teams-title" className="site-h2">Các ban trong CLB</h2>
        {teams.length > 0 ? (
          <nav className="clubs-jump" aria-labelledby="clubs-teams-title">
            {teams.map((team) => <a key={team.id} href={`#team-${team.id}`}>{team.name}</a>)}
          </nav>
        ) : (
          <p className="site-lead" role={loadError ? "alert" : undefined}>
            {loadError ? "Chưa tải được danh sách ban của CLB. Vui lòng thử lại sau." : "Chưa thể hiển thị danh sách ban của CLB lúc này."}
          </p>
        )}
      </section>
      {teams.length > 0 && <TeamStack>{teams.map((team, index) => <TeamBlock key={team.id} team={team} index={index} />)}</TeamStack>}
    </>
  );
}
