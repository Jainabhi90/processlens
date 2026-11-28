import { expect, it } from "vitest";
import { SaxesParser } from "saxes";

it("uses strict namespace-aware XML parsing rather than matching closing strings", () => {
  const names: string[] = [];
  let text = "";
  const parser = new SaxesParser({ xmlns: true });
  parser.on("opentag", (tag) => names.push(tag.local));
  parser.on("text", (value) => {
    text += value;
  });
  parser
    .write(
      '<x:worksheet xmlns:x="urn:test"><x:c>one &amp; two</x:c></x:worksheet>',
    )
    .close();
  expect(names).toEqual(["worksheet", "c"]);
  expect(text).toBe("one & two");
  for (const xml of [
    "<worksheet><row></worksheet>",
    "<worksheet><row></row>",
    "<a/><b/>",
    '<a bad="unclosed></a>',
    "<x:a/>",
  ]) {
    expect(() => new SaxesParser({ xmlns: true }).write(xml).close()).toThrow();
  }
});

it("supports a fail-closed DTD policy and rejects unknown entity references", () => {
  const parser = new SaxesParser({ xmlns: true });
  parser.on("doctype", () => {
    throw new Error("DOCTYPE is unsupported.");
  });
  expect(() =>
    parser.write('<!DOCTYPE a [<!ENTITY test "value">]><a/>').close(),
  ).toThrow("DOCTYPE is unsupported.");
  expect(() =>
    new SaxesParser({ xmlns: true }).write("<a>&unrecognized;</a>").close(),
  ).toThrow();
});
