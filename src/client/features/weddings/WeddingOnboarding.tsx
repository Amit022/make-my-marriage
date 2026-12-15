import type { EventDetails } from "../../../shared/contracts/event.js";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { OnboardingLayout } from "./OnboardingLayout.js";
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
  onCreated, onConflict, initialWedding, onCancel, setupWedding, eventStep = false, onFinish, onBack, profile, finishingSetup, onCompleted,
}: {
  onCreated: (wedding: WeddingSummary) => void;
  onCompleted?: (wedding: WeddingSummary) => void;
  setupWedding?: WeddingSummary;
  eventStep?: boolean;
  onBack?: () => void;
  profile?: ReactNode;
  onFinish?: () => Promise<void>;
  finishingSetup?: boolean;
  onConflict?: () => void;
  initialWedding?: WeddingSummary;
  onCancel?: () => void;
}) {
  const { id, ...initialDetails } = initialWedding ?? setupWedding ?? {};
  const editing = Boolean(initialWedding);
  const [creatorSide, setCreatorSide] = useState<"" | "bride" | "groom">("");
  const coupleSide = useRef<HTMLSelectElement>(null);
  const [details, setDetails] = useState<WeddingDetails>(() => ({
    brideName: "", groomName: "", displayName: "", weddingDate: "", primaryLocation: "",
    description: "", timeZone: deviceTimeZone, currency: "INR", ...initialDetails,
  }));
  const [draftEventStep, setDraftEventStep] = useState(false);
  const [creating, setCreating] = useState(false);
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

    if (!id) {
      if (!creatorSide) {
        setError("Choose whether you’re the bride or groom.");
        coupleSide.current?.focus();
        return;
      }
      setErrors({});
      setDetails(result.data);
      setDraftEventStep(true);
      return;
    }

    setSaving(true);
    try {
      const wedding = await apiRequest<WeddingSummary>(`/weddings/${encodeURIComponent(id)}`, result.data, undefined, "PATCH");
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

  async function createWorkspace(firstEvent: EventDetails | null) {
    if (creating) return;
    setCreating(true);
    try {
      const wedding = await apiRequest<WeddingSummary>("/weddings", { wedding: details, firstEvent, creatorSide });
      onCompleted?.(wedding);
    } catch (failure) {
      if (failure instanceof AuthApiError && failure.status === 409) onConflict?.();
      throw failure;
    } finally {
      setCreating(false);
    }
  }

  const brideFirstName = details.brideName.trim().split(/\s+/, 1)[0];
  const groomFirstName = details.groomName.trim().split(/\s+/, 1)[0];
  const namedTitle = `${brideFirstName} & ${groomFirstName}’s Wedding`;
  const suggestedTitle = brideFirstName && groomFirstName && namedTitle.length <= titleLimit ? namedTitle : "Our Wedding";
  const place = details.primaryLocation.trim();
  const suggestedDescription = place
    ? `We’re celebrating our wedding in ${place} with family and friends.`
    : "A celebration of our wedding with family and friends.";

  const descriptionField = (
      <div className="wedding-suggested-field">
        <div className="wedding-label-line">
          <label htmlFor="description">{editing ? "Description" : "Short description"}</label>
          {suggestion("description", suggestedDescription)}
        </div>
        <textarea {...fieldProps("description")} placeholder={example.description} maxLength={1000}
          onChange={(event) => change("description", event.target.value)} />
        {fieldError("description")}
      </div>
  );

  const form = (
    <form className="wedding-form" onSubmit={submit} noValidate aria-label={editing ? "Edit wedding" : "Wedding details"}>
      {!editing && <header className="onboarding-card-heading">
        <p className="wedding-onboarding-step-label">Step 1 of 2</p>
        <h2>Tell us about your wedding</h2>
        <p>You’ll start as Couple Admin and can invite your partner or organizers anytime.</p>
      </header>}
      {!editing && <label>
        <span>I’m the <span aria-hidden="true">*</span></span>
        <FormSelect ref={coupleSide} value={creatorSide} required onChange={(event) => {
          setCreatorSide(event.target.value === "bride" ? "bride" : event.target.value === "groom" ? "groom" : "");
        }}>
          <option value="" disabled>Select Bride or Groom</option>
          <option value="bride">Bride</option>
          <option value="groom">Groom</option>
        </FormSelect>
      </label>}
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
      {editing && descriptionField}
      <div className={editing ? "wedding-edit-selects" : "wedding-form-row"}>
        <label>
          <span className="wedding-label-line">
            <span>Time zone <span aria-hidden="true">*</span></span>
            </span>
          <FormSelect {...fieldProps("timeZone")} onChange={(event) => change("timeZone", event.target.value)} required>
            <option value="">Select a time zone</option>
            {weddingTimeZones.map((zone) => (
              <option key={zone} value={zone}>{["Asia/Kolkata", "Asia/Calcutta"].includes(zone) ? "India Standard Time — Asia/Kolkata" : zone.replaceAll("_", " ")}</option>
            ))}
          </FormSelect>
          {fieldError("timeZone")}
        </label>
        <label>
          <span>Currency <span aria-hidden="true">*</span></span>
          <FormSelect {...fieldProps("currency")} onChange={(event) => change("currency", event.target.value)} required>
            <option value="">Select a currency</option>
            {weddingCurrencies.map((code) => <option key={code} value={code}>{code === "INR" && !editing ? "INR — Indian Rupee (₹)" : currencyLabel(code)}</option>)}
          </FormSelect>
          {fieldError("currency")}
        </label>
      </div>
      {!editing && descriptionField}
      {error && <p className="wedding-field-error" role="alert">{error}</p>}
      <div className="wedding-submit">
        <button className="button button-primary" disabled={saving} aria-busy={saving} type="submit">
          <LoadingAction pending={saving}>{editing ? "Save changes" : <>Next: Create event <Icon name="arrow_forward" /></>}</LoadingAction>
        </button>
        {onCancel && <button className="button button-plain" type="button" onClick={dismiss} disabled={saving}>Cancel</button>}
      </div>
    </form>
  );

  if (editing) {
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

  return <OnboardingLayout eventStep={eventStep || draftEventStep} profile={profile}>
    {draftEventStep ? <section className="onboarding-event-card" aria-labelledby="onboarding-event-title">
      <EventForm onboardingDate={details.weddingDate} defaultZone={details.timeZone}
        onBack={() => setDraftEventStep(false)} onCancel={() => createWorkspace(null)} onSaved={() => {}}
        onCreate={createWorkspace} finishingSetup={creating} />
    </section> : eventStep && setupWedding && onFinish ? <section className="onboarding-event-card" aria-labelledby="onboarding-event-title">
      <EventForm apiPath={`/weddings/${encodeURIComponent(setupWedding.id)}/events`}
        onboardingDate={setupWedding.weddingDate} defaultZone={setupWedding.timeZone}
        onBack={onBack} onCancel={onFinish} onSaved={onFinish} finishingSetup={finishingSetup} />
    </section> : form}
  </OnboardingLayout>;
}
