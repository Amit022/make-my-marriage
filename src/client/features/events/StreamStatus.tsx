import type { EventStream, GuestEventStream } from "../../../shared/contracts/event.js";
import { Icon } from "../../components/Icon.js";

export const streamStatusText: Record<EventStream["state"], string> = {
  live: "Live now", upcoming: "Upcoming", ended: "Stream ended", unavailable: "Unavailable",
};

export function StreamStatus({ stream }: { stream: GuestEventStream }) {
  return (
    <>
      <span className="event-stream-badge" data-state={stream.state}>{streamStatusText[stream.state]}</span>
      {stream.watchUrl && (
        <a className="button button-primary event-stream-watch" href={stream.watchUrl} target="_blank" rel="noreferrer">
          <Icon name="play_circle" /> Watch on YouTube
        </a>
      )}
    </>
  );
}
