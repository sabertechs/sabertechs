import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const pct = (value, total) => (total ? Math.round((value / total) * 100) : 0);

export default function SupervisorBreakupTable({ supervisors = [] }) {
  const totals = supervisors.reduce(
    (acc, row) => ({
      slots: acc.slots + row.total,
      present: acc.present + row.present,
      absent: acc.absent + row.absent,
      notMarked: acc.notMarked + row.not_marked,
    }),
    { slots: 0, present: 0, absent: 0, notMarked: 0 }
  );

  return (
    <Card className="border-slate-200 shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold text-slate-800">Supervisor-wise breakup</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {supervisors.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-slate-500">No supervisors aligned to you on this date.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-slate-100 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2 text-left font-medium">Supervisor</th>
                  <th className="px-3 py-2 text-right font-medium">Slots</th>
                  <th className="px-3 py-2 text-right font-medium">Present</th>
                  <th className="px-3 py-2 text-right font-medium">Absent</th>
                  <th className="px-3 py-2 text-right font-medium">Not marked</th>
                  <th className="px-4 py-2 text-right font-medium">Present %</th>
                </tr>
              </thead>
              <tbody>
                {supervisors.map((row) => (
                  <tr key={row.supervisor_id || row.supervisor_name} className="border-b border-slate-100 last:border-0">
                    <td className="px-4 py-2">
                      <p className="font-medium text-slate-800">{row.supervisor_name}</p>
                      <p className="text-xs text-slate-500">{row.supervisor_email || row.supervisor_id}</p>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700">{row.total}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium text-green-700">{row.present}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium text-red-600">{row.absent}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium text-orange-600">{row.not_marked}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-700">
                      {pct(row.present, row.total)}%
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold text-slate-800">
                  <td className="px-4 py-2">Total</td>
                  <td className="px-3 py-2 text-right tabular-nums">{totals.slots}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-green-700">{totals.present}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-red-600">{totals.absent}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-orange-600">{totals.notMarked}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{pct(totals.present, totals.slots)}%</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}