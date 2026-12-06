import React from "react";
import { Check, Loader2, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

const STATUS_LABEL = {
  present: "Present",
  absent: "Absent",
  null: "Not marked",
};

const STATUS_TONE = {
  present: "bg-green-100 text-green-800",
  absent: "bg-red-100 text-red-700",
  null: "bg-orange-100 text-orange-700",
};

export default function SupervisorRatioBreakup({ rows = [], onMark, busyKey }) {
  return (
    <Card className="border-slate-200 shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold text-slate-800">
          Attendance ratio — supervisor wise
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            No proctors are aligned to your supervisors for this slot.
          </p>
        ) : (
          <div className="space-y-4">
            {rows.map((row) => (
              <div
                key={row.supervisor_id || row.supervisor_name}
                className="space-y-1.5 border-b border-slate-100 pb-3 last:border-0 last:pb-0"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-800">{row.supervisor_name}</p>
                    <p className="truncate text-xs text-slate-400">
                      {row.supervisor_email || row.supervisor_id}
                    </p>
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
                  <span className="w-14 text-right text-sm font-semibold text-slate-700">
                    {row.present_percent ?? 0}%
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {row.slots.map((slot) => {
                    const key = `${slot.project_id}|${slot.slot_code}|${row.supervisor_id}`;
                    const busy = busyKey === key;
                    const status = slot.status || null;
                    return (
                      <div key={key} className="flex items-center gap-1">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_TONE[status]}`}
                        >
                          {row.slots.length > 1 ? `${slot.slot_code} · ` : "Supervisor: "}
                          {STATUS_LABEL[status]}
                        </span>
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                        ) : (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-1.5 text-[11px]"
                              onClick={() => onMark(slot, row, "present")}
                            >
                              <Check className="mr-1 h-3 w-3" /> Present
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-1.5 text-[11px]"
                              onClick={() => onMark(slot, row, "absent")}
                            >
                              <X className="mr-1 h-3 w-3" /> Absent
                            </Button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}