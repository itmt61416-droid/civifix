import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FilePlus2,
  Filter,
  Info,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Navigation,
  Search,
  ShieldCheck,
  Siren,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import type { Category, Issue, Status } from './types';
import { analyzeImage } from './lib/ai';
import {
  DEFAULT_MAP_CENTER,
  PILOT_WARDS,
  getWardCenter,
  resolveWard,
} from './lib/ward';
import {
  createReport,
  getUserRole,
  listReports,
  requestReportRecheck,
  updateReportStatus,
  type CiviFixRole,
  type NewReport,
} from './lib/reports';
import { getSupabaseClient, isSupabaseConfigured } from './lib/supabase';
import AuthScreen from './components/AuthScreen';
import StatusBadge, { OverdueBadge } from './components/StatusBadge';
import SupervisorControls from './components/SupervisorControls';
import WardRankings from './components/WardRankings';

import {
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Ensure Leaflet marker icons render properly in Vite builds
delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const CATEGORIES: Category[] = [
  'Road & pothole',
  'Garbage',
  'Drainage',
  'Streetlight',
  'Water leakage',
  'Other',
];

const CLOSED_STATUSES: Status[] = ['Resolved', 'Rejected', 'Duplicate'];

const NEXT_STATUS: Partial<Record<Status, Status>> = {
  Submitted: 'Under review',
  'Under review': 'Accepted',
  Accepted: 'In progress',
  'In progress': 'Resolved',
};

const shortDate = (s: string) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(
    new Date(s)
  );

const dateTimeLabel = (s: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(s));

function isOverdue(issue: Issue): boolean {
  if (CLOSED_STATUSES.includes(issue.status)) return false;
  const dueMs = new Date(issue.dueAt).getTime();
  return Number.isFinite(dueMs) && dueMs < Date.now();
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setCheckingSession(false);
      return;
    }

    let supabase: ReturnType<typeof getSupabaseClient>;
    try {
      supabase = getSupabaseClient();
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : 'Supabase configuration is invalid.'
      );
      setCheckingSession(false);
      return;
    }

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) setAuthError(error.message);
        setSession(data.session);
        setCheckingSession(false);
      })
      .catch((error: unknown) => {
        setAuthError(
          error instanceof Error
            ? error.message
            : 'Unable to check sign-in status.'
        );
        setCheckingSession(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) =>
      setSession(nextSession)
    );
    return () => subscription.unsubscribe();
  }, []);

  if (!isSupabaseConfigured()) {
    return (
      <main className="config-screen">
        <div className="config-card">
          <span className="brand-mark">c</span>
          <h1>Connect CiviFix to Supabase</h1>
          <p>
            Create <code>.env.local</code> in the project root with your Project
            URL and publishable key, then restart the Vite server.
          </p>
          <pre>
            VITE_SUPABASE_URL=https://your-project-ref.supabase.co
            {'\n'}
            VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
          </pre>
        </div>
      </main>
    );
  }

  if (checkingSession) {
    return (
      <main className="auth-loading">
        <span className="brand-mark">c</span>
        <p>Connecting securely…</p>
      </main>
    );
  }

  if (authError) {
    return (
      <main className="config-screen">
        <div className="config-card">
          <h1>Could not connect</h1>
          <p>{authError}</p>
          <p>
            Check the URL and publishable key in <code>.env.local</code>, then
            restart Vite.
          </p>
        </div>
      </main>
    );
  }

  if (!session) return <AuthScreen />;

  return (
    <Dashboard
      userEmail={session.user.email ?? 'Signed-in user'}
      userId={session.user.id}
      onSignOut={() => getSupabaseClient().auth.signOut()}
    />
  );
}

function Dashboard({
  userEmail,
  userId,
  onSignOut,
}: {
  userEmail: string;
  userId: string;
  onSignOut: () => unknown;
}) {
  const [issues, setIssues] = useState<Issue[]>([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [userRole, setUserRole] = useState<CiviFixRole>('citizen');
  const [page, setPage] = useState<'overview' | 'reports' | 'submit' | 'ward'>(
    'overview'
  );

  // Filters
  const [selectedWard, setSelectedWard] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('All reports');
  const [categoryFilter, setCategoryFilter] = useState<string>('All categories');
  const [query, setQuery] = useState('');

  // UI overlays
  const [selected, setSelected] = useState<Issue | null>(null);
  const [toast, setToast] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  const canManage =
    userRole === 'supervisor' ||
    userRole === 'senior_officer' ||
    userRole === 'ward_supervisor';

  const wardOptions = useMemo(
    () => [
      { value: 'ALL', label: `All Wards (${PILOT_WARDS.length})` },
      ...PILOT_WARDS.map((w) => ({ value: w.label, label: w.label })),
    ],
    []
  );

  const notify = useCallback((s: string) => {
    setToast(s);
    window.setTimeout(() => setToast(''), 3500);
  }, []);

  const loadReports = useCallback(async () => {
    try {
      const rows = await listReports();
      setIssues(rows);
    } catch (error) {
      notify(
        error instanceof Error ? error.message : 'Could not load reports.'
      );
    }
  }, [notify]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listReports(), getUserRole(userId)])
      .then(([rows, role]) => {
        if (!cancelled) {
          setIssues(rows);
          setUserRole(role);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          notify(
            error instanceof Error
              ? error.message
              : 'Could not load your account data.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingReports(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, notify]);

  // Close popovers on outside click
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(target)) {
        setAccountOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Realtime report sync
  useEffect(() => {
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel('reports-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reports' },
        () => {
          void loadReports();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadReports]);

  // Scope reports by selected ward for supervisors
  const scopedIssues = useMemo(() => {
    if (!canManage || selectedWard === 'ALL') return issues;
    return issues.filter((i) => i.ward === selectedWard);
  }, [canManage, issues, selectedWard]);

  const counts = useMemo(() => {
    const openList = scopedIssues.filter(
      (i) => !CLOSED_STATUSES.includes(i.status)
    );
    return {
      total: scopedIssues.length,
      open: openList.length,
      resolved: scopedIssues.filter((i) => i.status === 'Resolved').length,
      urgent: openList.filter((i) => i.priority === 'Urgent').length,
      overdue: openList.filter((i) => isOverdue(i)).length,
    };
  }, [scopedIssues]);

  const resolutionRate = counts.total
    ? Math.round((counts.resolved / counts.total) * 100)
    : 0;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedIssues.filter((i) => {
      const matchesStatus =
        statusFilter === 'All reports' ||
        (statusFilter === 'Overdue' && isOverdue(i)) ||
        (statusFilter === 'Urgent' &&
          i.priority === 'Urgent' &&
          !CLOSED_STATUSES.includes(i.status)) ||
        i.status === statusFilter;

      const matchesCategory =
        categoryFilter === 'All categories' || i.category === categoryFilter;

      const matchesQuery =
        !q ||
        `${i.id} ${i.title} ${i.category} ${i.location} ${i.ward}`
          .toLowerCase()
          .includes(q);

      return matchesStatus && matchesCategory && matchesQuery;
    });
  }, [scopedIssues, statusFilter, categoryFilter, query]);

  const attentionList = useMemo(() => {
    const openList = scopedIssues.filter(
      (i) => !CLOSED_STATUSES.includes(i.status)
    );
    return openList
      .filter((i) => isOverdue(i) || i.priority === 'Urgent')
      .sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)));
  }, [scopedIssues]);

  const notifications = useMemo(() => {
    if (canManage) {
      return attentionList.slice(0, 6).map((issue) => ({
        id: issue.id,
        title: issue.title,
        subtitle: `${isOverdue(issue) ? 'Overdue' : 'Urgent'} · ${issue.ward}`,
        issue,
      }));
    }
    return issues
      .flatMap((issue) =>
        issue.updates.slice(-1).map((u) => ({
          id: `${issue.id}-${u.at}`,
          title: `${issue.id}: ${issue.status}`,
          subtitle: `${u.text} · ${shortDate(u.at)}`,
          issue,
        }))
      )
      .slice(0, 6);
  }, [canManage, attentionList, issues]);

  const openGeoReports = useMemo(
    () =>
      scopedIssues.filter(
        (i) =>
          !CLOSED_STATUSES.includes(i.status) &&
          typeof i.latitude === 'number' &&
          typeof i.longitude === 'number'
      ),
    [scopedIssues]
  );

  const activeWardHeader = canManage
    ? selectedWard === 'ALL'
      ? `All Wards (${PILOT_WARDS.length}) · Bengaluru`
      : selectedWard
    : 'Bengaluru Pilot · 3 Active Wards';

  const advance = async (issue: Issue) => {
    if (!canManage) {
      notify('Only a ward supervisor can change report status.');
      return;
    }
    const status = NEXT_STATUS[issue.status];
    if (!status) return;
    const text =
      status === 'Resolved'
        ? 'Work marked resolved by ward supervisor'
        : `Status updated to ${status}`;
    try {
      const revised = await updateReportStatus(issue, status, text, userId);
      setIssues((prev) => prev.map((x) => (x.id === issue.id ? revised : x)));
      setSelected((prev) => (prev?.id === issue.id ? revised : prev));
      notify(`${issue.id} moved to ${status}`);
    } catch (error) {
      notify(
        error instanceof Error ? error.message : 'Could not update this report.'
      );
    }
  };

  const markUnresolved = async (issue: Issue) => {
    try {
      const revised = await requestReportRecheck(issue, userId);
      setIssues((prev) => prev.map((x) => (x.id === issue.id ? revised : x)));
      setSelected(revised);
      notify('Recheck request sent to the ward supervisor.');
    } catch (error) {
      notify(
        error instanceof Error ? error.message : 'Could not request a recheck.'
      );
    }
  };

  const handleCreateReport = async (
    payload: Omit<NewReport, 'reporterId'>
  ): Promise<Issue> => {
    const item = await createReport({
      ...payload,
      reporterId: userId,
    });
    setIssues((prev) => [item, ...prev]);
    notify(`Report ${item.id} submitted successfully.`);
    return item;
  };

  const nav = [
    {
      id: 'overview' as const,
      label: canManage ? 'Command Center' : 'Overview',
      icon: Activity,
    },
    {
      id: 'reports' as const,
      label: canManage ? 'Ward Queue' : 'My Reports',
      icon: FilePlus2,
      count: counts.open,
    },
    { id: 'ward' as const, label: 'Ward Rankings', icon: MapPin },
  ];

  const pageTitle =
    page === 'overview'
      ? canManage
        ? 'Command Center'
        : 'Overview'
      : page === 'reports'
        ? canManage
          ? 'Ward Queue'
          : 'My Reports'
        : page === 'submit'
          ? 'Report an Issue'
          : 'Ward Rankings';

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <a
          className="brand"
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setPage('overview');
            setMenuOpen(false);
          }}
        >
          <span className="brand-mark">c</span>
          <span>
            <b>civifix</b>
            <small>{canManage ? 'SUPERVISOR CONSOLE' : 'CITIZEN PORTAL'}</small>
          </span>
        </a>

        <div className="workspace-label">
          <span>WORKSPACE</span>
          <ChevronDown size={13} />
        </div>

        <div className="ward-switch">
          <span className="ward-dot" />
          {canManage ? (
            <select
              aria-label="Filter by ward"
              value={selectedWard}
              onChange={(e) => setSelectedWard(e.target.value)}
            >
              {wardOptions.map((w) => {
                const wardCount =
                  w.value === 'ALL'
                    ? issues.length
                    : issues.filter((i) => i.ward === w.value).length;
                return (
                  <option key={w.value} value={w.value}>
                    {w.label} ({wardCount})
                  </option>
                );
              })}
            </select>
          ) : (
            <span>
              <b>Bengaluru Pilot</b>
              <small>3 Active Wards · Live</small>
            </span>
          )}
        </div>

        <div className="nav-label">MENU</div>
        <nav>
          {nav.map((n) => (
            <button
              key={n.id}
              type="button"
              className={`nav-item ${page === n.id ? 'active' : ''}`}
              onClick={() => {
                setPage(n.id);
                setMenuOpen(false);
              }}
            >
              <n.icon size={18} />
              <span>{n.label}</span>
              {n.count !== undefined && <em>{n.count}</em>}
            </button>
          ))}
        </nav>

        {!canManage && (
          <>
            <div className="nav-label tools-label">ACTIONS</div>
            <button
              type="button"
              className={`nav-item ${page === 'submit' ? 'active' : ''}`}
              onClick={() => {
                setPage('submit');
                setMenuOpen(false);
              }}
            >
              <FilePlus2 size={18} />
              <span>Report an Issue</span>
            </button>
          </>
        )}

        <div className="sidebar-bottom">
          <div className="help-card">
            <span className="help-icon">
              <ShieldCheck size={18} />
            </span>
            <b>{canManage ? 'Ward Supervisor Access' : 'Community Reporting'}</b>
            <p>
              {canManage
                ? 'Switch wards above or open any ticket to update field status.'
                : 'Attach a clear photo and pin the location so your ward can act faster.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setPage('ward');
                setMenuOpen(false);
              }}
            >
              <span>View Ward Rankings</span>
              <ArrowRight size={14} />
            </button>
          </div>

          <div className="profile">
            <div className="avatar">{userEmail.slice(0, 2).toUpperCase()}</div>
            <span>
              <b title={userEmail}>{userEmail}</b>
              <small>{canManage ? 'Ward Supervisor' : 'Community Member'}</small>
            </span>
            <button
              type="button"
              className="profile-logout"
              title="Sign out"
              aria-label="Sign out"
              onClick={() => void onSignOut()}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {menuOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          className="scrim"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <main id="top" className="main-area">
        <header className="topbar">
          <button
            type="button"
            className="mobile-menu icon-button"
            aria-label="Open navigation menu"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <Menu size={20} />
          </button>

          <div className="breadcrumbs">
            <span>{canManage ? 'Supervisor' : 'Citizen'}</span>
            <b>/</b>
            <strong>{pageTitle}</strong>
          </div>

          <div className="top-actions">
            <span className="live-indicator">
              <i /> {canManage ? 'Supervisor Live' : 'Live Updates'}
            </span>

            {/* Working Notification Panel */}
            <div className="popover-wrap" ref={notifRef}>
              <button
                type="button"
                className="icon-button notification"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setAccountOpen(false);
                }}
              >
                <Bell size={18} />
                {notifications.length > 0 && <i />}
              </button>

              {notifOpen && (
                <div className="popover-panel" role="dialog" aria-label="Notifications">
                  <div className="popover-head">
                    <span>
                      {canManage ? 'Priority Alerts' : 'Recent Updates'}
                    </span>
                    <span className="count-pill">{notifications.length}</span>
                  </div>
                  <div className="popover-body">
                    {notifications.length === 0 ? (
                      <p className="empty-line" style={{ padding: '12px' }}>
                        You are all caught up. No new alerts right now.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className="popover-item"
                          onClick={() => {
                            setSelected(n.issue);
                            setNotifOpen(false);
                          }}
                        >
                          <AlertTriangle
                            size={16}
                            style={{
                              color: isOverdue(n.issue)
                                ? 'var(--red-text)'
                                : 'var(--primary)',
                              marginTop: '2px',
                              flexShrink: 0,
                            }}
                          />
                          <div>
                            <b>{n.title}</b>
                            <small>{n.subtitle}</small>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Working User Account Menu (no clipped avatar) */}
            <div className="popover-wrap" ref={accountRef}>
              <button
                type="button"
                className="top-avatar account-avatar"
                aria-label="Account menu"
                aria-expanded={accountOpen}
                onClick={() => {
                  setAccountOpen((v) => !v);
                  setNotifOpen(false);
                }}
              >
                {userEmail.slice(0, 2).toUpperCase()}
              </button>

              {accountOpen && (
                <div
                  className="popover-panel"
                  style={{ width: '260px' }}
                  role="dialog"
                  aria-label="Account menu"
                >
                  <div className="popover-head">
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: '14px',
                          fontWeight: 700,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {userEmail}
                      </div>
                      <div
                        style={{
                          fontSize: '12px',
                          fontWeight: 500,
                          color: 'var(--text-muted)',
                        }}
                      >
                        {canManage ? 'Ward Supervisor' : 'Community Member'}
                      </div>
                    </div>
                  </div>
                  <div className="popover-body">
                    <button
                      type="button"
                      className="popover-item"
                      style={{ color: 'var(--red-text)', fontWeight: 600 }}
                      onClick={() => void onSignOut()}
                    >
                      <LogOut size={16} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="content">
          {page === 'overview' && (
            <>
              <div className="welcome-row">
                <div>
                  <div className="eyebrow">
                    {activeWardHeader} <span>·</span>{' '}
                    {canManage ? 'SUPERVISOR CONSOLE' : 'CITIZEN PORTAL'}
                  </div>
                  <h1>
                    {canManage
                      ? 'Ward Supervisor Command Center'
                      : 'Community Overview'}
                  </h1>
                  <p>
                    {canManage
                      ? 'Review incoming reports, prioritize overdue cases, and update field progress.'
                      : 'Track the live status of civic issues you reported in Bengaluru.'}
                  </p>
                </div>

                {!canManage && (
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setPage('submit')}
                  >
                    <FilePlus2 size={18} />
                    <span>Report an Issue</span>
                  </button>
                )}
              </div>

              <div className="metric-grid">
                <Metric
                  label={canManage ? 'Total Ward Reports' : 'Total Reports'}
                  value={counts.total}
                  change={
                    canManage
                      ? selectedWard === 'ALL'
                        ? 'Across all 3 pilot wards'
                        : `Logged in ${selectedWard}`
                      : 'Submitted from your account'
                  }
                  icon={<FilePlus2 />}
                  tone="blue"
                />
                <Metric
                  label="Needs Attention"
                  value={counts.open}
                  change={
                    counts.overdue > 0
                      ? `${counts.overdue} overdue · ${counts.urgent} urgent`
                      : `${counts.urgent} urgent open`
                  }
                  icon={<Clock3 />}
                  tone={counts.overdue > 0 ? 'red' : 'amber'}
                />
                <Metric
                  label="Cases Cleared"
                  value={counts.resolved}
                  change="Marked resolved"
                  icon={<CheckCircle2 />}
                  tone="green"
                />
                <Metric
                  label={canManage ? 'Resolution Rate' : 'Overdue Cases'}
                  value={canManage ? `${resolutionRate}%` : counts.overdue}
                  change={
                    canManage
                      ? `${counts.resolved} of ${counts.total} cleared`
                      : counts.overdue > 0
                        ? 'Past target date'
                        : 'All reports on schedule'
                  }
                  icon={canManage ? <Users /> : <AlertTriangle />}
                  tone={
                    canManage ? 'teal' : counts.overdue > 0 ? 'red' : 'purple'
                  }
                />
              </div>

              <div className="section-row">
                <div>
                  <h2>
                    {canManage ? 'Incoming Ward Queue' : 'Recent Issue Reports'}
                  </h2>
                  <p>
                    {canManage
                      ? 'Click any row to inspect photo evidence, GPS pin, and update status.'
                      : 'Select any report to view its full timeline and updates.'}
                  </p>
                </div>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setPage('reports')}
                >
                  <span>View all reports</span>
                  <ArrowRight size={15} />
                </button>
              </div>

              <div className="report-table-card">
                <div className="table-toolbar">
                  <div className="table-title">
                    <span className="green-pip" />
                    <span>
                      {canManage
                        ? selectedWard === 'ALL'
                          ? 'All Ward Reports'
                          : selectedWard
                        : 'Your Reports'}
                    </span>
                    <span className="count-pill">
                      {loadingReports ? '…' : scopedIssues.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="filter-button"
                    onClick={() => setPage('reports')}
                  >
                    <Filter size={15} />
                    <span>Search & Filters</span>
                  </button>
                </div>

                <IssueTable
                  issues={scopedIssues.slice(0, 6)}
                  onOpen={setSelected}
                  onAdvance={advance}
                  canManage={canManage}
                  onReportNew={!canManage ? () => setPage('submit') : undefined}
                />

                <div className="table-footer">
                  <span>
                    Showing {Math.min(6, scopedIssues.length)} of{' '}
                    {scopedIssues.length} reports
                  </span>
                  <button type="button" onClick={() => setPage('reports')}>
                    <span>View all reports</span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              </div>

              <div className="lower-grid">
                <div className="panel ward-health">
                  <div className="panel-heading">
                    <div>
                      <h3>Ward Service Snapshot</h3>
                      <p>Real-time resolution overview</p>
                    </div>
                  </div>
                  <div className="snapshot-row">
                    <div
                      className="donut"
                      style={{ '--pct': resolutionRate } as CSSProperties}
                    >
                      <div>
                        <b>{resolutionRate}%</b>
                        <small>resolved</small>
                      </div>
                    </div>
                    <div className="snapshot-stats">
                      <Stat
                        label="Reports received"
                        value={counts.total}
                        color="blue"
                      />
                      <Stat
                        label="Cases cleared"
                        value={counts.resolved}
                        color="green"
                      />
                      <Stat
                        label="Remaining open"
                        value={counts.open}
                        color="amber"
                      />
                      <Stat
                        label="Past deadline (Overdue)"
                        value={counts.overdue}
                        color="red"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    className="panel-link"
                    onClick={() => setPage('ward')}
                  >
                    <span>View Ward Rankings</span>
                    <ArrowRight size={15} />
                  </button>
                </div>

                <div className="panel attention">
                  <div className="panel-heading">
                    <div>
                      <h3>
                        {canManage
                          ? 'Needs Immediate Attention'
                          : 'Recent Activity'}
                      </h3>
                      <p>
                        {canManage
                          ? 'Overdue and urgent open reports'
                          : 'Latest updates on your reports'}
                      </p>
                    </div>
                    <span className="attention-icon">
                      {canManage ? <Siren size={18} /> : <Activity size={18} />}
                    </span>
                  </div>

                  {canManage ? (
                    <>
                      {attentionList.slice(0, 4).map((i) => (
                        <button
                          type="button"
                          className="attention-item"
                          key={i.id}
                          onClick={() => setSelected(i)}
                        >
                          <span className="attention-dot" />
                          <span>
                            <b>{i.title}</b>
                            <small>
                              {isOverdue(i) ? 'Overdue · ' : 'Urgent · '}
                              {i.ward} · {i.id}
                            </small>
                          </span>
                          <ArrowRight size={16} />
                        </button>
                      ))}
                      {attentionList.length === 0 && (
                        <p className="empty-line">
                          No overdue or urgent open reports right now.
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      {notifications.slice(0, 4).map((n) => (
                        <button
                          type="button"
                          className="attention-item"
                          key={n.id}
                          onClick={() => setSelected(n.issue)}
                        >
                          <span
                            className="attention-dot"
                            style={{ background: 'var(--primary)' }}
                          />
                          <span>
                            <b>{n.title}</b>
                            <small>{n.subtitle}</small>
                          </span>
                          <ArrowRight size={16} />
                        </button>
                      ))}
                      {notifications.length === 0 && (
                        <p className="empty-line">
                          Once you report an issue, live status updates will
                          appear here.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>

              {canManage && (
                <div className="lower-grid">
                  <div className="panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Open Reports Map</h3>
                        <p>
                          {openGeoReports.length} pinned open{' '}
                          {openGeoReports.length === 1 ? 'report' : 'reports'}{' '}
                          in view
                        </p>
                      </div>
                    </div>
                    <div className="map-frame" style={{ height: '300px', marginBottom: 0 }}>
                      <MapContainer
                        center={getWardCenter(selectedWard)}
                        zoom={selectedWard === 'ALL' ? 12 : 14}
                        style={{ height: '100%', width: '100%', zIndex: 0 }}
                      >
                        <TileLayer
                          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                          attribution="© OpenStreetMap"
                        />
                        <MapRecenter
                          center={getWardCenter(selectedWard)}
                          zoom={selectedWard === 'ALL' ? 12 : 14}
                        />
                        {openGeoReports.map((report) => (
                          <Marker
                            key={report.id}
                            position={[report.latitude!, report.longitude!]}
                          >
                            <Popup>
                              <div style={{ minWidth: '170px' }}>
                                <strong>{report.title}</strong>
                                <div
                                  style={{
                                    fontSize: '12px',
                                    color: '#4b5563',
                                    margin: '4px 0 8px',
                                  }}
                                >
                                  {report.ward} · {report.status}
                                </div>
                                <button
                                  type="button"
                                  className="outline-small"
                                  style={{ minHeight: '32px', fontSize: '12px' }}
                                  onClick={() => setSelected(report)}
                                >
                                  Inspect Report
                                </button>
                              </div>
                            </Popup>
                          </Marker>
                        ))}
                      </MapContainer>
                    </div>
                  </div>

                  <div className="panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Reports by Category</h3>
                        <p>Distribution across {activeWardHeader}</p>
                      </div>
                    </div>
                    {scopedIssues.length === 0 ? (
                      <p className="empty-line">
                        No reports logged in this ward yet.
                      </p>
                    ) : (
                      <div>
                        {CATEGORIES.filter((c) =>
                          scopedIssues.some((i) => i.category === c)
                        ).map((c) => {
                          const n = scopedIssues.filter(
                            (i) => i.category === c
                          ).length;
                          const pct = Math.max(
                            8,
                            Math.round((n / scopedIssues.length) * 100)
                          );
                          return (
                            <div className="breakdown-row" key={c}>
                              <span>{c}</span>
                              <div className="bar-track">
                                <i style={{ width: `${pct}%` }} />
                              </div>
                              <b>{n}</b>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {page === 'reports' && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">{activeWardHeader}</div>
                  <h1>{canManage ? 'Ward Issue Queue' : 'My Issue Reports'}</h1>
                  <p>
                    {canManage
                      ? 'Search, filter, and open any report to review evidence and update status.'
                      : 'Track live progress and request a recheck if a resolved issue persists.'}
                  </p>
                </div>
                {!canManage && (
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setPage('submit')}
                  >
                    <FilePlus2 size={18} />
                    <span>Report an Issue</span>
                  </button>
                )}
              </div>

              <div className="report-table-card">
                <div className="list-toolbar">
                  <div className="searchbox">
                    <Search size={17} />
                    <input
                      aria-label="Search reports"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search ticket ID, title, category, or landmark…"
                    />
                  </div>

                  <select
                    aria-label="Filter by status"
                    className="select-control"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    {[
                      'All reports',
                      'Overdue',
                      'Urgent',
                      'Submitted',
                      'Under review',
                      'Accepted',
                      'In progress',
                      'Resolved',
                      'Rejected',
                      'Duplicate',
                    ].map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by category"
                    className="select-control"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                  >
                    <option value="All categories">All categories</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setStatusFilter('All reports');
                      setCategoryFilter('All categories');
                      setQuery('');
                    }}
                  >
                    <ArrowDownUp size={15} />
                    <span>Reset</span>
                  </button>
                </div>

                <IssueTable
                  issues={visible}
                  onOpen={setSelected}
                  onAdvance={advance}
                  canManage={canManage}
                  onReportNew={!canManage ? () => setPage('submit') : undefined}
                />

                <div className="table-footer">
                  <span>
                    Showing {visible.length} of {scopedIssues.length} reports
                  </span>
                  <span>{activeWardHeader}</span>
                </div>
              </div>
            </>
          )}

          {page === 'submit' && !canManage && (
            <SubmitPage
              onCancel={() => setPage('overview')}
              onViewReports={() => setPage('reports')}
              onSubmit={handleCreateReport}
            />
          )}

          {page === 'ward' && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">PUBLIC ACCOUNTABILITY</div>
                  <h1>Ward Performance & Rankings</h1>
                  <p>
                    Live ward-wise cleared vs. remaining cases and monthly
                    resolution rankings.
                  </p>
                </div>
                <span className="period-chip">
                  <Activity size={15} />
                  <span>Live Data</span>
                </span>
              </div>

              <div className="metric-grid">
                <Metric
                  label="Reports Received"
                  value={counts.total}
                  change="Total logged"
                  icon={<FilePlus2 />}
                  tone="blue"
                />
                <Metric
                  label="Cases Cleared"
                  value={counts.resolved}
                  change={`${resolutionRate}% resolved`}
                  icon={<CheckCircle2 />}
                  tone="green"
                />
                <Metric
                  label="Remaining Open"
                  value={counts.open}
                  change="Awaiting completion"
                  icon={<Clock3 />}
                  tone="amber"
                />
                <Metric
                  label="Overdue Cases"
                  value={counts.overdue}
                  change={`${counts.urgent} urgent open`}
                  icon={<Siren />}
                  tone="red"
                />
              </div>

              <WardRankings />

              <div className="section-row" style={{ marginTop: '28px' }}>
                <div>
                  <h2>Report Breakdown by Category</h2>
                  <p>Counts by civic issue category.</p>
                </div>
              </div>
              <div className="panel breakdown">
                {scopedIssues.length === 0 ? (
                  <p className="empty-line" style={{ margin: '12px 0' }}>
                    No category data yet.
                  </p>
                ) : (
                  CATEGORIES.filter((c) =>
                    scopedIssues.some((i) => i.category === c)
                  ).map((c) => {
                    const n = scopedIssues.filter(
                      (i) => i.category === c
                    ).length;
                    return (
                      <div className="breakdown-row" key={c}>
                        <span>{c}</span>
                        <div className="bar-track">
                          <i
                            style={{
                              width: `${Math.max(8, (n / scopedIssues.length) * 100)}%`,
                            }}
                          />
                        </div>
                        <b>{n}</b>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>

        <footer className="footer">
          <span>
            © 2026 CiviFix · Independent civic reporting platform (not yet
            connected to a municipal office).
          </span>
          <span>
            <i /> Bengaluru Pilot: Koramangala · HSR Layout · BTM Layout
          </span>
        </footer>
      </main>

      {selected && (
        <IssueDrawer
          issue={selected}
          onClose={() => setSelected(null)}
          onUnresolved={markUnresolved}
          canManage={canManage}
          userId={userId}
          onStatusUpdated={(revised) => {
            setIssues((prev) =>
              prev.map((x) => (x.id === revised.id ? revised : x))
            );
            setSelected(revised);
            notify(`${revised.id} updated to ${revised.status}.`);
          }}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          <span>{toast}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast('')}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  change,
  icon,
  tone,
}: {
  label: string;
  value: string | number;
  change: string;
  icon: React.ReactNode;
  tone: string;
}) {
  return (
    <div className="metric-card">
      <div className="metric-top">
        <span>{label}</span>
        <span className={`metric-icon ${tone}`}>{icon}</span>
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-change">{change}</div>
    </div>
  );
}

function Stat({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="stat-line">
      <i className={color} />
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function IssueTable({
  issues,
  onOpen,
  onAdvance,
  canManage,
  onReportNew,
}: {
  issues: Issue[];
  onOpen: (i: Issue) => void;
  onAdvance: (i: Issue) => void;
  canManage: boolean;
  onReportNew?: () => void;
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Report</th>
            <th>Category</th>
            <th>Location</th>
            <th>Status</th>
            <th>Priority</th>
            <th>Target Date</th>
            <th aria-label="Action" />
          </tr>
        </thead>
        <tbody>
          {issues.map((i) => {
            const overdue = isOverdue(i);
            const hasNext = Boolean(NEXT_STATUS[i.status]);
            return (
              <tr
                key={i.id}
                className={overdue ? 'row-overdue' : ''}
                onClick={() => onOpen(i)}
              >
                <td>
                  <div className="report-cell">
                    <span
                      className={`category-thumb ${
                        !i.photo
                          ? i.category === 'Garbage'
                            ? 'thumb-garbage'
                            : i.category === 'Drainage'
                              ? 'thumb-drain'
                              : i.category === 'Streetlight'
                                ? 'thumb-light'
                                : ''
                          : ''
                      }`}
                    >
                      {i.photo ? (
                        <img src={i.photo} alt={i.title} />
                      ) : i.category === 'Garbage' ? (
                        '♻'
                      ) : i.category === 'Drainage' ? (
                        '≈'
                      ) : i.category === 'Streetlight' ? (
                        '☼'
                      ) : (
                        '⌁'
                      )}
                    </span>
                    <span>
                      <b>{i.title}</b>
                      <small>
                        {i.id} · {shortDate(i.createdAt)}
                      </small>
                    </span>
                  </div>
                </td>
                <td>{i.category}</td>
                <td>
                  <span className="location-cell">
                    <MapPin size={14} />
                    <span>{i.location}</span>
                  </span>
                </td>
                <td>
                  <div className="status-stack">
                    <StatusBadge status={i.status} />
                    {overdue && <OverdueBadge />}
                  </div>
                </td>
                <td>
                  <span className={`priority ${i.priority.toLowerCase()}`}>
                    <i />
                    <span>{i.priority}</span>
                  </span>
                </td>
                <td>
                  <span className={`deadline ${overdue ? 'overdue-text' : ''}`}>
                    {shortDate(i.dueAt)}
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    className="row-action"
                    disabled={!canManage || !hasNext}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAdvance(i);
                    }}
                    title={
                      !canManage
                        ? 'View report details'
                        : hasNext
                          ? `Advance to ${NEXT_STATUS[i.status]}`
                          : 'No further step'
                    }
                  >
                    <ArrowRight size={16} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {issues.length === 0 && (
        <div className="empty-state">
          <Search size={26} />
          <b>No reports found</b>
          <span>
            {onReportNew
              ? 'You have not submitted any matching civic reports yet.'
              : 'Try adjusting your search term, ward selector, or filters.'}
          </span>
          {onReportNew && (
            <button
              type="button"
              className="primary-button"
              style={{ marginTop: '8px' }}
              onClick={onReportNew}
            >
              <FilePlus2 size={17} />
              <span>Report an Issue</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function MapRecenter({
  center,
  zoom,
}: {
  center: [number, number];
  zoom?: number;
}) {
  const map = useMap();
  useEffect(() => {
    map.flyTo(center, zoom ?? map.getZoom(), { duration: 0.6 });
  }, [center, zoom, map]);
  return null;
}

function LocationMarker({
  position,
  onPick,
}: {
  position: L.LatLng | null;
  onPick: (latlng: L.LatLng) => void;
}) {
  useMapEvents({
    click(e) {
      onPick(e.latlng);
    },
  });
  return position === null ? null : <Marker position={position} />;
}

function SubmitPage({
  onCancel,
  onViewReports,
  onSubmit,
}: {
  onCancel: () => void;
  onViewReports: () => void;
  onSubmit: (payload: Omit<NewReport, 'reporterId'>) => Promise<Issue>;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Details
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [title, setTitle] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<Category | ''>('');
  const [description, setDescription] = useState('');
  const [urgent, setUrgent] = useState(false);

  // AI State
  const [aiLoading, setAiLoading] = useState(false);
  const [aiBanner, setAiBanner] = useState<{
    text: string;
    tone: 'info' | 'success' | 'warning' | 'error';
  } | null>(null);

  // Step 2: Location
  const [mapCenter, setMapCenter] = useState<[number, number]>(
    getWardCenter('Ward 151 · Koramangala')
  );
  const [mapZoom, setMapZoom] = useState<number>(14);
  const [mapPosition, setMapPosition] = useState<L.LatLng | null>(null);
  const [location, setLocation] = useState('');
  const [locError, setLocError] = useState('');
  const [locating, setLocating] = useState(false);

  // Submission state
  const [stepError, setStepError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedIssue, setSubmittedIssue] = useState<Issue | null>(null);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const detectedWard = mapPosition
    ? resolveWard(mapPosition.lat, mapPosition.lng)
    : null;

  const processPhoto = async (file: File | null) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setAiBanner({
        text: 'Please choose a JPG, PNG, or WebP image.',
        tone: 'error',
      });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAiBanner({
        text: 'Photo exceeds the 5 MB limit. Please pick a smaller image.',
        tone: 'error',
      });
      return;
    }

    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
    setAiLoading(true);
    setAiBanner({
      text: 'Analyzing photo to suggest a category…',
      tone: 'info',
    });

    const analysis = await analyzeImage(file);
    setAiLoading(false);

    if (!analysis.isValid) {
      setAiBanner({
        text: `This photo does not look like a civic issue: ${analysis.reason}`,
        tone: 'error',
      });
      setPhotoFile(null);
      setPhotoPreview(null);
      return;
    }

    if (analysis.confident && analysis.category) {
      setSelectedCategory(analysis.category);
      setAiBanner({
        text: `Suggested category: ${analysis.category} — ${analysis.reason}. You can change this below if needed.`,
        tone: 'success',
      });
    } else {
      setAiBanner({
        text: `AI is unsure about this photo (${analysis.reason}). Please choose the best category below.`,
        tone: 'warning',
      });
    }
  };

  const clearPhoto = () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview(null);
    setAiBanner(null);
  };

  const handlePinSelect = (latlng: L.LatLng) => {
    setMapPosition(latlng);
    setMapCenter([latlng.lat, latlng.lng]);
    setLocError('');
    const w = resolveWard(latlng.lat, latlng.lng);
    if (!location.trim() || location.includes('Pinned on map') || location.includes('GPS location')) {
      setLocation(
        w.wardCode === 'OUTSIDE'
          ? 'Pinned location (outside pilot wards)'
          : `${w.ward} · Pinned on map`
      );
    }
  };

  const locateUser = () => {
    if (!navigator.geolocation) {
      setLocError('GPS is not supported in this browser. Tap the map instead.');
      return;
    }
    setLocating(true);
    setLocError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        const latlng = new L.LatLng(lat, lon);
        setMapPosition(latlng);
        setMapCenter([lat, lon]);
        setMapZoom(16);
        const w = resolveWard(lat, lon);
        setLocation(
          w.wardCode === 'OUTSIDE'
            ? 'GPS location (outside pilot wards)'
            : `${w.ward} · GPS location`
        );
        setLocating(false);
      },
      () => {
        setLocating(false);
        setLocError(
          'Location permission was denied. Please tap directly on the map to place a pin.'
        );
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  };

  const goToStep2 = () => {
    if (title.trim().length < 3) {
      setStepError('Please enter a short, clear title (at least 3 characters).');
      return;
    }
    if (!selectedCategory) {
      setStepError('Please select a category for this issue.');
      return;
    }
    if (description.trim().length < 5) {
      setStepError('Please add a brief description (at least 5 characters).');
      return;
    }
    setStepError('');
    setStep(2);
  };

  const goToStep3 = () => {
    if (!mapPosition) {
      setStepError(
        'Please place a pin on the map or click "Use My Location" so we can route your report.'
      );
      return;
    }
    if (!location.trim()) {
      setStepError('Please enter street or landmark details.');
      return;
    }
    setStepError('');
    setStep(3);
  };

  const handleFinalSubmit = async () => {
    if (!selectedCategory || !mapPosition) return;
    setSubmitting(true);
    setStepError('');
    try {
      const created = await onSubmit({
        title: title.trim(),
        category: selectedCategory,
        description: description.trim(),
        location: location.trim(),
        latitude: mapPosition.lat,
        longitude: mapPosition.lng,
        urgent,
        photo: photoFile,
      });
      setSubmittedIssue(created);
    } catch (error) {
      setStepError(
        error instanceof Error
          ? error.message
          : 'Could not submit your report. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedIssue) {
    return (
      <div className="success-card">
        <div className="success-icon">
          <CheckCircle2 size={32} />
        </div>
        <div className="eyebrow">REPORT SUBMITTED</div>
        <h1 style={{ fontSize: '26px', margin: '8px 0 8px' }}>
          Thank you for reporting!
        </h1>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          Your report has been routed to <strong>{submittedIssue.ward}</strong>{' '}
          ({submittedIssue.department}).
        </p>

        <div className="tracking-id-box">
          <span>Tracking ID:</span>
          <span>{submittedIssue.id}</span>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '12px',
            justifyContent: 'center',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            className="primary-button"
            onClick={onViewReports}
          >
            <span>Track My Reports</span>
            <ArrowRight size={17} />
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setSubmittedIssue(null);
              setStep(1);
              clearPhoto();
              setTitle('');
              setSelectedCategory('');
              setDescription('');
              setUrgent(false);
              setMapPosition(null);
              setLocation('');
            }}
          >
            <span>Report Another Issue</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">CITIZEN REPORTING</div>
          <h1>Report a Community Issue</h1>
          <p>
            Follow the 3 quick steps below so your ward supervisor receives
            clear evidence and an exact location.
          </p>
        </div>
      </div>

      {/* 3-Step Indicator */}
      <div className="stepper" role="navigation" aria-label="Report steps">
        <button
          type="button"
          className={`step-pill ${step === 1 ? 'active' : step > 1 ? 'done' : ''}`}
          onClick={() => setStep(1)}
        >
          <span className="step-num">
            {step > 1 ? <Check size={16} /> : '1'}
          </span>
          <div>
            <b>1. Details</b>
            <small>Photo, category & description</small>
          </div>
        </button>

        <button
          type="button"
          className={`step-pill ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`}
          onClick={() => {
            if (step > 2) setStep(2);
            else if (step === 1) goToStep2();
          }}
        >
          <span className="step-num">
            {step > 2 ? <Check size={16} /> : '2'}
          </span>
          <div>
            <b>2. Location</b>
            <small>Pin exact spot & ward routing</small>
          </div>
        </button>

        <button
          type="button"
          className={`step-pill ${step === 3 ? 'active' : ''}`}
          onClick={() => {
            if (step === 2) goToStep3();
          }}
        >
          <span className="step-num">3</span>
          <div>
            <b>3. Review</b>
            <small>Confirm details & submit</small>
          </div>
        </button>
      </div>

      {stepError && (
        <div
          className="auth-alert error"
          role="alert"
          style={{ marginBottom: '18px' }}
        >
          <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{stepError}</span>
        </div>
      )}

      {/* STEP 1: DETAILS */}
      {step === 1 && (
        <div className="form-layout">
          <div className="panel form-panel">
            <div className="form-section-title">
              <span>01</span>
              <div>
                <h3>Issue Details</h3>
                <p>Upload a photo and describe what needs attention.</p>
              </div>
            </div>

            <div className="field-label">
              <span>Photo</span>
              <span className="optional">
                Optional · JPG, PNG, WebP up to 5 MB
              </span>

              {!photoPreview ? (
                <label
                  className={`upload-box ${dragActive ? 'drag-active' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const file = e.dataTransfer.files?.[0] ?? null;
                    void processPhoto(file);
                  }}
                >
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) =>
                      void processPhoto(e.target.files?.[0] ?? null)
                    }
                  />
                  <span className="upload-icon">
                    <UploadCloud size={22} />
                  </span>
                  <b>Drag and drop a photo here, or click to upload</b>
                  <small>
                    Adding a clear photo lets AI suggest the right category
                  </small>
                </label>
              ) : (
                <div className="photo-preview-card">
                  <img src={photoPreview} alt="Issue preview" />
                  <div className="photo-preview-bar">
                    <span>{photoFile?.name}</span>
                    <button
                      type="button"
                      className="ghost-button"
                      style={{ minHeight: '36px', color: 'var(--red-text)' }}
                      onClick={clearPhoto}
                    >
                      <Trash2 size={15} />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              )}

              {aiBanner && (
                <div className={`ai-banner ${aiBanner.tone}`} role="status">
                  {aiLoading ? (
                    <Loader2 size={17} className="spin" style={{ flexShrink: 0 }} />
                  ) : aiBanner.tone === 'success' ? (
                    <Sparkles size={17} style={{ flexShrink: 0 }} />
                  ) : (
                    <Info size={17} style={{ flexShrink: 0 }} />
                  )}
                  <span>{aiBanner.text}</span>
                </div>
              )}
            </div>

            <label className="field-label">
              <span>
                Issue title <em>Required</em>
              </span>
              <input
                required
                maxLength={90}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Deep pothole near Koramangala 4th Block bus stop"
              />
            </label>

            <label className="field-label">
              <span>
                Category <em>Required</em>
              </span>
              <select
                required
                value={selectedCategory}
                onChange={(e) =>
                  setSelectedCategory(e.target.value as Category)
                }
              >
                <option value="" disabled>
                  Choose an issue category
                </option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-label">
              <span>
                Description <em>Required</em>
              </span>
              <textarea
                required
                rows={4}
                maxLength={600}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain what you noticed, how long it has been there, and how it affects pedestrians or traffic."
              />
            </label>

            <label className="urgent-toggle">
              <input
                type="checkbox"
                checked={urgent}
                onChange={(e) => setUrgent(e.target.checked)}
              />
              <span>
                <b>Mark as an urgent safety hazard</b>
                <small>
                  Check only for active safety risks (open manhole, exposed
                  live wire, severe road collapse). For immediate danger, call
                  emergency services directly.
                </small>
              </span>
            </label>
          </div>

          <div className="panel form-panel">
            <div className="tips-card" style={{ marginTop: 0 }}>
              <h4>
                <Camera size={16} style={{ color: 'var(--primary)' }} />
                <span>Photo & Reporting Tips</span>
              </h4>
              <ul>
                <li>
                  <strong>Step back slightly:</strong> Capture the hazard along
                  with nearby road markings or landmarks for scale.
                </li>
                <li>
                  <strong>Good lighting helps:</strong> If reporting at night,
                  mention the nearest pole number or shop name in the
                  description.
                </li>
                <li>
                  <strong>Avoid personal info:</strong> Do not include faces,
                  license plates, or private phone numbers in your photo.
                </li>
                <li>
                  <strong>One issue per report:</strong> Separate tickets let
                  the right department (Roads, Waste, Drainage, Electrical)
                  respond faster.
                </li>
              </ul>
            </div>

            <div className="privacy-note">
              <ShieldCheck size={17} />
              <span>
                CiviFix is currently an independent pilot and is not yet
                connected to an official municipal office.
              </span>
            </div>
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={onCancel}
            >
              Cancel
            </button>
            <div className="form-actions-right">
              <button
                type="button"
                className="primary-button"
                disabled={aiLoading}
                onClick={goToStep2}
              >
                <span>Continue to Location</span>
                <ArrowRight size={17} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: LOCATION */}
      {step === 2 && (
        <div className="panel form-panel">
          <div className="form-section-title">
            <span>02</span>
            <div>
              <h3>Pin the Location</h3>
              <p>
                Jump to your ward, tap the exact spot on the map, or use GPS.
              </p>
            </div>
          </div>

          {/* Ward Quick-Focus Buttons */}
          <div
            style={{
              display: 'flex',
              gap: '8px',
              flexWrap: 'wrap',
              marginBottom: '14px',
            }}
          >
            {PILOT_WARDS.map((w) => (
              <button
                key={w.wardCode}
                type="button"
                className="outline-small"
                onClick={() => {
                  setMapCenter([w.lat, w.lon]);
                  setMapZoom(15);
                }}
              >
                <MapPin size={14} />
                <span>Center on {w.name}</span>
              </button>
            ))}
          </div>

          <div className="map-frame">
            <MapContainer
              center={mapCenter}
              zoom={mapZoom}
              style={{ height: '100%', width: '100%', zIndex: 0 }}
            >
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution="© OpenStreetMap"
              />
              <MapRecenter center={mapCenter} zoom={mapZoom} />
              <LocationMarker position={mapPosition} onPick={handlePinSelect} />
            </MapContainer>
          </div>

          <div className="location-callout">
            <span>
              <MapPin size={20} />
            </span>
            <div>
              <b>
                {mapPosition
                  ? `Pin placed at ${mapPosition.lat.toFixed(5)}, ${mapPosition.lng.toFixed(5)}`
                  : 'Tap anywhere on the map to place your pin'}
              </b>
              <small>
                Or automatically attach your current GPS coordinates.
              </small>
            </div>
            <button
              type="button"
              className="outline-small"
              disabled={locating}
              onClick={locateUser}
            >
              {locating ? (
                <>
                  <Loader2 size={15} className="spin" />
                  <span>Locating…</span>
                </>
              ) : (
                <>
                  <Navigation size={15} />
                  <span>Use My Location</span>
                </>
              )}
            </button>
          </div>

          {locError && <p className="warning-text">{locError}</p>}

          <label className="field-label">
            <span>
              Street or Landmark Details <em>Required</em>
            </span>
            <input
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Opposite 4th Block Post Office, 80 Feet Road"
            />
          </label>

          <div
            className="ward-preview"
            style={
              detectedWard?.wardCode === 'OUTSIDE'
                ? {
                    background: 'var(--amber-bg)',
                    borderColor: 'var(--amber-border)',
                  }
                : undefined
            }
          >
            <span className="ward-preview-icon">
              <MapPin size={18} />
            </span>
            <span>
              <b>Destination Ward (follows map pin)</b>
              <small>
                {detectedWard
                  ? detectedWard.wardCode === 'OUTSIDE'
                    ? 'Outside pilot wards — will route to default review queue (Ward 151)'
                    : detectedWard.ward
                  : 'Place a pin on the map to detect your ward automatically'}
              </small>
            </span>
            <span className="auto-label">AUTO</span>
          </div>

          <div className="form-actions" style={{ marginTop: '18px' }}>
            <button
              type="button"
              className="secondary-button"
              onClick={onCancel}
            >
              Cancel
            </button>
            <div className="form-actions-right">
              <button
                type="button"
                className="ghost-button"
                onClick={() => {
                  setStepError('');
                  setStep(1);
                }}
              >
                <ArrowLeft size={16} />
                <span>Back</span>
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={goToStep3}
              >
                <span>Review Report</span>
                <ArrowRight size={17} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: REVIEW & SUBMIT */}
      {step === 3 && (
        <div className="panel form-panel">
          <div className="form-section-title">
            <span>03</span>
            <div>
              <h3>Review & Submit</h3>
              <p>Verify your details before sending to the ward queue.</p>
            </div>
          </div>

          <div className="review-grid">
            <div className="review-box">
              <small>Issue Title</small>
              <b>{title}</b>
            </div>
            <div className="review-box">
              <small>Category & Priority</small>
              <b>
                {selectedCategory} · {urgent ? 'Urgent' : 'Normal'}
              </b>
            </div>
            <div className="review-box">
              <small>Location</small>
              <b>{location}</b>
            </div>
            <div className="review-box">
              <small>Routed Ward</small>
              <b>
                {detectedWard && detectedWard.wardCode !== 'OUTSIDE'
                  ? detectedWard.ward
                  : 'Ward 151 · Koramangala (Default)'}
              </b>
            </div>
            <div className="review-box" style={{ gridColumn: '1 / -1' }}>
              <small>Description</small>
              <p
                style={{
                  margin: '4px 0 0',
                  color: 'var(--text)',
                  fontSize: '14.5px',
                }}
              >
                {description}
              </p>
            </div>
          </div>

          {photoPreview && (
            <div className="photo-preview-card" style={{ marginTop: '16px' }}>
              <img src={photoPreview} alt="Attached evidence" />
              <div className="photo-preview-bar">
                <span>Attached photo: {photoFile?.name}</span>
              </div>
            </div>
          )}

          <div className="privacy-note">
            <ShieldCheck size={17} />
            <span>
              Honest notice: CiviFix is not yet connected to a municipal office.
              For immediate danger or emergencies, contact local emergency
              services directly.
            </span>
          </div>

          <div className="form-actions" style={{ marginTop: '20px' }}>
            <button
              type="button"
              className="secondary-button"
              onClick={onCancel}
            >
              Cancel
            </button>
            <div className="form-actions-right">
              <button
                type="button"
                className="ghost-button"
                onClick={() => {
                  setStepError('');
                  setStep(2);
                }}
              >
                <ArrowLeft size={16} />
                <span>Back</span>
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={submitting}
                onClick={() => void handleFinalSubmit()}
              >
                {submitting ? (
                  <>
                    <Loader2 size={17} className="spin" />
                    <span>Submitting…</span>
                  </>
                ) : (
                  <>
                    <span>Submit Report</span>
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function IssueDrawer({
  issue,
  onClose,
  onUnresolved,
  canManage,
  userId,
  onStatusUpdated,
}: {
  issue: Issue;
  onClose: () => void;
  onUnresolved: (i: Issue) => void;
  canManage: boolean;
  userId: string;
  onStatusUpdated: (i: Issue) => void;
}) {
  const overdue = isOverdue(issue);

  return (
    <>
      <button
        type="button"
        className="drawer-scrim"
        onClick={onClose}
        aria-label="Close report details"
      />
      <aside className="drawer" role="dialog" aria-label={`Report ${issue.id}`}>
        <div className="drawer-head">
          <span className="eyebrow">REPORT DETAILS</span>
          <button
            type="button"
            className="icon-button"
            aria-label="Close drawer"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-image">
          {issue.photo ? (
            <img src={issue.photo} alt={issue.title} />
          ) : (
            <span>
              {issue.category === 'Garbage'
                ? '♻'
                : issue.category === 'Drainage'
                  ? '≈'
                  : issue.category === 'Streetlight'
                    ? '☼'
                    : '⌁'}
            </span>
          )}
          <div className="image-tag">{issue.category}</div>
        </div>

        <div className="drawer-content">
          <div className="drawer-id">
            {issue.id} <span>·</span> Logged {shortDate(issue.createdAt)}
          </div>
          <h2>{issue.title}</h2>

          <div className="drawer-badges">
            <StatusBadge status={issue.status} />
            {overdue && <OverdueBadge />}
            <span className={`priority ${issue.priority.toLowerCase()}`}>
              <i />
              <span>{issue.priority}</span>
            </span>
          </div>

          <p className="drawer-description">{issue.description}</p>

          <div className="detail-line">
            <MapPin size={17} />
            <span>
              <b>{issue.location}</b>
              <small>{issue.ward}</small>
            </span>
          </div>

          <div className="detail-line">
            <Users size={17} />
            <span>
              <b>{issue.department}</b>
              <small>Assigned department</small>
            </span>
          </div>

          <div className={`due-card ${overdue ? 'is-overdue' : ''}`}>
            {overdue ? <AlertTriangle size={18} /> : <Clock3 size={18} />}
            <span>
              <b>{overdue ? 'Past target date (Overdue)' : 'Target completion'}</b>
              <small>{shortDate(issue.dueAt)}</small>
            </span>
          </div>

          <h3 className="timeline-title">Status Timeline</h3>
          <div className="timeline">
            {[...issue.updates].reverse().map((u, idx) => (
              <div className="timeline-item" key={`${u.at}-${idx}`}>
                <i className={idx === 0 ? 'current' : ''} />
                <span>
                  <b>{u.text}</b>
                  <small>{dateTimeLabel(u.at)}</small>
                </span>
              </div>
            ))}
          </div>

          {canManage && (
            <SupervisorControls
              issue={issue}
              actorId={userId}
              onStatusUpdated={onStatusUpdated}
            />
          )}

          {!canManage && issue.status === 'Resolved' && (
            <button
              type="button"
              className="secondary-button unresolved-button"
              onClick={() => onUnresolved(issue)}
            >
              Still unresolved? Request review
            </button>
          )}

          <p className="demo-note">
            CiviFix · Updates sync in real time between citizens and ward
            supervisors.
          </p>
        </div>
      </aside>
    </>
  );
}
