import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { createGuestRequest, guestFamilySides, type GuestOptions, type GuestSummary } from "../../../shared/contracts/guest.js";
import { FormSelect } from "../../components/FormSelect.js";
import { Icon } from "../../components/Icon.js";
import { LoadingAction } from "../../components/LoadingSkeleton.js";
import { apiRequest, AuthApiError, authErrorMessage } from "../auth/auth-api.js";
import "./guests.css";

export function AddGuestDialog({ eventId, initialEmail, guestPath, options, onClose, onSaved }: {
  eventId?: string; initialEmail?: string; guestPath: string; options?: GuestOptions; onClose: () => void; onSaved: (guest: GuestSummary) => void;
}) {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submission = useRef<AbortController>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
    return () => submission.current?.abort();
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "").trim();
    const input = createGuestRequest.safeParse({
      displayName: value("displayName"), email: value("email"), phone: value("phone") || null,
      groupName: value("groupName"), householdName: value("householdName") || null,
      eventIds: eventId ? [eventId] : [], sendInvite: true,
    });
    if (!input.success) {
      const field = input.error.issues[0]?.path[0];
      setError(field === "phone" ? "Enter a phone number with 7 to 15 digits." : field === "email"
        ? "Enter a valid email address." : field === "groupName"
          ? "Choose Bride’s side or Groom’s side." : "Check the guest details and try again.");
      if (typeof field === "string") event.currentTarget.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
      return;
    }
    const controller = new AbortController();
    submission.current = controller;
    setSaving(true);
    setError("");
    try {
      const guest = await apiRequest<GuestSummary>(guestPath, input.data, controller.signal);
      if (!controller.signal.aborted) {
        onSaved(guest);
        close();
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof AuthApiError && error.status === 401) {
        navigate("/sign-in", { replace: true });
        return;
      }
      setError(authErrorMessage(error));
      setSaving(false);
    }
  }

  return (
    <dialog className="wedding-dialog guest-dialog" ref={dialog} aria-labelledby="add-guest-title" onCancel={(event) => {
      event.preventDefault();
      if (!saving) close();
    }}>
      <header className="guest-dialog-header">
        <h2 id="add-guest-title">Add guest</h2>
        <p>Add the guest’s name and email to send a personal invitation.</p>
      </header>
      <form className="guest-form" onSubmit={save} aria-label="Add a wedding guest">
        <div className="guest-form-fields">
          <label><span>Full name <span className="guest-required" aria-hidden="true">*</span></span>
            <input name="displayName" required maxLength={120} placeholder="e.g. Meera Nair" autoFocus />
          </label>
          <div className="guest-form-row">
            <label><span>Email <span className="guest-required" aria-hidden="true">*</span></span><input name="email" type="email" defaultValue={initialEmail} required maxLength={254} placeholder="meera@example.com" /></label>
            <label><span>Phone <small>Optional</small></span><input name="phone" type="tel" maxLength={32} placeholder="+91 98201 44510" /></label>
          </div>
          <div className="guest-form-row">
            <label><span>Family side <span className="guest-required" aria-hidden="true">*</span></span>
              <FormSelect className="guest-family-side-control" name="groupName" required defaultValue="">
                <option value="" disabled>Select a side</option>
                {guestFamilySides.map((side) => <option key={side} value={side}>{side}</option>)}
              </FormSelect>
            </label>
            <label><span>Household <small>Optional</small></span>
              <input name="householdName" list="guest-households" maxLength={80} placeholder="e.g. Nair Family" />
            </label>
            <datalist id="guest-households">{options?.households.map((name) => <option key={name} value={name} />)}</datalist>
          </div>
          {error && <p className="wedding-field-error" role="alert">{error}</p>}
        </div>
        <div className="guest-form-actions">
          <p><Icon name="info" /> {eventId ? "This guest will be invited to the selected event." : "You can assign events later."}</p>
          <button className="button button-secondary" type="button" disabled={saving} onClick={close}>Cancel</button>
          <button className="button button-primary" type="submit" disabled={saving} aria-busy={saving}>
            <LoadingAction pending={saving}>Save &amp; send invite</LoadingAction>
          </button>
        </div>
      </form>
    </dialog>
  );
}
