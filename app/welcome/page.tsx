"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";

// Privacy-enhanced embed of the intro video (no cookies until play).
const VIDEO_EMBED = "https://www.youtube-nocookie.com/embed/GbtawVmk1CA";

export default function WelcomePage() {
  const router = useRouter();

  const proceed = () => {
    localStorage.setItem("welcomeVideoSeen", "1");
    router.push("/teams");
  };

  return (
    <div className="welcome-page">
      <div className="tcs-shell">
        <Image
          src="/summer-nationals.png"
          alt="Summer Nationals Myrtle Beach"
          width={130}
          height={130}
          priority
          className="welcome-logo"
        />
        <h1 className="welcome-title">Showcase Scout</h1>
        <div className="welcome-event">East Coast Summer Nationals · 2026</div>

        <div className="welcome-video">
          <iframe
            src={VIDEO_EMBED}
            title="A word from Dave King"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </div>
        <div className="welcome-caption">
          A quick word from Dave King on how your evaluations shape the showcase game.
        </div>

        <button className="btn btn-primary btn-block" onClick={proceed}>
          Proceed to evaluations
        </button>
      </div>
    </div>
  );
}
