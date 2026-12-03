import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Clock, Loader2, Plus } from "lucide-react";

const STATUS_OPTIONS = [
  { value: "present", label: "Present", active: "bg-green-600 text-white hover:bg-green-700" },
  { value: "half_day", label: "Half day", active: "bg-amber-500 text-white hover:bg-amber-600" },
  { value: "absent", label: "Absent", active: "bg-red-600 text-white hover:bg-red-700" },
];

export default function SlotCard({ slot, onMark, busyKey, onAdd, isActive }) {
  const marked = slot.freelancers.filter((f) => f.status).length;

  return (
    <Card className={isActive ? "border-indigo-300 ring-1 ring-indigo-200 shadow-sm" : "border-0 shadow-sm"}>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-base text-slate-800">{slot.project_name}</CardTitle>
            <p className="text-sm text-slate-500">
              {slot.slot_name} · {slot.slot_code}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isActive && <Badge className="bg-green-600 text-white">Live slot</Badge>}
            {slot.pending > 0 && (
              <Badge className="bg-orange-100 text-orange-700">{slot.pending} not marked</Badge>
            )}
            {slot.start_time && (
              <Badge variant="outline" className="text-slate-600">
                <Clock className="w-3 h-3 mr-1" />
                {slot.start_time}–{slot.end_time}
              </Badge>
            )}
            <Badge className="bg-indigo-50 text-indigo-700">
              {marked}/{slot.freelancers.length} marked
            </Badge>
            <Button size="sm" variant="outline" onClick={onAdd} title="Add replacement freelancer">
              <Plus className="w-4 h-4 mr-1" />
              Add
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {slot.freelancers.length === 0 && (
          <p className="text-sm text-slate-500">No freelancers assigned to this slot.</p>
        )}
        {slot.freelancers.map((freelancer) => (
          <div
            key={freelancer.freelancer_id}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border border-slate-100 rounded-lg px-3 py-2"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800 truncate">{freelancer.full_name}</p>
              <p className="text-xs text-slate-400 truncate">
                {freelancer.freelancer_id}
                {freelancer.work_mode ? ` · ${freelancer.work_mode}` : ""}
                {freelancer.centre_name ? ` · ${freelancer.centre_name}` : ""}
              </p>
            </div>
            <div className="flex gap-1.5">
              {STATUS_OPTIONS.map((option) => {
                const key = `${slot.project_id}|${slot.slot_code}|${freelancer.freelancer_id}`;
                const isActiveStatus = freelancer.status === option.value;
                return (
                  <Button
                    key={option.value}
                    size="sm"
                    variant={isActiveStatus ? "default" : "outline"}
                    className={isActiveStatus ? option.active : ""}
                    disabled={busyKey === key}
                    onClick={() => onMark(slot, freelancer, option.value)}
                  >
                    {busyKey === key ? <Loader2 className="w-3 h-3 animate-spin" /> : option.label}
                  </Button>
                );
              })}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}