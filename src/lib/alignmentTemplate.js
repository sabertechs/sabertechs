import * as XLSX from "xlsx";
import { parseSpreadsheetDate } from "@/lib/spreadsheetDateUtils";

// ── Sheet definitions ───────────────────────────────────────────────────────
// Each sheet maps 1:1 to a Base44 entity. Freelancer_Master and Centre_Master
// are masters; the other sheets reference them by stable ID.
export const ALIGNMENT_SHEETS = [
  {
    sheet: "Project_Slots",
    entity: "WorkSlot",
    label: "Project Slots",
    columns: ["Project_ID", "Work_Date", "Slot_Code", "Slot_Name", "Start_Time", "End_Time", "Work_Mode"],
  },
  {
    sheet: "Freelancer_Master",
    entity: "AlignmentFreelancer",
    label: "Freelancers",
    columns: ["Freelancer_ID", "Full_Name", "Email", "Mobile", "Work_Type", "Default_Centre_ID", "Status"],
  },
  {
    sheet: "Availability",
    entity: "SlotAvailability",
    label: "Availability",
    columns: ["Project_ID", "Work_Date", "Slot_Code", "Freelancer_ID", "Availability", "Work_Mode", "Centre_ID", "Remarks"],
  },
  {
    sheet: "Supervisor_Selection",
    entity: "SlotSupervisor",
    label: "Supervisors",
    columns: ["Project_ID", "Supervisor_ID", "Supervisor_Mode", "Max_Team_Size", "Can_Work_As_Freelancer", "Supervisor_Status", "Notes"],
  },
  {
    sheet: "Initial_Alignment",
    entity: "SlotAssignment",
    label: "Initial Alignment",
    columns: ["Project_ID", "Work_Date", "Slot_Code", "Freelancer_ID", "Supervisor_ID", "Work_Mode", "Centre_ID", "Lock_Assignment"],
  },
  {
    sheet: "Centre_Master",
    entity: "CentreMaster",
    label: "Centres",
    columns: ["Centre_ID", "Centre_Name", "Address", "Status"],
  },
];

export const READ_ME_ROWS = [
  ["Purpose", "Import project slots, freelancer availability, admin-selected supervisors and initial alignment."],
  ["Sample data", "All sample rows are illustrative. Replace them with real project data before upload."],
  ["Stable IDs", "Freelancer_ID and Supervisor_ID must match existing SaberTechs freelancer records. Names are not matching keys."],
  ["Upload sequence", "Complete Project_Slots, Freelancer_Master, Availability, Supervisor_Selection, optional Initial_Alignment, and Centre_Master when centre work is used."],
  ["Availability", "Allowed values: Available, Unavailable, Not_Responded. Only Available is eligible for allocation."],
  ["Work_Mode", "Allowed values: Online, Centre, Both."],
  ["Duplicates", "Re-uploading a row with the same project, date, slot and freelancer is skipped, not duplicated."],
];

// ── Sample rows (mirror of the Phase 1 alignment template) ──────────────────
const SAMPLE = {
  Project_Slots: [
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S1", Slot_Name: "Morning", Start_Time: "08:00", End_Time: "12:00", Work_Mode: "Online" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S2", Slot_Name: "Midday", Start_Time: "11:00", End_Time: "15:00", Work_Mode: "Centre" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S3", Slot_Name: "Evening", Start_Time: "16:00", End_Time: "20:00", Work_Mode: "Both" },
  ],
  Freelancer_Master: [
    { Freelancer_ID: "FR1001", Full_Name: "Rahul Sharma", Email: "rahul.sample@example.com", Mobile: "9800001001", Work_Type: "Both", Default_Centre_ID: "", Status: "Active" },
    { Freelancer_ID: "FR1002", Full_Name: "Neha Verma", Email: "neha.sample@example.com", Mobile: "9800001002", Work_Type: "Online", Default_Centre_ID: "", Status: "Active" },
    { Freelancer_ID: "FR1003", Full_Name: "Aman Singh", Email: "aman.sample@example.com", Mobile: "9800001003", Work_Type: "Centre", Default_Centre_ID: "DEL001", Status: "Active" },
    { Freelancer_ID: "FR1004", Full_Name: "Simran Kaur", Email: "simran.sample@example.com", Mobile: "9800001004", Work_Type: "Both", Default_Centre_ID: "DEL001", Status: "Active" },
    { Freelancer_ID: "FR1005", Full_Name: "Karan Mehta", Email: "karan.sample@example.com", Mobile: "9800001005", Work_Type: "Online", Default_Centre_ID: "", Status: "Active" },
    { Freelancer_ID: "FR1006", Full_Name: "Priya Nair", Email: "priya.sample@example.com", Mobile: "9800001006", Work_Type: "Online", Default_Centre_ID: "", Status: "Active" },
    { Freelancer_ID: "FR1007", Full_Name: "Arjun Patel", Email: "arjun.sample@example.com", Mobile: "9800001007", Work_Type: "Both", Default_Centre_ID: "", Status: "Active" },
    { Freelancer_ID: "FR1008", Full_Name: "Divya Rao", Email: "divya.sample@example.com", Mobile: "9800001008", Work_Type: "Online", Default_Centre_ID: "", Status: "Active" },
    { Freelancer_ID: "FR1009", Full_Name: "Vikram Joshi", Email: "vikram.sample@example.com", Mobile: "9800001009", Work_Type: "Centre", Default_Centre_ID: "DEL001", Status: "Active" },
    { Freelancer_ID: "FR1010", Full_Name: "Sneha Gupta", Email: "sneha.sample@example.com", Mobile: "9800001010", Work_Type: "Both", Default_Centre_ID: "DEL001", Status: "Active" },
  ],
  Availability: [
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S1", Freelancer_ID: "FR1001", Availability: "Available", Work_Mode: "Online", Centre_ID: "", Remarks: "Supervisor candidate" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S1", Freelancer_ID: "FR1002", Availability: "Available", Work_Mode: "Online", Centre_ID: "", Remarks: "" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S1", Freelancer_ID: "FR1005", Availability: "Available", Work_Mode: "Online", Centre_ID: "", Remarks: "" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S1", Freelancer_ID: "FR1007", Availability: "Available", Work_Mode: "Online", Centre_ID: "", Remarks: "" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S1", Freelancer_ID: "FR1008", Availability: "Not_Responded", Work_Mode: "Online", Centre_ID: "", Remarks: "Not eligible until confirmed" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S2", Freelancer_ID: "FR1003", Availability: "Available", Work_Mode: "Centre", Centre_ID: "DEL001", Remarks: "" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S2", Freelancer_ID: "FR1009", Availability: "Available", Work_Mode: "Centre", Centre_ID: "DEL001", Remarks: "" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S2", Freelancer_ID: "FR1010", Availability: "Not_Responded", Work_Mode: "Centre", Centre_ID: "DEL001", Remarks: "Awaiting confirmation" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S3", Freelancer_ID: "FR1001", Availability: "Available", Work_Mode: "Both", Centre_ID: "", Remarks: "Can supervise S3" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S3", Freelancer_ID: "FR1004", Availability: "Available", Work_Mode: "Both", Centre_ID: "DEL001", Remarks: "" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S3", Freelancer_ID: "FR1007", Availability: "Unavailable", Work_Mode: "Online", Centre_ID: "", Remarks: "Clash with S1" },
  ],
  Supervisor_Selection: [
    { Project_ID: "PR001", Supervisor_ID: "FR1001", Supervisor_Mode: "Both", Max_Team_Size: 10, Can_Work_As_Freelancer: "Yes", Supervisor_Status: "Active", Notes: "Can supervise S1/S3; not during overlapping S2" },
    { Project_ID: "PR001", Supervisor_ID: "FR1004", Supervisor_Mode: "Centre", Max_Team_Size: 10, Can_Work_As_Freelancer: "No", Supervisor_Status: "Active", Notes: "Centre supervisor candidate" },
    { Project_ID: "PR001", Supervisor_ID: "FR1007", Supervisor_Mode: "Online", Max_Team_Size: 10, Can_Work_As_Freelancer: "Yes", Supervisor_Status: "Active", Notes: "Online supervisor candidate" },
  ],
  Initial_Alignment: [
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S1", Freelancer_ID: "FR1002", Supervisor_ID: "FR1001", Work_Mode: "Online", Centre_ID: "", Lock_Assignment: "Yes" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S1", Freelancer_ID: "FR1005", Supervisor_ID: "FR1001", Work_Mode: "Online", Centre_ID: "", Lock_Assignment: "No" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S2", Freelancer_ID: "FR1003", Supervisor_ID: "FR1004", Work_Mode: "Centre", Centre_ID: "DEL001", Lock_Assignment: "Yes" },
    { Project_ID: "PR001", Work_Date: "2026-12-03", Slot_Code: "S3", Freelancer_ID: "FR1009", Supervisor_ID: "FR1004", Work_Mode: "Centre", Centre_ID: "DEL001", Lock_Assignment: "No" },
  ],
  Centre_Master: [
    { Centre_ID: "DEL001", Centre_Name: "Delhi Centre 1", Address: "Sample address, Delhi, India", Status: "Active" },
  ],
};

/** Download the Phase 1 alignment workbook with sample data. */
export function downloadAlignmentTemplate() {
  const wb = XLSX.utils.book_new();
  const readMe = XLSX.utils.aoa_to_sheet([["Section", "Detail"], ...READ_ME_ROWS]);
  XLSX.utils.book_append_sheet(wb, readMe, "00_Read_Me");
  ALIGNMENT_SHEETS.forEach(({ sheet, columns }) => {
    const rows = SAMPLE[sheet] || [];
    const ws = XLSX.utils.json_to_sheet(rows, { header: columns });
    XLSX.utils.book_append_sheet(wb, ws, sheet);
  });
  XLSX.writeFile(wb, "SaberTechs_Phase1_Alignment_Template.xlsx");
}

/** Read every alignment sheet out of an uploaded workbook. */
export async function parseAlignmentWorkbook(file) {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });
  const out = {};
  const missing = [];
  ALIGNMENT_SHEETS.forEach(({ sheet }) => {
    const ws = wb.Sheets[sheet];
    if (!ws) {
      missing.push(sheet);
      out[sheet] = [];
      return;
    }
    out[sheet] = XLSX.utils.sheet_to_json(ws, { defval: "", raw: true });
  });
  return { sheets: out, missing };
}

// ── Normalizers ─────────────────────────────────────────────────────────────
const text = (v) => String(v ?? "").trim();
const upper = (v) => text(v).toUpperCase();

export function normalizeWorkMode(raw) {
  const v = text(raw).toLowerCase().replace(/[\s_-]+/g, "");
  if (["centre", "center", "centrebased", "centerbased"].includes(v)) return "centre";
  if (v === "both") return "both";
  if (v === "online") return "online";
  return null;
}

export function normalizeAvailability(raw) {
  const v = text(raw).toLowerCase().replace(/[\s-]+/g, "_");
  if (v === "available") return "Available";
  if (v === "unavailable") return "Unavailable";
  if (["not_responded", "notresponded", "no_response", "pending"].includes(v)) return "Not_Responded";
  return null;
}

export function normalizeStatus(raw) {
  const v = text(raw).toLowerCase();
  if (v === "active") return "Active";
  if (v === "inactive") return "Inactive";
  return null;
}

function yesNo(raw) {
  const v = text(raw).toLowerCase();
  if (["yes", "y", "true", "1"].includes(v)) return true;
  if (["no", "n", "false", "0"].includes(v)) return false;
  return null;
}

function parseDate(value) {
  const res = parseSpreadsheetDate(value);
  return res.ok ? res.value : null;
}

function parseTime(value) {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    return `${String(value.getUTCHours()).padStart(2, "0")}:${String(value.getUTCMinutes()).padStart(2, "0")}`;
  }
  const num = Number(value);
  if (!isNaN(num) && num >= 0 && num < 1) {
    const totalMinutes = Math.round(num * 24 * 60);
    return `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}`;
  }
  const str = text(value);
  const m = str.match(/^(\d{1,2}):(\d{2})/);
  if (m) return `${m[1].padStart(2, "0")}:${m[2]}`;
  return null;
}

// ── Record builders ─────────────────────────────────────────────────────────
// `refs` holds the ID sets available for cross-sheet validation (existing
// records plus everything parsed from the same file).
export function buildSlotRecords(rows) {
  const records = [];
  const errors = [];
  rows.forEach((row, idx) => {
    const line = idx + 2;
    const project_id = upper(row.Project_ID);
    const work_date = parseDate(row.Work_Date);
    const slot_code = upper(row.Slot_Code);
    const work_mode = normalizeWorkMode(row.Work_Mode);
    const problems = [];
    if (!project_id) problems.push("Project_ID is required");
    if (!work_date) problems.push("Work_Date is invalid or missing");
    if (!slot_code) problems.push("Slot_Code is required");
    if (!work_mode) problems.push("Work_Mode must be Online, Centre or Both");
    if (problems.length) {
      errors.push({ line, sheet: "Project_Slots", id: project_id || "—", problems });
      return;
    }
    records.push({
      project_id,
      work_date,
      slot_code,
      slot_name: text(row.Slot_Name),
      start_time: parseTime(row.Start_Time) || "",
      end_time: parseTime(row.End_Time) || "",
      work_mode,
      record_key: `${project_id}|${work_date}|${slot_code}`,
    });
  });
  return { records, errors };
}

export function buildFreelancerRecords(rows) {
  const records = [];
  const errors = [];
  rows.forEach((row, idx) => {
    const line = idx + 2;
    const freelancer_id = upper(row.Freelancer_ID);
    const work_type = normalizeWorkMode(row.Work_Type);
    const status = normalizeStatus(row.Status) || "Active";
    const problems = [];
    if (!freelancer_id) problems.push("Freelancer_ID is required");
    if (!text(row.Full_Name)) problems.push("Full_Name is required");
    if (!work_type) problems.push("Work_Type must be Online, Centre or Both");
    if (problems.length) {
      errors.push({ line, sheet: "Freelancer_Master", id: freelancer_id || "—", problems });
      return;
    }
    records.push({
      freelancer_id,
      full_name: text(row.Full_Name),
      email: text(row.Email).toLowerCase(),
      mobile: text(row.Mobile).replace(/\D/g, "").slice(-10),
      work_type,
      default_centre_id: upper(row.Default_Centre_ID),
      status,
      record_key: freelancer_id,
    });
  });
  return { records, errors };
}

export function buildAvailabilityRecords(rows, refs) {
  const records = [];
  const errors = [];
  rows.forEach((row, idx) => {
    const line = idx + 2;
    const project_id = upper(row.Project_ID);
    const work_date = parseDate(row.Work_Date);
    const slot_code = upper(row.Slot_Code);
    const freelancer_id = upper(row.Freelancer_ID);
    const availability = normalizeAvailability(row.Availability);
    const work_mode = normalizeWorkMode(row.Work_Mode);
    const centre_id = upper(row.Centre_ID);
    const problems = [];
    if (!project_id) problems.push("Project_ID is required");
    if (!work_date) problems.push("Work_Date is invalid or missing");
    if (!slot_code) problems.push("Slot_Code is required");
    if (!freelancer_id) problems.push("Freelancer_ID is required");
    if (!availability) problems.push("Availability must be Available, Unavailable or Not_Responded");
    if (!work_mode) problems.push("Work_Mode must be Online, Centre or Both");
    if (freelancer_id && refs.freelancers && !refs.freelancers.has(freelancer_id)) {
      problems.push(`Unknown Freelancer_ID ${freelancer_id}`);
    }
    if (project_id && work_date && slot_code && refs.slots && !refs.slots.has(`${project_id}|${work_date}|${slot_code}`)) {
      problems.push(`No matching slot ${project_id}/${work_date}/${slot_code}`);
    }
    if (centre_id && refs.centres && !refs.centres.has(centre_id)) {
      problems.push(`Unknown Centre_ID ${centre_id}`);
    }
    if (problems.length) {
      errors.push({ line, sheet: "Availability", id: freelancer_id || "—", problems });
      return;
    }
    records.push({
      project_id,
      work_date,
      slot_code,
      freelancer_id,
      availability,
      work_mode,
      centre_id,
      remarks: text(row.Remarks),
      record_key: `${project_id}|${work_date}|${slot_code}|${freelancer_id}`,
    });
  });
  return { records, errors };
}

export function buildSupervisorRecords(rows, refs) {
  const records = [];
  const errors = [];
  rows.forEach((row, idx) => {
    const line = idx + 2;
    const project_id = upper(row.Project_ID);
    const supervisor_id = upper(row.Supervisor_ID);
    const supervisor_mode = normalizeWorkMode(row.Supervisor_Mode);
    const canFreelance = yesNo(row.Can_Work_As_Freelancer);
    const maxTeam = Number(row.Max_Team_Size);
    const problems = [];
    if (!project_id) problems.push("Project_ID is required");
    if (!supervisor_id) problems.push("Supervisor_ID is required");
    if (!supervisor_mode) problems.push("Supervisor_Mode must be Online, Centre or Both");
    if (row.Max_Team_Size !== "" && (isNaN(maxTeam) || maxTeam <= 0)) problems.push("Max_Team_Size must be a positive number");
    if (canFreelance === null) problems.push("Can_Work_As_Freelancer must be Yes or No");
    if (supervisor_id && refs.freelancers && !refs.freelancers.has(supervisor_id)) {
      problems.push(`Unknown Supervisor_ID ${supervisor_id}`);
    }
    if (problems.length) {
      errors.push({ line, sheet: "Supervisor_Selection", id: supervisor_id || "—", problems });
      return;
    }
    records.push({
      project_id,
      supervisor_id,
      supervisor_mode,
      max_team_size: isNaN(maxTeam) ? 0 : maxTeam,
      can_work_as_freelancer: canFreelance === true,
      supervisor_status: normalizeStatus(row.Supervisor_Status) || "Active",
      notes: text(row.Notes),
      record_key: `${project_id}|${supervisor_id}`,
    });
  });
  return { records, errors };
}

export function buildAssignmentRecords(rows, refs) {
  const records = [];
  const errors = [];
  rows.forEach((row, idx) => {
    const line = idx + 2;
    const project_id = upper(row.Project_ID);
    const work_date = parseDate(row.Work_Date);
    const slot_code = upper(row.Slot_Code);
    const freelancer_id = upper(row.Freelancer_ID);
    // Supervisor is predefined per project — a blank cell inherits it.
    const providedSupervisor = upper(row.Supervisor_ID);
    const predefined = refs.predefinedSupervisor?.[project_id];
    const supervisor_id =
      providedSupervisor || (predefined && predefined !== "__multiple__" ? predefined : "");
    const work_mode = normalizeWorkMode(row.Work_Mode);
    const centre_id = upper(row.Centre_ID);
    const locked = yesNo(row.Lock_Assignment);
    const problems = [];
    if (!project_id) problems.push("Project_ID is required");
    if (!supervisor_id) {
      problems.push("Supervisor_ID is required (project has no single predefined supervisor)");
    }
    if (!work_date) problems.push("Work_Date is invalid or missing");
    if (!slot_code) problems.push("Slot_Code is required");
    if (!freelancer_id) problems.push("Freelancer_ID is required");
    if (!work_mode) problems.push("Work_Mode must be Online, Centre or Both");
    if (locked === null) problems.push("Lock_Assignment must be Yes or No");
    if (freelancer_id && refs.freelancers && !refs.freelancers.has(freelancer_id)) {
      problems.push(`Unknown Freelancer_ID ${freelancer_id}`);
    }
    if (supervisor_id && refs.supervisors && !refs.supervisors.has(`${project_id}|${supervisor_id}`)) {
      problems.push(`Supervisor ${supervisor_id} is not selected for ${project_id}`);
    }
    if (centre_id && refs.centres && !refs.centres.has(centre_id)) {
      problems.push(`Unknown Centre_ID ${centre_id}`);
    }
    if (problems.length) {
      errors.push({ line, sheet: "Initial_Alignment", id: freelancer_id || "—", problems });
      return;
    }
    records.push({
      project_id,
      work_date,
      slot_code,
      freelancer_id,
      supervisor_id,
      work_mode,
      centre_id,
      lock_assignment: locked === true,
      record_key: `${project_id}|${work_date}|${slot_code}|${freelancer_id}`,
    });
  });
  return { records, errors };
}

export function buildCentreRecords(rows) {
  const records = [];
  const errors = [];
  rows.forEach((row, idx) => {
    const line = idx + 2;
    const centre_id = upper(row.Centre_ID);
    const problems = [];
    if (!centre_id) problems.push("Centre_ID is required");
    if (!text(row.Centre_Name)) problems.push("Centre_Name is required");
    if (problems.length) {
      errors.push({ line, sheet: "Centre_Master", id: centre_id || "—", problems });
      return;
    }
    records.push({
      centre_id,
      centre_name: text(row.Centre_Name),
      address: text(row.Address),
      status: normalizeStatus(row.Status) || "Active",
      record_key: centre_id,
    });
  });
  return { records, errors };
}