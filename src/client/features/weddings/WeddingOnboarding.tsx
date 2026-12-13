import { useState, type FormEvent } from "react";
import { Icon } from "../../components/Icon.js";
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
type FieldErrors = Partial<Record<keyof WeddingDetails, string>>;

export function WeddingOnboarding({
  onCreated, onConflict,
}: {
  onCreated: (wedding: WeddingSummary) => void;
  onConflict: () => void;
}) {
  const [details, setDetails] = useState<WeddingDetails>({
    brideName: "", groomName: "", displayName: "", weddingDate: "", primaryLocation: "",
    description: "", timeZone: deviceTimeZone, currency: "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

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
      const wedding = await apiRequest<WeddingSummary>("/weddings", result.data);
      onCreated(wedding);
    } catch (error) {
      if (error instanceof AuthApiError && error.status === 409) onConflict();
      setError(error instanceof AuthApiError && error.status < 500
        ? authErrorMessage(error)
        : "We couldn’t create your workspace. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const title = details.displayName.trim() || example.displayName;
  const bride = details.brideName.trim() || example.brideName;
  const groom = details.groomName.trim() || example.groomName;

  return (
    <main className="wedding-onboarding">
      <header className="wedding-intro">
        <h1>Bring your wedding to life</h1>
        <p>Set up a private space to plan your wedding together.</p>
      </header>
      <form className="wedding-form" onSubmit={submit} noValidate aria-label="Create your wedding workspace">
        <div className="wedding-form-row">
          {textField("brideName", "Bride’s name", 80)}
          {textField("groomName", "Groom’s name", 80)}
        </div>
        {textField("displayName", "Wedding title", 120)}
        <div className="wedding-form-row">
          {textField("weddingDate", "Wedding date", 10)}
          {textField("primaryLocation", "Event place", 160)}
        </div>
        <label>
          <span className="wedding-label-line">Description <small>Optional</small></span>
          <textarea {...fieldProps("description")} placeholder={example.description} maxLength={1000}
            onChange={(event) => change("description", event.target.value)} />
          {fieldError("description")}
        </label>
        <label>
          <span className="wedding-label-line">
            <span>Time zone <span aria-hidden="true">*</span></span>
            {deviceTimeZone && details.timeZone === deviceTimeZone && <small>Suggested from device</small>}
          </span>
          <select {...fieldProps("timeZone")} onChange={(event) => change("timeZone", event.target.value)} required>
            <option value="">Select a time zone</option>
            {weddingTimeZones.map((zone) => (
              <option key={zone} value={zone}>{zone === "Asia/Kolkata" ? "India Standard Time — Asia/Kolkata" : zone.replaceAll("_", " ")}</option>
            ))}
          </select>
          {fieldError("timeZone")}
        </label>
        <label>
          <span>Currency <span aria-hidden="true">*</span></span>
          <select {...fieldProps("currency")} onChange={(event) => change("currency", event.target.value)} required>
            <option value="">Select a currency</option>
            {weddingCurrencies.map((code) => <option key={code} value={code}>{currencyLabel(code)}</option>)}
          </select>
          {fieldError("currency")}
        </label>
        {error && <p className="wedding-field-error" role="alert">{error}</p>}
        <div className="wedding-submit">
          <button className="button button-primary" disabled={saving} type="submit">
            {saving ? "Creating workspace…" : "Create wedding workspace"}
          </button>
          <p>You can add your first event later.</p>
        </div>
      </form>
      <section className="wedding-preview" aria-label="Wedding workspace preview">
        <div className="wedding-preview-top">
          <div className="wedding-preview-label">
            <span className="wedding-initials" aria-hidden="true">{bride[0]}&amp;{groom[0]}</span>
            <span><Icon name="lock" /> Private workspace</span>
          </div>
          <h2>{title}</h2>
          <p>{bride} &amp; {groom}</p>
          <div className="wedding-meta">
            <span><Icon name="calendar_today" /> {details.weddingDate ? formatWeddingDate(details.weddingDate) : "Nov 14, 2026"}</span>
            <span><Icon name="location_on" /> {details.primaryLocation.trim() || example.primaryLocation}</span>
          </div>
        </div>
        <div className="wedding-preview-body">
          <p>{details.description.trim() || example.description}</p>
          <dl>
            <div><dt>Time zone</dt><dd>{details.timeZone || "Asia/Kolkata"}</dd></div>
            <div><dt>Currency</dt><dd>{currencyLabel(details.currency || "INR")}</dd></div>
          </dl>
        </div>
      </section>
    </main>
  );
}
