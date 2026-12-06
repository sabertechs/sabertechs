import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, Plus, UserCog } from "lucide-react";

const STATUS_OPTIONS = [
  { value: "present", label: "Present", active: "bg-green-600 text-white hover:bg-green-700" },
  { value: "half_day", label: "Half day", active: "bg-amber-500 text-white hover:bg-amber-600" },
  { value: "absent", label: "Absent", active: "bg-red-600 text-white hover:bg-red-700" },
];

export default function SlotCard({ slot, onMark, busyKey, onAdd, onReassign, isActive }) {
  const marked = slot.freelancers.filter((f) => f.status).length;

  return (
    <Card className={isActive ? "border-indigo-200 ring-1 ring-indigo-100 shadow-none" : "border-slate-200 shadow-none"}>
      <CardHeader className="border-b border-slate-100 px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="truncate text-sm font-semibold text-slate-800">{slot.project_name}</CardTitle>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
              <span className="truncate">
                {slot.slot_name} · {slot.slot_code}
              </span>
              {slot.start_time && (
                <>
                  <span className="text-slate-300">|</span>
                  <span className="tabular-nums">
                    {slot.start_time}–{slot.end_time}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {isActive && (
              <Badge className="border border-green-200 bg-green-50 text-[11px] text-green-700">Live</Badge>
            )}
            {slot.pending > 0 && (
              <Badge className="border border-orange-200 bg-orange-50 text-[11px] text-orange-700">
                {slot.pending} pending
              </Badge>
            )}
            <span className="text-xs tabular-nums text-slate-500">
              {marked}/{slot.freelancers.length} marked
            </span>
            <div className="flex flex-col gap-1">
              <Button size="sm" variant="outline" className="h-8 px-2" onClick={onAdd} title="Add replacement freelancer">
                <Plus className="w-3.5 h-3.5 mr-1" />
                <span className="text-xs">Add</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-2 text-slate-600"
                onClick={() => onReassign?.(slot)}
                title="Reassign a freelancer to you"
              >
                <UserCog className="w-3.5 h-3.5 mr-1" />
                <span className="text-xs">Reassign</span>
              </Button>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0">
        {slot.freelancers.length === 0 && (
          <p className="px-4 py-3 text-sm text-slate-500">No freelancers assigned to this slot.</p>
        )}
        <div className="divide-y divide-slate-100">
          {slot.freelancers.map((freelancer) => {
            const key = `${slot.project_id}|${slot.slot_code}|${freelancer.freelancer_id}`;
            return (
              <div
                key={freelancer.freelancer_id}
                className="grid grid-cols-1 items-center gap-2 px-4 py-2 sm:grid-cols-[minmax(0,1fr)_auto]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">{freelancer.full_name}</p>
                  <p className="truncate text-[11px] text-slate-400">
                    <span className="tabular-nums">{freelancer.freelancer_id}</span>
                    {freelancer.work_mode ? ` · ${freelancer.work_mode}` : ""}
                    {freelancer.centre_name ? ` · ${freelancer.centre_name}` : ""}
                  </p>
                </div>
                <div className="flex gap-1 sm:justify-end">
                  {STATUS_OPTIONS.map((option) => {
                    const isActiveStatus = freelancer.status === option.value;
                    return (
                      <Button
                        key={option.value}
                        size="sm"
                        variant={isActiveStatus ? "default" : "outline"}
                        className={`h-8 w-[74px] px-0 text-xs ${isActiveStatus ? option.active : "text-slate-600"}`}
                        disabled={busyKey === key}
                        onClick={() => onMark(slot, freelancer, option.value)}
                      >
                        {busyKey === key ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          option.label
                        )}
                      </Button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}