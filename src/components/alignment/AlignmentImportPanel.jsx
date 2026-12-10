import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertCircle, CheckCircle, Download, FileSpreadsheet, Loader2, Upload, X } from "lucide-react";
import {
  downloadAlignmentTemplate,
  parseAlignmentWorkbook,
  buildAlignmentPreview,
} from "@/lib/alignmentTemplate";

const IMPORT_BATCH = 150;

const fmtDate = (v) => {
  const [y, m, d] = String(v || "").slice(0, 10).split("-");
  return y && m && d ? `${d}-${m}-${y}` : v;
};

const RESULT_ENTITIES = [
  "AlignmentFreelancer",
  "WorkSlot",
  "SlotSupervisor",
  "SlotAvailability",
  "SlotAssignment",
  "SlotAttendance",
  "FreelancerLoginMapping",
];

const emptyResult = () =>
  RESULT_ENTITIES.reduce((acc, name) => {
    acc[name] = { created: 0, skipped: 0, updated: 0 };
    return acc;
  }, {});

const mergeResult = (target, incoming) => {
  RESULT_ENTITIES.forEach((name) => {
    const add = incoming?.[name];
    if (!add) return;
    target[name].created += add.created || 0;
    target[name].skipped += add.skipped || 0;
    target[name].updated += add.updated || 0;
  });
};

export default function AlignmentImportPanel({ onImported }) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [summary, setSummary] = useState(null);
  const [fileError, setFileError] = useState("");

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setFileError("");
    setSummary(null);
    setBusy(true);
    try {
      const { rows, isStandard } = await parseAlignmentWorkbook(file);
      if (!isStandard) {
        setPreview(null);
        setFileError("This is not the standard template. Download the template above and fill its Alignment_Data sheet.");
        return;
      }
      if (!rows.length) {
        setPreview(null);
        setFileError("The Alignment_Data sheet has no rows to import.");
        return;
      }
      setPreview(buildAlignmentPreview(rows));
    } catch (err) {
      setPreview(null);
      setFileError(err?.message || "Could not read this workbook.");
    } finally {
      setBusy(false);
    }
  };

  const confirmImport = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      // Saved server-side under management authorisation, in small batches so a
      // large workbook never produces an oversized request.
      const result = emptyResult();
      const batches = [
        ["freelancers", preview.freelancers],
        ["slots", preview.slots],
        ["supervisors", preview.supervisors],
        ["availability", preview.availability],
        ["assignments", preview.assignments],
        ["attendance", preview.attendance],
        ["mappings", preview.mappings],
      ];

      for (const [key, records] of batches) {
        for (let i = 0; i < records.length; i += IMPORT_BATCH) {
          const res = await base44.functions.invoke("importAlignmentData", {
            [key]: records.slice(i, i + IMPORT_BATCH),
          });
          if (res.data?.error) {
            setFileError(res.data.error);
            return;
          }
          mergeResult(result, res.data);
        }
      }

      setSummary({ result, errors: preview.errors, warnings: preview.warnings });
      setPreview(null);
      onImported?.();
    } catch (err) {
      setFileError(err?.response?.data?.error || err?.message || "Import failed.");
    } finally {
      setBusy(false);
    }
  };

  // What the importer actually read, so the date/time can be verified before saving.
  const previewDates = preview
    ? [...new Set(preview.slots.map((s) => s.work_date))].sort().map(fmtDate)
    : [];
  const previewTimings = preview
    ? [...new Set(preview.slots.map((s) => [s.start_time, s.end_time].filter(Boolean).join("–")).filter(Boolean))]
    : [];

  const counts = preview
    ? [
        { label: "Rows", value: preview.rowCount },
        { label: "Slots", value: preview.slots.length },
        { label: "Freelancers", value: preview.freelancers.length },
        { label: "Supervisors", value: preview.supervisors.length },
        { label: "Availability", value: preview.availability.length },
        { label: "Assignments", value: preview.assignments.length },
        { label: "Attendance", value: preview.attendance.length },
        { label: "Login mappings", value: preview.mappings.length },
      ]
    : [];

  const saved = summary
    ? [
        { label: "Freelancers", value: summary.result.AlignmentFreelancer },
        { label: "Slots", value: summary.result.WorkSlot },
        { label: "Supervisors", value: summary.result.SlotSupervisor },
        { label: "Availability", value: summary.result.SlotAvailability },
        { label: "Assignments", value: summary.result.SlotAssignment },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
              Standard Alignment Template
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-slate-600">
              One workbook, one data sheet. Each row is one freelancer assigned to one project slot,
              with timing, project login, supervisor, availability and optional attendance.
            </p>
            <Button onClick={downloadAlignmentTemplate} className="w-full bg-indigo-600 hover:bg-indigo-700">
              <Download className="w-4 h-4 mr-2" />
              Download Standard Template
            </Button>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Upload className="w-5 h-5 text-green-600" />
              Upload Completed Workbook
            </CardTitle>
          </CardHeader>
          <CardContent>
            <label className="block border-2 border-dashed border-slate-200 rounded-xl p-8 text-center hover:border-indigo-400 transition-colors cursor-pointer">
              <input type="file" accept=".xlsx,.xls" className="hidden" onChange={handleFile} disabled={busy} />
              {busy ? (
                <div className="space-y-2">
                  <Loader2 className="w-9 h-9 mx-auto text-indigo-500 animate-spin" />
                  <p className="text-slate-600">Reading workbook...</p>
                </div>
              ) : (
                <>
                  <FileSpreadsheet className="w-9 h-9 mx-auto text-slate-400 mb-2" />
                  <p className="text-slate-600 font-medium">Click to select the .xlsx file</p>
                  <p className="text-slate-400 text-sm mt-1">Rows are validated first — nothing is saved until you confirm</p>
                </>
              )}
            </label>
            {fileError && <p className="text-sm text-red-600 mt-3">{fileError}</p>}
          </CardContent>
        </Card>
      </div>

      {preview && (
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg">Review before import</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {counts.map((c) => (
                <div key={c.label} className="rounded-lg bg-slate-50 px-3 py-2">
                  <p className="text-xs text-slate-500">{c.label}</p>
                  <p className="text-lg font-semibold text-slate-800">{c.value}</p>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
              Work date{previewDates.length > 1 ? "s" : ""} read:{" "}
              <span className="font-semibold text-slate-800">{previewDates.join(", ") || "—"}</span>
              {previewTimings.length > 0 && (
                <span className="text-slate-500"> · Slot timing {previewTimings.join(", ")}</span>
              )}
            </div>

            {preview.errors.length > 0 && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                <p className="text-sm font-medium text-red-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" />
                  {preview.errors.length} row{preview.errors.length > 1 ? "s" : ""} will be skipped
                </p>
                <ul className="mt-2 space-y-1 text-xs text-red-700 max-h-48 overflow-y-auto">
                  {preview.errors.slice(0, 40).map((err) => (
                    <li key={`${err.line}-${err.id}`}>
                      Line {err.line} ({err.id}): {err.problems.join("; ")}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {preview.warnings.length > 0 && (
              <ul className="space-y-1 text-xs text-amber-700">
                {preview.warnings.slice(0, 20).map((w) => (
                  <li key={`${w.line}-${w.message}`}>Line {w.line}: {w.message}</li>
                ))}
              </ul>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <Button onClick={confirmImport} disabled={busy} className="bg-green-600 hover:bg-green-700">
                {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle className="w-4 h-4 mr-2" />}
                Confirm import
              </Button>
              <Button variant="outline" onClick={() => setPreview(null)} disabled={busy}>
                <X className="w-4 h-4 mr-2" />
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {summary && (
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-green-700">
              <CheckCircle className="w-5 h-5" />
              Import Complete
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {saved.map((row) => (
                <div key={row.label} className="rounded-lg bg-slate-50 px-3 py-2">
                  <p className="text-xs text-slate-500">{row.label}</p>
                  <p className="text-sm font-semibold text-slate-800">
                    {row.value.created} new
                    {row.value.updated > 0 && <span className="text-indigo-600"> · {row.value.updated} updated</span>}
                    {row.value.skipped > 0 && <span className="text-slate-500"> · {row.value.skipped} unchanged</span>}
                  </p>
                </div>
              ))}
            </div>
            {summary.errors.length > 0 && (
              <p className="text-xs text-red-600">{summary.errors.length} row(s) were skipped — see the review list above.</p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}