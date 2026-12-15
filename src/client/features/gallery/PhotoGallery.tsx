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

function PhotoViewer({ photo, eventName, position, count, date, weddingName, canRemove, confirmRemoval, onStep, onClose, onRemove }: {
  photo: GalleryPhoto; eventName: string; position: number; count: number; date: string; weddingName: string; canRemove: boolean; confirmRemoval: boolean;
  onStep: (step: number) => void; onClose: () => void; onRemove: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState(confirmRemoval);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return <dialog ref={dialog} className="gallery-viewer" aria-label="Full photo viewer"
    onCancel={(event) => { event.preventDefault(); if (confirming) setConfirming(false); else onClose(); }}
    onKeyDown={(event) => {
      if (confirming || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
      event.preventDefault();
      onStep(event.key === "ArrowLeft" ? -1 : 1);
    }}>
    <div className="gallery-viewer-layout">
      <header><button type="button" aria-label="Close photo viewer" onClick={onClose}><Icon name="close" /></button>
        <span aria-live="polite">Photo {position} of {count}</span></header>
      <div className="gallery-viewer-stage">
        <button type="button" aria-label="Previous photo" disabled={confirming || position <= 1} onClick={() => onStep(-1)}><Icon name="chevron_left" /></button>
        <img src={photo.src} alt={`${eventName || "Wedding"} photo uploaded by ${photo.uploader}`} />
        <button type="button" aria-label="Next photo" disabled={confirming || position >= count} onClick={() => onStep(1)}><Icon name="chevron_right" /></button>
      </div>
      <footer>
        {confirming ? <>
          <div><strong>Remove this photo?</strong><p>It will be removed from this gallery preview.</p></div>
          <div className="gallery-remove-actions">
            <button type="button" className="button button-secondary" onClick={() => setConfirming(false)}>Cancel</button>
            <button type="button" className="button button-primary" onClick={onRemove}>Remove photo</button>
          </div>
        </> : <>
          <div><strong>{eventName && `${eventName} · `}Uploaded by {photo.uploader} · {date}</strong><p>{weddingName}</p></div>
          {canRemove && <button type="button" className="button gallery-remove" onClick={() => setConfirming(true)}><Icon name="delete" /> Remove photo</button>}
        </>}
      </footer>
    </div>
  </dialog>;
}

export function PhotoGallery({ weddingName, uploader, timeZone, canRemove = false, guest = false, weddingEvents = [] }: {
  weddingName: string; uploader: string; timeZone: string; canRemove?: boolean; guest?: boolean; weddingEvents?: GalleryEvent[];
}) {
  const [photos, setPhotos] = useState(samplePhotos);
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

  const events = [...sampleEvents, ...weddingEvents];
  const filtered = photos.filter((photo) => !filter || photo.eventId === filter)
    .sort((a, b) => {
      const sampleOrder = Number(a.id.startsWith("sample-")) - Number(b.id.startsWith("sample-"));
      const newest = sampleOrder || b.uploadedAt.localeCompare(a.uploadedAt);
      return oldestFirst ? -newest : newest;
    });
  const visible = filtered.slice(0, limit);
  const selection = filtered.findIndex((photo) => photo.id === viewId);
  const active = filtered[selection];
  const formatter = new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
    timeZone, timeZoneName: "short",
  });
  const eventName = (id: string) => events.find((event) => event.id === id)?.name ?? "";

  function addPhoto(file: File, eventId: string) {
    const src = URL.createObjectURL(file);
    objectUrls.current.add(src);
    setPhotos((current) => [{ id: crypto.randomUUID(), src, eventId, uploader, uploadedAt: new Date().toISOString() }, ...current]);
    setFilter("");
    setOldestFirst(false);
    setLimit(pageSize);
    setAnnouncement("Photo added to this preview.");
    return src;
  }

  const Heading = guest ? "h2" : "h1";

  return <section className="photo-gallery" data-guest={guest} aria-labelledby="photo-gallery-heading">
    <header className="gallery-heading">
      <div><Heading id="photo-gallery-heading">Photo Gallery</Heading><p>Share and relive moments from your wedding.</p></div>
      <button type="button" className="button button-primary" onClick={() => setUploadOpen(true)}><Icon name="upload" /> Upload photos</button>
    </header>
    <p className="gallery-preview-note">Gallery preview · Sample photos are shown. Added photos stay in this tab until you leave the gallery.</p>
    <span className="loading-announcement" role="status">{announcement}</span>
    <div className="gallery-toolbar">
      <div className="gallery-filters" role="group" aria-label="Filter photos by event">
        {[{ id: "", name: "All photos" }, ...events].map(({ id, name }) => <button type="button" key={id} className="button button-secondary"
          aria-pressed={filter === id} onClick={() => { setFilter(id); setLimit(pageSize); }}>{name}</button>)}
      </div>
      <div className="gallery-sort"><span>{visible.length} of {filtered.length} photos</span>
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
    {visible.length < filtered.length && <div className="gallery-load-more">
      <button type="button" className="button button-secondary" onClick={() => setLimit((current) => current + pageSize)}>Load more</button>
    </div>}
    {uploadOpen && <GalleryUpload events={events} uploader={uploader} onAdd={addPhoto} onClose={() => setUploadOpen(false)} />}
    {active && <PhotoViewer photo={active} eventName={eventName(active.eventId)} position={selection + 1} count={filtered.length}
      date={formatter.format(new Date(active.uploadedAt))} weddingName={weddingName} canRemove={canRemove} confirmRemoval={canRemove && removeRequested} onClose={() => { setRemoveRequested(false); setViewId(undefined); }}
      onStep={(step) => {
        const next = selection + step;
        if (!filtered[next]) return;
        setLimit((current) => Math.max(current, next + 1));
        setViewId(filtered[next]?.id);
      }}
      onRemove={() => {
        if (!canRemove) return;
        setPhotos((current) => current.filter(({ id }) => id !== active.id));
        if (objectUrls.current.delete(active.src)) URL.revokeObjectURL(active.src);
        setRemoveRequested(false);
        setViewId(undefined);
        setAnnouncement("Photo removed from this preview.");
      }} />}
  </section>;
}
