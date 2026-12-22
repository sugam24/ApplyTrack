import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { windowOpened } from "../ui/controls";
import { X, ZoomIn, ZoomOut, ExternalLink, FolderOpen } from "lucide-react";

export type Viewable = { digest: string; filename: string; path?: string | null };

function bytes(base64: string) {
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
const kind = (name: string) => {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return "pdf";
  if (["png", "jpg", "jpeg"].includes(ext)) return "image";
  if (["txt", "md"].includes(ext)) return "text";
  return "other";
};

/** Renders every page of a PDF into canvases with pdf.js, entirely offline. */
function Pdf({ data, zoom }: { data: Uint8Array; zoom: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    let destroy = () => {};
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        const task = pdfjs.getDocument({
          data: data.slice(),
          standardFontDataUrl: "/pdfjs/standard_fonts/",
          cMapUrl: "/pdfjs/cmaps/",
          wasmUrl: "/pdfjs/wasm/",
        });
        destroy = () => void task.destroy();
        const pdf = await task.promise;
        const holder = box.current;
        if (!holder || cancelled) return;
        holder.replaceChildren();
        const width = holder.clientWidth || 800;
        for (let n = 1; n <= pdf.numPages && !cancelled; n++) {
          const page = await pdf.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const scale = ((width - 32) / base.width) * zoom;
          const view = page.getViewport({ scale: scale * devicePixelRatio });
          const canvas = document.createElement("canvas");
          canvas.width = view.width;
          canvas.height = view.height;
          canvas.style.width = view.width / devicePixelRatio + "px";
          canvas.setAttribute("aria-label", `Page ${n} of ${pdf.numPages}`);
          holder.append(canvas);
          await page.render({ canvas, viewport: view }).promise;
        }
      } catch {
        if (!cancelled)
          setError(
            "This PDF could not be shown here. Use “Open in default app”.",
          );
      }
    })();
    return () => {
      cancelled = true;
      destroy();
    };
  }, [data, zoom]);
  return error ? <p role="alert">{error}</p> : <div className="pages" ref={box} />;
}

export default function Viewer({
  doc,
  onClose,
  openExternal,
}: {
  doc: Viewable;
  onClose: () => void;
  openExternal: (digest: string) => void;
}) {
  const [data, setData] = useState<Uint8Array>();
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1);
  const type = kind(doc.filename);
  useEffect(() => {
    if (type === "other") return;
    invoke<string>("document_file", { digest: doc.digest, action: "read" })
      .then((b) => setData(bytes(b)))
      .catch((e) => setError(String(e)));
  }, [doc.digest, type]);
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (type !== "image" || !data) return;
    const mime = /\.png$/i.test(doc.filename) ? "image/png" : "image/jpeg";
    const made = URL.createObjectURL(new Blob([data.slice()], { type: mime }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [data, type, doc.filename]);
  // A real window of its own, so it opens above a form or record and gets Escape first.
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    d.focus();
    const closed = windowOpened(d);
    return () => {
      closed();
      if (d.open) d.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className="viewer"
      aria-label={doc.filename}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
        <header>
          <h2 title={doc.path ?? undefined}>{doc.filename}</h2>
          <div className="inline">
            {type === "pdf" && (
              <>
                <button
                  aria-label="Zoom out"
                  title="Zoom out"
                  onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                >
                  <ZoomOut />
                </button>
                <span>{Math.round(zoom * 100)}%</span>
                <button
                  aria-label="Zoom in"
                  title="Zoom in"
                  onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                >
                  <ZoomIn />
                </button>
              </>
            )}
            <button onClick={() => openExternal(doc.digest)}>
              <ExternalLink /> Open in default app
            </button>
            <button
              onClick={() =>
                invoke("document_file", {
                  digest: doc.digest,
                  action: "reveal",
                }).catch((e) => setError(String(e)))
              }
            >
              <FolderOpen /> Show in folder
            </button>
            <button aria-label="Close viewer" title="Close (Esc)" onClick={onClose}>
              <X />
            </button>
          </div>
        </header>
        <div className="sheet">
          {error ? (
            <p role="alert">{error}</p>
          ) : type === "other" ? (
            <p>
              Word and ODT files can’t be previewed inside ApplyTrack. Use “Open
              in default app” to view it in LibreOffice or Word.
            </p>
          ) : !data ? (
            <p role="status">Loading…</p>
          ) : type === "pdf" ? (
            <Pdf data={data} zoom={zoom} />
          ) : type === "image" ? (
            url && <img src={url} alt={doc.filename} />
          ) : (
            <pre>{new TextDecoder().decode(data)}</pre>
          )}
        </div>
    </dialog>
  );
}
