import { useApp } from "@/store";
import { resolveStyle } from "@/core/reader";

export function ReaderPreferences() {
  const appearance = useApp((s) => s.appearance);
  const theme = useApp((s) => s.themePreference);
  const original = useApp((s) => s.originalText);
  const { setTheme, setAppearance } = useApp.getState();
  const resolved = resolveStyle(appearance, globalThis.navigator?.userAgent, globalThis.navigator?.maxTouchPoints);
  return (
    <div className="reader-preferences">
      <fieldset>
        <legend>Reading style</legend>
        <div>
          {(["automatic", "android", "iphone", "modern"] as const).map((value, i) => (
            <button type="button" key={value} aria-pressed={value === appearance} onClick={() => setAppearance(value)}>
              {["Automatic", "Android", "iPhone", "Modern"][i]}
            </button>
          ))}
        </div>
        {appearance === "automatic" ? (
          <p className="hint mt-2">
            Using the {resolved === "iphone" ? "iPhone" : resolved === "android" ? "Android" : "neutral"} layout on this
            device.
          </p>
        ) : null}
      </fieldset>
      <fieldset>
        <legend>Theme</legend>
        <div>
          {(["system", "light", "dark"] as const).map((value, i) => (
            <button type="button" key={value} aria-pressed={theme === value} onClick={() => setTheme(value)}>
              {["System", "Light", "Dark"][i]}
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={original}
          onChange={(e) => useApp.setState({ originalText: e.target.checked })}
        />
        View original text
      </label>
    </div>
  );
}
