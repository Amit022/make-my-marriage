import { useEffect, useRef, useState, type FormEvent } from "react";
import { updateProfileRequest, type PlannerSession } from "../../../shared/contracts/auth.js";
import { LoadingAction } from "../../components/LoadingSkeleton.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";

export function EditProfileDialog({ displayName, onClose, onSaved }: {
  displayName: string;
  onClose: () => void;
  onSaved: (user: PlannerSession["user"]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(displayName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function dismiss() {
    dialog.current?.close();
    onClose();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const input = updateProfileRequest.safeParse({ displayName: name });
    if (!input.success) {
      setError("Enter a name between 1 and 80 characters.");
      return;
    }

    setError("");
    setSaving(true);
    try {
      const user = await apiRequest<PlannerSession["user"]>("/auth/me", input.data, undefined, "PATCH");
      dialog.current?.close();
      onSaved(user);
    } catch (error) {
      setError(authErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog className="wedding-dialog overview-profile-dialog" ref={dialog} aria-labelledby="edit-profile-title" onCancel={(event) => {
      event.preventDefault();
      if (!saving) dismiss();
    }}>
      <h2 id="edit-profile-title">Edit profile</h2>
      <form onSubmit={save}>
        <label>Display name
          <input value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} autoComplete="name" autoFocus />
        </label>
        {error && <p className="wedding-field-error" role="alert">{error}</p>}
        <div className="overview-profile-dialog-actions">
          <button className="button button-secondary" type="button" onClick={dismiss} disabled={saving}>Cancel</button>
          <button className="button button-primary" type="submit" disabled={saving} aria-busy={saving}>
            <LoadingAction pending={saving}>Save profile</LoadingAction>
          </button>
        </div>
      </form>
    </dialog>
  );
}
