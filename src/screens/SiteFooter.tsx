import { useApp, type Screen } from "@/store";
import { IconArrowRight, IconLock } from "@/components/icons";
import mark from "@/brand.png?inline";
import { developer, inbox, project } from "@/components/site";
import { version } from "../../package.json";
export function Logo() {
  return (
    <span className="home-logo">
      <img src={mark} alt="" width="42" height="42" />
      <span>Chat Reconstructor</span>
    </span>
  );
}
export function Developer({ label = "About developer" }: { label?: string }) {
  return (
    <a href={developer} target="_blank" rel="noopener noreferrer">
      {label} <IconArrowRight size={16} className="external-arrow" />
    </a>
  );
}
export function SiteFooter({ jump }: { jump?: (id: string) => void }) {
  const setScreen = useApp((s) => s.setScreen);
  const item = (to: Screen, label: string) => (
    <button
      type="button"
      onClick={() => {
        if (useApp.getState().screen === to) document.querySelector("main")?.scrollTo({ top: 0 });
        else setScreen(to);
      }}
    >
      {label}
    </button>
  );
  return (
    <footer className="home-foot">
      <div className="foot-grid">
        <div className="foot-brand">
          <Logo />
          <p>Read your exported chats, find a moment and save a copy on your device.</p>
          <span>
            <IconLock size={16} /> Local chat processing
          </span>
        </div>
        <nav aria-label="Explore">
          <h2>Explore</h2>
          {jump ? (
            <>
              <button onClick={() => jump("features")}>Features</button>
              <button onClick={() => jump("export-guide")}>Export guide</button>
              <button onClick={() => jump("questions")}>Common questions</button>
            </>
          ) : (
            item("landing", "Home")
          )}
          {item("storage", "Device storage")}
          {item("settings", "Reader settings")}
        </nav>
        <nav aria-label="Project">
          <h2>Project</h2>
          {item("about", "About & licenses")}
          <Developer />
          {item("contact", "Contact & support")}
          <a href={"mailto:" + inbox}>Email developer</a>
          <a href={project + "/issues"} target="_blank" rel="noopener noreferrer">
            Report an issue <IconArrowRight className="external-arrow" size={16} />
          </a>
        </nav>
        <nav aria-label="Legal">
          <h2>Legal</h2>
          {item("privacy", "Privacy")}
          {item("terms", "Terms & conditions")}
          {item("permissions", "Permissions")}
          <button
            onClick={() => {
              setScreen("privacy");
              requestAnimationFrame(() =>
                document.querySelector(".consent-settings")?.scrollIntoView({ block: "center" }),
              );
            }}
          >
            Cookie settings
          </button>
        </nav>
      </div>
      <div className="foot-bottom">
        <p>
          © 2026 Chat Reconstructor · v{version} · Designed &amp; developed by <Developer label="Ubaid Ahmad" />
        </p>
        <p>
          Independent of WhatsApp and Meta. Copy only with permission under the applicable license or written
          approval.
        </p>
      </div>
    </footer>
  );
}
