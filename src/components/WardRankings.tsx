import { useEffect, useState } from 'react';
import { getSupabaseClient } from '../lib/supabase';
const supabase = getSupabaseClient();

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

  useEffect(() => {
    const fetchRankings = async () => {
      const { data: sumData } = await supabase.from('ward_case_summary').select('*');
      const { data: monData } = await supabase.from('monthly_ward_ranking').select('*');
      if (sumData) setSummary(sumData);
      if (monData) setMonthly(monData);
    };
    fetchRankings();
  }, []);

  const months = Array.from(new Set(monthly.map((m) => m.report_month)));
  const filteredMonthly =
    selectedMonth === 'ALL' ? monthly : monthly.filter((m) => m.report_month === selectedMonth);

  return (
    <div className="space-y-8 mt-6">
      {/* Table 1: Overall Ward Cleared vs Remaining */}
      <div className="bg-white rounded-xl border p-5 shadow-sm">
        <h2 className="text-lg font-semibold mb-3">Ward-Wise Cases: Cleared vs. Remaining</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 text-gray-600 uppercase text-xs">
              <tr>
                <th className="px-4 py-3">Ward</th>
                <th className="px-4 py-3">Total Cases</th>
                <th className="px-4 py-3 text-green-700">Cleared</th>
                <th className="px-4 py-3 text-amber-700">Remaining</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {summary.map((w) => (
                <tr key={w.ward_id}>
                  <td className="px-4 py-3 font-medium">{w.ward_code} — {w.ward_name}</td>
                  <td className="px-4 py-3">{w.total_cases}</td>
                  <td className="px-4 py-3 font-semibold text-green-700">{w.cases_cleared}</td>
                  <td className="px-4 py-3 font-semibold text-amber-700">{w.cases_remaining}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Table 2: Monthly Ward Ranking */}
      <div className="bg-white rounded-xl border p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold">Monthly Ward Ranking</h2>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="border rounded-lg px-3 py-1.5 text-sm"
          >
            <option value="ALL">All Months</option>
            {months.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 text-gray-600 uppercase text-xs">
              <tr>
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Month</th>
                <th className="px-4 py-3">Ward</th>
                <th className="px-4 py-3 text-green-700">Solved</th>
                <th className="px-4 py-3 text-amber-700">Remaining</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredMonthly.map((row, i) => (
                <tr key={`${row.report_month}-${row.ward_code}-${i}`}>
                  <td className="px-4 py-3 font-bold">#{row.ward_rank}</td>
                  <td className="px-4 py-3">{row.report_month}</td>
                  <td className="px-4 py-3 font-medium">{row.ward_code} — {row.ward_name}</td>
                  <td className="px-4 py-3 font-semibold text-green-700">{row.cases_solved}</td>
                  <td className="px-4 py-3 font-semibold text-amber-700">{row.cases_remaining}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
