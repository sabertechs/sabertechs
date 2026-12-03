import React from "react";

export default function AlignmentTable({ columns, rows, emptyMessage }) {
  if (!rows.length) {
    return <p className="text-slate-500 text-sm py-10 text-center">{emptyMessage}</p>;
  }
  return (
    <div className="overflow-x-auto -mx-4 sm:mx-0">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50">
            {columns.map((col) => (
              <th key={col.key} className="text-left font-medium text-slate-600 px-3 py-2 whitespace-nowrap">
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-slate-100 last:border-0">
              {columns.map((col) => (
                <td key={col.key} className="px-3 py-2 text-slate-700 whitespace-nowrap">
                  {col.render ? col.render(row) : (row[col.key] ?? "—") || "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}