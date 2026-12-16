// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/client/app/App.js";
import { AuthPage } from "../src/client/features/auth/AuthPage.js";
import { FormSelect } from "../src/client/components/FormSelect.js";
import { RoleBadge } from "../src/client/components/RoleBadge.js";
import { PhotoGallery } from "../src/client/features/gallery/PhotoGallery.js";
import { GalleryUpload } from "../src/client/features/gallery/GalleryUpload.js";


import { WeddingOnboarding } from "../src/client/features/weddings/WeddingOnboarding.js";
import { EventForm } from "../src/client/features/events/EventForm.js";
import { TaskDialog } from "../src/client/features/tasks/TasksWorkspace.js";
import { AddGuestDialog } from "../src/client/features/guests/AddGuestDialog.js";

import { CueDialog } from "../src/client/features/events/EventCues.js";
import { ExistingGuestDialog } from "../src/client/features/events/ExistingGuestDialog.js";
import { LinkTaskDialog } from "../src/client/features/tasks/LinkTaskDialog.js";
import { EditProfileDialog } from "../src/client/features/weddings/EditProfileDialog.js";
import { PlannerInviteDialog } from "../src/client/features/weddings/PartnerInvite.js";

const weddingId = "123456789abcdef123456789";
const photoId = "223456789abcdef123456789";
const wedding = { id: weddingId, brideName: "Asha", groomName: "Amit", displayName: "Asha & Amit", weddingDate: "2027-12-01",
  primaryLocation: "Kolkata", timeZone: "UTC", currency: "INR", description: "" };

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
  Object.defineProperty(Element.prototype, "scrollTo", { configurable: true, value: vi.fn() });
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.setAttribute("open", ""); } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute("open"); } },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderApp(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

function plannerApi(fixtures: Record<string, unknown> = {}) {
  vi.stubGlobal("fetch", vi.fn(async (input: string, request?: RequestInit) => {
    const path = input.split("?")[0].replace(`/api/v1/weddings/${weddingId}`, "");
    const fixture = fixtures[`${request?.method ?? "GET"} ${path}`] ?? fixtures[path];
    if (fixture !== undefined) return Response.json(fixture);
    switch (path) {
      case "/api/v1/auth/me": return Response.json({ user: { displayName: "Asha" }, memberships: [{ weddingId, role: "admin" }] });
      case "/dashboard": return Response.json({ wedding });
      case "/events": return Response.json({ events: [], total: 0, nextCursor: null });
      case "/tasks/options": return Response.json({ owners: [], events: [] });
      case "/tasks/summary": return Response.json({ total: 0, done: 0, overdue: 0, nextOverdue: null });
      case "/tasks/due-next":
      case "/tasks": return Response.json({ tasks: [], total: 0, overdue: 0, hasTasks: false, nextCursor: null });
      case "/guests/options": return Response.json({ groups: [], households: [], events: [] });
      case "/guests/summary": return Response.json({ invited: 0, households: 0, confirmed: 0, awaiting: 0, declined: 0, maybe: 0 });
      case "/guests": return Response.json({ guests: [], total: 0, nextCursor: null });
      case "/schedule": return Response.json({ events: [], cues: [] });
      case "/budget": return Response.json({ vendors: [], events: [], targetMinor: null });
      case "/members": return Response.json({ members: [], invitations: [] });
      default: return Response.json({ error: { message: "Fixture unavailable" } }, { status: 404 });
    }
  }));
}

describe("planner routes", () => {
  it.each([
    ["", /welcome back/i], ["/events", /ceremonies & celebrations/i], ["/tasks", /tasks & milestones/i],
    ["/guests", /guests & invitations/i], ["/schedule", "Day-of Schedule"], ["/budget", /budget & vendors/i],
    ["/organizers", "Organizers"], ["/wedding-page", "Wedding Page"], ["/venue-and-decor", "Venue & Decor"],
    ["/rituals-and-ceremonies", "Rituals & Ceremonies"], ["/travel-and-stays", "Travel & Stays"],
  ])("renders %s with a role-scoped mocked workspace", async (path, heading) => {
    plannerApi();
    renderApp(`/weddings/${weddingId}${path}`);
    expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
  });

  it("shows the sign-in form for a signed-out workspace visitor", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: { message: "Sign in" } }, { status: 401 })));
    renderApp(`/weddings/${weddingId}`);
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });
});

describe("public and account screens", () => {
  it("links visitors from the landing page to sign up", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({}, { status: 401 })));
    renderApp("/");
    const start = screen.getAllByRole("link", { name: /start planning/i })[0];
    await userEvent.click(start);
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
  });

  it("redirects a new planner to wedding onboarding after sign-in", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ canCreateWedding: true, memberships: [] })));
    render(<MemoryRouter initialEntries={["/sign-in"]}><Routes>
      <Route path="/sign-in" element={<AuthPage route="/sign-in" />} />
      <Route path="/onboarding" element={<h1>Onboarding destination</h1>} />
    </Routes></MemoryRouter>);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Email address"), "asha@example.com");
    await user.type(screen.getByLabelText("Password"), "fixture-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Onboarding destination" })).toBeInTheDocument();
  });

  it("shows an invalid invitation message without sending an RSVP request", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderApp("/rsvp#invalid");
    expect(screen.getByRole("alert")).toHaveTextContent("This invitation link is incomplete.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renders the member role and forwards select changes", async () => {
    const onChange = vi.fn();
    render(<><RoleBadge role="organizer" /><FormSelect aria-label="Family side" onChange={onChange}>
      <option value="bride">Bride</option><option value="groom">Groom</option>
    </FormSelect></>);
    expect(screen.getByText("Manager")).toHaveAttribute("data-role", "organizer");
    await userEvent.selectOptions(screen.getByRole("combobox"), "groom");
    expect(onChange).toHaveBeenCalledOnce();
  });
});

describe("shared gallery permissions", () => {
  it.each([
    { role: "couple admin", scope: weddingId, canRemove: true },
    { role: "organizer", scope: weddingId, canRemove: false },
    { role: "guest", scope: "guest", canRemove: false },
  ])("allows $role to download and limits removal to administrators", async ({ scope, canRemove }) => {
    const fetchMock = vi.fn(async (_input: string, options: RequestInit) => {
      const { action } = JSON.parse(String(options.body));
      if (action === "list") return Response.json({
        photos: [{ id: photoId, src: "/thumb.webp", uploader: "Mira", uploadedAt: "2027-12-01T12:00:00Z", eventId: "" }],
        events: [], total: 1, timeZone: "UTC",
      });
      return Response.json({ src: "/download.webp" });
    });
    vi.stubGlobal("fetch", fetchMock);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<PhotoGallery scope={scope} guest={scope === "guest"} canRemove={canRemove}
      weddingName="Asha & Amit" uploader="Asha" timeZone="UTC" />);
    await userEvent.click(await screen.findByRole("button", { name: /view wedding photo/i }));
    const dialog = screen.getByRole("dialog");
    expect(Boolean(within(dialog).queryByRole("button", { name: /remove photo/i }))).toBe(canRemove);
    await userEvent.click(within(dialog).getByRole("button", { name: /download photo/i }));
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/gallery/${scope}`, expect.objectContaining({
      body: JSON.stringify({ action: "download", photoId }),
    }));
    expect(click).toHaveBeenCalledOnce();
  });
});

describe("planner form submissions", () => {
  function mockWrite(payload?: object) {
    const write = vi.fn(async (_url: string, _request: RequestInit) => payload ? Response.json(payload, { status: 201 }) : new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", write);
    return write;
  }

  it("requires creator role, then lets the couple skip first-event creation", async () => {
    const write = mockWrite(wedding);
    const completed = vi.fn();
    const { container } = render(<MemoryRouter><WeddingOnboarding onCreated={vi.fn()} onCompleted={completed} /></MemoryRouter>);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/bride’s name/i), "Asha");
    await user.type(screen.getByLabelText(/groom’s name/i), "Amit");
    await user.type(screen.getByLabelText(/event place/i), "Kolkata");
    fireEvent.change(container.querySelector("#weddingDate")!, { target: { value: "2027-12-01" } });
    await user.selectOptions(screen.getByLabelText(/time zone/i), "UTC");
    await user.click(screen.getByRole("button", { name: "Suggest wedding title" }));
    await user.click(screen.getByRole("button", { name: /next: create event/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/choose whether/i);
    expect(write).not.toHaveBeenCalled();
    await user.selectOptions(screen.getByLabelText(/i’m the/i), "bride");
    await user.click(screen.getByRole("button", { name: /next: create event/i }));
    expect(screen.getByRole("heading", { name: "Create your first event" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Skip & create workspace" }));
    await waitFor(() => expect(completed).toHaveBeenCalledWith(wedding));
    const [url, request] = write.mock.calls[0];
    expect(url).toBe("/api/v1/weddings");
    expect(JSON.parse(String(request.body))).toMatchObject({ creatorSide: "bride", firstEvent: null,
      wedding: { brideName: "Asha", groomName: "Amit", currency: "INR" } });
  });

  it("converts an event's local date and time to UTC on submit", async () => {
    const write = mockWrite({ id: photoId });
    const saved = vi.fn();
    render(<EventForm apiPath="/weddings/example/events" defaultZone="UTC" onCancel={vi.fn()} onSaved={saved} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Sangeet" }));
    await user.selectOptions(screen.getByLabelText(/event time zone/i), screen.getByRole<HTMLOptionElement>("option", { name: /India Standard Time/ }).value);
    fireEvent.change(screen.getByLabelText(/^date/i), { target: { value: "2027-12-01" } });
    fireEvent.change(screen.getByLabelText(/start time/i), { target: { value: "19:00" } });
    await user.type(screen.getByLabelText(/venue or location name/i), "Darbar Hall");
    await user.click(screen.getByRole("button", { name: "Create event" }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    const [, request] = write.mock.calls[0];
    expect(JSON.parse(String(request.body))).toMatchObject({
      name: "Sangeet", startsAt: "2027-12-01T13:30:00.000Z", location: { name: "Darbar Hall" },
    });
  });

  it("creates a task linked to the selected event and owner", async () => {
    const write = mockWrite();
    const saved = vi.fn();
    render(<TaskDialog path="/weddings/example/tasks" eventId={photoId}
      options={{ events: [{ id: photoId, name: "Sangeet" }], owners: [{ id: weddingId, name: "Mira" }] }} onClose={vi.fn()} onSaved={saved} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/task title/i), "Confirm venue");
    await user.selectOptions(screen.getByLabelText("Owner"), weddingId);
    await user.click(screen.getByRole("button", { name: "Add task" }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    const [, request] = write.mock.calls[0];
    expect(JSON.parse(String(request.body))).toMatchObject({ title: "Confirm venue", assigneeId: weddingId, eventId: photoId, dueDate: null, status: "todo" });
  });

  it("adds a guest for the requested event with normalized email and a family side", async () => {
    const result = { id: weddingId, displayName: "Mira" };
    const write = mockWrite(result);
    const saved = vi.fn();
    const closed = vi.fn();
    render(<MemoryRouter><AddGuestDialog guestPath="/weddings/example/guests" eventId={photoId} onClose={closed} onSaved={saved} /></MemoryRouter>);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/full name/i), "Mira");
    await user.type(screen.getByRole("textbox", { name: "Email" }), "MIRA@example.com");
    await user.selectOptions(screen.getByLabelText(/family side/i), "Bride’s side");
    await user.click(screen.getByRole("button", { name: "Save & send invite" }));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(result));
    expect(closed).toHaveBeenCalledOnce();
    const [, request] = write.mock.calls[0];
    expect(JSON.parse(String(request.body))).toMatchObject({
      email: "mira@example.com", groupName: "Bride’s side", eventIds: [photoId], sendInvite: true,
    });
  });
});

describe("workspace dialogs", () => {
  it("requires confirmation before unlinking a guest who responded", async () => {
    const guest = { id: weddingId, displayName: "Mira", email: "mira@example.com", eventIds: [photoId], replies: [{ eventId: photoId, response: "attending" }] };
    const fetchMock = vi.fn(async (_path: string, options: RequestInit) => options.method === "GET"
      ? Response.json({ guests: [guest], nextCursor: null }) : Response.json({ added: 0, removed: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    const saved = vi.fn();
    const user = userEvent.setup();
    render(<ExistingGuestDialog guestPath="/guests" eventPath="/events/example" eventId={photoId} eventName="Sangeet"
      onClose={vi.fn()} onSaved={saved} onAddNew={vi.fn()} />);
    const checkbox = await screen.findByRole("checkbox", { name: /Mira/i });
    expect(checkbox).toBeChecked();
    await user.click(checkbox);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(fetchMock).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("button", { name: "Confirm removal" }));
    await waitFor(() => expect(saved).toHaveBeenCalledWith({ added: 0, removed: 1 }));
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toMatchObject({
      removeGuestIds: [weddingId], confirmRespondedRemoval: true,
    });
  });

  it("links an existing task using its current revision", async () => {
    const task = { id: weddingId, title: "Confirm hall", revision: 4, status: "todo" };
    const fetchMock = vi.fn(async (_path: string, options: RequestInit) => options.method === "GET"
      ? Response.json({ tasks: [task], nextCursor: null }) : new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    const saved = vi.fn();
    render(<LinkTaskDialog path="/tasks" eventId={photoId} onClose={vi.fn()} onSaved={saved} />);
    await user.click(await screen.findByRole("radio", { name: /confirm hall/i }));
    await user.click(screen.getByRole("button", { name: "Link task" }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    const [url, request] = fetchMock.mock.calls[1];
    expect(url).toBe(`/api/v1/tasks/${weddingId}`);
    expect(request.method).toBe("PATCH");
    expect(JSON.parse(String(request.body))).toEqual({ eventId: photoId, expectedRevision: 4 });
  });

  it("creates a cue and submits the current event time as UTC", async () => {
    const fetchMock = vi.fn(async (_path: string, _options: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const saved = vi.fn();
    const user = userEvent.setup();
    render(<CueDialog event={{ name: "Sangeet", startsAt: "2027-12-01T12:00:00Z", timeZone: "UTC" }}
      path="/schedule" zone="UTC" onClose={vi.fn()} onSaved={saved} />);
    await user.type(screen.getByLabelText(/cue title/i), "Guests arrive");
    await user.click(screen.getByRole("button", { name: "Add cue" }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({ title: "Guests arrive", startsAt: "2027-12-01T12:00:00.000Z" });
  });

  it("updates the profile name with a PATCH request", async () => {
    const profile = { id: weddingId, email: "asha@example.com", displayName: "Asha Singh" };
    const fetchMock = vi.fn(async (_path: string, _options: RequestInit) => Response.json(profile));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    const saved = vi.fn();
    render(<EditProfileDialog displayName="Asha" onClose={vi.fn()} onSaved={saved} />);
    await user.type(screen.getByLabelText("Display name"), " Singh");
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(profile));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/auth/me", expect.objectContaining({
      method: "PATCH", body: JSON.stringify({ displayName: "Asha Singh" }),
    }));
  });

  it.each(["partner", "organizer"] as const)("creates an email-bound %s invitation link", async (kind) => {
    const token = "a".repeat(43);
    const fetchMock = vi.fn(async (_path: string, _options: RequestInit) => Response.json({ token }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<PlannerInviteDialog weddingId={weddingId} kind={kind} onClose={vi.fn()} />);
    await user.type(screen.getByRole("textbox", { name: /email/i }), "mira@example.com");
    await user.click(screen.getByRole("button", { name: "Create invitation link" }));
    const link = await screen.findByLabelText("Private invitation link");
    expect(link).toHaveValue(`${location.origin}/join-${kind}#${kind}=${token}`);
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/weddings/${weddingId}/${kind}-invite`, expect.objectContaining({
      method: "POST", body: JSON.stringify({ email: "mira@example.com" }),
    }));
  });
});

describe("populated workspace screens", () => {
  const event = {
    id: photoId, name: "Sangeet Night", eventType: "sangeet", revision: 1, timeZone: "UTC",
    startsAt: "2027-12-01T18:00:00Z", endsAt: "2027-12-01T21:00:00Z",
    guestNotes: "Wear festive clothes.", description: "Family performances.",
    location: { name: "Darbar Hall", address: "Lake Road", mapUrl: "https://example.com/map" },
    rsvpCounts: { attending: 3, not_attending: 1, no_response: 2, maybe: 1 },
  };
  const task = {
    id: weddingId, title: "Confirm DJ sound check", description: "", revision: 1,
    eventId: photoId, assigneeId: weddingId, dueDate: "2020-01-01", status: "todo",
  };
  const guest = {
    id: weddingId, displayName: "Mira Sen", email: "mira@example.com",
    phone: "+91 9999999999", groupName: "Bride’s side", householdName: "Sen Family", eventIds: [photoId],
  };
  const vendor = {
    id: photoId, name: "Darbar Catering", category: "Catering", eventId: photoId,
    agreedAmountMinor: 100000, revision: 1, email: "vendor@example.com", phone: "",
    contactName: "Mira", notes: "Include a vegetarian menu.", payments: [],
    installments: [{ id: weddingId, name: "Booking deposit", dueDate: "2030-11-01", amountMinor: 40000 }],
  };

  it("opens a listed event and previews its guest-facing notes", async () => {
    plannerApi({
      "/events": { events: [event], total: 1, nextCursor: null },
      [`/events/${photoId}`]: event,
      [`/events/${photoId}/cues`]: { cues: [{ id: weddingId, title: "Doors open", startsAt: event.startsAt, tag: "setup" }] },
      "/tasks/due-next": { tasks: [task], total: 1 },
    });
    renderApp(`/weddings/${weddingId}/events`);
    await userEvent.click(await screen.findByRole("link", { name: /view details/i }));
    expect(await screen.findByRole("heading", { name: event.name, level: 1 })).toBeInTheDocument();
    expect(await screen.findByText("Doors open")).toBeInTheDocument();
    expect(await screen.findByText(task.title)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Preview invite" }));
    expect(within(screen.getByRole("dialog")).getByText(event.guestNotes)).toBeInTheDocument();
  });

  it("filters a multi-day schedule and copies the guest itinerary", async () => {
    const second = { ...event, id: weddingId, name: "Mehendi", startsAt: "2027-12-02T12:00:00Z", endsAt: null };
    plannerApi({ "/events": { events: [event, second], total: 2, nextCursor: null } });
    const user = userEvent.setup();
    const copy = vi.spyOn(navigator.clipboard, "writeText");
    renderApp(`/weddings/${weddingId}/events`);
    await user.click(await screen.findByRole("button", { name: /Day 2/ }));
    expect(screen.queryByRole("heading", { name: event.name })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: second.name })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Preview guest itinerary" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /copy/i }));
    expect(copy).toHaveBeenCalledWith(expect.stringContaining(second.name));
    expect(copy).toHaveBeenCalledWith(expect.stringContaining(event.name));
  });

  it("shows overdue tasks and sends a revision-checked completion when checked", async () => {
    plannerApi({
      "/tasks": { tasks: [task], total: 1, overdue: 1, hasTasks: true, nextCursor: null },
      "/tasks/options": { owners: [{ id: weddingId, name: "Mira" }], events: [event] },
      "/tasks/summary": { total: 1, done: 0, overdue: 1, nextOverdue: task },
      [`PATCH /tasks/${task.id}`]: { ...task, status: "done" },
    });
    const fetchMock = vi.mocked(fetch);
    const user = userEvent.setup();
    renderApp(`/weddings/${weddingId}/tasks`);
    expect(await screen.findByLabelText("Overdue tasks")).toHaveTextContent(task.title);
    await user.click(await screen.findByRole("checkbox", { name: /complete confirm dj/i }));
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/weddings/${weddingId}/tasks/${task.id}`,
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ expectedRevision: 1, status: "done" }) }));
    await user.click(screen.getByRole("button", { name: "Review task" }));
    expect(within(screen.getByRole("dialog")).getByLabelText(/task title/i)).toHaveValue(task.title);
  });

  it("opens an event livestream and sends a validated URL", async () => {
    const stream = { youtubeUrl: "https://youtu.be/abcdefghijk", visibility: "visible", state: "upcoming" };
    plannerApi({
      [`/events/${photoId}`]: event,
      [`/events/${photoId}/cues`]: { cues: [] },
      [`PUT /events/${photoId}/youtube-live`]: { ...event, stream },
    });
    const fetchMock = vi.mocked(fetch);
    const user = userEvent.setup();
    renderApp(`/weddings/${weddingId}/events/${photoId}`);
    const form = await screen.findByRole("form", { name: /live stream/i });
    await user.type(within(form).getByRole("textbox"), stream.youtubeUrl);
    await user.click(within(form).getByRole("button", { name: "Upcoming" }));
    await user.click(within(form).getByRole("button", { name: /save/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      `/api/v1/weddings/${weddingId}/events/${photoId}/youtube-live`, expect.objectContaining({ method: "PUT" }),
    ));
  });

  it("shows live event RSVP counts in the overview and links to event details", async () => {
    plannerApi({
      "/events": { events: [event], total: 1, nextCursor: null },
      [`/events/${photoId}`]: event,
      "/tasks/due-next": { tasks: [task], total: 1 },
    });
    renderApp(`/weddings/${weddingId}`);
    const links = await screen.findAllByRole("link", { name: /Sangeet Night/i });
    expect(links.some((link) => link.getAttribute("href") === `/weddings/${weddingId}/events/${photoId}`)).toBe(true);
    expect(await screen.findByText(task.title)).toBeInTheDocument();
  });

  it("filters vendors and opens the installment and payment dialogs", async () => {
    plannerApi({ "/budget": { vendors: [vendor], events: [event], targetMinor: 150000 } });
    renderApp(`/weddings/${weddingId}/budget`);
    const view = await screen.findByRole("link", { name: "View Darbar Catering" });
    const search = screen.getByRole("searchbox", { name: "Search vendors" });
    await userEvent.type(search, "unmatched");
    expect(screen.getByText("No vendors match these filters")).toBeInTheDocument();
    await userEvent.clear(search);
    expect(screen.getByRole("link", { name: "View Darbar Catering" })).toHaveAttribute("href", view.getAttribute("href"));
    await userEvent.click(screen.getByRole("link", { name: "View Darbar Catering" }));
    expect(await screen.findByRole("heading", { name: "Installment schedule" })).toBeInTheDocument();
    expect(screen.getByText("Booking deposit")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add installment" }));
    expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Add installment" })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Record payment" })[0]);
    expect(within(screen.getByRole("dialog")).getByLabelText("Payment method")).toBeInTheDocument();
  });

  it("creates a vendor using integer minor units and updates the budget target", async () => {
    plannerApi({
      "/budget": { vendors: [], events: [event], targetMinor: null },
      "POST /vendors": vendor,
      "PUT /budget/target": { targetMinor: 125050 },
    });
    const fetchMock = vi.mocked(fetch);
    renderApp(`/weddings/${weddingId}/budget`);
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole("button", { name: "Add vendor" }))[0]);
    let dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Vendor name"), vendor.name);
    await user.type(within(dialog).getByLabelText(/Agreed cost/i), "1,000.00");
    await user.click(within(dialog).getByRole("button", { name: "Add vendor" }));
    expect(await screen.findByRole("link", { name: "View Darbar Catering" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/weddings/${weddingId}/vendors`, expect.objectContaining({
      body: expect.stringContaining('"agreedAmountMinor":100000'),
    }));
    await user.click(screen.getByRole("button", { name: /budget target/i }));
    dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Budget target/i), "1,250.50");
    await user.click(within(dialog).getByRole("button", { name: "Save target" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/weddings/${weddingId}/budget/target`, expect.objectContaining({
      method: "PUT", body: JSON.stringify({ targetMinor: 125050 }),
    }));
  });

  it("shows guest contact information and the event associated with the invitation", async () => {
    plannerApi({
      "/guests": { guests: [guest], total: 1, nextCursor: null },
      "/guests/options": { groups: [guest.groupName], households: [guest.householdName], events: [event] },
      "/guests/summary": { invited: 1, households: 1, confirmed: 0, awaiting: 1, declined: 0, maybe: 0 },
    });
    renderApp(`/weddings/${weddingId}/guests`);
    const row = await screen.findByRole("row", { name: /Mira Sen/i });
    expect(within(row).getByText(/mira@example.com/)).toBeInTheDocument();
    expect(within(row).getByText(event.name)).toBeInTheDocument();
    await userEvent.click(within(row).getByRole("button", { name: "Remove Mira Sen" }));
    expect(within(screen.getByRole("dialog")).getByText(/Mira Sen/, { exact: false })).toBeInTheDocument();
  });

  it("renders the populated sample overview and event design", async () => {
    plannerApi();
    const view = renderApp(`/weddings/${weddingId}?preview=sample`);
    expect(await screen.findByRole("heading", { name: "Welcome back, Ananya & Rohan" })).toBeInTheDocument();
    view.unmount();
    renderApp(`/weddings/${weddingId}/events?preview=design`);
    expect(await screen.findByText("Design preview · Sample events")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /ceremonies & celebrations/i })).toBeInTheDocument();
  });
});

describe("gallery uploads and guest responses", () => {
  it("queues photos, rejects unsupported files, and retries a failed upload", async () => {
    const create = vi.fn(() => "blob:photo");
    const revoke = vi.fn();
    const closeBitmap = vi.fn();
    vi.stubGlobal("URL", class extends URL { static createObjectURL = create; static revokeObjectURL = revoke; });
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ close: closeBitmap })));
    const onAdd = vi.fn<(file: File, eventId: string) => Promise<string>>()
      .mockRejectedValueOnce(new Error("Network timeout")).mockResolvedValueOnce("photo-id");
    const user = userEvent.setup();
    const view = render(<GalleryUpload events={[{ id: photoId, name: "Sangeet" }]} shared
      uploader="Mira" onAdd={onAdd} onClose={vi.fn()} />);
    const photo = new File(["image"], "sangeet.jpg", { type: "image/jpeg" });
    const invalid = new File(["text"], "notes.txt", { type: "text/plain" });
    fireEvent.drop(screen.getByText(/drag and drop/i).closest(".gallery-drop-zone")!, { dataTransfer: { files: [photo, invalid] } });
    expect(screen.getByText("Queued")).toBeInTheDocument();
    expect(screen.getByText("Choose a JPEG, PNG, or WebP photo.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove notes.txt from queue" }));
    await user.selectOptions(screen.getByRole("combobox"), photoId);
    await user.click(screen.getByRole("button", { name: "Upload 1 photo" }));
    expect(await screen.findByText("Network timeout")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Added to gallery")).toBeInTheDocument();
    expect(onAdd.mock.calls).toEqual([[photo, photoId], [photo, photoId]]);
    expect(closeBitmap).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("combobox")).toBeDisabled();
    view.unmount();
    expect(revoke).toHaveBeenCalledWith("blob:photo");
  });

  it("retries loading a legacy invitation and updates a single event RSVP", async () => {
    const token = "a".repeat(43);
    const fetchMock = vi.fn(async (path: string, request: RequestInit) => {
      if (path.endsWith("/reply")) return Response.json({ response: JSON.parse(String(request.body)).response });
      return Response.json({
        weddingName: "Asha & Amit", guestName: "Mira",
        events: [{ id: photoId, name: "Sangeet", startsAt: "2027-12-01T18:00:00Z",
          timeZone: "UTC", location: "Darbar Hall", guestNotes: "Wear festive clothes.", response: "no_response" }],
      });
    });
    fetchMock.mockImplementationOnce(async () => Response.json({ error: { message: "Please retry" } }, { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    renderApp(`/rsvp#${token}`);
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    const attending = await screen.findByRole("button", { name: "Attending" });
    await userEvent.click(attending);
    expect(await screen.findByText(/Reply saved/)).toBeInTheDocument();
    expect(attending).toHaveAttribute("aria-pressed", "true");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/v1/guest/rsvp/reply", expect.objectContaining({
      body: JSON.stringify({ token, eventId: photoId, response: "attending" }),
    }));
  });

  it.each(["sign-up", "sign-in"] as const)("continues the invitation through %s", async (next) => {
    const token = "b".repeat(43);
    const email = "mira@example.com";
    const followUp = vi.fn(async (path: string, _request: RequestInit) => path.endsWith("/read")
      ? Response.json({ next: "accept", guestName: "Mira", email })
      : new Response(null, { status: 204 }));
    followUp.mockImplementationOnce(async () => Response.json({ next, guestName: "Mira", email }));
    vi.stubGlobal("fetch", followUp);
    renderApp(`/rsvp#${token}`);
    const input = await screen.findByLabelText("Password");
    expect(screen.getByLabelText("Email address")).toHaveValue(email);
    await userEvent.type(input, "fixture-password");
    await userEvent.click(screen.getByRole("button", { name: next === "sign-up" ? "Create account" : "Sign in" }));
    await screen.findByRole("heading", { name: "Respond to your invitation" });
    expect(followUp.mock.calls[1][0]).toBe(next === "sign-up" ? "/api/v1/guest/rsvp/register" : "/api/v1/auth/login");
  });
});

it("asks for sign-out confirmation and sends the request only after approval", async () => {
  plannerApi({ "/api/v1/auth/logout": {} });
  const fetchMock = vi.mocked(fetch);
  renderApp(`/weddings/${weddingId}`);
  await userEvent.click(await screen.findByLabelText("Settings"));
  await userEvent.click(screen.getByRole("button", { name: /^sign out$/i }));
  let dialog = screen.getByRole("dialog", { name: /sign out/i });
  await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(fetchMock.mock.calls.some(([path]) => path === "/api/v1/auth/logout")).toBe(false);
  await userEvent.click(screen.getByLabelText("Settings"));
  await userEvent.click(screen.getByRole("button", { name: /^sign out$/i }));
  dialog = screen.getByRole("dialog", { name: /sign out/i });
  await userEvent.click(within(dialog).getByRole("button", { name: /^sign out$/i }));
  expect(await screen.findByRole("heading", { name: /plan your entire wedding/i })).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith("/api/v1/auth/logout", expect.objectContaining({ method: "POST" }));
});

it("shows the roster and revokes a pending organizer invitation after confirmation", async () => {
  plannerApi({
    "/members": {
      creatorId: weddingId, creatorSide: "bride",
      members: [
        { id: weddingId, email: "asha@example.com", name: "Account Name", role: "admin", joinedAt: "2027-11-01T00:00:00Z" },
        { id: photoId, email: "mira@example.com", name: "Mira Sen", role: "organizer", joinedAt: "2027-11-02T00:00:00Z" },
      ],
      invitations: [{ id: photoId, email: "pending@example.com", expiresAt: "2027-12-01T00:00:00Z" }],
    },
    [`DELETE /organizer-invites/${photoId}`]: {},
  });
  const fetchMock = vi.mocked(fetch);
  const user = userEvent.setup();
  renderApp(`/weddings/${weddingId}/organizers`);
  expect(await screen.findByText("Mira Sen")).toBeInTheDocument();
  expect(screen.queryByText("Account Name")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Revoke" }));
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("pending@example.com");
  await user.click(within(dialog).getByRole("button", { name: "Revoke invitation" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(fetchMock).toHaveBeenCalledWith(`/api/v1/weddings/${weddingId}/organizer-invites/${photoId}`, expect.objectContaining({ method: "DELETE" }));
});

it("filters the guest directory by event and RSVP status", async () => {
  const event = { id: photoId, name: "Sangeet", startsAt: "2027-12-01T18:00:00Z", timeZone: "UTC", location: "Darbar Hall" };
  plannerApi({
    "/guests/options": { groups: [], households: [], events: [event] },
    "/guests": {
      guests: [{ id: weddingId, displayName: "Mira Sen", email: "mira@example.com", eventIds: [photoId], response: "attending" }],
      total: 1, nextCursor: null, rsvpCounts: { attending: 1, not_attending: 0, no_response: 0, maybe: 0 },
    },
  });
  const fetchMock = vi.mocked(fetch);
  renderApp(`/weddings/${weddingId}/guests?eventId=${photoId}`);
  const table = await screen.findByRole("table", { name: "Guests invited to selected event" });
  expect(within(table).getByText("Mira Sen")).toBeInTheDocument();
  expect(within(table).queryByText("mira@example.com")).not.toBeInTheDocument();
  const filter = screen.getByRole("group", { name: "Filter RSVP status" });
  await userEvent.click(within(filter).getByRole("button", { name: "Attending" }));
  await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes("status=attending"))).toBe(true));
});

it("paginates shared photos, supports keyboard navigation, and removes after confirmation", async () => {
  const first = { id: photoId, src: "/first.webp", uploader: "Mira", uploadedAt: "2027-12-01T12:00:00Z", eventId: photoId };
  const second = { ...first, id: weddingId, src: "/second.webp", uploader: "Amit" };
  const events = [{ id: photoId, name: "Sangeet" }];
  let removed = false;
  const api = vi.fn(async (_url: string, options: RequestInit) => {
    const body = JSON.parse(String(options.body));
    if (body.action === "remove") {
      removed = true;
      return new Response(null, { status: 204 });
    }
    if (body.action === "view") return Response.json({ src: body.photoId === first.id ? first.src : second.src });
    if (body.cursor) return Response.json({ photos: [second], events, total: 2 });
    return Response.json(removed ? { photos: [], events, total: 0 } : { photos: [first], events, total: 2, nextCursor: first.id });
  });
  vi.stubGlobal("fetch", api);
  render(<PhotoGallery scope={weddingId} weddingName="Asha & Amit" uploader="Asha" timeZone="UTC" canRemove />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Sangeet" }));
  await user.selectOptions(await screen.findByRole("combobox", { name: "Sort photos" }), "oldest");
  await user.click(await screen.findByRole("button", { name: "Load more" }));
  await user.click(await screen.findByRole("button", { name: "View Sangeet photo uploaded by Mira" }));
  const viewer = screen.getByRole("dialog");
  fireEvent.keyDown(viewer, { key: "ArrowRight" });
  expect(within(viewer).getByText("Photo 2 of 2")).toBeInTheDocument();
  await user.click(within(viewer).getByRole("button", { name: "Remove photo" }));
  expect(within(viewer).getByText("Remove this photo?")).toBeInTheDocument();
  await user.click(within(viewer).getByRole("button", { name: "Cancel" }));
  expect(removed).toBe(false);
  await user.click(within(viewer).getByRole("button", { name: "Remove photo" }));
  await user.click(within(viewer).getByRole("button", { name: "Remove photo" }));
  expect(await screen.findByRole("heading", { name: "No photos for this event" })).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith(`/api/v1/gallery/${weddingId}`, expect.objectContaining({
    body: JSON.stringify({ action: "remove", photoId: second.id }),
  }));
});

it("opens details and the shared gallery from an accepted guest invitation", async () => {
  const token = "c".repeat(43);
  const guestEvent = { id: photoId, name: "Sangeet", startsAt: "2027-12-01T18:00:00Z",
    timeZone: "UTC", location: "Darbar Hall", response: "no_response" };
  const fetchMock = vi.fn(async (path: string, _request: RequestInit) => path.endsWith("/gallery/guest")
    ? Response.json({ events: [guestEvent], photos: [], total: 0 })
    : Response.json({
      weddingName: "Asha & Amit", guestName: "Mira", events: [guestEvent],
      invitation: { brideName: "Asha", groomName: "Amit", weddingDate: "2027-12-01", primaryLocation: "Kolkata" },
    }));
  vi.stubGlobal("fetch", fetchMock);
  renderApp(`/rsvp#${token}`);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "View wedding details" }));
  expect(screen.getByRole("heading", { name: "Wedding details" })).toHaveFocus();
  expect(screen.getByRole("heading", { name: "Sangeet" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Photos" }));
  expect(await screen.findByRole("heading", { name: "Photo Gallery" })).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith("/api/v1/gallery/guest", expect.objectContaining({
    body: JSON.stringify({ action: "list", token, oldest: false }),
  }));
  await user.click(screen.getByRole("button", { name: "Hide photos" }));
  await user.click(screen.getByRole("button", { name: "Change response" }));
  expect(screen.getByRole("heading", { name: "Will you be joining us?" })).toBeInTheDocument();
});

it.each(["partner", "organizer"] as const)("redirects a signed-out %s invite recipient to sign in", async (kind) => {
  const token = "d".repeat(43);
  const fetchMock = vi.fn().mockImplementation(async () => Response.json({ error: { message: "Sign in first" } }, { status: 401 }));
  vi.stubGlobal("fetch", fetchMock);
  renderApp(`/join-${kind}#${kind}=${token}`);
  await userEvent.click(screen.getByRole("button", { name: "Accept invitation" }));
  expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith(`/api/v1/weddings/${kind}-invite/accept`, expect.objectContaining({
    body: JSON.stringify({ token }),
  }));
});

it("shows the wedding-wide cue and opens its edit form", async () => {
  plannerApi({
    "/schedule": {
      events: [{ id: photoId, name: "Sangeet", startsAt: "2027-12-01T18:00:00Z", timeZone: "UTC" }],
      cues: [{ id: weddingId, title: "Vendor arrival", startsAt: "2027-12-01T10:00:00Z", timeZone: "UTC",
        revision: 1, eventId: null, tag: "setup", location: "Darbar Hall", contact: "Mira", notes: "Use service entrance." }],
    },
  });
  renderApp(`/weddings/${weddingId}/schedule`);
  expect(await screen.findByText("Use service entrance.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Edit Vendor arrival" }));
  expect(within(screen.getByRole("dialog")).getByLabelText(/cue title/i)).toHaveValue("Vendor arrival");
});

it.each(["partner", "organizer"] as const)("copies the private %s invitation", async (kind) => {
  const recipient = "mira@example.com";
  const token = "e".repeat(43);
  const fetchMock = vi.fn(async (_path: string, _request: RequestInit) => Response.json({ token }));
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  const clipboard = vi.spyOn(navigator.clipboard, "writeText");
  if (kind === "organizer") clipboard.mockRejectedValueOnce(new Error("Clipboard denied"));
  render(<PlannerInviteDialog weddingId={weddingId} kind={kind} initialEmail={recipient} pending={kind === "organizer"} onClose={vi.fn()} />);
  await user.click(screen.getByRole("button", { name: /(?:create|replace) invitation link/i }));
  const button = await screen.findByRole("button", { name: "Copy link" });
  if (kind === "organizer") {
    await user.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(/copy/i);
  }
  await user.click(button);
  expect(await screen.findByText(/link copied/i)).toBeInTheDocument();
  expect(clipboard).toHaveBeenLastCalledWith(`${location.origin}/join-${kind}#${kind}=${token}`);
  expect(fetchMock).toHaveBeenCalledWith(`/api/v1/weddings/${weddingId}/${kind}-invite`, expect.objectContaining({
    body: JSON.stringify(kind === "organizer" ? { email: recipient, replace: true } : { email: recipient }),
  }));
});

it("offers a sample gallery if shared storage is unavailable", async () => {
  const fetchMock = vi.fn(async () => Response.json({ error: { message: "Shared storage unavailable" } }, { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
  render(<PhotoGallery scope={weddingId} weddingName="Asha & Amit" uploader="Asha" timeZone="UTC" canRemove />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Shared storage unavailable");
  await userEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  await userEvent.click(await screen.findByRole("button", { name: "Open sample preview" }));
  expect(await screen.findByText(/Sample photos are shown/)).toBeInTheDocument();
  const remove = screen.getAllByRole("button", { name: /remove photo uploaded by/i })[0];
  await userEvent.click(remove);
  const dialog = screen.getByRole("dialog");
  await userEvent.click(within(dialog).getByRole("button", { name: "Remove photo" }));
  expect(screen.getByText("Photo removed from this preview.")).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
