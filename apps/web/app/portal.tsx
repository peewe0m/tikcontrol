import { useState } from "react";
import { defaults, inspectPage, renderPage } from "./portal-source";

function download(name: string, data: Blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(data);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export function Portal() {
  const [theme, set] = useState(defaults);
  const [wide, toggle] = useState(false);
  const [error, warn] = useState("");
  const [saved, backup] = useState(false);
  const [labels, edit] = useState<string[]>([]);
  const [page, load] = useState<{
    file: File;
    data: ReturnType<typeof inspectPage>;
  }>();
  const [busy, wait] = useState(false);
  async function pick(file: File, logo = false) {
    warn("");
    wait(true);
    try {
      if (logo) {
        if (
          file.size > 200000 ||
          !["image/png", "image/jpeg", "image/webp"].includes(file.type)
        )
          throw Error("Choose a PNG, JPEG or WebP up to 200 KB.");
        const bitmap = await createImageBitmap(file);
        bitmap.close();
        const reader = new FileReader();
        const url = await new Promise<string>((resolve, reject) => {
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        set((old) => ({ ...old, logo: url }));
      } else {
        if (file.size > 1000000 || !/^.+\.html?$/i.test(file.name))
          throw Error("Select an extracted HTML page up to 1 MB.");
        const data = inspectPage(
          new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
            await file.arrayBuffer(),
          ),
        );
        load({ file, data });
        edit(data.buttons.map((b) => b.text));
        backup(false);
      }
    } catch (e) {
      warn(e instanceof Error ? e.message : "Cannot read file.");
    } finally {
      wait(false);
    }
  }
  const buttons = page
    ? labels
    : ["Insert coin", "Login / Resume", "Promo rates"];
  return (
    <div className="portal">
      <div className="tools">
        <label>
          Original login or status page
          <input
            type="file"
            accept=".html,.htm"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void pick(f);
              e.target.value = "";
            }}
          />
        </label>
        <small>
          {page?.file.name ||
            "Extract hotspot.rar first. Files stay in this tab."}
        </small>
        <label>
          Logo · up to 200 KB
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void pick(f, true);
              e.target.value = "";
            }}
          />
        </label>
        {theme.logo && (
          <button onClick={() => set({ ...theme, logo: "" })}>
            Remove logo
          </button>
        )}
        {(["title", "message", "background", "accent"] as const).map((k) => (
          <label key={k}>
            {
              {
                title: "Network name",
                message: "Welcome message",
                background: "Background",
                accent: "Button color",
              }[k]
            }
            <input
              type={k === "accent" || k === "background" ? "color" : "text"}
              maxLength={120}
              value={theme[k]}
              onChange={(e) => set({ ...theme, [k]: e.target.value })}
            />
          </label>
        ))}
        {page &&
          labels.map((label, i) => (
            <label key={i}>
              Button {i + 1}
              <input
                value={label}
                maxLength={100}
                onChange={(e) =>
                  edit(labels.map((v, j) => (i === j ? e.target.value : v)))
                }
              />
            </label>
          ))}
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="design">
        <div className="line">
          <b>Live preview</b>
          <button onClick={() => toggle(!wide)}>
            {wide ? "Show mobile" : "Show desktop"}
          </button>
        </div>
        <div
          className="mock"
          style={{
            background: theme.background,
            maxWidth: wide ? "100%" : 320,
          }}
        >
          {theme.logo && <img src={theme.logo} alt="Portal logo" />}
          <strong>{theme.title}</strong>
          {theme.message}
          {buttons.map((text, i) => (
            <span key={i} style={{ background: theme.accent }}>
              {text.trim() || page?.data.buttons[i].text}
            </span>
          ))}
        </div>
        <p>
          Branding preview only. Original scripts, styles and modal behavior
          require a lab test. Closing clears edits.
        </p>
        <div className="actions">
          <button
            disabled={!page || busy}
            onClick={() => {
              if (page) {
                download(page.file.name + ".backup.txt", page.file);
                backup(false);
              }
            }}
          >
            Download original
          </button>
          {page && (
            <label>
              {saved
                ? "Original verified"
                : "Verify downloaded original before export"}
              <input
                type="file"
                accept=".txt"
                disabled={busy}
                onChange={async (e) => {
                  const copy = e.target.files?.[0];
                  backup(false);
                  if (!copy) return;
                  wait(true);
                  warn("");
                  try {
                    if (copy.size !== page.file.size) throw Error();
                    const original = new Uint8Array(
                        await page.file.arrayBuffer(),
                      ),
                      bytes = new Uint8Array(await copy.arrayBuffer());
                    if (!bytes.every((v, i) => v === original[i]))
                      throw Error();
                    backup(true);
                  } catch {
                    warn(
                      "Backup does not match the original HTML. Download and verify again.",
                    );
                  } finally {
                    wait(false);
                  }
                }}
              />
            </label>
          )}
          <button
            disabled={!page || !saved || busy}
            onClick={() => {
              if (page)
                download(
                  page.file.name,
                  new Blob([renderPage(page.data, theme, labels)], {
                    type: "text/html",
                  }),
                );
            }}
          >
            Export HTML
          </button>
          <button
            disabled={
              !saved ||
              busy ||
              !page ||
              !["login.html", "status.html"].includes(page.file.name)
            }
            onClick={async () => {
              if (!page) return;
              try {
                const bytes = await crypto.subtle.digest(
                  "SHA-256",
                  await page.file.arrayBuffer(),
                );
                const baseline = Array.from(new Uint8Array(bytes), (b) =>
                  b.toString(16).padStart(2, "0"),
                ).join("");
                download(
                  page.file.name + ".plan.json",
                  new Blob(
                    [
                      JSON.stringify({
                        baseline,
                        page: page.file.name,
                        theme,
                        labels,
                      }),
                    ],
                    { type: "application/json" },
                  ),
                );
              } catch {
                warn("Open over HTTPS to create a deployment plan.");
              }
            }}
          >
            Export deployment plan
          </button>
          <button
            onClick={() => {
              set(defaults);
              edit(page?.data.buttons.map((b) => b.text) ?? []);
              warn("");
            }}
          >
            Reset edits
          </button>
        </div>
        <p>
          Save the original before export. To restore, remove .backup.txt and
          replace the edited page in your test folder. Only deploy trusted
          files.
        </p>
      </div>
    </div>
  );
}
