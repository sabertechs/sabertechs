import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const num = (value) => (value === null || value === undefined ? "—" : value);
const percent = (value) => (value === null || value === undefined ? "—" : `${value}%`);

export default function SlotBreakdownTable({ rows, totals }) {
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Slot performance</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200">
                <th className="py-2 pr-3 font-medium">Project / Slot</th>
                <th className="py-2 pr-3 font-medium text-right">Req.</th>
                <th className="py-2 pr-3 font-medium text-right">Available</th>
                <th className="py-2 pr-3 font-medium text-right">Aligned</th>
                <th className="py-2 pr-3 font-medium text-right">Present</th>
                <th className="py-2 pr-3 font-medium text-right">Absent</th>
                <th className="py-2 pr-3 font-medium text-right">Half day</th>
                <th className="py-2 pr-3 font-medium text-right">Not marked</th>
                <th className="py-2 pr-3 font-medium text-right">Present %</th>
                <th className="py-2 font-medium text-right">Availability %</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={`${row.project_id}|${row.slot_code}`}
                  className="border-b border-slate-100 last:border-0"
                >
                  <td className="py-2 pr-3">
                    <p className="font-medium text-slate-800">{row.project_id}</p>
                    <p className="text-xs text-slate-400">
                      {[row.slot_code, row.slot_name, row.start_time && row.end_time ? `${row.start_time}–${row.end_time}` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </td>
                  <td className="py-2 pr-3 text-right text-slate-600">{num(row.requirement)}</td>
                  <td className="py-2 pr-3 text-right text-slate-600">{row.available}</td>
                  <td className="py-2 pr-3 text-right text-slate-700">{row.aligned}</td>
                  <td className="py-2 pr-3 text-right text-green-700 font-medium">{row.present}</td>
                  <td className="py-2 pr-3 text-right text-red-600 font-medium">{row.absent}</td>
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
                  <td className="py-2 pr-3 text-right text-slate-700">{percent(row.present_percent)}</td>
                  <td className="py-2 text-right text-slate-700">
                    {percent(row.availability_percent)}
                  </td>
                </tr>
              ))}
              <tr className="font-semibold text-slate-800 bg-slate-50">
                <td className="py-2 pr-3" colSpan={2}>
                  Total
                </td>
                <td className="py-2 pr-3 text-right">{totals?.available ?? 0}</td>
                <td className="py-2 pr-3 text-right">{totals?.aligned ?? 0}</td>
                <td className="py-2 pr-3 text-right">{totals?.present ?? 0}</td>
                <td className="py-2 pr-3 text-right">{totals?.absent ?? 0}</td>
                <td className="py-2 pr-3 text-right">{totals?.half_day ?? 0}</td>
                <td className="py-2 pr-3 text-right">{totals?.not_marked ?? 0}</td>
                <td className="py-2 pr-3 text-right">{percent(totals?.present_percent)}</td>
                <td className="py-2 text-right">{percent(totals?.availability_percent)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}