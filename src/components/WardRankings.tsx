import { useEffect, useState } from 'react';
import { Award, MapPin } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';

interface WardSummary {
  ward_id: string;
  ward_code: string;
  ward_name: string;
  total_cases: number;
  cases_cleared: number;
  cases_remaining: number;
}

interface MonthlyRank {
  report_month: string;
  ward_code: string;
  ward_name: string;
  total_cases: number;
  cases_solved: number;
  cases_remaining: number;
  ward_rank: number;
}

export default function WardRankings() {
  const [summary, setSummary] = useState<WardSummary[]>([]);
  const [monthly, setMonthly] = useState<MonthlyRank[]>([]);
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseClient();

    Promise.all([
      supabase.from('ward_case_summary').select('*'),
      supabase.from('monthly_ward_ranking').select('*'),
    ])
      .then(([sumRes, monRes]) => {
        if (cancelled) return;
        if (sumRes.data) setSummary(sumRes.data as WardSummary[]);
        if (monRes.data) setMonthly(monRes.data as MonthlyRank[]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const months = Array.from(new Set(monthly.map((m) => m.report_month)));
  const filteredMonthly =
    selectedMonth === 'ALL'
      ? monthly
      : monthly.filter((m) => m.report_month === selectedMonth);

  return (
    <div className="rankings-stack">
      <div className="rankings-card">
        <div className="rankings-header">
          <div>
            <h2>Ward-Wise Cases: Cleared vs. Remaining</h2>
          </div>
          <span className="count-pill">{summary.length} Wards</span>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Ward</th>
                <th>Total Cases</th>
                <th>Cleared</th>
                <th>Remaining</th>
                <th>Resolution Rate</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((w) => {
                const rate = w.total_cases
                  ? Math.round((w.cases_cleared / w.total_cases) * 100)
                  : 0;
                return (
                  <tr key={w.ward_id} style={{ cursor: 'default' }}>
                    <td>
                      <span className="location-cell">
                        <MapPin size={15} />
                        <strong style={{ color: 'var(--text)' }}>
                          {w.ward_code} · {w.ward_name}
                        </strong>
                      </span>
                    </td>
                    <td>
                      <strong>{w.total_cases}</strong>
                    </td>
                    <td className="num-cleared">{w.cases_cleared}</td>
                    <td className="num-remaining">{w.cases_remaining}</td>
                    <td>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          minWidth: '140px',
                        }}
                      >
                        <div className="bar-track">
                          <i style={{ width: `${rate}%` }} />
                        </div>
                        <strong style={{ minWidth: '38px', color: 'var(--text)' }}>
                          {rate}%
                        </strong>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {!loading && summary.length === 0 && (
            <div className="empty-state">
              <MapPin size={24} />
              <b>No ward statistics yet</b>
              <span>Ward metrics will appear here as reports are logged.</span>
            </div>
          )}
        </div>
      </div>

      <div className="rankings-card">
        <div className="rankings-header">
          <h2>Monthly Ward Ranking</h2>
          <select
            aria-label="Filter by month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="select-control"
          >
            <option value="ALL">All Months</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Month</th>
                <th>Ward</th>
                <th>Solved</th>
                <th>Remaining</th>
              </tr>
            </thead>
            <tbody>
              {filteredMonthly.map((row, i) => (
                <tr
                  key={`${row.report_month}-${row.ward_code}-${i}`}
                  style={{ cursor: 'default' }}
                >
                  <td>
                    <span
                      className={`rank-pill ${row.ward_rank === 1 ? 'rank-1' : ''}`}
                    >
                      #{row.ward_rank}
                    </span>
                  </td>
                  <td>{row.report_month}</td>
                  <td>
                    <strong style={{ color: 'var(--text)' }}>
                      {row.ward_code} · {row.ward_name}
                    </strong>
                  </td>
                  <td className="num-cleared">{row.cases_solved}</td>
                  <td className="num-remaining">{row.cases_remaining}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {!loading && filteredMonthly.length === 0 && (
            <div className="empty-state">
              <Award size={24} />
              <b>No monthly rankings yet</b>
              <span>
                Monthly rankings update automatically once reports are submitted
                and resolved.
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
