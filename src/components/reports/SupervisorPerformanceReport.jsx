import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { format } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import ReportShell from "./ReportShell";
import { downloadCSV } from "./reportUtils";

export default function SupervisorPerformanceReport({ onBack }) {
  const today = format(new Date(), "yyyy-MM-dd");
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);

  const { data, isLoading } = useQuery({
    queryKey: ["supervisor-performance", fromDate, toDate],
    queryFn: async () =>
      (
        await base44.functions.invoke("getSupervisorPerformance", {
          from_date: fromDate,
          to_date: toDate,
        })
      ).data,
    enabled: !!fromDate && !!toDate && fromDate <= toDate,
  });

  const rows = data?.rows || [];

  const totals = rows.reduce(
    (acc, row) => ({
      assigned: acc.assigned + row.assigned,
      marked: acc.marked + row.marked,
      present: acc.present + row.present,
      absent: acc.absent + row.absent,
      half_day: acc.half_day + row.half_day,
      unmarked: acc.unmarked + row.unmarked,
    }),
    { assigned: 0, marked: 0, present: 0, absent: 0, half_day: 0, unmarked: 0 }
  );

  const handleDownload = () => {
    downloadCSV(
      rows.map((row) => ({
        Supervisor_ID: row.supervisor_id,
        Supervisor_Name: row.supervisor_name,
        Projects: row.projects.join(" | "),
        Freelancers: row.freelancers,
        Assigned: row.assigned,
        Marked: row.marked,
        Present: row.present,
        Absent: row.absent,
        Half_Day: row.half_day,
        Not_Marked: row.unmarked,
        Marking_Percent: row.marking_percent,
      })),
      `supervisor_performance_${fromDate}_to_${toDate}.csv`
    );
  };

  return (
    <ReportShell
      title="Supervisor Performance"
      description="Attendance marked by each supervisor, with freelancers still unmarked"
      onBack={onBack}
      onDownload={handleDownload}
      loading={isLoading}
      rowCount={rows.length}
    >
      <Card className="border-0 shadow-sm">
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <Label className="text-xs text-slate-500">From</Label>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-40"
              />
            </div>
            <div>
              <Label className="text-xs text-slate-500">To</Label>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-40"
              />
            </div>
            {isLoading && (
              <span className="text-sm text-slate-500 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading...
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="border-0 shadow-sm">
        <CardContent className="pt-6">
          {!isLoading && rows.length === 0 && (
            <p className="text-sm text-slate-500 py-8 text-center">
              No supervisor assignments found for this date range.
            </p>
          )}

          {rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200">
                    <th className="py-2 pr-3 font-medium">Supervisor</th>
                    <th className="py-2 pr-3 font-medium">Projects</th>
                    <th className="py-2 pr-3 font-medium text-right">Freelancers</th>
                    <th className="py-2 pr-3 font-medium text-right">Assigned</th>
                    <th className="py-2 pr-3 font-medium text-right">Marked</th>
                    <th className="py-2 pr-3 font-medium text-right">Present</th>
                    <th className="py-2 pr-3 font-medium text-right">Absent</th>
                    <th className="py-2 pr-3 font-medium text-right">Half day</th>
                    <th className="py-2 pr-3 font-medium text-right">Not marked</th>
                    <th className="py-2 font-medium text-right">Marking %</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.supervisor_id} className="border-b border-slate-100 last:border-0">
                      <td className="py-2 pr-3">
                        <p className="font-medium text-slate-800">{row.supervisor_name}</p>
                        <p className="text-xs text-slate-400">{row.supervisor_id}</p>
                      </td>
                      <td className="py-2 pr-3 text-slate-600 text-xs max-w-[160px] truncate">
                        {row.projects.join(", ") || "—"}
                      </td>
                      <td className="py-2 pr-3 text-right text-slate-700">{row.freelancers}</td>
                      <td className="py-2 pr-3 text-right text-slate-700">{row.assigned}</td>
                      <td className="py-2 pr-3 text-right text-slate-700">{row.marked}</td>
                      <td className="py-2 pr-3 text-right text-green-700 font-medium">{row.present}</td>
                      <td className="py-2 pr-3 text-right text-red-600 font-medium">{row.absent}</td>
                      <td className="py-2 pr-3 text-right text-amber-600">{row.half_day}</td>
                      <td className="py-2 pr-3 text-right">
                        <Badge
                          className={
                            row.unmarked > 0
                              ? "bg-orange-100 text-orange-700"
                              : "bg-green-100 text-green-700"
                          }
                        >
                          {row.unmarked}
                        </Badge>
                      </td>
                      <td className="py-2 text-right text-slate-700">{row.marking_percent}%</td>
                    </tr>
                  ))}
                  <tr className="font-semibold text-slate-800 bg-slate-50">
                    <td className="py-2 pr-3" colSpan={3}>
                      Total
                    </td>
                    <td className="py-2 pr-3 text-right">{totals.assigned}</td>
                    <td className="py-2 pr-3 text-right">{totals.marked}</td>
                    <td className="py-2 pr-3 text-right">{totals.present}</td>
                    <td className="py-2 pr-3 text-right">{totals.absent}</td>
                    <td className="py-2 pr-3 text-right">{totals.half_day}</td>
                    <td className="py-2 pr-3 text-right">{totals.unmarked}</td>
                    <td className="py-2 text-right">
                      {totals.assigned
                        ? `${Math.round((totals.marked / totals.assigned) * 1000) / 10}%`
                        : "—"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </ReportShell>
  );
}