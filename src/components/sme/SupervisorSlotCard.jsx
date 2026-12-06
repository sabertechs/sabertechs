import React from "react";
import { Check, Clock, Loader2, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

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

export default function SupervisorSlotCard({ slot, onMark, busyKey }) {
  return (
    <Card className="border-slate-200 shadow-none">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="truncate text-sm font-semibold text-slate-800">
              {slot.project_name} · {slot.slot_name}
            </CardTitle>
            <p className="text-xs text-slate-500">
              {slot.start_time}–{slot.end_time}
              {slot.slot_code ? ` · ${slot.slot_code}` : ""}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {slot.supervisors.length} supervisor{slot.supervisors.length === 1 ? "" : "s"}
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-2 pt-0">
        {slot.supervisors.map((row) => {
          const key = `${slot.project_id}|${slot.slot_code}|${row.supervisor_id}`;
          const busy = busyKey === key;
          const status = row.status || null;
          return (
            <div
              key={key}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-800">{row.supervisor_name}</p>
                <p className="truncate text-xs text-slate-500">
                  {row.supervisor_email || row.supervisor_id}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                    Proctors {row.freelancer_count || 0}
                  </span>
                  <span className="rounded bg-green-50 px-1.5 py-0.5 text-[10px] font-medium text-green-700">
                    Present {row.proctor_present || 0}
                  </span>
                  <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-medium text-red-600">
                    Absent {row.proctor_absent || 0}
                  </span>
                  <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-medium text-orange-600">
                    Not marked {row.proctor_not_marked || 0}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_TONE[status]}`}
                >
                  {STATUS_LABEL[status]}
                </span>
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant={status === "present" ? "default" : "outline"}
                      className={`h-7 px-2 text-xs ${status === "present" ? "bg-green-600 hover:bg-green-700" : ""}`}
                      onClick={() => onMark(slot, row, "present")}
                    >
                      <Check className="w-3.5 h-3.5 mr-1" /> Present
                    </Button>
                    <Button
                      size="sm"
                      variant={status === "absent" ? "default" : "outline"}
                      className={`h-7 px-2 text-xs ${status === "absent" ? "bg-red-600 hover:bg-red-700" : ""}`}
                      onClick={() => onMark(slot, row, "absent")}
                    >
                      <X className="w-3.5 h-3.5 mr-1" /> Absent
                    </Button>
                    {status && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs text-slate-500"
                        onClick={() => onMark(slot, row, "unmarked")}
                        title="Clear marking"
                      >
                        <Clock className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}