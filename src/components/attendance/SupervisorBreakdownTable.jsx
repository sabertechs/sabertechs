import React, { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const percent = (value) => (value === null || value === undefined ? "—" : `${value}%`);

const sum = (rows) =>
  rows.reduce(
    (acc, row) => ({
      aligned: acc.aligned + row.aligned,
      present: acc.present + row.present,
      absent: acc.absent + row.absent,
      half_day: acc.half_day + row.half_day,
      not_marked: acc.not_marked + row.not_marked,
    }),
    { aligned: 0, present: 0, absent: 0, half_day: 0, not_marked: 0 }
  );

export default function SupervisorBreakdownTable({ rows }) {
  const groups = useMemo(() => {
    const map = new Map();
    rows.forEach((row) => {
      if (!map.has(row.supervisor_id)) {
        map.set(row.supervisor_id, { id: row.supervisor_id, name: row.supervisor_name, rows: [] });
      }
      map.get(row.supervisor_id).rows.push(row);
    });
    return [...map.values()];
  }, [rows]);

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Attendance breakup — supervisor wise</CardTitle>
      </CardHeader>
      <CardContent>
        {groups.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            No freelancer is aligned to a supervisor for this date.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-3 font-medium">Supervisor / Slot</th>
                  <th className="py-2 pr-3 font-medium text-right">Aligned</th>
                  <th className="py-2 pr-3 font-medium text-right">Present</th>
                  <th className="py-2 pr-3 font-medium text-right">Absent</th>
                  <th className="py-2 pr-3 font-medium text-right">Half day</th>
                  <th className="py-2 pr-3 font-medium text-right">Not marked</th>
                  <th className="py-2 font-medium text-right">Present %</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => {
                  const totals = sum(group.rows);
                  return (
                    <React.Fragment key={group.id}>
                      <tr className="bg-slate-50">
                        <td className="py-2 pr-3" colSpan={7}>
                          <p className="font-semibold text-slate-800">{group.name}</p>
                          <p className="text-xs text-slate-400">{group.id}</p>
                        </td>
                      </tr>
                      {group.rows.map((row) => (
                        <tr
                          key={`${row.supervisor_id}|${row.project_id}|${row.slot_code}`}
                          className="border-b border-slate-100"
                        >
                          <td className="py-2 pr-3 pl-4">
                            <p className="text-slate-800">{row.project_id}</p>
                            <p className="text-xs text-slate-400">
                              {[
                                row.slot_code,
                                row.slot_name,
                                row.start_time && row.end_time ? `${row.start_time}–${row.end_time}` : "",
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </td>
                          <td className="py-2 pr-3 text-right text-slate-700">{row.aligned}</td>
                          <td className="py-2 pr-3 text-right font-medium text-green-700">{row.present}</td>
                          <td className="py-2 pr-3 text-right font-medium text-red-600">{row.absent}</td>
                          <td className="py-2 pr-3 text-right text-amber-600">{row.half_day}</td>
                          <td className="py-2 pr-3 text-right">
                            <Badge
                              className={
                                row.not_marked > 0
                                  ? "bg-orange-100 text-orange-700"
                                  : "bg-green-100 text-green-700"
                              }
                            >
                              {row.not_marked}
                            </Badge>
                          </td>
                          <td className="py-2 text-right text-slate-700">
                            {percent(row.present_percent)}
                          </td>
                        </tr>
                      ))}
                      <tr className="border-b-2 border-slate-200 text-xs font-semibold text-slate-700">
                        <td className="py-1.5 pr-3 pl-4">Supervisor total</td>
                        <td className="py-1.5 pr-3 text-right">{totals.aligned}</td>
                        <td className="py-1.5 pr-3 text-right text-green-700">{totals.present}</td>
                        <td className="py-1.5 pr-3 text-right text-red-600">{totals.absent}</td>
                        <td className="py-1.5 pr-3 text-right text-amber-600">{totals.half_day}</td>
                        <td className="py-1.5 pr-3 text-right text-orange-700">{totals.not_marked}</td>
                        <td className="py-1.5 text-right">
                          {percent(totals.aligned ? Math.round((totals.present / totals.aligned) * 1000) / 10 : null)}
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}