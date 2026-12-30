import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Copy,
  Eye,
  Send,
  ThumbsUp,
  XCircle,
} from 'lucide-react';
import type { Status } from '../types';

const STATUS_ICONS: Record<Status, typeof Send> = {
  Submitted: Send,
  'Under review': Eye,
  Accepted: ThumbsUp,
  'In progress': Clock3,
  Resolved: CheckCircle2,
  Rejected: XCircle,
  Duplicate: Copy,
};

export default function StatusBadge({ status }: { status: Status }) {
  const Icon = STATUS_ICONS[status] ?? Send;
  const slug = status.toLowerCase().replaceAll(' ', '-');

  return (
    <span className={`badge badge-${slug}`}>
      <Icon size={13} strokeWidth={2.2} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function OverdueBadge() {
  return (
    <span className="badge badge-overdue">
      <AlertTriangle size={13} strokeWidth={2.2} aria-hidden="true" />
      <span>Overdue</span>
    </span>
  );
}
