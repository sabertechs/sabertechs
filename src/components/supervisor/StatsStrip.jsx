import React from "react";

export default function StatsStrip({ stats }) {
  const total = stats?.total || 0;
  const marked = stats?.marked || 0;

  const cells = [
    { label: "Aligned", value: total, tone: "text-slate-800" },
    { label: "Marked", value: marked, tone: "text-indigo-700" },
    { label: "Present", value: stats?.present || 0, tone: "text-green-700" },
    { label: "Absent", value: stats?.absent || 0, tone: "text-red-600" },
    { label: "Not marked", value: Math.max(total - marked, 0), tone: "text-orange-600" },
  ];

  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-100 sm:grid-cols-5">
      {cells.map((cell) => (
        <div key={cell.label} className="bg-white px-4 py-2.5">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">{cell.label}</p>
          <p className={`text-lg font-semibold tabular-nums leading-tight ${cell.tone}`}>{cell.value}</p>
        </div>
      ))}
    </div>
  );
}