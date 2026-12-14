import { useEffect, useRef, useState, type FormEvent } from "react";
import { EventForm } from "../events/EventForm.js";
import { Icon } from "../../components/Icon.js";
import { FormSelect } from "../../components/FormSelect.js";
import { LoadingAction } from "../../components/LoadingSkeleton.js";
import {
  createWeddingRequest, weddingCurrencies, weddingTimeZones,
  type WeddingDetails, type WeddingSummary,
} from "../../../shared/contracts/wedding.js";
import { apiRequest, AuthApiError, authErrorMessage } from "../auth/auth-api.js";

const currencyNames = new Intl.DisplayNames("en", { type: "currency" });
const currencyLabel = (code: string) => `${code} — ${currencyNames.of(code) ?? code}`;
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export function formatWeddingDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(+date) ? value : dateFormat.format(date);
}

function suggestedTimeZone() {
  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return weddingTimeZones.find((zone) =>
    zone === deviceTimeZone || new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone === deviceTimeZone,
  ) ?? "";
}

const deviceTimeZone = suggestedTimeZone();

const example = {
  brideName: "Ananya Sharma",
  groomName: "Rohan Mehta",
  displayName: "Ananya & Rohan’s Wedding",
  primaryLocation: "Udaipur, Rajasthan",
  description: "A warm celebration with family and close friends in Udaipur.",
};

type TextField = "brideName" | "groomName" | "displayName" | "weddingDate" | "primaryLocation";
const titleLimit = 120;

type FieldErrors = Partial<Record<keyof WeddingDetails, string>>;

export function WeddingOnboarding({
  onCreated, onConflict, initialWedding, onCancel, eventWedding, onFinish,
}: {
  onCreated: (wedding: WeddingSummary) => void;
  eventWedding?: WeddingSummary;
  onFinish?: () => void;
  onConflict?: () => void;
  initialWedding?: WeddingSummary;
  onCancel?: () => void;
}) {
  const { id, ...initialDetails } = initialWedding ?? {};
  const [details, setDetails] = useState<WeddingDetails>(() => ({
    brideName: "", groomName: "", displayName: "", weddingDate: "", primaryLocation: "",
    description: "", timeZone: deviceTimeZone, currency: "INR", ...initialDetails,
  }));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function dismiss() {
    dialog.current?.close();
    onCancel?.();
  }

  function change(field: keyof WeddingDetails, value: string) {
    setDetails((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function fieldProps(field: keyof WeddingDetails) {
    return {
      id: field,
      name: field,
      value: details[field],
      "aria-invalid": Boolean(errors[field]),
      "aria-describedby": errors[field] ? `${field}-error` : undefined,
    };
  }

  function fieldError(field: keyof WeddingDetails) {
    return errors[field] && <span className="wedding-field-error" id={`${field}-error`}>{errors[field]}</span>;
  }

  function textField(field: TextField, label: string, maxLength: number) {
    return (
      <label>
        <span>{label} <span aria-hidden="true">*</span></span>
        <input
          {...fieldProps(field)}
          type={field === "weddingDate" ? "date" : "text"}
          placeholder={field === "weddingDate" ? undefined : example[field]}
          maxLength={maxLength}
          onChange={(event) => change(field, event.target.value)}
          required
        />
        {fieldError(field)}
      </label>
    );
  }

  function suggestion(field: "displayName" | "description", value: string) {
    return (
      <button
        type="button"
        className="wedding-suggestion"
        onClick={() => change(field, value)}
        disabled={saving}
        aria-label={field === "displayName" ? "Suggest wedding title" : "Suggest description"}
      >
        <Icon name="auto_awesome" />
        Suggest
      </button>
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");

    const result = createWeddingRequest.safeParse(details);
    if (!result.success) {
      const fieldErrors: FieldErrors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0] as keyof WeddingDetails;
        fieldErrors[field] = details[field]?.trim() ? "Enter a valid value." : "This field is required.";
      }
      setErrors(fieldErrors);
      const first = Object.keys(fieldErrors)[0];
      event.currentTarget.querySelector<HTMLElement>(`#${first}`)?.focus();
      return;
    }

    setSaving(true);
    try {
      const wedding = id
        ? await apiRequest<WeddingSummary>(`/weddings/${encodeURIComponent(id)}`, result.data, undefined, "PATCH")
        : await apiRequest<WeddingSummary>("/weddings", result.data);
      dialog.current?.close();
      onCreated(wedding);
    } catch (error) {
      if (error instanceof AuthApiError && error.status === 409) onConflict?.();
      setError(error instanceof AuthApiError && error.status < 500
        ? authErrorMessage(error)
        : "We couldn’t save your wedding. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const preview = eventWedding ?? details;
  const title = preview.displayName.trim() || example.displayName;
  const bride = preview.brideName.trim() || example.brideName;
  const groom = preview.groomName.trim() || example.groomName;

  const brideFirstName = details.brideName.trim().split(/\s+/, 1)[0];
  const groomFirstName = details.groomName.trim().split(/\s+/, 1)[0];
  const namedTitle = `${brideFirstName} & ${groomFirstName}’s Wedding`;
  const suggestedTitle = brideFirstName && groomFirstName && namedTitle.length <= titleLimit ? namedTitle : "Our Wedding";
  const place = details.primaryLocation.trim();
  const suggestedDescription = place
    ? `We’re celebrating our wedding in ${place} with family and friends.`
    : "A celebration of our wedding with family and friends.";

  const form = (
    <form className="wedding-form" onSubmit={submit} noValidate aria-label={id ? "Edit wedding" : "Create your wedding workspace"}>
      {!id && <p className="wedding-onboarding-step-label">Step 1 of 2</p>}
      <div className="wedding-form-row">
        {textField("brideName", "Bride’s name", 80)}
        {textField("groomName", "Groom’s name", 80)}
      </div>
      <div className="wedding-suggested-field">
        <div className="wedding-label-line">
          <label htmlFor="displayName">Wedding title <span aria-hidden="true">*</span></label>
          {suggestion("displayName", suggestedTitle)}
        </div>
        <input {...fieldProps("displayName")} placeholder={example.displayName} maxLength={titleLimit}
          onChange={(event) => change("displayName", event.target.value)} required />
        {fieldError("displayName")}
      </div>
      <div className="wedding-form-row">
        {textField("weddingDate", "Wedding date", 10)}
        {textField("primaryLocation", "Event place", 160)}
      </div>
      <div className="wedding-suggested-field">
        <div className="wedding-label-line">
          <label htmlFor="description">Description</label>
          {suggestion("description", suggestedDescription)}
        </div>
        <textarea {...fieldProps("description")} placeholder={example.description} maxLength={1000}
          onChange={(event) => change("description", event.target.value)} />
        {fieldError("description")}
      </div>
      <label>
        <span className="wedding-label-line">
          <span>Time zone <span aria-hidden="true">*</span></span>
          {!id && deviceTimeZone && details.timeZone === deviceTimeZone && <small>Suggested from device</small>}
        </span>
        <FormSelect {...fieldProps("timeZone")} onChange={(event) => change("timeZone", event.target.value)} required>
          <option value="">Select a time zone</option>
          {weddingTimeZones.map((zone) => (
            <option key={zone} value={zone}>{zone === "Asia/Kolkata" ? "India Standard Time — Asia/Kolkata" : zone.replaceAll("_", " ")}</option>
          ))}
        </FormSelect>
        {fieldError("timeZone")}
      </label>
      <label>
        <span>Currency <span aria-hidden="true">*</span></span>
        <FormSelect {...fieldProps("currency")} onChange={(event) => change("currency", event.target.value)} required>
          <option value="">Select a currency</option>
          {weddingCurrencies.map((code) => <option key={code} value={code}>{currencyLabel(code)}</option>)}
        </FormSelect>
        {fieldError("currency")}
      </label>
      {error && <p className="wedding-field-error" role="alert">{error}</p>}
      <div className="wedding-submit">
        <button className="button button-primary" disabled={saving} aria-busy={saving} type="submit">
          <LoadingAction pending={saving}>{id ? "Save changes" : "Next"}</LoadingAction>
        </button>
        {onCancel && <button className="button button-plain" type="button" onClick={dismiss} disabled={saving}>Cancel</button>}
      </div>
    </form>
  );

  if (id) {
    return (
      <dialog className="wedding-dialog wedding-edit-dialog" ref={dialog} aria-labelledby="edit-wedding-title"
        onCancel={(event) => {
          event.preventDefault();
          if (!saving) dismiss();
        }}>
        <h2 id="edit-wedding-title">Edit wedding</h2>
        {form}
      </dialog>
    );
  }

  return (
    <main className="wedding-onboarding">
      <div className="wedding-onboarding-preview">
        <header className="wedding-intro">
          <h1>Bring your wedding to life</h1>
          <p>Set up a private space to plan your wedding together.</p>
        </header>
        <section className="wedding-preview" aria-label="Wedding workspace preview">
          <div className="wedding-preview-top">
            <div className="wedding-preview-label">
              <span className="wedding-initials" aria-hidden="true">{bride[0]}&amp;{groom[0]}</span>
              <span><Icon name="lock" /> Private workspace</span>
            </div>
            <h2>{title}</h2>
            <p>{bride} &amp; {groom}</p>
            <div className="wedding-meta">
              <span><Icon name="calendar_today" /> {preview.weddingDate ? formatWeddingDate(preview.weddingDate) : "Nov 14, 2026"}</span>
              <span><Icon name="location_on" /> {preview.primaryLocation.trim() || example.primaryLocation}</span>
            </div>
          </div>
          <div className="wedding-preview-body">
            <p>{preview.description.trim() || example.description}</p>
            <dl>
              <div><dt>Time zone</dt><dd>{preview.timeZone || "Asia/Kolkata"}</dd></div>
              <div><dt>Currency</dt><dd>{currencyLabel(preview.currency || "INR")}</dd></div>
            </dl>
          </div>
        </section>
      </div>
      {eventWedding && onFinish ? <section className="wedding-event-step" aria-labelledby="onboarding-event-title">
        <header>
          <p className="wedding-onboarding-step-label">Step 2 of 2 · Optional</p>
          <h2 id="onboarding-event-title">Add your first event</h2>
          <p>Add a ceremony and finish setup, or skip for now and add events from your dashboard.</p>
        </header>
        <EventForm apiPath={`/weddings/${encodeURIComponent(eventWedding.id)}/events`}
          onboardingDate={eventWedding.weddingDate} defaultZone={eventWedding.timeZone} onCancel={onFinish} onSaved={onFinish} />
      </section> : form}
    </main>
  );
}
