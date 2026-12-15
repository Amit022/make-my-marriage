import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { budgetCategories, currencyDigits, installmentInput, moneyMinor, paymentInput, paymentMethods, vendorInput, vendorPaid, vendorStatus,
  type BudgetWorkspace as BudgetData, type Installment, type Vendor } from "../../../shared/contracts/budget.js";
import { taskToday } from "../../../shared/contracts/task.js";
import type { WeddingSummary } from "../../../shared/contracts/wedding.js";
import { FormSelect } from "../../components/FormSelect.js";
import { Icon } from "../../components/Icon.js";
import { LoadingAction, LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { useWorkspaceToast } from "../../components/WorkspaceToasts.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { EventDialog } from "../events/EventsWorkspace.js";
import { budgetSample } from "./budget-sample.js";
import "./budget.css";

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const dateLabel = (date: string) => dateFormat.format(new Date(date));
type Modal = { kind: "vendor"; vendor?: Vendor } | { kind: "payment"; vendor?: Vendor; installment?: Installment }
  | { kind: "installment"; vendor: Vendor } | { kind: "target" };
type Due = { vendor: Vendor; installment: Installment; remaining: number };

function outstanding(vendor: Vendor): Due[] {
  if (vendorPaid(vendor) >= vendor.agreedAmountMinor) return [];
  return vendor.installments.flatMap((installment) => {
    const remaining = installment.amountMinor - vendorPaid(vendor, installment.id);
    return remaining > 0 ? [{ vendor, installment, remaining }] : [];
  }).sort((a, b) => a.installment.dueDate.localeCompare(b.installment.dueDate));
}

export default function BudgetWorkspace({ wedding }: { wedding: WeddingSummary }) {
  const path = `/weddings/${wedding.id}/budget`;
  const vendorsPath = `/weddings/${wedding.id}/vendors`;
  const [params] = useSearchParams();
  const preview = params.get("preview");
  const previewMode = preview === "populated" || preview === "empty";
  const listPath = previewMode ? `${path}?preview=${preview}` : path;
  const selected = params.get("vendor");
  const workspace = useRef<HTMLElement>(null);
  const [liveData, setData] = useState<BudgetData>();
  const data = preview === "populated" ? budgetSample : preview === "empty" ? { targetMinor: null, events: [], vendors: [] } : liveData;
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [modal, setModal] = useState<Modal>();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [eventFilter, setEventFilter] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const toast = useWorkspaceToast();
  const today = previewMode ? "2027-11-15" : taskToday(wedding.timeZone);
  const currency = previewMode ? "INR" : wedding.currency;
  const divisor = 10 ** currencyDigits(currency);
  const format = new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: 0 });
  const money = (minor: number) => format.format(minor / divisor);
  const url = (vendor: Vendor) => `${listPath}${previewMode ? "&" : "?"}vendor=${vendor.id}`;

  useEffect(() => {
    if (previewMode) return;
    const controller = new AbortController();
    setError("");
    apiRequest<BudgetData>(path, undefined, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setData(result); })
      .catch((failure) => { if (!controller.signal.aborted) setError(authErrorMessage(failure)); });
    return () => controller.abort();
  }, [path, attempt, previewMode]);

  useEffect(() => {
    workspace.current?.closest("main")?.scrollTo({ top: 0, behavior: "instant" });
  }, [selected, preview]);

  if (error && !data) return <div className="budget-card"><p role="alert">{error}</p><button className="overview-text-action" onClick={() => setAttempt((value) => value + 1)}>Retry</button></div>;
  if (!data) return <LoadingSkeleton label="Loading budget and vendors"><SkeletonBlock width="100%" height={230} /></LoadingSkeleton>;

  const vendor = data.vendors.find(({ id }) => id === selected);
  const eventName = (entry: Vendor) => entry.eventId ? data.events.find(({ id }) => id === entry.eventId)?.name ?? "Unavailable event" : "Wedding-wide";
  const agreed = data.vendors.reduce((total, entry) => total + entry.agreedAmountMinor, 0);
  const paid = data.vendors.reduce((total, entry) => total + vendorPaid(entry), 0);
  const remaining = agreed - paid;
  const upcoming = data.vendors.flatMap(outstanding).sort((a, b) => a.installment.dueDate.localeCompare(b.installment.dueDate));
  const next = upcoming.find(({ installment }) => installment.dueDate >= today) ?? upcoming[0];
  const filtered = data.vendors.filter((entry) =>
    entry.name.toLowerCase().includes(search.trim().toLowerCase()) &&
    (!category || entry.category === category) &&
    (!eventFilter || (entry.eventId ?? "wedding-wide") === eventFilter) &&
    (!paymentStatus || vendorStatus(entry) === paymentStatus));

  function record(entry?: Vendor, installment?: Installment) { setModal({ kind: "payment", vendor: entry, installment }); }
  const progress = (actual: number, total: number, burgundy = false) => <progress className="budget-progress" data-burgundy={burgundy}
    aria-label="Payment progress" value={actual} max={total || 1} />;
  const badge = (label: string) => <span className="overview-tag" data-tone={label === "Paid" ? "green" : label === "Overdue" ? "red" : ["Partially paid", "Due next"].includes(label) ? "rose" : "neutral"}>{label}</span>;
  const openInstallments = vendor ? outstanding(vendor) : [];

  return <section ref={workspace} className="budget-workspace" aria-label="Budget and vendors">
    {selected && !vendor ? <div className="budget-card"><h1>Vendor unavailable</h1><Link to={listPath}>Back to Budget &amp; Vendors</Link></div> : vendor ? <>
      <header className="budget-heading">
        <div><Link to={listPath} className="overview-text-action budget-back"><Icon name="arrow_back" /> Back to Budget &amp; Vendors</Link>
          <div className="budget-tags">{badge(vendor.category)}{badge(vendorStatus(vendor))}</div>
          <h1>{vendor.name}</h1>
        </div>
        <div className="budget-actions">
          <button type="button" className="button button-secondary" onClick={() => setModal({ kind: "vendor", vendor })}><Icon name="edit" /> Edit vendor</button>
          <button type="button" className="button button-primary" disabled={vendorPaid(vendor) >= vendor.agreedAmountMinor} onClick={() => record(vendor)}><Icon name="receipt_long" /> Record payment</button>
        </div>
      </header>
      <div className="budget-detail-summary">
        <section className="budget-card"><h2>Contact &amp; scope</h2>
          <dl className="budget-contact"><dt>Point of contact</dt><dd>{vendor.contactName || "—"}</dd>
            <dt>Phone</dt><dd>{vendor.phone || "—"}</dd><dt>Email</dt><dd>{vendor.email || "—"}</dd>
            <dt>Related event</dt><dd>{eventName(vendor)}</dd></dl>
        </section>
        <section className="budget-card budget-vendor-balances">
          <dl className="budget-balance-values"><div><dt>Agreed cost</dt><dd>{money(vendor.agreedAmountMinor)}</dd></div>
            <div><dt>Paid</dt><dd className="budget-green">{money(vendorPaid(vendor))}</dd></div>
            <div><dt>Remaining balance</dt><dd className="budget-wine">{money(vendor.agreedAmountMinor - vendorPaid(vendor))}</dd></div></dl>
          <div className="budget-progress-line">{progress(vendorPaid(vendor), vendor.agreedAmountMinor)}
            <small>{vendor.agreedAmountMinor ? Math.round(100 * vendorPaid(vendor) / vendor.agreedAmountMinor) : 0}% paid</small></div>
        </section>
      </div>
      <div className="budget-detail-grid">
        <section className="budget-card budget-table-card">
          <header className="budget-card-header"><div><h2>Installment schedule</h2><p>{vendor.installments.length} installments · {openInstallments.length} remaining</p></div>
            <button type="button" className="button button-secondary" onClick={() => setModal({ kind: "installment", vendor })}><Icon name="add" /> Add installment</button></header>
          {vendor.installments.length ? <div className="budget-table-scroll"><table className="budget-table"><thead><tr><th>Payment name</th><th>Due date</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>{[...vendor.installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((entry) => {
              const balance = entry.amountMinor - vendorPaid(vendor, entry.id);
              const label = balance <= 0 ? "Paid" : entry.dueDate < today ? "Overdue" : openInstallments[0]?.installment.id === entry.id ? "Due next" : "Upcoming";
              return <tr key={entry.id} data-highlight={label === "Due next"}><th scope="row">{entry.name}</th>
                <td>{dateLabel(entry.dueDate)}</td><td>{money(entry.amountMinor)}</td><td>{badge(label)}</td>
                <td>{balance > 0 && vendorPaid(vendor) < vendor.agreedAmountMinor ? <button type="button" className={`button ${label === "Due next" ? "button-primary" : "button-secondary"}`}
                  onClick={() => record(vendor, entry)}>Record payment</button> : "—"}</td></tr>;
            })}</tbody></table></div> : <p className="budget-empty-copy">No installments yet.</p>}
        </section>
        <aside className="budget-card budget-notes"><header><h2>Vendor notes</h2><Icon name="notes" /></header><p>{vendor.notes || "No vendor notes added."}</p></aside>
      </div>
    </> : <>
      <header className="budget-heading"><div><h1>Budget <i>&amp;</i> Vendors</h1><p>Track vendor costs, payments, and what’s due next.</p></div>
        <div className="budget-actions">
          <button type="button" className="button button-secondary" disabled={!data.vendors.some((entry) => vendorPaid(entry) < entry.agreedAmountMinor)} onClick={() => record()}><Icon name="receipt_long" /> Record payment</button>
          <button type="button" className="button button-primary" onClick={() => setModal({ kind: "vendor" })}><Icon name="add" /> Add vendor</button>
        </div>
      </header>
      <div className="budget-stats">
        <button className="budget-card budget-stat" type="button" onClick={() => setModal({ kind: "target" })}><span>Budget target</span>
          <strong>{data.targetMinor === null ? "—" : money(data.targetMinor)}</strong><small>{data.targetMinor === null ? "Set your wedding cap" : "Total wedding cap"}</small></button>
        <Metric label="Agreed vendor costs" value={money(agreed)} detail={data.targetMinor === null ? "Total committed" :
          `${money(Math.abs(data.targetMinor - agreed))} ${agreed > data.targetMinor ? "over" : "under"} target`} />
        <Metric label="Paid" value={money(paid)} detail={`${agreed ? Math.round(100 * paid / agreed) : 0}% of agreed total`} tone="green" />
        <Metric label="Remaining to pay" value={money(remaining)} detail={`Across ${data.vendors.filter((entry) => vendorStatus(entry) !== "Paid").length} open vendors`} tone="wine" />
      </div>
      <div className="budget-overview-grid">
        <section className="budget-card budget-progress-card"><header><div><h2>Payment progress</h2><p>{money(paid)} paid of {money(agreed)} agreed</p></div>
          {badge(`${agreed ? Math.round(100 * paid / agreed) : 0}% paid`)}</header>
          <div>{progress(paid, agreed, true)}<div className="budget-progress-labels"><span>{money(0)}</span><span>{money(paid)} settled</span><span>{money(agreed)} committed</span></div></div>
        </section>
        <section className="budget-card budget-next"><header><small>Next payment due</small>{next && badge(`Due ${dateLabel(next.installment.dueDate)}`)}</header>
          {next ? <><div className="budget-next-value"><div><h2>{next.vendor.name}</h2><p>{next.installment.name}</p></div><strong>{money(next.remaining)}</strong></div>
            <footer><Link className="overview-text-action" to={url(next.vendor)}>View installments →</Link>
              <button type="button" className="button button-primary" onClick={() => record(next.vendor, next.installment)}>Record payment</button></footer></> : <p>No payments scheduled.</p>}
        </section>
      </div>
      <div className="budget-card budget-filters">
        <label className="budget-search"><Icon name="search" /><input aria-label="Search vendors" type="search" placeholder="Search vendors…" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <FormSelect aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option>{budgetCategories.map((value) => <option key={value}>{value}</option>)}</FormSelect>
        <FormSelect aria-label="Event" value={eventFilter} onChange={(e) => setEventFilter(e.target.value)}><option value="">All events</option><option value="wedding-wide">Wedding-wide</option>
          {data.events.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</FormSelect>
        <FormSelect aria-label="Payment status" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)}><option value="">All statuses</option>
          {["Unpaid", "Partially paid", "Paid"].map((status) => <option key={status}>{status}</option>)}</FormSelect>
      </div>
      {filtered.length ? <div className="budget-card budget-table-scroll"><table className="budget-table budget-vendor-table">
        <thead><tr>{["Vendor", "Category", "Event", "Agreed cost", "Paid", "Remaining", "Next payment", "Action"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{filtered.map((entry) => {
          const due = outstanding(entry)[0];
          const overdue = due && due.installment.dueDate < today;
          const balance = entry.agreedAmountMinor - vendorPaid(entry);
          return <tr key={entry.id}><th scope="row">{entry.name}<div className="budget-tags">{badge(vendorStatus(entry))}{overdue && badge("Overdue")}</div></th>
            <td>{entry.category}</td><td>{eventName(entry)}</td><td>{money(entry.agreedAmountMinor)}</td>
            <td className="budget-green">{money(vendorPaid(entry))}</td><td><strong>{money(balance)}</strong></td>
            <td className={overdue ? "budget-wine" : undefined}>{due ? <><strong>{money(due.remaining)}</strong><small>Due {dateLabel(due.installment.dueDate)}</small></>
              : balance === 0 ? "All settled" : "Unscheduled"}</td>
            <td><Link className="button button-secondary" aria-label={`View ${entry.name}`} to={url(entry)}>View</Link></td></tr>;
        })}</tbody></table></div> : <div className="budget-card budget-empty"><h2>{data.vendors.length ? "No vendors match these filters" : "No vendors yet"}</h2>
        <p>{data.vendors.length ? "Try a different search or filter." : "Add a vendor to start tracking agreed costs and payments."}</p>
        {!data.vendors.length && <button type="button" className="button button-primary" onClick={() => setModal({ kind: "vendor" })}>Add vendor</button>}</div>}
    </>}
    <footer className="budget-preview-footer">
      <span>{previewMode ? "Preview state · Sample data" : "Preview state"}</span>
      <div className="budget-actions">
        {previewMode && <Link className="button button-secondary" to={path}>Live workspace</Link>}
        <Link className={`button ${preview === "populated" ? "button-primary" : "button-secondary"}`} to={`${path}?preview=populated`}>Populated</Link>
        <Link className={`button ${preview === "empty" ? "button-primary" : "button-secondary"}`} to={`${path}?preview=empty`}>Empty state</Link>
      </div>
    </footer>
    {modal && <BudgetDialog modal={modal} data={data} currency={currency} previewMode={previewMode} today={today} path={path} vendorsPath={vendorsPath}
      onClose={() => setModal(undefined)} onSaved={(updated) => {
        setData((current) => {
          if (!current) return current;
          if ("targetMinor" in updated) return { ...current, targetMinor: updated.targetMinor };
          const found = current.vendors.some(({ id }) => id === updated.id);
          return { ...current, vendors: found ? current.vendors.map((entry) => entry.id === updated.id ? updated : entry)
            : [...current.vendors, updated].sort((a, b) => a.name.localeCompare(b.name)) };
        });
        setModal(undefined);
        toast({ tone: "success", message: modal.kind === "payment" ? "Payment recorded." : "Changes saved." });
      }} />}
  </section>;
}

function Metric({ label, value, detail, tone }: { label: string; value: string; detail: string; tone?: string }) {
  return <section className="budget-card budget-stat"><span>{label}</span>
    <strong className={tone && `budget-${tone}`}>{value}</strong><small>{detail}</small></section>;
}

function BudgetDialog({ modal, data, currency, previewMode, today, path, vendorsPath, onClose, onSaved }: {
  modal: Modal; data: BudgetData; currency: string; previewMode: boolean; today: string; path: string; vendorsPath: string;
  onClose: () => void; onSaved: (result: Vendor | { targetMinor: number | null }) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requestId] = useState(() => crypto.randomUUID());
  const [vendorId, setVendorId] = useState(() => modal.kind === "payment"
    ? modal.vendor?.id ?? data.vendors.find((entry) => vendorPaid(entry) < entry.agreedAmountMinor)?.id ?? "" : "");
  const [installmentId, setInstallmentId] = useState(modal.kind === "payment" ? modal.installment?.id ?? "" : "");
  const digits = currencyDigits(currency);
  const divisor = 10 ** digits;
  const currencyMark = new Intl.NumberFormat("en-IN", { style: "currency", currency }).formatToParts(0).find(({ type }) => type === "currency")?.value ?? currency;
  const vendor = modal.kind === "vendor" ? modal.vendor : undefined;
  const payingVendor = data.vendors.find(({ id }) => id === vendorId);
  const remaining = payingVendor ? payingVendor.agreedAmountMinor - vendorPaid(payingVendor) : 0;
  const installment = payingVendor && outstanding(payingVendor).find(({ installment }) => installment.id === installmentId);
  const paymentMax = Math.min(remaining, installment?.remaining ?? remaining);

  function parseMoney(value: string) {
    const normalized = value.trim().replaceAll(",", "");
    if (!/^\d+(?:\.\d+)?$/.test(normalized)) return NaN;
    const [major, fraction = ""] = normalized.split(".");
    if (fraction.length > digits) return NaN;
    return Number(major) * divisor + Number(fraction.padEnd(digits, "0"));
  }

  function amountField(label: string, amount?: number, required = true, key?: string) {
    return <label key={key}>{label}<span className="budget-money-field"><span aria-hidden="true">{currencyMark}</span>
      <input name="amount" inputMode="decimal" required={required} maxLength={22} defaultValue={amount === undefined ? "" : String(amount / divisor)} /></span></label>;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || previewMode) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "").trim();
    const amount = parseMoney(value("amount"));
    let request: () => Promise<Vendor | { targetMinor: number | null }>;
    if (modal.kind === "vendor") {
      const input = vendorInput.safeParse({ name: value("name"), category: value("category"), eventId: value("event") || null,
        phone: value("phone"), email: value("email"), contactName: vendor?.contactName ?? "", notes: value("notes"), agreedAmountMinor: amount });
      if (!input.success) { setError("Enter a vendor name and a valid agreed cost."); return; }
      request = () => vendor ? apiRequest(`${vendorsPath}/${vendor.id}`, { ...input.data, expectedRevision: vendor.revision }, undefined, "PATCH")
        : apiRequest(vendorsPath, input.data);
    } else if (modal.kind === "payment") {
      const input = paymentInput.safeParse({ installmentId: installmentId || null, date: value("date"), amountMinor: amount,
        method: value("method"), reference: value("reference"), requestId });
      if (!input.success || !vendorId || amount > paymentMax) { setError("Enter a valid payment amount within the remaining balance."); return; }
      request = () => apiRequest(`${vendorsPath}/${vendorId}/payments`, input.data);
    } else if (modal.kind === "installment") {
      const input = installmentInput.safeParse({ name: value("name"), dueDate: value("date"), amountMinor: amount });
      if (!input.success) { setError("Enter an installment name, date, and valid amount."); return; }
      request = () => apiRequest(`${vendorsPath}/${modal.vendor.id}/installments`, input.data);
    } else {
      const targetMinor = value("amount") ? amount : null;
      if (!moneyMinor.nullable().safeParse(targetMinor).success) { setError("Enter a valid budget target."); return; }
      request = () => apiRequest(`${path}/target`, { targetMinor }, undefined, "PUT");
    }
    setBusy(true);
    setError("");
    try {
      onSaved(await request());
    } catch (failure) {
      setError(authErrorMessage(failure));
      setBusy(false);
    }
  }

  let fields: ReactNode;
  let title: string;
  let subtitle: string;
  let submit: string;
  if (modal.kind === "vendor") {
    title = vendor ? "Edit vendor" : "Add vendor";
    submit = vendor ? "Save changes" : "Add vendor";
    subtitle = "Save a vendor’s agreed quote and link them to an event.";
    fields = <>
      <label>Vendor name<input name="name" autoFocus required maxLength={120} defaultValue={vendor?.name} placeholder="e.g. Jaipur Brass & Folk Ensemble" /></label>
      <div className="budget-form-row">
        <label>Category<FormSelect name="category" defaultValue={vendor?.category ?? "Catering"}>{budgetCategories.map((value) => <option key={value}>{value}</option>)}</FormSelect></label>
        <label>Related event<FormSelect name="event" defaultValue={vendor?.eventId ?? ""}><option value="">Wedding-wide</option>
          {vendor?.eventId && !data.events.some(({ id }) => id === vendor.eventId) && <option value={vendor.eventId}>Unavailable event</option>}
          {data.events.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</FormSelect></label>
      </div>
      <div className="budget-form-row">
        <label>Phone (optional)<input type="tel" name="phone" maxLength={40} defaultValue={vendor?.phone} /></label>
        <label>Email (optional)<input type="email" name="email" maxLength={254} defaultValue={vendor?.email} /></label>
      </div>
      {amountField("Agreed cost", vendor?.agreedAmountMinor)}
      <label>Notes (optional)<textarea name="notes" rows={3} maxLength={2000} defaultValue={vendor?.notes} /></label>
    </>;
  } else if (modal.kind === "payment") {
    title = submit = "Record payment";
    subtitle = "Log a payment already completed outside the app.";
    fields = <>
      <label>Vendor<FormSelect name="vendor" value={vendorId} required onChange={(e) => { setVendorId(e.target.value); setInstallmentId(""); }}>
        {!vendorId && <option value="">Select vendor</option>}
        {data.vendors.filter((entry) => vendorPaid(entry) < entry.agreedAmountMinor).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
      </FormSelect></label>
      <label>Installment (optional)<FormSelect name="installment" value={installmentId} onChange={(e) => setInstallmentId(e.target.value)}>
        <option value="">No installment</option>
        {payingVendor && outstanding(payingVendor).map(({ installment, remaining: balance }) => <option key={installment.id} value={installment.id}>
          {installment.name} ({new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: 0 }).format(balance / divisor)})
        </option>)}
      </FormSelect></label>
      <div className="budget-form-row">
        {amountField("Amount paid", installment ? paymentMax : undefined, true, `${vendorId}:${installmentId}`)}
        <label>Payment date<input type="date" name="date" defaultValue={today} max={today} required /></label>
      </div>
      <label>Payment method<FormSelect name="method">{paymentMethods.map((method) => <option key={method}>{method}</option>)}</FormSelect></label>
      <label>Reference or note (optional)<input name="reference" maxLength={500} /></label>
    </>;
  } else if (modal.kind === "installment") {
    title = submit = "Add installment";
    subtitle = `Schedule a payment for ${modal.vendor.name}.`;
    fields = <><label>Payment name<input name="name" required maxLength={120} autoFocus /></label>
      <div className="budget-form-row"><label>Due date<input type="date" name="date" required /></label>{amountField("Amount")}</div></>;
  } else {
    title = "Budget target";
    subtitle = "Set the total spending cap for your wedding.";
    submit = "Save target";
    fields = amountField("Budget target", data.targetMinor ?? undefined, false);
  }
  return <EventDialog title={title} subtitle={subtitle} busy={busy} onClose={onClose} className="budget-dialog">
    <form onSubmit={save}>
      <fieldset className="budget-form" disabled={busy}>
        {fields}
        {error && <p role="alert" className="wedding-field-error">{error}</p>}
      </fieldset>
      <footer className="event-dialog-actions">
        <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="button button-primary" disabled={busy || previewMode}><LoadingAction pending={busy}>{submit}</LoadingAction></button>
      </footer>
    </form>
  </EventDialog>;
}
