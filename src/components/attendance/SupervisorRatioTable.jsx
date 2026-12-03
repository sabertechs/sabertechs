import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

export default function SupervisorRatioTable({ rows }) {
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Attendance ratio — supervisor wise</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            No freelancer is aligned to a supervisor for this date.
          </p>
        ) : (
          <div className="space-y-4">
            {rows.map((row) => (
              <div key={row.supervisor_id} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="font-medium text-slate-800">{row.supervisor_name}</p>
                    <p className="text-xs text-slate-400">{row.supervisor_id}</p>
                  </div>
                  <p className="text-xs text-slate-600">
                    <span className="font-medium text-slate-800">{row.aligned}</span> aligned ·{" "}
                    <span className="font-medium text-green-700">{row.present}</span> present ·{" "}
                    <span className="font-medium text-red-600">{row.absent}</span> absent ·{" "}
                    <span className="font-medium text-amber-600">{row.half_day}</span> half day ·{" "}
                    <span className="font-medium text-orange-700">{row.not_marked}</span> not marked
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Progress value={row.present_percent || 0} className="h-2 flex-1" />
                  <span className="text-sm font-semibold text-slate-700 w-14 text-right">
                    {row.present_percent ?? 0}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}