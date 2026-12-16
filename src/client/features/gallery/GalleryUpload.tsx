import { useEffect, useRef, useState } from "react";
import { LoadingAction } from "../../components/LoadingSkeleton.js";
import { FormSelect } from "../../components/FormSelect.js";
import { Icon } from "../../components/Icon.js";
import { EventDialog } from "../events/EventsWorkspace.js";
import type { GalleryEvent } from "./gallery-sample.js";

type QueueItem = {
  id: string;
  file: File;
  state: "queued" | "processing" | "done" | "failed";
  error?: string;
  retryable?: boolean;
  src?: string;
};

const mimeTypes = ["image/jpeg", "image/png", "image/webp"];
const maxBytes = 25_000_000;
const maxBatch = 12;

export function GalleryUpload({ events, uploader, onAdd, onClose, shared = false }: {
  shared?: boolean;
  events: GalleryEvent[];
  uploader: string;
  onAdd: (file: File, eventId: string) => string | Promise<string>;
  onClose: () => void;
}) {
  const [eventId, setEventId] = useState("");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const active = useRef(true);
  const previews = useRef(new Set<string>());
  useEffect(() => {
    active.current = true;
    const urls = previews.current;
    return () => {
      active.current = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  function enqueue(files: FileList) {
    const slots = maxBatch - queue.length;
    if (files.length > slots) setNotice(`Choose up to ${maxBatch} photos per batch.`);
    else setNotice("");
    const additions = Array.from(files).slice(0, slots).map((file): QueueItem => {
      const error = !mimeTypes.includes(file.type) ? "Choose a JPEG, PNG, or WebP photo."
        : file.size === 0 || file.size > maxBytes ? "Choose a photo up to 25 MB." : undefined;
      const src = error ? undefined : URL.createObjectURL(file);
      if (src) previews.current.add(src);
      return { id: crypto.randomUUID(), file, error, src, state: error ? "failed" : "queued" };
    });
    setQueue((current) => [...current, ...additions]);
  }

  async function process(items: QueueItem[]) {
    setBusy(true);
    try {
      for (const item of items) {
        setQueue((current) => current.map((row) => row.id === item.id ? { ...row, state: "processing", error: undefined } : row));
        let bitmap: ImageBitmap | undefined;
        try {
          bitmap = await createImageBitmap(item.file);
          if (!active.current) return;
          try { await onAdd(item.file, eventId); } catch (error) {
            if (active.current) setQueue((current) => current.map((row) => row.id === item.id ? { ...row, state: "failed", retryable: true, error: error instanceof Error ? error.message : "Upload failed." } : row));
            continue;
          }
          if (!active.current) return;
          setQueue((current) => current.map((row) => row.id === item.id ? { ...row, state: "done" } : row));
        } catch {
          if (!active.current) return;
          setQueue((current) => current.map((row) => row.id === item.id ? { ...row, state: "failed", error: "Couldn’t open this photo." } : row));
        } finally {
          bitmap?.close();
        }
      }
    } finally {
      if (active.current) setBusy(false);
    }
  }

  const pending = queue.filter((item) => item.state === "queued");
  const completed = queue.filter((item) => item.state === "done").length;
  const processing = queue.filter((item) => item.state === "processing").length;
  return <EventDialog title="Upload photos" subtitle={`Uploading as ${uploader}`}
    className="gallery-upload-dialog" busy={busy} onClose={onClose}>
    {!shared && <div className="gallery-upload-context"><span>Preview</span> Photos appear in this gallery preview only.</div>}
    <div className="gallery-upload-body">
      <label className="gallery-upload-event">Event (optional)
        <FormSelect value={eventId} disabled={busy || completed > 0} onChange={(event) => setEventId(event.target.value)}>
          <option value="">No event</option>
          {events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
        </FormSelect>
      </label>
      <div className="gallery-drop-zone" data-dragging={dragging}
        onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); if (!busy) enqueue(event.dataTransfer.files); }}>
        <span className="gallery-drop-icon"><Icon name="cloud_upload" /></span>
        <strong>Drag and drop multiple photos here</strong>
        <p>JPEG, PNG, or WebP up to 25 MB each</p>
        <input ref={picker} hidden type="file" accept={mimeTypes.join(",")} multiple onChange={(event) => {
          if (event.target.files) enqueue(event.target.files);
          event.target.value = "";
        }} />
        <button type="button" className="button button-secondary" disabled={busy || queue.length >= maxBatch} onClick={() => picker.current?.click()}>Choose photos</button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {queue.length > 0 && <>
        <div className="gallery-queue-count"><strong>Selected photos ({queue.length})</strong>
          <span role="status">{completed} uploaded · {processing} uploading · {pending.length} queued · {queue.filter((item) => item.state === "failed").length} failed</span>
        </div>
        <ul className="gallery-queue">
          {queue.map((item) => <li key={item.id} data-state={item.state}>
            <span className="gallery-queue-icon">
              <Icon name="image" />
              {item.src && <img src={item.src} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}
            </span>
            <div><strong>{item.file.name}</strong>
              <p>{item.error || (item.state === "done" ? "Added to gallery" : item.state === "processing" ? (shared ? "Uploading photo…" : "Preparing photo…") : "Waiting to upload…")}</p>
              {item.state === "processing" && <progress aria-label={`Preparing ${item.file.name}`} />}
            </div>
            {item.state === "failed" && <div className="gallery-queue-actions">
              {(item.retryable || item.error === "Couldn’t open this photo.") && <button type="button" className="button button-secondary" disabled={busy} onClick={() => void process([item])}>Retry</button>}
              <button type="button" className="button button-secondary" aria-label={`Remove ${item.file.name} from queue`} disabled={busy}
                onClick={() => {
                  if (item.src && previews.current.delete(item.src)) URL.revokeObjectURL(item.src);
                  setQueue((current) => current.filter((row) => row.id !== item.id));
                }}>Remove</button>
            </div>}
            {item.state === "done" && <span className="overview-tag" data-tone="green">Done</span>}
            {item.state === "queued" && <span className="overview-tag" data-tone="neutral">Queued</span>}
          </li>)}
        </ul>
      </>}
    </div>
    <footer className="event-dialog-actions">
      <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>{completed ? "Close" : "Cancel"}</button>
      <button type="button" className="button button-primary" disabled={busy || !pending.length}
        onClick={() => void process(pending)}><LoadingAction pending={busy}>{busy ? "Preparing photos" : pending.length ? `Upload ${pending.length} ${pending.length === 1 ? "photo" : "photos"}` : "Upload photos"}</LoadingAction></button>
    </footer>
  </EventDialog>;
}
