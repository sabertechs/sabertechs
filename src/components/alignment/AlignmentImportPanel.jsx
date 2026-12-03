import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, CheckCircle, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { fetchAllRecords } from "@/lib/paginatedFetch";
import {
  downloadAlignmentTemplate,
  parseAlignmentWorkbook,
  buildSlotRecords,
  buildFreelancerRecords,
  buildAvailabilityRecords,
  buildSupervisorRecords,
  buildAssignmentRecords,
  buildCentreRecords,
} from "@/lib/alignmentTemplate";

const CHUNK = 200;
// Ids are compared case-insensitively: sheets are upper-cased on read, while
// existing records may hold lower-case ids (e.g. email-based freelancer ids).
const upper = (v) => String(v ?? "").trim().toUpperCase();

export default function AlignmentImportPanel({ onImported }) {
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState(null);
  const [errors, setErrors] = useState([]);

  const runImport = async (file) => {
    setBusy(true);
    setSummary(null);
    setErrors([]);
    try {
      const { sheets, missing } = await parseAlignmentWorkbook(file);

      // Existing keys per entity, so re-uploads never duplicate rows.
      const [centres, freelancers, slots, supervisors, availability, assignments] = await Promise.all([
        fetchAllRecords(base44.entities.CentreMaster),
        fetchAllRecords(base44.entities.AlignmentFreelancer),
        fetchAllRecords(base44.entities.WorkSlot),
        fetchAllRecords(base44.entities.SlotSupervisor),
        fetchAllRecords(base44.entities.SlotAvailability),
        fetchAllRecords(base44.entities.SlotAssignment),
      ]);
      const keys = {
        CentreMaster: new Set(centres.map((r) => r.record_key)),
        AlignmentFreelancer: new Set(freelancers.map((r) => r.record_key)),
        WorkSlot: new Set(slots.map((r) => r.record_key)),
        SlotSupervisor: new Set(supervisors.map((r) => r.record_key)),
        SlotAvailability: new Set(availability.map((r) => r.record_key)),
        SlotAssignment: new Set(assignments.map((r) => r.record_key)),
      };

      const allErrors = [];
      const result = {};

      const save = async (entity, records) => {
        let created = 0;
        let skipped = 0;
        const fresh = [];
        records.forEach((rec) => {
          if (keys[entity].has(rec.record_key)) skipped += 1;
          else {
            keys[entity].add(rec.record_key);
            fresh.push(rec);
          }
        });
        for (let i = 0; i < fresh.length; i += CHUNK) {
          await base44.entities[entity].bulkCreate(fresh.slice(i, i + CHUNK));
          created += fresh.slice(i, i + CHUNK).length;
        }
        result[entity] = { created, skipped };
      };

      // 1. Centres and freelancers first — the other sheets reference them.
      const centreBuild = buildCentreRecords(sheets.Centre_Master);
      allErrors.push(...centreBuild.errors);
      await save("CentreMaster", centreBuild.records);

      const freelancerBuild = buildFreelancerRecords(sheets.Freelancer_Master);
      allErrors.push(...freelancerBuild.errors);
      await save("AlignmentFreelancer", freelancerBuild.records);

      // 2. Slots, then supervisors.
      const slotBuild = buildSlotRecords(sheets.Project_Slots);
      allErrors.push(...slotBuild.errors);
      await save("WorkSlot", slotBuild.records);

      const refs = {
        freelancers: new Set([
          ...freelancers.map((r) => upper(r.freelancer_id)),
          ...freelancerBuild.records.map((r) => r.freelancer_id),
        ]),
        centres: new Set([
          ...centres.map((r) => upper(r.centre_id)),
          ...centreBuild.records.map((r) => r.centre_id),
        ]),
        slots: new Set([
          ...slots.map((r) => `${upper(r.project_id)}|${r.work_date}|${upper(r.slot_code)}`),
          ...slotBuild.records.map((r) => r.record_key),
        ]),
      };

      const supervisorBuild = buildSupervisorRecords(sheets.Supervisor_Selection, refs);
      allErrors.push(...supervisorBuild.errors);
      await save("SlotSupervisor", supervisorBuild.records);

      // 3. Availability and alignment.
      refs.supervisors = new Set([
        ...supervisors.map((r) => `${upper(r.project_id)}|${upper(r.supervisor_id)}`),
        ...supervisorBuild.records.map((r) => r.record_key),
      ]);

      // Predefined supervisor per project, used when an alignment row leaves
      // Supervisor_ID blank. A project with several active supervisors is
      // ambiguous ("__multiple__"), so those rows must name one explicitly.
      const predefined = {};
      const markPredefined = (projectId, supervisorId) => {
        if (!projectId || !supervisorId) return;
        if (!predefined[projectId]) predefined[projectId] = supervisorId;
        else if (predefined[projectId] !== supervisorId) predefined[projectId] = "__multiple__";
      };
      supervisors
        .filter((s) => s.supervisor_status !== "Inactive")
        .forEach((s) => markPredefined(upper(s.project_id), upper(s.supervisor_id)));
      supervisorBuild.records
        .filter((s) => s.supervisor_status !== "Inactive")
        .forEach((s) => markPredefined(s.project_id, s.supervisor_id));
      refs.predefinedSupervisor = predefined;

      const availabilityBuild = buildAvailabilityRecords(sheets.Availability, refs);
      allErrors.push(...availabilityBuild.errors);
      await save("SlotAvailability", availabilityBuild.records);

      const assignmentBuild = buildAssignmentRecords(sheets.Initial_Alignment, refs);
      allErrors.push(...assignmentBuild.errors);
      await save("SlotAssignment", assignmentBuild.records);

      setSummary({ result, missing });
      setErrors(allErrors);
      onImported?.();
    } finally {
      setBusy(false);
    }
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) runImport(file);
  };

  const rows = summary
    ? [
        { label: "Centres", value: summary.result.CentreMaster },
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
              Phase 1 Alignment Template
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-slate-600">
              The workbook has six data sheets: project slots, freelancer master, availability,
              supervisor selection, initial alignment and centre master — plus a Read Me sheet.
            </p>
            <Button onClick={downloadAlignmentTemplate} className="w-full bg-indigo-600 hover:bg-indigo-700">
              <Download className="w-4 h-4 mr-2" />
              Download Excel Template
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
              <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleFile} disabled={busy} />
              {busy ? (
                <div className="space-y-2">
                  <Loader2 className="w-9 h-9 mx-auto text-indigo-500 animate-spin" />
                  <p className="text-slate-600">Importing workbook...</p>
                </div>
              ) : (
                <>
                  <FileSpreadsheet className="w-9 h-9 mx-auto text-slate-400 mb-2" />
                  <p className="text-slate-600 font-medium">Click to select the .xlsx file</p>
                  <p className="text-slate-400 text-sm mt-1">Existing rows are skipped, never duplicated</p>
                </>
              )}
            </label>
          </CardContent>
        </Card>
      </div>

      {summary && (
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-green-700">
              <CheckCircle className="w-5 h-5" />
              Import Complete
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {rows.map((r) => (
                <div key={r.label} className="bg-slate-50 rounded-lg p-3 text-center">
                  <p className="text-lg font-bold text-slate-800">{r.value?.created ?? 0}</p>
                  <p className="text-xs text-slate-600">{r.label} added</p>
                  <p className="text-xs text-slate-400">{r.value?.skipped ?? 0} skipped</p>
                </div>
              ))}
            </div>
            {summary.missing.length > 0 && (
              <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                Sheets not found in the file: {summary.missing.join(", ")}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {errors.length > 0 && (
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-red-600">
              <AlertCircle className="w-5 h-5" />
              Rejected Rows ({errors.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="max-h-72 overflow-y-auto space-y-2">
              {errors.slice(0, 50).map((err, idx) => (
                <div key={idx} className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <Badge variant="outline" className="text-red-600 border-red-300">
                      {err.sheet} · line {err.line}
                    </Badge>
                    <span className="font-medium text-slate-800">{err.id}</span>
                  </div>
                  <p className="text-red-700 text-xs">{err.problems.join(", ")}</p>
                </div>
              ))}
              {errors.length > 50 && (
                <p className="text-center text-slate-500 text-sm py-2">... and {errors.length - 50} more</p>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}