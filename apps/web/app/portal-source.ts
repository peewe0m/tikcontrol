import { parse, type DefaultTreeAdapterMap } from "parse5";
type Node = DefaultTreeAdapterMap["node"];
export function inspectPage(source: string) {
  const doc = parse(source, { sourceCodeLocationInfo: true });
  let head = -1,
    body = -1;
  const buttons: { start: number; end: number; text: string }[] = [];
  function visit(node: Node) {
    if (!("childNodes" in node)) return;
    if ("tagName" in node) {
      const loc = node.sourceCodeLocation;
      if (node.tagName === "head") head = loc?.endTag?.startOffset ?? -1;
      if (node.tagName === "body") body = loc?.startTag?.endOffset ?? -1;
      const child = node.childNodes[0];
      if (
        node.tagName === "button" &&
        node.childNodes.length === 1 &&
        child.nodeName === "#text" &&
        "value" in child &&
        loc?.startTag &&
        loc.endTag
      ) {
        const text = child.value.trim();
        if (text && !text.includes("$(") && text.length <= 100)
          buttons.push({
            start: loc.startTag.endOffset,
            end: loc.endTag.startOffset,
            text,
          });
      }
    }
    node.childNodes.forEach(visit);
  }
  visit(doc);
  if (head < 0 || body <= head || source.includes("tc-portal-brand"))
    throw Error(
      "Select an original page with closing head and opening body tags. Use the original backup for another edit.",
    );
  return { source, head, body, buttons };
}
export const defaults = {
  title: "JuanFi WiFi",
  message: "Welcome! Choose an option below.",
  background: "#101433",
  accent: "#7354ed",
  logo: "",
};
function escapeText(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("$", "&#36;");
}
export function renderPage(
  page: ReturnType<typeof inspectPage>,
  theme: typeof defaults,
  labels: string[],
) {
  const { title, message, background, accent, logo } = theme;
  if (
    ![accent, background].every((c) => /^#[0-9a-f]{6}$/i.test(c)) ||
    (logo &&
      !/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(logo))
  )
    throw Error("Invalid theme");
  const style = `<style>body{background:${background} !important}body button{background:${accent} !important;color:white !important}#tc-portal-brand{display:block;text-align:center;background:${background};color:white;font:16px/1.5 sans-serif;padding:20px;overflow-wrap:anywhere}#tc-portal-brand img{max-width:140px;max-height:80px}#tc-portal-brand strong{display:block;font-size:24px;color:white}</style>`;
  const header = `<div id="tc-portal-brand">${logo ? '<img alt="" src="' + logo + '">' : ""}<strong>${escapeText(title)}</strong>${escapeText(message)}</div>`;
  const edits = [
    { start: page.head, end: page.head, value: style },
    { start: page.body, end: page.body, value: header },
  ];
  page.buttons.forEach((b, i) => {
    if (labels[i]?.trim() && labels[i] !== b.text)
      edits.push({ ...b, value: escapeText(labels[i]) });
  });
  return edits
    .sort((a, b) => b.start - a.start)
    .reduce(
      (s, e) => s.slice(0, e.start) + e.value + s.slice(e.end),
      page.source,
    );
}
