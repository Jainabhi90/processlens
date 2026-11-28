import { SaxesParser, type SaxesTagNS } from "saxes";

export function readXml(
  xml: string,
  handlers: {
    open?: (tag: SaxesTagNS) => void;
    text?: (text: string) => void;
    close?: (tag: SaxesTagNS) => void;
  } = {},
): void {
  const parser = new SaxesParser({ xmlns: true });
  let depth = 0,
    nodes = 0;
  parser.on("doctype", () => {
    throw new Error("DOCTYPE is unsupported.");
  });
  parser.on("error", () => {
    throw new Error("Malformed XML.");
  });
  parser.on("opentag", (tag) => {
    if (
      ++depth > 64 ||
      ++nodes > 2_000_000 ||
      Object.keys(tag.attributes).length > 128
    )
      throw new Error("XML structure limit exceeded.");
    handlers.open?.(tag);
  });
  parser.on("text", (text) => handlers.text?.(text));
  parser.on("cdata", (text) => handlers.text?.(text));
  parser.on("closetag", (tag) => {
    handlers.close?.(tag);
    depth--;
  });
  parser.write(xml).close();
}
export function attribute(tag: SaxesTagNS, name: string): string | undefined {
  return Object.values(tag.attributes).find((a) => a.name === name)?.value;
}
