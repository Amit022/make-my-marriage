import type { GalleryList, GalleryRequest } from "../../../shared/contracts/gallery.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { useEffect, useRef, useState } from "react";
import { FormSelect } from "../../components/FormSelect.js";
import { Icon } from "../../components/Icon.js";
import { LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { GalleryUpload } from "./GalleryUpload.js";
import { sampleEvents, samplePhotos, type GalleryEvent, type GalleryPhoto } from "./gallery-sample.js";
import "./photo-gallery.css";

const pageSize = 8;

export function GallerySkeleton() {
  return <LoadingSkeleton className="photo-gallery" label="Loading photo gallery">
    <div className="gallery-heading"><SkeletonBlock width="190px" height={33} /><SkeletonBlock width="120px" height={38} /></div>
    <div className="gallery-toolbar"><SkeletonBlock width="min(100%, 380px)" height={34} /></div>
    <div className="gallery-grid">
      {Array.from({ length: pageSize }, (_, index) => <div className="gallery-card" key={index}>
        <span className="gallery-photo-placeholder skeleton-block" />
        <div className="gallery-attribution"><SkeletonBlock width="70%" /><SkeletonBlock width="52%" height={11} /></div>
      </div>)}
    </div>
  </LoadingSkeleton>;
}

function PhotoViewer({ photo, eventName, position, count, date, weddingName, canRemove, confirmRemoval, shared, onStep, onClose, onRemove, onDownload }: {
  photo: GalleryPhoto; eventName: string; position: number; count: number; date: string; weddingName: string; canRemove: boolean; confirmRemoval: boolean; shared: boolean;
  onStep: (step: number) => void; onClose: () => void; onRemove: () => Promise<void>; onDownload?: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [removing, setRemoving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [removeError, setRemoveError] = useState("");
  const [confirming, setConfirming] = useState(confirmRemoval);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return <dialog ref={dialog} className="gallery-viewer" aria-label="Full photo viewer"
    onCancel={(event) => { event.preventDefault(); if (removing) return; if (confirming) setConfirming(false); else onClose(); }}
    onKeyDown={(event) => {
      if (confirming || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
      event.preventDefault();
      onStep(event.key === "ArrowLeft" ? -1 : 1);
    }}>
    <div className="gallery-viewer-layout">
      <header><button type="button" aria-label="Close photo viewer" disabled={removing} onClick={onClose}><Icon name="close" /></button>
        <span aria-live="polite">Photo {position} of {count}</span></header>
      <div className="gallery-viewer-stage">
        <button type="button" aria-label="Previous photo" disabled={confirming || position <= 1} onClick={() => onStep(-1)}><Icon name="chevron_left" /></button>
        <img src={photo.src} alt={`${eventName || "Wedding"} photo uploaded by ${photo.uploader}`} />
        <button type="button" aria-label="Next photo" disabled={confirming || position >= count} onClick={() => onStep(1)}><Icon name="chevron_right" /></button>
      </div>
      <footer>
        {confirming ? <>
          <div><strong>Remove this photo?</strong><p>It will be removed from {shared ? "the shared gallery" : "this gallery preview"}.</p>{removeError && <p role="alert">{removeError}</p>}</div>
          <div className="gallery-remove-actions">
            <button type="button" className="button button-secondary" disabled={removing} onClick={() => setConfirming(false)}>Cancel</button>
            <button type="button" className="button button-primary" disabled={removing} onClick={async () => {
              setRemoving(true);
              try { await onRemove(); } catch (error) { setRemoveError(authErrorMessage(error)); setRemoving(false); }
            }}>Remove photo</button>
          </div>
        </> : <>
          <div><strong>{eventName && `${eventName} · `}Uploaded by {photo.uploader} · {date}</strong><p>{weddingName}</p></div>
          <div className="gallery-remove-actions">
            {onDownload && <button type="button" className="button button-secondary" disabled={downloading} onClick={async () => {
              setDownloading(true);
              setDownloadError("");
              try { await onDownload(); }
              catch (error) { setDownloadError(authErrorMessage(error)); }
              finally { setDownloading(false); }
            }}><Icon name="download" /> {downloading ? "Preparing download…" : "Download photo"}</button>}
          {canRemove && <button type="button" className="button gallery-remove" onClick={() => setConfirming(true)}><Icon name="delete" /> Remove photo</button>}
          </div>
          {downloadError && <p role="alert">{downloadError}</p>}
        </>}
      </footer>
    </div>
  </dialog>;
}

export function PhotoGallery({ weddingName, uploader, timeZone, canRemove = false, guest = false, weddingEvents = [], scope, token }: {
  scope?: string; token?: string;
  weddingName: string; uploader: string; timeZone: string; canRemove?: boolean; guest?: boolean; weddingEvents?: GalleryEvent[];
}) {
  const [photos, setPhotos] = useState(scope ? [] : samplePhotos);
  const [shared, setShared] = useState(Boolean(scope));
  const [list, setList] = useState<GalleryList>();
  const [loadError, setLoadError] = useState("");
  const [revision, setRevision] = useState(0);
  const [displaySource, setDisplaySource] = useState<{ id: string; src: string }>();
  const request = <T,>(body: GalleryRequest, signal?: AbortSignal) => apiRequest<T>(`/gallery/${scope}`, { ...body, token }, signal);
  const [filter, setFilter] = useState("");
  const [oldestFirst, setOldestFirst] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewId, setViewId] = useState<string>();
  const [removeRequested, setRemoveRequested] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const objectUrls = useRef(new Set<string>());
  useEffect(() => {
    const urls = objectUrls.current;
    return () => { urls.forEach((url) => URL.revokeObjectURL(url)); urls.clear(); };
  }, []);

  useEffect(() => {
    if (!scope || !shared) return;
    const controller = new AbortController();
    setList(undefined);
    setLoadError("");
    apiRequest<GalleryList>(`/gallery/${scope}`, { action: "list", token, eventId: filter || undefined, oldest: oldestFirst }, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setList(result); })
      .catch((error) => { if (!controller.signal.aborted) setLoadError(authErrorMessage(error)); });
    return () => controller.abort();
  }, [scope, shared, token, filter, oldestFirst, revision]);

  useEffect(() => {
    if (!scope || !shared || !viewId) return;
    const controller = new AbortController();
    apiRequest<{ src: string }>(`/gallery/${scope}`, { action: "view", token, photoId: viewId }, controller.signal)
      .then(({ src }) => { if (!controller.signal.aborted) setDisplaySource({ id: viewId, src }); })
      .catch(() => { if (!controller.signal.aborted) setAnnouncement("Full-size photo is unavailable."); });
    return () => controller.abort();
  }, [scope, shared, token, viewId]);

  const events = shared ? list?.events ?? weddingEvents : [...sampleEvents, ...weddingEvents];
  const filtered = photos.filter((photo) => !filter || photo.eventId === filter)
    .sort((a, b) => {
      const sampleOrder = Number(a.id.startsWith("sample-")) - Number(b.id.startsWith("sample-"));
      const newest = sampleOrder || b.uploadedAt.localeCompare(a.uploadedAt);
      return oldestFirst ? -newest : newest;
    });
  const ordered = shared ? list?.photos ?? [] : filtered;
  const visible = shared ? ordered : ordered.slice(0, limit);
  const selection = ordered.findIndex((photo) => photo.id === viewId);
  const active = ordered[selection];
  const formatter = new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
    timeZone: list?.timeZone ?? timeZone, timeZoneName: "short",
  });
  const eventName = (id: string) => events.find((event) => event.id === id)?.name ?? "";

  async function addPhoto(file: File, eventId: string) {
    if (shared) {
      const { photoId, url } = await request<{ photoId: string; url: string }>({
        action: "start", eventId: eventId || undefined, bytes: file.size, type: file.type as "image/jpeg" | "image/png" | "image/webp",
      });
      const response = await fetch(url, { method: "PUT", body: file, headers: { "Content-Type": file.type }, signal: AbortSignal.timeout(120_000) });
      if (!response.ok) throw new Error("Couldn’t upload this photo to storage. Try again.");
      await request<void>({ action: "finish", photoId });
      setFilter("");
      setOldestFirst(false);
      setRevision((value) => value + 1);
      return "";
    }
    const src = URL.createObjectURL(file);
    objectUrls.current.add(src);
    setPhotos((current) => [{ id: crypto.randomUUID(), src, eventId, uploader, uploadedAt: new Date().toISOString() }, ...current]);
    setFilter("");
    setOldestFirst(false);
    setLimit(pageSize);
    setAnnouncement("Photo added to this preview.");
    return src;
  }

  if (shared && loadError) return <section className="gallery-empty"><h2>Photo Gallery</h2><p role="alert">{loadError}</p>
    <button className="button button-secondary" onClick={() => setRevision((value) => value + 1)}>Retry</button>
    <button className="button button-secondary" onClick={() => { setShared(false); setPhotos(samplePhotos); }}>Open sample preview</button>
  </section>;
  if (shared && !list && !uploadOpen) return <GallerySkeleton />;

  const Heading = guest ? "h2" : "h1";

  return <section className="photo-gallery" data-guest={guest} aria-labelledby="photo-gallery-heading">
    <header className="gallery-heading">
      <div><Heading id="photo-gallery-heading">Photo Gallery</Heading><p>Share and relive moments from your wedding.</p></div>
      <button type="button" className="button button-primary" onClick={() => setUploadOpen(true)}><Icon name="upload" /> Upload photos</button>
    </header>
    {!shared && <p className="gallery-preview-note">Gallery preview · Sample photos are shown. Added photos stay in this tab until you leave the gallery.</p>}
    <span className="loading-announcement" role="status">{announcement}</span>
    <div className="gallery-toolbar">
      <div className="gallery-filters" role="group" aria-label="Filter photos by event">
        {[{ id: "", name: "All photos" }, ...events].map(({ id, name }) => <button type="button" key={id} className="button button-secondary"
          aria-pressed={filter === id} onClick={() => { setFilter(id); setLimit(pageSize); }}>{name}</button>)}
      </div>
      <div className="gallery-sort"><span>{visible.length} of {shared ? list?.total ?? 0 : filtered.length} photos</span>
        <FormSelect aria-label="Sort photos" value={oldestFirst ? "oldest" : "newest"} onChange={(event) => { setOldestFirst(event.target.value === "oldest"); setLimit(pageSize); }}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
        </FormSelect>
      </div>
    </div>
    {visible.length > 0 ? <ul className="gallery-grid">
      {visible.map((photo) => <li className="gallery-card" key={photo.id}>
        <button className="gallery-photo" type="button" onClick={() => setViewId(photo.id)}
          aria-label={`View ${eventName(photo.eventId) || "wedding"} photo uploaded by ${photo.uploader}`}>
          <img src={photo.src} alt="" loading="lazy" decoding="async" />
          {photo.eventId && <span className="gallery-event-badge">{eventName(photo.eventId)}</span>}
        </button>
        {canRemove && <button className="gallery-delete-icon" type="button" aria-label={`Remove photo uploaded by ${photo.uploader}`}
          onClick={() => { setRemoveRequested(true); setViewId(photo.id); }}><Icon name="delete" /></button>}
        <div className="gallery-attribution"><strong>Uploaded by {photo.uploader}</strong>
          <time dateTime={photo.uploadedAt}>{formatter.format(new Date(photo.uploadedAt))}</time>
        </div>
      </li>)}
    </ul> : <div className="gallery-empty"><Icon name="photo_library" /><h3>{filter ? "No photos for this event" : "No photos yet"}</h3>
      <p>Add your first photo to the gallery.</p>
      <button type="button" className="button button-primary" onClick={() => setUploadOpen(true)}>Upload photos</button>
    </div>}
    {(shared ? list?.nextCursor : visible.length < filtered.length) && <div className="gallery-load-more">
      <button type="button" className="button button-secondary" onClick={async () => {
        if (!shared) { setLimit((current) => current + pageSize); return; }
        const current = list;
        if (!current?.nextCursor) return;
        try {
          const next = await request<GalleryList>({ action: "list", eventId: filter || undefined, cursor: current.nextCursor, oldest: oldestFirst });
          setList((active) => active === current ? { ...next, photos: [...current.photos, ...next.photos] } : active);
        } catch (error) { setAnnouncement(authErrorMessage(error)); }
      }}>Load more</button>
    </div>}
    {uploadOpen && <GalleryUpload shared={shared} events={events} uploader={uploader} onAdd={addPhoto} onClose={() => setUploadOpen(false)} />}
    {active && <PhotoViewer shared={shared} photo={displaySource?.id === active.id ? { ...active, src: displaySource.src } : active} eventName={eventName(active.eventId)} position={selection + 1} count={ordered.length}
      date={formatter.format(new Date(active.uploadedAt))} weddingName={weddingName} canRemove={canRemove} confirmRemoval={canRemove && removeRequested} onClose={() => { setRemoveRequested(false); setViewId(undefined); }}
      onStep={(step) => {
        const next = selection + step;
        if (!ordered[next]) return;
        setLimit((current) => Math.max(current, next + 1));
        setViewId(ordered[next]?.id);
      }}
      onDownload={shared ? async () => {
        const { src } = await request<{ src: string }>({ action: "download", photoId: active.id });
        const link = document.createElement("a");
        link.href = src;
        link.rel = "noreferrer";
        document.body.append(link);
        link.click();
        link.remove();
      } : undefined}
      onRemove={async () => {
        if (!canRemove) return;
        if (shared) {
          await request<void>({ action: "remove", photoId: active.id });
          setViewId(undefined);
          setRemoveRequested(false);
          setRevision((value) => value + 1);
          return;
        }
        setPhotos((current) => current.filter(({ id }) => id !== active.id));
        if (objectUrls.current.delete(active.src)) URL.revokeObjectURL(active.src);
        setRemoveRequested(false);
        setViewId(undefined);
        setAnnouncement("Photo removed from this preview.");
      }} />}
  </section>;
}
