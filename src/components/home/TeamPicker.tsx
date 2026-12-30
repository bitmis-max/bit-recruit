"use client";

import { useState } from "react";
import { SiteLink } from "../site/SiteLink";

export type PickableTeam = { id: string; name: string; duties: string[]; fitFor: string };

/** Chọn câu hợp với mình, bên phải hiện ban tương ứng. Các ban xếp chồng một ô nên đổi lựa chọn không làm nhảy trang. */
export function TeamPicker({ teams }: { teams: PickableTeam[] }) {
  const [chosen, setChosen] = useState(teams[0].id);
  return (
    <section className="home-pick" aria-labelledby="home-pick-title">
      <div className="home-pick-ask">
        <h2 id="home-pick-title" className="site-h2 site-reveal">Hợp với bạn nếu…</h2>
        <div role="radiogroup" aria-labelledby="home-pick-title">
          {teams.map((team) => (
            <label key={team.id}>
              <input type="radio" name="home-pick" value={team.id} checked={team.id === chosen} onChange={() => setChosen(team.id)} />
              {team.fitFor}
            </label>
          ))}
        </div>
      </div>
      <div className="home-pick-answer site-dark" aria-live="polite">
        {teams.map((team) => (
          <div key={team.id} data-on={team.id === chosen || undefined}>
            <h3>{team.name}</h3>
            {team.duties.length > 0 && <ul className="site-hex-list" aria-label={`Việc chính của ${team.name}`}>{team.duties.map((duty, index) => <li key={index}>{duty}</li>)}</ul>}
            <SiteLink href="/clubs" className="site-btn site-btn-light">Xem giới thiệu đầy đủ</SiteLink>
          </div>
        ))}
      </div>
    </section>
  );
}
