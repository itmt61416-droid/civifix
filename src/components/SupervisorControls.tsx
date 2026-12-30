import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { updateReportStatus } from '../lib/reports';
import type { Issue, Status } from '../types';

type Props = {
  issue: Issue;
  actorId: string;
  onStatusUpdated: (updatedIssue: Issue) => void;
};

const AVAILABLE_STATUSES: Status[] = [
  'Under review',
  'Accepted',
  'In progress',
  'Resolved',
  'Rejected',
  'Duplicate',
];

export default function SupervisorControls({
  issue,
  actorId,
  onStatusUpdated,
}: Props) {
  const [selectedStatus, setSelectedStatus] = useState<Status>(issue.status);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setSelectedStatus(issue.status);
    setNote('');
    setError('');
  }, [issue.id, issue.status]);

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (selectedStatus === issue.status) return;

    setBusy(true);
    setError('');

    try {
      const updatedIssue = await updateReportStatus(
        issue,
        selectedStatus,
        note,
        actorId
      );
      setNote('');
      onStatusUpdated(updatedIssue);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update report status.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleUpdate}
      style={{
        marginTop: '20px',
        paddingTop: '18px',
        borderTop: '1px solid var(--border)',
      }}
    >
      <h3 className="timeline-title" style={{ marginTop: 0 }}>
        Update Report Status
      </h3>

      <label className="field-label">
        <span>New status</span>
        <select
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value as Status)}
        >
          <option value={issue.status} disabled>
            {issue.status} (Current)
          </option>
          {AVAILABLE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>

      <label className="field-label">
        <span>
          Supervisor note <em>Required</em>
        </span>
        <textarea
          required
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Add a clear note for the resident (e.g. Repair crew scheduled for tomorrow morning)."
        />
      </label>

      {error && (
        <div
          className="auth-alert error"
          role="alert"
          style={{ marginBottom: '14px' }}
        >
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={busy || selectedStatus === issue.status}
        className="primary-button"
        style={{ width: '100%' }}
      >
        {busy ? (
          <>
            <Loader2 size={17} className="spin" />
            <span>Updating…</span>
          </>
        ) : (
          <>
            <Check size={17} />
            <span>Update Status</span>
          </>
        )}
      </button>
    </form>
  );
}
