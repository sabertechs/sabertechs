import React from "react";
import { Card, CardContent } from "@/components/ui/card";

const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

export default function SmeAttendanceRatio({ stats }) {
  const aligned = stats?.aligned || 0;
  const present = stats?.present || 0;
  const absent = stats?.absent || 0;
  const notMarked = stats?.not_marked || 0;

  const tiles = [
    { label: "Supervisors aligned", value: aligned, tone: "text-slate-800", sub: "" },
    { label: "Present", value: present, tone: "text-green-700", sub: `${pct(present, aligned)}%` },
    { label: "Absent", value: absent, tone: "text-red-700", sub: `${pct(absent, aligned)}%` },
    { label: "Not marked", value: notMarked, tone: "text-orange-700", sub: `${pct(notMarked, aligned)}%` },
  ];

  const segments = [
    { key: "present", value: present, className: "bg-green-500" },
    { key: "absent", value: absent, className: "bg-red-500" },
    { key: "not_marked", value: notMarked, className: "bg-orange-400" },
  ];

  return (
    <Card className="border-slate-200 shadow-none">
      <CardContent className="space-y-3 py-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tiles.map((tile) => (
            <div key={tile.label} className="rounded-lg bg-slate-50 px-3 py-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{tile.label}</p>
              <p className={`text-xl font-semibold ${tile.tone}`}>
                {tile.value}
                {tile.sub ? <span className="ml-1 text-xs font-normal text-slate-500">{tile.sub}</span> : null}
              </p>
            </div>
          ))}
        </div>
        <div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
            {segments.map((segment) => (
              <div
                key={segment.key}
                className={segment.className}
                style={{ width: `${pct(segment.value, aligned)}%` }}
              />
            ))}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {aligned} aligned · {notMarked} not marked · {absent} absent · {present} present
          </p>
        </div>
      </CardContent>
    </Card>
  );
}