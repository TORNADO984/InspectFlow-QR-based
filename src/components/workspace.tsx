"use client";
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createAuthClient } from "better-auth/react";
import {
  LayoutDashboard,
  Box,
  ClipboardCheck,
  Wrench,
  CalendarClock,
  Users,
  ArrowUpRight,
  Plus,
  Search,
  QrCode,
  LogOut,
  ArrowLeft,
  Check,
  ChevronRight,
  Activity,
  ShieldCheck,
  Menu,
  Download,
  Printer,
  X,
} from "lucide-react";
import type { snapshot } from "@/lib/service";
import type { Answers, TemplateItem } from "@/lib/domain";
import QrScanner from "./qr-scanner";
import { moveItem } from "@/lib/template-builder";
type Serialized<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Serialized<U>[]
    : T extends object
      ? { [K in keyof T]: Serialized<T[K]> }
      : T;
type Data = Serialized<Awaited<ReturnType<typeof snapshot>>>;
type Equipment = Data["equipment"][number];
type Inspection = Data["inspections"][number];
type WorkOrder = Data["workOrders"][number];
const auth = createAuthClient();
const human = (s: string) => s.toLowerCase().replaceAll("_", " ");
const date = (s: string | null | undefined) =>
  s
    ? new Date(s).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "No due date";
const stamp = (s: string) => new Date(s).toLocaleString();
const fields = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
const nav = [
  ["", "Overview", LayoutDashboard],
  ["scan", "Scan QR", QrCode],
  ["equipment", "Equipment", Box],
  ["inspections", "Inspections", ClipboardCheck],
  ["work-orders", "Work orders", Wrench],
  ["schedules", "Schedules", CalendarClock],
  ["templates", "Templates", ClipboardCheck],
  ["team", "Workspace", Users],
] as const;
function Badge({ value }: { value: string }) {
  return (
    <span className={`badge ${value.toLowerCase()}`}>
      <i />
      {human(value)}
    </span>
  );
}
function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Box size={28} />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Panel({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="panel">
      <div className="panel-title">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
function Button({
  children,
  busy = false,
}: {
  children: ReactNode;
  busy?: boolean;
}) {
  return (
    <button className="button" disabled={busy}>
      {busy ? "Saving…" : children}
    </button>
  );
}
export default function Workspace({ route }: { route: string[] }) {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [menu, setMenu] = useState(false);
  const section = route[0] ?? "";
  const id = route[1];
  const orgHeaders = useCallback(() => {
    const org = localStorage.getItem("inspectflow-org") ?? "";
    document.cookie =
      "inspectflow-org=" + encodeURIComponent(org) + "; Path=/; SameSite=Lax";
    return { "x-org-id": org };
  }, []);
  const reload = useCallback(async () => {
    try {
      const r = await fetch("/api/app", { headers: orgHeaders() });
      const body = await r.json();
      if (r.status === 401) {
        setSignedOut(true);
        return;
      }
      if (!r.ok) throw Error(body.error);
      setData(body);
      setSignedOut(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [orgHeaders]);
  useEffect(() => {
    const timer = setTimeout(() => void reload(), 0);
    return () => clearTimeout(timer);
  }, [reload]);
  async function save(action: string, input: unknown) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const r = await fetch("/api/app", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...orgHeaders() },
        body: JSON.stringify({ action, data: input }),
      });
      const body = await r.json();
      if (!r.ok) throw Error(body.error);
      await reload();
      setNotice("Changes saved.");
      return body;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  async function upload(file: File): Promise<string> {
    const form = new FormData();
    form.set("file", file);
    const r = await fetch("/api/uploads", {
      method: "POST",
      headers: orgHeaders(),
      body: form,
    });
    const body = await r.json();
    if (!r.ok) throw Error(body.error);
    return body.id;
  }
  if (loading)
    return (
      <main className="loading">
        <div className="brand">
          <QrCode /> InspectFlow<span>®</span>
        </div>
        <div className="spinner" />
        <p>Opening your workshop…</p>
      </main>
    );
  if (signedOut)
    return (
      <main className="login">
        <section className="login-story">
          <div className="brand">
            <QrCode /> InspectFlow<span>®</span>
          </div>
          <div>
            <span className="eyebrow">A BETTER DAY IN THE WORKSHOP</span>
            <h1>
              Keep your equipment.
              <br />
              <em>In good hands.</em>
            </h1>
            <p>
              From the first check to the final fix.
              <br />
              One connected place for your workshop.
            </p>
            <div className="login-feature">
              <ShieldCheck /> Inspect with confidence <Check />
            </div>
            <div className="login-feature">
              <QrCode /> Every asset, one scan away <Check />
            </div>
          </div>
          <small>Equipment care, without the paperwork.</small>
        </section>
        <section className="login-form">
          <span className="eyebrow">WELCOME BACK</span>
          <h2>Your workshop awaits.</h2>
          <p>Sign in to your InspectFlow workspace.</p>
          <form
            onSubmit={async (e) => {
              const f = fields(e);
              setBusy(true);
              setError("");
              const r = await auth.signIn.email({
                email: String(f.email),
                password: String(f.password),
              });
              setBusy(false);
              if (r.error) setError(r.error.message ?? "Unable to sign in.");
              else void reload();
            }}
          >
            <Field label="Email address">
              <input
                name="email"
                type="email"
                autoComplete="username"
                required
                placeholder="you@workshop.com"
              />
            </Field>
            <Field label="Password">
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </Field>
            {error && (
              <div role="alert" className="error">
                {error}
              </div>
            )}
            <Button busy={busy}>
              Sign in <ArrowUpRight size={17} />
            </Button>
          </form>
          <small>
            Accounts are provisioned by your workspace administrator.
            <br />
            See the README for local development setup.
          </small>
        </section>
      </main>
    );
  if (!data)
    return (
      <main className="loading">
        <h1>Workspace unavailable</h1>
        <p role="alert">{error}</p>
        <button onClick={() => void reload()}>Retry</button>
      </main>
    );
  const d = data;
  const manager = d.ctx.role !== "TECHNICIAN";
  const equipment = d.equipment.find((e) => e.id === id);
  const inspection = d.inspections.find((i) => i.id === id);
  const order = d.workOrders.find((w) => w.id === id);
  const active = d.equipment.filter((e) => !e.archivedAt);
  const open = d.workOrders.filter(
    (w) => !["COMPLETED", "CANCELLED"].includes(w.status),
  );
  const due = d.schedules.filter(
    (s) => s.active && new Date(s.nextDueAt) <= new Date(),
  );
  const title = nav.find((n) => n[0] === section)?.[1] ?? "Overview";
  return (
    <div className="shell redesigned">
      <aside className={menu ? "sidebar visible" : "sidebar"}>
        <button
          className="mobile-close icon-button"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        >
          <X size={20} />
        </button>
        <Link href="/" className="brand">
          <QrCode size={27} /> InspectFlow<span>®</span>
        </Link>
        <div className="workspace-picker">
          <span className="workspace-avatar">{d.org.name.slice(0, 1)}</span>
          <div>
            <strong>{d.org.name}</strong>
            <small>Workshop workspace</small>
          </div>
        </div>
        <span className="nav-caption">WORKSPACE</span>
        <nav>
          {nav.map(([href, label, Icon]) => (
            <Link
              onClick={() => setMenu(false)}
              key={href}
              className={`${section === href ? "selected" : ""} ${href === "scan" ? "scan-nav" : ""}`}
              href={`/${href}`}
            >
              <Icon size={19} />
              {label}
              {href === "work-orders" && open.length > 0 && (
                <span className="nav-count">{open.length}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-note">
          <ShieldCheck size={24} />
          <strong>A little care goes a long way.</strong>
          <p>
            Safer equipment.
            <br />
            Smoother working days.
          </p>
        </div>
        <div className="user">
          <span className="user-avatar">
            {d.memberships
              .find((m) => m.userId === d.ctx.userId)
              ?.user.name.slice(0, 2)
              .toUpperCase()}
          </span>
          <div>
            <strong>
              {d.memberships.find((m) => m.userId === d.ctx.userId)?.user.name}
            </strong>
            <small>{human(d.ctx.role)}</small>
          </div>
          <button
            title="Sign out"
            className="icon-button"
            onClick={async () => {
              await auth.signOut();
              setSignedOut(true);
              setData(null);
            }}
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button
            className="mobile-toggle icon-button"
            aria-label="Toggle navigation"
            onClick={() => setMenu(!menu)}
          >
            <Menu />
          </button>
          <Link className="mobile-brand" href="/">
            <QrCode size={22} />
            InspectFlow
          </Link>
          <span className="breadcrumbs">
            Workspace <ChevronRight size={14} /> <strong>{title}</strong>
          </span>
          <div className="topbar-right">
            <span className="live-dot" /> Private workspace{" "}
            <span className="date">
              {new Date().toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </span>
          </div>
          <Link className="button mobile-scan" href="/scan">
            <QrCode size={18} /> Scan QR
          </Link>
        </header>
        <main className="content">
          {error && (
            <div className="error" role="alert">
              {error}
              <button aria-label="Dismiss error" onClick={() => setError("")}>
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div className="notice" role="status">
              <Check size={16} />
              {notice}
              <button aria-label="Dismiss notice" onClick={() => setNotice("")}>
                <X size={16} />
              </button>
            </div>
          )}
          {section === "" && (
            <>
              <div className="page-heading dashboard-heading">
                <div>
                  <span className="eyebrow">{d.org.name} / OPERATIONS</span>
                  <h1>
                    Workshop overview<span className="heading-dot">.</span>
                  </h1>
                  <p>A home for your equipment. A clear plan for your team.</p>
                </div>
                {manager && (
                  <Link className="button" href="/equipment/new">
                    <Plus size={18} /> Add equipment
                  </Link>
                )}
              </div>
              <div className="overview-grid">
                <section className="workshop-hero">
                  <div className="hero-kicker">
                    <span className="live-dot" /> EQUIPMENT CARE, CONNECTED
                  </div>
                  <h2>
                    Better care.
                    <br />
                    Better working days.
                  </h2>
                  <p>
                    Keep the small checks on track.
                    <br />
                    Keep the important work moving.
                  </p>
                  <div className="health-summary">
                    <div>
                      <span>Equipment readiness</span>
                      <strong>
                        {active.length
                          ? Math.round(
                              (active.filter((e) => e.status === "OPERATIONAL")
                                .length /
                                active.length) *
                                100,
                            )
                          : 0}
                        <small>%</small>
                      </strong>
                    </div>
                    <div
                      className="health-track"
                      role="progressbar"
                      aria-label="Operational equipment"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={
                        active.length
                          ? Math.round(
                              (active.filter((e) => e.status === "OPERATIONAL")
                                .length /
                                active.length) *
                                100,
                            )
                          : 0
                      }
                    >
                      <span
                        style={{
                          width: `${active.length ? (active.filter((e) => e.status === "OPERATIONAL").length / active.length) * 100 : 0}%`,
                        }}
                      />
                    </div>
                    <small>
                      {active.filter((e) => e.status === "OPERATIONAL").length}{" "}
                      of {active.length} active assets are operational
                    </small>
                  </div>
                  <Box
                    className="hero-watermark"
                    size={250}
                    strokeWidth={0.5}
                    aria-hidden="true"
                  />
                </section>
                <section className="action-center">
                  <div className="action-center-heading">
                    <span className="section-number">01 / FOCUS</span>
                    <span className="focus-icon">
                      <Activity size={18} />
                    </span>
                  </div>
                  <h2>
                    A little attention. <br />A smoother tomorrow.
                  </h2>
                  <div className="focus-items">
                    <Link href="/schedules">
                      <span className="focus-symbol amber">
                        <CalendarClock size={18} />
                      </span>
                      <span>
                        <strong>Inspections due</strong>
                        <small>Checks waiting to be completed</small>
                      </span>
                      <b>{due.length}</b>
                      <ArrowUpRight size={17} />
                    </Link>
                    <Link href="/work-orders">
                      <span className="focus-symbol violet">
                        <Wrench size={18} />
                      </span>
                      <span>
                        <strong>Open maintenance</strong>
                        <small>Keep the next fix moving</small>
                      </span>
                      <b>{open.length}</b>
                      <ArrowUpRight size={17} />
                    </Link>
                  </div>
                  <Link className="focus-footer" href="/equipment">
                    {active.filter((e) => e.status !== "OPERATIONAL").length}{" "}
                    assets need review <ArrowUpRight size={15} />
                  </Link>
                </section>
              </div>
              <div className="stats">
                {[
                  [
                    Box,
                    "Total equipment",
                    active.length,
                    "Assets in your workspace",
                    "navy",
                  ],
                  [
                    ShieldCheck,
                    "Operational",
                    active.filter((e) => e.status === "OPERATIONAL").length,
                    "Ready to work",
                    "teal",
                  ],
                  [
                    CalendarClock,
                    "Inspections due",
                    due.length,
                    "Scheduled checks awaiting completion",
                    "amber",
                  ],
                  [
                    Wrench,
                    "Open work orders",
                    open.length,
                    "Maintenance in progress",
                    "blue",
                  ],
                ].map(([Icon, label, value, sub, color], index) => {
                  const I = Icon as typeof Box;
                  return (
                    <Link
                      className="stat"
                      key={String(label)}
                      href={
                        [
                          "/equipment",
                          "/equipment",
                          "/schedules",
                          "/work-orders",
                        ][index]
                      }
                    >
                      <span className={`stat-icon ${color}`}>
                        <I size={20} />
                      </span>
                      <span>{String(label)}</span>
                      <strong>{String(value)}</strong>
                      <small>{String(sub)}</small>
                      <ArrowUpRight className="stat-arrow" size={15} />
                    </Link>
                  );
                })}
              </div>
              <div className="section-heading">
                <div>
                  <span className="section-number">02 / THE WORKSHOP</span>
                  <h2>Everything in its place.</h2>
                </div>
                <span>Your equipment, upcoming checks, and ongoing work.</span>
              </div>
              <div className="dashboard-grid">
                <Panel
                  title="Equipment overview"
                  action={
                    <Link className="text-link" href="/equipment">
                      View all <ArrowUpRight size={15} />
                    </Link>
                  }
                >
                  <EquipmentRows rows={active.slice(0, 5)} />
                </Panel>
                <Panel title="Up next" action={<CalendarClock size={18} />}>
                  <div className="due-list">
                    {d.schedules
                      .filter((s) => s.active)
                      .slice(0, 4)
                      .map((s) => (
                        <Link href={`/equipment/${s.equipmentId}`} key={s.id}>
                          <span className="due-calendar">
                            <CalendarClock size={20} />
                          </span>
                          <div>
                            <strong>
                              {
                                d.equipment.find((e) => e.id === s.equipmentId)
                                  ?.name
                              }
                            </strong>
                            <small>
                              {
                                d.templates.find((t) => t.id === s.templateId)
                                  ?.name
                              }
                            </small>
                            <span
                              className={
                                new Date(s.nextDueAt) < new Date()
                                  ? "overdue"
                                  : "muted"
                              }
                            >
                              {new Date(s.nextDueAt) < new Date()
                                ? "Overdue · "
                                : ""}
                              {date(s.nextDueAt)}
                            </span>
                          </div>
                          <ChevronRight size={16} />
                        </Link>
                      ))}
                    {!d.schedules.some((s) => s.active) && (
                      <Empty title="Nothing scheduled">
                        Create a recurring inspection schedule to stay ahead.
                      </Empty>
                    )}
                  </div>
                  <Link className="panel-footer" href="/schedules">
                    Manage schedules <ArrowUpRight size={15} />
                  </Link>
                </Panel>
              </div>
              <div className="dashboard-grid">
                <Panel
                  title="Maintenance queue"
                  action={
                    <Link className="text-link" href="/work-orders">
                      View all <ArrowUpRight size={15} />
                    </Link>
                  }
                >
                  <Orders data={d} rows={open.slice(0, 4)} />
                </Panel>
                <Panel title="Recent activity">
                  <Events data={d} rows={d.activity.slice(0, 4)} />
                </Panel>
              </div>
            </>
          )}
          {section === "scan" && <QrScanner key={d.ctx.orgId} />}
          {section === "equipment" && !id && (
            <EquipmentList
              equipment={d.equipment}
              manager={manager}
              renderRows={(rows) => <EquipmentRows rows={rows} />}
            />
          )}
          {section === "equipment" && id === "new" && manager && (
            <>
              <Heading
                title="Register equipment"
                description="Give every asset a home, and a maintenance history."
              />
              <Panel title="Equipment details">
                <EquipmentForm
                  busy={busy}
                  upload={upload}
                  onSave={async (values) => {
                    const e = await save("equipment.create", values);
                    if (e) router.push(`/equipment/${e.id}`);
                  }}
                />
              </Panel>
            </>
          )}
          {section === "equipment" && equipment && (
            <>
              <div className="page-heading">
                <div>
                  <Link className="back" href="/equipment">
                    <ArrowLeft size={15} /> Equipment register
                  </Link>
                  <h1>{equipment.name}</h1>
                  <p>
                    {equipment.assetId} <span className="separator">/</span>{" "}
                    {equipment.category} <span className="separator">/</span>{" "}
                    {equipment.location}
                  </p>
                </div>
                <div className="actions">
                  <Link
                    className="button secondary"
                    href={`/equipment/${id}/report`}
                  >
                    <Printer size={16} /> History report
                  </Link>
                  <Link
                    className="button secondary"
                    href={`/equipment/${id}/label`}
                  >
                    <QrCode size={16} /> Print QR
                  </Link>
                </div>
              </div>
              {route[2] === "label" ? (
                <QrLabel equipment={equipment} />
              ) : route[2] === "report" ? (
                <Report
                  equipment={equipment}
                  data={d}
                  events={
                    <Events
                      data={d}
                      rows={d.activity.filter((a) => a.equipmentId === id)}
                    />
                  }
                />
              ) : (
                <>
                  <div className="detail-grid">
                    <Panel title="Asset information">
                      <div className="asset-detail">
                        {equipment.photoId && (
                          <Photo id={equipment.photoId} alt={equipment.name} />
                        )}
                        <Badge value={equipment.status} />
                        <dl>
                          <dt>Serial number</dt>
                          <dd>{equipment.serialNumber || "Not recorded"}</dd>
                          <dt>Location</dt>
                          <dd>{equipment.location}</dd>
                          <dt>Notes</dt>
                          <dd className="prewrap">
                            {equipment.notes || "No notes yet."}
                          </dd>
                        </dl>
                      </div>
                      {manager && (
                        <details className="edit-details">
                          <summary>Edit equipment details</summary>
                          <EquipmentForm
                            initial={equipment}
                            upload={upload}
                            busy={busy}
                            onSave={(v) => save("equipment.edit", { ...v, id })}
                          />
                        </details>
                      )}
                    </Panel>
                    <Panel title="Start an inspection">
                      {equipment.archivedAt ? (
                        <p className="padded">
                          Archived equipment retains its history. Restore it
                          before inspecting.
                        </p>
                      ) : d.templates.length ? (
                        <form
                          onSubmit={async (e) => {
                            const f = fields(e);
                            const i = await save("inspection.start", {
                              equipmentId: id,
                              templateId: f.templateId,
                            });
                            if (i) router.push(`/inspections/${i.id}`);
                          }}
                        >
                          <p className="muted">
                            Choose a checklist. A versioned draft is saved
                            immediately.
                          </p>
                          <Field label="Inspection template">
                            <select name="templateId">
                              {d.templates.map((t) => (
                                <option value={t.id} key={t.id}>
                                  {t.name} · v{t.version}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Button busy={busy}>
                            <ClipboardCheck size={17} /> Start inspection
                          </Button>
                        </form>
                      ) : (
                        <Empty title="Add a template first">
                          Managers can create reusable checklists in Templates.
                        </Empty>
                      )}
                      {manager && (
                        <details className="edit-details">
                          <summary>Change operational status</summary>
                          <form
                            onSubmit={(e) => {
                              const f = fields(e);
                              void save("equipment.status", { ...f, id });
                            }}
                          >
                            <p className="muted">
                              Completing maintenance never returns equipment to
                              service. Record an explicit decision here.
                            </p>
                            <Field label="Status">
                              <select
                                name="status"
                                defaultValue={equipment.status}
                              >
                                {[
                                  "OPERATIONAL",
                                  "NEEDS_ATTENTION",
                                  "OUT_OF_SERVICE",
                                  "ARCHIVED",
                                ].map((s) => (
                                  <option key={s}>{s}</option>
                                ))}
                              </select>
                            </Field>
                            <Field label="Reason for change">
                              <textarea required minLength={3} name="reason" />
                            </Field>
                            <Button busy={busy}>Record status change</Button>
                          </form>
                        </details>
                      )}
                    </Panel>
                  </div>
                  <Panel title="Inspection history">
                    <InspectionList
                      inspections={d.inspections.filter(
                        (i) => i.equipmentId === id,
                      )}
                      data={d}
                    />
                  </Panel>
                  <Panel
                    title="Maintenance work orders"
                    action={
                      manager && !equipment.archivedAt ? (
                        <button
                          className="text-link"
                          onClick={() =>
                            router.push(`/work-orders/new?equipment=${id}`)
                          }
                        >
                          <Plus size={15} /> Create work order
                        </button>
                      ) : undefined
                    }
                  >
                    <Orders
                      data={d}
                      rows={d.workOrders.filter((w) => w.equipmentId === id)}
                    />
                  </Panel>
                  <Panel title="Equipment timeline">
                    <Events
                      data={d}
                      rows={d.activity.filter((a) => a.equipmentId === id)}
                    />
                  </Panel>
                </>
              )}
            </>
          )}
          {section === "inspections" && !id && (
            <>
              <Heading
                title="Every check counts."
                description="Versioned inspections, evidence, and a clear trail of what happened."
              />
              <Panel title="All inspections">
                <InspectionList inspections={d.inspections} data={d} />
              </Panel>
            </>
          )}
          {section === "inspections" && inspection && (
            <>
              <Heading
                title={inspection.templateName}
                description={`${d.equipment.find((e) => e.id === inspection.equipmentId)?.name} · Template version ${inspection.templateVersion} · ${human(inspection.status)}`}
              />
              <InspectionForm
                key={inspection.id}
                inspection={inspection}
                busy={busy}
                editable={
                  inspection.status === "DRAFT" &&
                  inspection.inspectorId === d.ctx.userId
                }
                upload={upload}
                save={save}
              />
              {inspection.status === "SUBMITTED" && (
                <Panel title="Inspection outcome">
                  <div className="padded">
                    <Badge value={inspection.failed ? "FAIL" : "PASS"} />
                    <p>
                      Submitted {stamp(inspection.submittedAt!)}. This record
                      and its template snapshot are preserved.
                    </p>
                    {d.workOrders
                      .filter((w) => w.inspectionId === inspection.id)
                      .map((w) => (
                        <Link
                          key={w.id}
                          className="button"
                          href={`/work-orders/${w.id}`}
                        >
                          Open linked work order <ArrowUpRight size={16} />
                        </Link>
                      ))}
                  </div>
                </Panel>
              )}
            </>
          )}
          {section === "work-orders" && !id && (
            <>
              <Heading
                title="Keep good work moving."
                description="A focused queue, from the first issue to the final fix."
                action={
                  manager ? (
                    <Link className="button" href="/work-orders/new">
                      <Plus size={17} /> Create work order
                    </Link>
                  ) : undefined
                }
              />
              <Panel
                title={`${open.length} open · ${d.workOrders.length} total`}
              >
                <Orders data={d} rows={d.workOrders} />
              </Panel>
            </>
          )}
          {section === "work-orders" && id === "new" && manager && (
            <>
              <Heading
                title="Create work order"
                description="Record maintenance that needs attention."
              />
              <Panel title="Maintenance request">
                <form
                  onSubmit={async (e) => {
                    const f = fields(e);
                    const w = await save("workorder.create", f);
                    if (w) router.push(`/work-orders/${w.id}`);
                  }}
                >
                  <Field label="Equipment">
                    <select
                      name="equipmentId"
                      required
                      defaultValue={
                        typeof window !== "undefined"
                          ? (new URLSearchParams(window.location.search).get(
                              "equipment",
                            ) ?? "")
                          : ""
                      }
                    >
                      {active.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name} · {e.assetId}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Title">
                    <input name="title" required maxLength={200} />
                  </Field>
                  <Button busy={busy}>Create work order</Button>
                </form>
              </Panel>
            </>
          )}
          {section === "work-orders" && order && (
            <>
              <Heading
                title={order.title}
                description={`${d.equipment.find((e) => e.id === order.equipmentId)?.name} · Opened ${date(order.createdAt)}`}
                action={
                  <Link
                    className="button secondary"
                    href={`/equipment/${order.equipmentId}`}
                  >
                    View equipment <ArrowUpRight size={16} />
                  </Link>
                }
              />
              <div className="detail-grid">
                <Panel title="Work order details">
                  <WorkOrderForm
                    key={order.updatedAt}
                    order={order}
                    data={d}
                    busy={busy}
                    save={save}
                  />
                  {order.inspectionId && (
                    <Link
                      className="panel-footer"
                      href={`/inspections/${order.inspectionId}`}
                    >
                      View source inspection <ArrowUpRight size={16} />
                    </Link>
                  )}
                </Panel>
                <Panel title="Discussion & change history">
                  <Events
                    data={d}
                    rows={d.activity.filter((a) => a.workOrderId === id)}
                  />
                  {(manager || order.assigneeId === d.ctx.userId) && (
                    <CommentForm
                      busy={busy}
                      upload={upload}
                      submit={(v) => save("workorder.comment", { ...v, id })}
                    />
                  )}
                </Panel>
              </div>
            </>
          )}
          {section === "templates" && (
            <>
              <Heading
                title="Consistency starts here."
                description="Reusable checklists. Every inspection preserves the version it started with."
              />
              <div className="detail-grid template-layout">
                <Panel title="Inspection templates">
                  {d.templates.map((t) => (
                    <div key={t.id} className="template-row">
                      <ClipboardCheck size={22} />
                      <div>
                        <strong>{t.name}</strong>
                        <small>
                          Version {t.version} ·{" "}
                          {(t.items as unknown as TemplateItem[]).length} checks
                        </small>
                      </div>
                      <details className="version-history">
                        <summary>Published versions</summary>
                        {t.versions.map((v) => (
                          <div key={v.version}>
                            <strong>
                              Version {v.version} · {v.name}
                            </strong>
                            <ol>
                              {(v.items as unknown as TemplateItem[]).map(
                                (item) => (
                                  <li key={item.id}>
                                    {item.label}
                                    <small>
                                      {item.type === "NUMBER"
                                        ? `Numeric reading · ${item.unit ?? ""} · ${item.min ?? "No minimum"} to ${item.max ?? "No maximum"}`
                                        : "Pass / fail / N/A"}{" "}
                                      · Notes{" "}
                                      {item.requiredNotes
                                        ? "always required"
                                        : "required on failure"}{" "}
                                      · Photo{" "}
                                      {item.requiredPhoto
                                        ? "required"
                                        : "optional"}
                                    </small>
                                  </li>
                                ),
                              )}
                            </ol>
                          </div>
                        ))}
                      </details>
                      {manager && (
                        <Link className="text-link" href={`/templates/${t.id}`}>
                          Edit <ChevronRight size={16} />
                        </Link>
                      )}
                    </div>
                  ))}
                  {manager && id && (
                    <Link className="button secondary" href="/templates">
                      <Plus size={16} /> Create template
                    </Link>
                  )}
                  {!d.templates.length && (
                    <Empty title="No templates yet">
                      Create your first workshop checklist.
                    </Empty>
                  )}
                </Panel>
                {manager && (
                  <Panel
                    title={id ? "Publish a new version" : "Create a template"}
                  >
                    <TemplateForm
                      key={`${id ?? "new"}-${d.templates.find((t) => t.id === id)?.version ?? 0}`}
                      initial={d.templates.find((t) => t.id === id)}
                      busy={busy}
                      onSave={async (v) => {
                        const published = await save("template.save", v);
                        if (published)
                          router.push(`/templates/${published.id}`);
                        return published;
                      }}
                    />
                  </Panel>
                )}
              </div>
            </>
          )}
          {section === "schedules" && (
            <>
              <Heading
                title="Stay a step ahead."
                description="Recurring checks in your local timezone. Reminders are sent when an inspection is due."
              />
              <div className="detail-grid">
                <Panel title="Recurring inspections">
                  {d.schedules.map((s) => (
                    <div className="schedule-row" key={s.id}>
                      <div>
                        <Link href={`/equipment/${s.equipmentId}`}>
                          <strong>
                            {
                              d.equipment.find((e) => e.id === s.equipmentId)
                                ?.name
                            }
                          </strong>
                        </Link>
                        <small>
                          {d.templates.find((t) => t.id === s.templateId)?.name}{" "}
                          · every {s.intervalDays} days
                        </small>
                        <p
                          className={
                            s.active && new Date(s.nextDueAt) < new Date()
                              ? "overdue"
                              : "muted"
                          }
                        >
                          {s.active ? "Due" : "Paused"} ·{" "}
                          {new Date(s.nextDueAt).toLocaleString(undefined, {
                            timeZone: s.timezone,
                          })}
                          <br />
                          {s.timezone}
                        </p>
                      </div>
                      {manager && (
                        <button
                          className="button secondary small"
                          disabled={busy}
                          onClick={() =>
                            void save("schedule.toggle", { id: s.id })
                          }
                        >
                          {s.active ? "Pause" : "Resume"}
                        </button>
                      )}
                    </div>
                  ))}
                  {!d.schedules.length && (
                    <Empty title="Make room for preventive care">
                      Set an interval and a recipient. Completing an inspection
                      schedules the next occurrence.
                    </Empty>
                  )}
                </Panel>
                {manager && (
                  <Panel title="Add recurring schedule">
                    <form
                      onSubmit={(e) => {
                        const f = fields(e);
                        void save("schedule.save", {
                          ...f,
                          intervalDays: Number(f.intervalDays),
                        });
                      }}
                    >
                      <Field label="Equipment">
                        <select name="equipmentId" required>
                          {active.map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Template">
                        <select name="templateId" required>
                          {d.templates.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <div className="form-grid">
                        <Field label="Repeat every (days)">
                          <input
                            name="intervalDays"
                            type="number"
                            min={1}
                            max={3650}
                            defaultValue={30}
                            required
                          />
                        </Field>
                        <Field label="Timezone (IANA)">
                          <input
                            name="timezone"
                            defaultValue={d.org.timezone}
                            required
                          />
                        </Field>
                      </div>
                      <Field label="First due date (in selected timezone)">
                        <input name="localDue" type="datetime-local" required />
                      </Field>
                      <Field label="Email reminder recipient">
                        <select name="recipientId" required>
                          {d.memberships.map((m) => (
                            <option key={m.id} value={m.userId}>
                              {m.user.name} · {m.user.email}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Button busy={busy}>Create schedule</Button>
                    </form>
                  </Panel>
                )}
              </div>
            </>
          )}
          {section === "team" && (
            <>
              <Heading
                title={d.org.name}
                description="One workshop. A shared standard of care."
              />
              <Panel title="Your workspaces">
                <div className="padded">
                  <Field label="Active workspace">
                    <select
                      value={d.org.id}
                      onChange={(e) => {
                        localStorage.setItem("inspectflow-org", e.target.value);
                        void reload();
                      }}
                    >
                      {d.workspaces.map((w) => (
                        <option key={w.orgId} value={w.orgId}>
                          {w.org.name} · {human(w.role)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <p className="muted">
                    Default timezone: {d.org.timezone}. Each recurring schedule
                    has an explicit timezone.
                  </p>
                </div>
              </Panel>
              <Panel title="Team & permissions">
                {d.memberships.map((m) => (
                  <div className="template-row" key={m.id}>
                    <span className="user-avatar">
                      {m.user.name.slice(0, 1)}
                    </span>
                    <div>
                      <strong>{m.user.name}</strong>
                      <small>{m.user.email}</small>
                    </div>
                    {d.ctx.role === "OWNER" ? (
                      <select
                        aria-label={`Role for ${m.user.name}`}
                        value={m.role}
                        disabled={busy}
                        onChange={(e) =>
                          void save("member.role", {
                            id: m.id,
                            role: e.target.value,
                          })
                        }
                      >
                        {["OWNER", "MANAGER", "TECHNICIAN"].map((r) => (
                          <option key={r} value={r}>
                            {human(r)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Badge value={m.role} />
                    )}
                  </div>
                ))}
                <p className="padded muted">
                  Owners manage roles. Managers manage assets, templates,
                  schedules and assignments. Technicians inspect equipment and
                  update their assigned work orders. Use the account
                  provisioning command in the README to add members.
                </p>
              </Panel>
            </>
          )}
          {id &&
            !["new"].includes(id) &&
            ((section === "equipment" && !equipment) ||
              (section === "inspections" && !inspection) ||
              (section === "work-orders" && !order)) && (
              <Empty title="Record not found">
                This record is unavailable in your active workspace.
              </Empty>
            )}
          <footer className="page-footer">
            <span>
              <QrCode size={15} /> InspectFlow
            </span>{" "}
            A little structure. A lot of peace of mind.
          </footer>
        </main>
      </div>
    </div>
  );
}
function Heading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}
function EquipmentList({
  equipment,
  manager,
  renderRows,
}: {
  equipment: Equipment[];
  manager: boolean;
  renderRows: (rows: Equipment[]) => ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const rows = equipment.filter(
    (e) =>
      (status === "ALL" ||
        (status === "ACTIVE" && !e.archivedAt) ||
        e.status === status) &&
      `${e.name} ${e.assetId} ${e.location} ${e.category}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <>
      <Heading
        title="Know your equipment."
        description="Your assets, their condition, and everything in between."
        action={
          manager ? (
            <Link className="button" href="/equipment/new">
              <Plus size={18} /> Add equipment
            </Link>
          ) : undefined
        }
      />
      <Panel title={`Equipment register · ${rows.length}`}>
        <div className="filters">
          <label className="search">
            <Search size={18} />
            <input
              aria-label="Search equipment"
              placeholder="Search assets, locations, categories…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select
            aria-label="Filter equipment by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {[
              "ACTIVE",
              "ALL",
              "OPERATIONAL",
              "NEEDS_ATTENTION",
              "OUT_OF_SERVICE",
              "ARCHIVED",
            ].map((s) => (
              <option key={s} value={s}>
                {human(s)}
              </option>
            ))}
          </select>
        </div>
        {renderRows(rows)}
      </Panel>
    </>
  );
}
function EquipmentForm({
  initial,
  busy,
  onSave,
  upload,
}: {
  initial?: Equipment;
  busy: boolean;
  onSave: (v: Record<string, unknown>) => Promise<unknown>;
  upload: (f: File) => Promise<string>;
}) {
  const [photoId, setPhotoId] = useState(initial?.photoId ?? null);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        const f = fields(e);
        void onSave({ ...f, photoId });
      }}
    >
      <div className="form-grid">
        {[
          ["name", "Equipment name"],
          ["assetId", "Asset ID"],
          ["category", "Category"],
          ["serialNumber", "Serial number"],
          ["location", "Location"],
        ].map(([name, label]) => (
          <Field key={name} label={label}>
            <input
              name={name}
              maxLength={200}
              required={name !== "serialNumber"}
              defaultValue={
                (initial?.[name as keyof Equipment] as string) ?? ""
              }
            />
          </Field>
        ))}
      </div>
      <Field label="Notes">
        <textarea name="notes" maxLength={4000} defaultValue={initial?.notes} />
      </Field>
      <Field label="Equipment photo (JPEG, PNG or WebP, up to 8 MB)">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={async (e) => {
            if (!e.target.files?.[0]) return;
            setUploading(true);
            try {
              setPhotoId(await upload(e.target.files[0]));
              setError("");
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setUploading(false);
            }
          }}
        />
      </Field>
      {photoId && (
        <img
          className="photo"
          src={`/api/uploads/${photoId}`}
          alt="Equipment preview"
        />
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Button busy={busy || uploading}>
        {initial ? "Save equipment" : "Register equipment"}
      </Button>
    </form>
  );
}
function InspectionList({
  inspections,
  data,
}: {
  inspections: Inspection[];
  data: Data;
}) {
  return inspections.length ? (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Inspection</th>
            <th>Equipment</th>
            <th>Status</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {inspections.map((i) => (
            <tr key={i.id}>
              <td>
                <Link className="text-link" href={`/inspections/${i.id}`}>
                  {i.templateName} · v{i.templateVersion}{" "}
                  <ArrowUpRight size={14} />
                </Link>
              </td>
              <td>
                {data.equipment.find((e) => e.id === i.equipmentId)?.name}
              </td>
              <td>
                <Badge
                  value={
                    i.status === "DRAFT" ? "DRAFT" : i.failed ? "FAIL" : "PASS"
                  }
                />
              </td>
              <td>{date(i.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty title="No inspections yet">
      Open an equipment page and choose a template to start.
    </Empty>
  );
}
function InspectionForm({
  inspection,
  editable,
  busy,
  upload,
  save,
}: {
  inspection: Inspection;
  editable: boolean;
  busy: boolean;
  upload: (f: File) => Promise<string>;
  save: (a: string, v: unknown) => Promise<unknown>;
}) {
  const [answers, setAnswers] = useState<Answers>(
    inspection.answers as Answers,
  );
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const items = inspection.templateSnapshot as unknown as TemplateItem[];
  function update(id: string, change: Partial<Answers[string]>) {
    setAnswers((old) => ({
      ...old,
      [id]: {
        ...(old[id] ?? { value: "", notes: "", photoIds: [] }),
        ...change,
      },
    }));
    setDirty(true);
  }
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  return (
    <Panel title={editable ? "Inspection checklist" : "Submitted checklist"}>
      <div className="inspection-form">
        {items.map((item, index) => (
          <section className="check-item" key={item.id}>
            <div className="check-title">
              <span>{String(index + 1).padStart(2, "0")}</span>
              <div>
                <h3>{item.label}</h3>
                <small>
                  {item.type === "NUMBER"
                    ? `Numeric reading ${item.unit} ${item.min !== undefined ? `· min ${item.min}` : ""} ${item.max !== undefined ? `· max ${item.max}` : ""}`
                    : "Choose the condition of this check"}
                  {item.requiredPhoto ? " · Photo required" : ""}
                  {item.requiredNotes ? " · Notes required" : ""}
                </small>
              </div>
            </div>
            {item.type === "CHECK" ? (
              <div className="check-options">
                {[
                  ["PASS", "Pass"],
                  ["FAIL", "Fail"],
                  ["NA", "Not applicable"],
                ].map(([v, l]) => (
                  <label
                    key={v}
                    className={
                      answers[item.id]?.value === v
                        ? `chosen ${v.toLowerCase()}`
                        : ""
                    }
                  >
                    <input
                      disabled={!editable}
                      type="radio"
                      name={item.id}
                      checked={answers[item.id]?.value === v}
                      onChange={() => update(item.id, { value: v as "PASS" })}
                    />
                    {l}
                  </label>
                ))}
              </div>
            ) : (
              <input
                aria-label={`${item.label} reading`}
                type="number"
                step="any"
                disabled={!editable}
                value={answers[item.id]?.value ?? ""}
                onChange={(e) =>
                  update(item.id, {
                    value: e.target.value === "" ? "" : Number(e.target.value),
                  })
                }
              />
            )}
            <Field
              label={`Notes${item.requiredNotes ? " (required)" : " (required for failures)"}`}
            >
              <textarea
                disabled={!editable}
                value={answers[item.id]?.notes ?? ""}
                maxLength={4000}
                onChange={(e) => update(item.id, { notes: e.target.value })}
              />
            </Field>
            <div className="photos">
              {answers[item.id]?.photoIds.map((p) => (
                <img
                  key={p}
                  className="photo"
                  src={`/api/uploads/${p}`}
                  alt={`${item.label} evidence`}
                />
              ))}
            </div>
            {editable && (
              <Field label="Add evidence photo">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading}
                  onChange={async (e) => {
                    if (!e.target.files?.[0]) return;
                    setUploading(true);
                    try {
                      const p = await upload(e.target.files[0]);
                      update(item.id, {
                        photoIds: [...(answers[item.id]?.photoIds ?? []), p],
                      });
                      setError("");
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setUploading(false);
                    }
                  }}
                />
              </Field>
            )}
          </section>
        ))}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {editable && (
          <div className="inspection-actions">
            <span className="muted">
              {dirty ? "Unsaved changes" : "Draft saved"} · Submission locks
              this record.
            </span>
            <button
              className="button secondary"
              disabled={busy || uploading}
              onClick={async () => {
                if (
                  await save("inspection.save", { id: inspection.id, answers })
                )
                  setDirty(false);
              }}
            >
              Save draft
            </button>
            <button
              className="button"
              disabled={busy || uploading}
              onClick={async () => {
                if (
                  await save("inspection.submit", {
                    id: inspection.id,
                    answers,
                  })
                )
                  setDirty(false);
              }}
            >
              Submit inspection <Check size={17} />
            </button>
          </div>
        )}
      </div>
    </Panel>
  );
}
export function TemplateForm({
  initial,
  busy,
  onSave,
}: {
  initial?: Data["templates"][number];
  busy: boolean;
  onSave: (v: unknown) => Promise<unknown>;
}) {
  const [preview, setPreview] = useState(false);
  const [name, setName] = useState(initial?.name ?? "");
  const [reordered, setReordered] = useState("");
  const [items, setItems] = useState<TemplateItem[]>(
    (initial?.items as unknown as TemplateItem[]) ?? [
      {
        id: "check-1",
        label: "",
        type: "CHECK",
        requiredNotes: false,
        requiredPhoto: false,
        unit: "",
      },
    ],
  );
  function update(index: number, change: Partial<TemplateItem>) {
    setItems(items.map((i, n) => (n === index ? { ...i, ...change } : i)));
  }
  return (
    <form
      onSubmit={(e) => {
        const f = fields(e);
        void onSave({
          id: initial?.id,
          version: initial?.version,
          name: f.name,
          items,
        });
      }}
    >
      <Field label="Template name">
        <input
          name="name"
          required
          maxLength={200}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <p className="builder-explainer">
        {initial
          ? `Editing a copy of version ${initial.version}. Publishing creates version ${initial.version + 1}.`
          : "Publishing creates version 1."}{" "}
        Published versions and existing inspections stay unchanged.
      </p>
      <div className="builder-toolbar">
        <span>{items.length} / 100 checks</span>
        <button
          type="button"
          className="button secondary"
          aria-expanded={preview}
          onClick={() => setPreview(!preview)}
        >
          {preview ? "Hide mobile preview" : "Mobile preview"}
        </button>
      </div>
      <p className="sr-only" role="status">
        {reordered}
      </p>
      {preview && (
        <aside
          className="template-preview"
          aria-label="Mobile inspection preview"
        >
          <span className="eyebrow">PHONE PREVIEW · READ ONLY</span>
          <h3>{name || "Untitled template"}</h3>
          <p>Inspector view · {items.length} checks</p>
          {items.map((item, index) => (
            <div className="preview-check" key={item.id}>
              <strong>
                {index + 1}. {item.label || "Untitled check"}
              </strong>
              {item.type === "CHECK" ? (
                <div className="preview-options">
                  <span>Pass</span>
                  <span>Fail</span>
                  <span>N/A</span>
                </div>
              ) : (
                <p className="preview-reading">
                  Numeric reading {item.unit && `(${item.unit})`}
                  {(item.min !== undefined || item.max !== undefined) && (
                    <small>
                      Acceptable range: {item.min ?? "No minimum"} –{" "}
                      {item.max ?? "No maximum"}
                    </small>
                  )}
                </p>
              )}
              <small>
                Notes:{" "}
                {item.requiredNotes
                  ? "Required for every answer"
                  : "Required on failure"}
              </small>
              <small>
                Photo:{" "}
                {item.requiredPhoto ? "Required for every answer" : "Optional"}
              </small>
            </div>
          ))}
        </aside>
      )}
      {items.map((item, index) => (
        <div className="template-item" key={item.id}>
          <div className="row">
            <strong>Check {index + 1}</strong>
            <div className="reorder-actions">
              <button
                type="button"
                className="button secondary"
                aria-label={`Move check ${index + 1} up`}
                disabled={busy || index === 0}
                onClick={() => {
                  setItems(moveItem(items, index, index - 1));
                  setReordered(
                    `Check ${index + 1} moved to position ${index}.`,
                  );
                }}
              >
                ↑
              </button>
              <button
                type="button"
                className="button secondary"
                aria-label={`Move check ${index + 1} down`}
                disabled={busy || index === items.length - 1}
                onClick={() => {
                  setItems(moveItem(items, index, index + 1));
                  setReordered(
                    `Check ${index + 1} moved to position ${index + 2}.`,
                  );
                }}
              >
                ↓
              </button>
              <button
                type="button"
                className="icon-button"
                title="Remove check"
                aria-label={`Remove check ${index + 1}`}
                disabled={busy || items.length === 1}
                onClick={() => setItems(items.filter((_, i) => i !== index))}
              >
                <X size={16} />
              </button>
            </div>
          </div>
          <Field label="Check description">
            <input
              required
              maxLength={200}
              value={item.label}
              onChange={(e) => update(index, { label: e.target.value })}
            />
          </Field>
          <Field label="Answer type">
            <select
              value={item.type}
              onChange={(e) =>
                update(index, { type: e.target.value as "CHECK" })
              }
            >
              <option value="CHECK">Pass / fail / not applicable</option>
              <option value="NUMBER">Numeric reading</option>
            </select>
          </Field>
          {item.type === "NUMBER" && (
            <div className="form-grid">
              {(["min", "max", "unit"] as const).map((k) => (
                <Field
                  label={
                    {
                      min: "Minimum acceptable reading",
                      max: "Maximum acceptable reading",
                      unit: "Unit (optional)",
                    }[k]
                  }
                  key={k}
                >
                  <input
                    type={k === "unit" ? "text" : "number"}
                    step="any"
                    value={item[k] ?? ""}
                    onChange={(e) =>
                      update(index, {
                        [k]:
                          k === "unit"
                            ? e.target.value
                            : e.target.value === ""
                              ? undefined
                              : Number(e.target.value),
                      })
                    }
                  />
                </Field>
              ))}
            </div>
          )}
          <label className="checkbox">
            <input
              type="checkbox"
              checked={item.requiredNotes}
              onChange={(e) =>
                update(index, { requiredNotes: e.target.checked })
              }
            />{" "}
            {item.type === "CHECK"
              ? "Require notes for every answer (including pass and N/A)"
              : "Require notes for every numeric reading"}
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={item.requiredPhoto}
              onChange={(e) =>
                update(index, { requiredPhoto: e.target.checked })
              }
            />{" "}
            {item.type === "CHECK"
              ? "Require a photo for every answer (including pass and N/A)"
              : "Require a photo for every numeric reading"}
          </label>
          <p className="evidence-hint">
            Failure notes are always required
            {item.type === "NUMBER"
              ? ", including readings outside the limits"
              : ""}
            .{" "}
            {item.requiredPhoto
              ? "At least one photo must be attached."
              : "Photos are optional."}
          </p>
        </div>
      ))}
      <div className="actions">
        <button
          type="button"
          className="button secondary"
          disabled={busy || items.length >= 100}
          onClick={() =>
            setItems([
              ...items,
              {
                id: crypto.randomUUID(),
                label: "",
                type: "CHECK",
                unit: "",
                requiredNotes: false,
                requiredPhoto: false,
              },
            ])
          }
        >
          <Plus size={16} /> Add check
        </button>
        <Button busy={busy}>
          Publish {initial ? "new version" : "template"}
        </Button>
      </div>
    </form>
  );
}
function WorkOrderForm({
  order: w,
  data: d,
  busy,
  save,
}: {
  order: WorkOrder;
  data: Data;
  busy: boolean;
  save: (a: string, v: unknown) => Promise<unknown>;
}) {
  const manager = d.ctx.role !== "TECHNICIAN";
  const editable = manager || w.assigneeId === d.ctx.userId;
  return (
    <form
      onSubmit={(e) => {
        const f = fields(e);
        void save("workorder.update", {
          ...f,
          id: w.id,
          assigneeId: manager ? f.assigneeId || null : w.assigneeId,
          priority: manager ? f.priority : w.priority,
          dueAt: manager
            ? f.dueAt
              ? new Date(String(f.dueAt)).toISOString()
              : null
            : w.dueAt,
        });
      }}
    >
      <Badge value={w.status} />
      <Field label="Status">
        <select name="status" defaultValue={w.status} disabled={!editable}>
          {[
            "OPEN",
            "IN_PROGRESS",
            "BLOCKED",
            "COMPLETED",
            ...(manager ? ["CANCELLED"] : []),
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </Field>
      <Field label="Priority">
        <select name="priority" defaultValue={w.priority} disabled={!manager}>
          {["LOW", "MEDIUM", "HIGH", "URGENT"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </Field>
      <Field label="Assignee">
        <select
          name="assigneeId"
          defaultValue={w.assigneeId ?? ""}
          disabled={!manager}
        >
          <option value="">Unassigned</option>
          {d.memberships.map((m) => (
            <option key={m.id} value={m.userId}>
              {m.user.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Due date (your browser timezone)">
        <input
          name="dueAt"
          type="datetime-local"
          defaultValue={
            w.dueAt
              ? new Date(
                  new Date(w.dueAt).getTime() -
                    new Date(w.dueAt).getTimezoneOffset() * 60000,
                )
                  .toISOString()
                  .slice(0, 16)
              : ""
          }
          disabled={!manager}
        />
      </Field>
      <Field label="Completion notes (required to complete)">
        <textarea
          name="completionNotes"
          defaultValue={w.completionNotes}
          disabled={!editable}
          maxLength={4000}
        />
      </Field>
      <p className="muted">
        Equipment status is managed separately. A completed work order does not
        return equipment to service.
      </p>
      {editable && <Button busy={busy}>Save work order</Button>}
    </form>
  );
}
function CommentForm({
  busy,
  upload,
  submit,
}: {
  busy: boolean;
  upload: (f: File) => Promise<string>;
  submit: (v: Record<string, unknown>) => Promise<unknown>;
}) {
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        const form = e.currentTarget;
        const f = fields(e);
        if (await submit({ ...f, photoIds: photos })) {
          form.reset();
          setPhotos([]);
        }
      }}
    >
      <Field label="Add a comment">
        <textarea name="message" required maxLength={4000} />
      </Field>
      <Field label="Attach a photo">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={async (e) => {
            if (!e.target.files?.[0]) return;
            setUploading(true);
            try {
              const p = await upload(e.target.files[0]);
              setPhotos([...photos, p]);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setUploading(false);
            }
          }}
        />
      </Field>
      <div className="photos">
        {photos.map((p) => (
          <img
            className="photo"
            key={p}
            src={`/api/uploads/${p}`}
            alt="Comment attachment"
          />
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Button busy={busy || uploading}>Post comment</Button>
    </form>
  );
}
function QrLabel({ equipment: e }: { equipment: Equipment }) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    void import("qrcode")
      .then((q) =>
        q.toDataURL(`${window.location.origin}/equipment/${e.id}`, {
          width: 400,
          margin: 2,
          errorCorrectionLevel: "M",
        }),
      )
      .then(setQr);
  }, [e.id]);
  return (
    <Panel title="Print-ready equipment label">
      <div className="padded no-print">
        <p>
          Scan with your phone’s camera to open this equipment. Sign-in and
          workspace authorization are always required.
        </p>
        <button className="button" onClick={() => window.print()}>
          <Printer size={17} /> Print label
        </button>
      </div>
      <div className="print-label">
        <strong>INSPECTFLOW</strong>
        {qr && (
          <img
            src={qr}
            alt={`QR link for ${e.name}`}
            width={190}
            height={190}
          />
        )}
        <h2>{e.name}</h2>
        <p>{e.assetId}</p>
        <small>Scan to inspect · Authorized team access only</small>
      </div>
    </Panel>
  );
}
function Report({
  equipment: e,
  data: d,
  events,
}: {
  equipment: Equipment;
  data: Data;
  events: ReactNode;
}) {
  return (
    <div className="report">
      <div className="actions no-print">
        <button className="button" onClick={() => window.print()}>
          <Printer size={16} /> Print / save as PDF
        </button>
        <button
          className="button secondary"
          onClick={async () => {
            const r = await fetch(`/api/reports/${e.id}`, {
              headers: { "x-org-id": d.org.id },
            });
            if (!r.ok) {
              alert("Unable to export report.");
              return;
            }
            const url = URL.createObjectURL(await r.blob());
            const a = document.createElement("a");
            a.href = url;
            a.download = `${e.assetId}-history.csv`;
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          <Download size={16} /> Export CSV
        </button>
      </div>
      <Panel title={`${e.name} · Equipment history`}>
        <div className="padded">
          <p>
            {d.org.name} · Generated {stamp(new Date().toISOString())}
          </p>
          <p>
            Asset {e.assetId} · Serial {e.serialNumber || "—"} · {e.location}
          </p>
          <Badge value={e.status} />
        </div>
        <InspectionList
          inspections={d.inspections.filter((i) => i.equipmentId === e.id)}
          data={d}
        />
        {d.inspections
          .filter((i) => i.equipmentId === e.id && i.status === "SUBMITTED")
          .map((i) => (
            <div className="report-inspection" key={i.id}>
              <h3>
                {i.templateName} v{i.templateVersion} · {stamp(i.submittedAt!)}
              </h3>
              {(i.templateSnapshot as unknown as TemplateItem[]).map((item) => {
                const answer = (i.answers as Answers)[item.id];
                return (
                  <div key={item.id}>
                    <strong>
                      {item.label}: {String(answer?.value ?? "")} {item.unit}
                    </strong>
                    <p className="prewrap">{answer?.notes}</p>
                    <div className="photos">
                      {answer?.photoIds.map((p) => (
                        <img
                          key={p}
                          className="photo"
                          src={`/api/uploads/${p}`}
                          alt={`${item.label} evidence`}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
      </Panel>
      <Panel title="Maintenance records">
        {d.workOrders
          .filter((w) => w.equipmentId === e.id)
          .map((w) => (
            <div className="padded" key={w.id}>
              <h3>{w.title}</h3>
              <Badge value={w.status} />
              <p>
                Priority: {human(w.priority)} · Assignee:{" "}
                {d.memberships.find((m) => m.userId === w.assigneeId)?.user
                  .name ?? "Unassigned"}{" "}
                · Due: {date(w.dueAt)}
              </p>
              <p className="prewrap">
                {w.completionNotes || "No completion notes."}
              </p>
            </div>
          ))}
      </Panel>
      <Panel title="Change history">{events}</Panel>
    </div>
  );
}

function Photo({
  id,
  alt = "Inspection evidence",
}: {
  id: string;
  alt?: string;
}) {
  return <img className="photo" src={`/api/uploads/${id}`} alt={alt} />;
}
function EquipmentRows({ rows }: { rows: Equipment[] }) {
  return rows.length ? (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Equipment / asset ID</th>
            <th>Location</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.id}>
              <td>
                <Link className="asset-cell" href={`/equipment/${e.id}`}>
                  <span className="asset-icon">
                    {e.photoId ? (
                      <Photo id={e.photoId} alt={e.name} />
                    ) : (
                      <Box size={21} />
                    )}
                  </span>
                  <span>
                    <strong>{e.name}</strong>
                    <small>
                      {e.assetId} · {e.category}
                    </small>
                  </span>
                </Link>
              </td>
              <td>{e.location}</td>
              <td>
                <Badge value={e.status} />
              </td>
              <td>
                <Link aria-label={`View ${e.name}`} href={`/equipment/${e.id}`}>
                  <ChevronRight size={18} />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty title="Your equipment starts here">
      Register an asset to create its inspection and maintenance history.
    </Empty>
  );
}
function Orders({ rows, data: d }: { rows: WorkOrder[]; data: Data }) {
  return rows.length ? (
    <div className="order-list">
      {rows.map((w) => (
        <Link className="order-row" key={w.id} href={`/work-orders/${w.id}`}>
          <span className={`priority-dot ${w.priority.toLowerCase()}`} />
          <div>
            <strong>{w.title}</strong>
            <small>
              {d.equipment.find((e) => e.id === w.equipmentId)?.name} ·{" "}
              {date(w.dueAt)}
            </small>
          </div>
          <Badge value={w.status} />
          <ChevronRight size={17} />
        </Link>
      ))}
    </div>
  ) : (
    <Empty title="No work orders">
      Maintenance work will appear here when an inspection fails or a manager
      creates an order.
    </Empty>
  );
}
function Events({ rows, data: d }: { rows: Data["activity"]; data: Data }) {
  return rows.length ? (
    <div className="timeline">
      {rows.map((a) => (
        <article key={a.id}>
          <span className="timeline-icon">
            {a.kind === "INSPECTION" ? (
              <ClipboardCheck size={16} />
            ) : a.kind === "WORK_ORDER" ? (
              <Wrench size={16} />
            ) : (
              <Activity size={16} />
            )}
          </span>
          <div>
            <p>{a.message}</p>
            <small>
              {d.memberships.find((m) => m.userId === a.actorId)?.user.name ??
                "Workshop member"}{" "}
              · {stamp(a.createdAt)}
            </small>
            {a.detail &&
              typeof a.detail === "object" &&
              !Array.isArray(a.detail) &&
              "photoIds" in a.detail &&
              Array.isArray(a.detail.photoIds) && (
                <div className="photos">
                  {a.detail.photoIds.map((p) =>
                    typeof p === "string" ? <Photo key={p} id={p} /> : null,
                  )}
                </div>
              )}
          </div>
        </article>
      ))}
    </div>
  ) : (
    <Empty title="No activity yet">
      Completed actions will build a lasting record here.
    </Empty>
  );
}
