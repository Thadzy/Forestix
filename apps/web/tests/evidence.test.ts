import { expect, it } from "vitest";
import { sanitizeEvidence } from "@/server/evidence/sanitize";

it("strips active SVG content and preserves visible shapes and text", () => {
  const output = sanitizeEvidence(
    '<svg xmlns="http://www.w3.org/2000/svg" onload="run()"><script>run()</script>' +
    '<foreignObject><p>untrusted</p></foreignObject><image href="https://example.test/x"/>' +
    '<rect fill="url(https://example.test/y)" width="40" height="20"/><text x="0" y="12">Evidence</text></svg>',
  );
  expect(output).toContain('<rect width="40" height="20">');
  expect(output).toContain(">Evidence</text>");
  expect(output).not.toMatch(/script|onload|foreignobject|example\.test/i);
  expect(() => sanitizeEvidence("<p>not an svg</p>")).toThrow("Expected a single SVG");
});
