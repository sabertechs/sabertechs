import React from "react";
import { Card, CardContent } from "@/components/ui/card";

const CARDS = [
  { key: "aligned", label: "Aligned", tone: "text-indigo-700", bg: "bg-indigo-50" },
  { key: "present", label: "Present", tone: "text-green-700", bg: "bg-green-50" },
  { key: "absent", label: "Absent", tone: "text-red-600", bg: "bg-red-50" },
  { key: "half_day", label: "Half day", tone: "text-amber-600", bg: "bg-amber-50" },
  { key: "not_marked", label: "Not marked", tone: "text-orange-700", bg: "bg-orange-50" },
];

export default function SlotOverviewCards({ totals }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      {CARDS.map((card) => (
        <Card key={card.key} className="border-0 shadow-sm">
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{card.label}</p>
            <p className={`text-2xl font-semibold ${card.tone}`}>{totals?.[card.key] ?? 0}</p>
          </CardContent>
        </Card>
      ))}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-4">
          <p className="text-xs text-slate-500">Present / Aligned</p>
          <p className="text-2xl font-semibold text-slate-800">
            {totals?.present_percent ?? 0}%
          </p>
        </CardContent>
      </Card>
    </div>
  );
}