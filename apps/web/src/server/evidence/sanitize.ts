import DOMPurify from "isomorphic-dompurify";

export function sanitizeEvidence(svg: string): string {
  const fragment = DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ["script", "foreignObject", "style", "image", "animate", "animateMotion", "animateTransform", "set"],
    FORBID_ATTR: ["href", "xlink:href", "style"],
    RETURN_DOM_FRAGMENT: true,
  });
  const root = fragment?.firstElementChild;
  if (!root || root.localName !== "svg" || root.namespaceURI !== "http://www.w3.org/2000/svg" || fragment.childElementCount !== 1) {
    throw new Error("Expected a single SVG");
  }
  for (const node of [root, ...root.querySelectorAll("*")]) {
    for (const attribute of [...node.attributes]) {
      if (attribute.value.toLowerCase().includes("url(") && !/^url\(#[\w.-]+\)$/.test(attribute.value)) {
        node.removeAttribute(attribute.name);
      }
    }
  }
  root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return root.outerHTML;
}
