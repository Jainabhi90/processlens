import { createHash } from "node:crypto";
import yauzl from "yauzl";
import type { ParseOptions } from "../../contracts";
import { readXml, attribute } from "./xml";
import { relationshipTarget } from "./parser";
export type ArchiveSecurityResult =
  | {
      success: true;
      inputHash: string;
      entries: Map<string, string>;
      hasExternalLinks: boolean;
      hasFormulaCells: boolean;
    }
  | { success: false; error: string; code: string };
export async function inspectAndExtractArchive(
  bytes: Uint8Array,
  options: Readonly<ParseOptions>,
): Promise<ArchiveSecurityResult> {
  const fail = (code: string, error: string): ArchiveSecurityResult => ({
    success: false,
    code,
    error,
  });
  if (bytes.byteLength > options.maxUploadBytes)
    return fail("OVERSIZED_FILE", "Workbook exceeds upload limit.");
  if (bytes.byteLength < 4)
    return fail("MALFORMED_ARCHIVE", "Workbook is too small.");
  if (!Buffer.from(bytes.subarray(0, 4)).equals(Buffer.from([80, 75, 3, 4])))
    return fail("UNSUPPORTED_FORMAT", "Only XLSX ZIP archives are supported.");
  return new Promise((resolve) => {
    yauzl.fromBuffer(
      Buffer.from(bytes),
      { lazyEntries: true, strictFileNames: true },
      (error, zip) => {
        if (error || !zip) {
          resolve(fail("MALFORMED_ARCHIVE", "Malformed ZIP archive."));
          return;
        }
        let stopped = false,
          declared = 0,
          actual = 0,
          count = 0;
        const entries = new Map<string, string>(),
          names = new Set<string>();
        const abort = (
          code: string,
          message: string,
          stream?: NodeJS.ReadableStream,
        ) => {
          if (stopped) return;
          stopped = true;
          if (stream && "destroy" in stream)
            (stream as import("node:stream").Readable).destroy();
          zip.close();
          resolve(fail(code, message));
        };
        zip.on("error", () => abort("ZIP_ERROR", "Invalid archive structure."));
        zip.on("entry", (entry) => {
          if (stopped) return;
          const name = entry.fileName,
            lower = name.toLowerCase();
          if (++count > options.maxArchiveEntries)
            return abort(
              "ARCHIVE_ENTRY_LIMIT",
              "Archive entry limit exceeded.",
            );
          if (
            name.startsWith("/") ||
            /[\\\x00%]/.test(name) ||
            name.split("/").includes("..") ||
            names.has(lower)
          )
            return abort("UNSAFE_ARCHIVE", "Unsafe or duplicate archive part.");
          names.add(lower);
          if (entry.generalPurposeBitFlag & 1)
            return abort(
              "ENCRYPTED_WORKBOOK",
              "Encrypted workbooks are unsupported.",
            );
          if (lower.endsWith(".bin") || lower.endsWith(".xlsm"))
            return abort(
              "MACRO_ENABLED",
              "Unsupported binary or macro content.",
            );
          declared += entry.uncompressedSize;
          if (declared > options.maxExpandedBytes)
            return abort(
              "EXPANSION_LIMIT_EXCEEDED",
              "Declared archive expansion exceeds limit.",
            );
          if (!/\.(xml|rels)$/.test(lower)) {
            zip.readEntry();
            return;
          }
          zip.openReadStream(entry, (err, stream) => {
            if (stopped) {
              stream?.destroy();
              return;
            }
            if (err || !stream)
              return abort("MALFORMED_ENTRY", "Cannot read archive part.");
            const chunks: Buffer[] = [];
            let size = 0;
            stream.on("data", (chunk: Buffer) => {
              if (stopped) return;
              size += chunk.length;
              actual += chunk.length;
              if (
                size > entry.uncompressedSize ||
                actual > options.maxExpandedBytes
              )
                return abort(
                  "DECOMPRESSION_BOMB",
                  "Actual archive expansion exceeds limit.",
                  stream,
                );
              chunks.push(chunk);
            });
            stream.on("error", () =>
              abort("STREAM_ERROR", "Invalid compressed archive part.", stream),
            );
            stream.on("end", () => {
              if (stopped) return;
              try {
                const xml = new TextDecoder("utf-8", { fatal: true }).decode(
                  Buffer.concat(chunks),
                );
                if (lower.includes("externallink"))
                  throw new Error("EXTERNAL_LINK");
                if (
                  lower === "[content_types].xml" &&
                  /macroenabled|vbaproject/i.test(xml)
                )
                  throw new Error("MACRO_ENABLED");
                const owner = name.includes("/_rels/")
                  ? name.replace("/_rels/", "/").replace(/\.rels$/, "")
                  : "";
                const ids = new Set<string>();
                readXml(xml, {
                  open: (tag) => {
                    if (tag.local === "f") throw new Error("FORMULA_CELL");
                    if (tag.local === "Relationship") {
                      if (
                        (attribute(tag, "TargetMode") ?? "").toLowerCase() ===
                        "external"
                      )
                        throw new Error("EXTERNAL_LINK");
                      const id = attribute(tag, "Id"),
                        target = attribute(tag, "Target");
                      if (!id || !target || ids.has(id))
                        throw new Error("INVALID_RELATIONSHIP");
                      ids.add(id);
                      relationshipTarget(owner || "root.xml", target);
                    }
                  },
                });
                entries.set(name, xml);
                zip.readEntry();
              } catch (e) {
                const code = e instanceof Error ? e.message : "MALFORMED_XML";
                abort(
                  ["FORMULA_CELL", "EXTERNAL_LINK", "MACRO_ENABLED"].includes(
                    code,
                  )
                    ? code
                    : "MALFORMED_XML",
                  "Unsupported or malformed workbook XML.",
                  stream,
                );
              }
            });
          });
        });
        zip.on("end", () => {
          if (!stopped) {
            stopped = true;
            resolve({
              success: true,
              inputHash: createHash("sha256").update(bytes).digest("hex"),
              entries,
              hasExternalLinks: false,
              hasFormulaCells: false,
            });
          }
        });
        zip.readEntry();
      },
    );
  });
}
