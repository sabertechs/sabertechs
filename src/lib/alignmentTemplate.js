import * as XLSX from "xlsx";
import { parseSpreadsheetDate } from "@/lib/spreadsheetDateUtils";

// ── SaberTechs Phase 1 Standard Alignment Template ──────────────────────────
// One workbook, one data sheet: one row = one freelancer assigned to one
// project slot. Everything the app stores is derived from these rows.
export const ALIGNMENT_SHEET = "Alignment_Data";

export const ALIGNMENT_COLUMNS = [
  "Project_Code",
  "Project_Name",
  "Work_Date",
  "Slot_Code",
  "Slot_Name",
  "Start_Time",
  "End_Time",
  "Drive_Timing",
  "Login_Time",
  "Freelancer_Name",
  "Freelancer_Email",
  "Freelancer_Phone",
  "Project_Login_ID",
  "Supervisor_Name",
  "Supervisor_Email",
  "Supervisor_Phone",
  "SME_Name",
  "SME_Email",
  "Availability_Status",
  "Availability_Reason",
  "Attendance_Status",
  "Replacement_For_Email",
  "Notes",
];

export const READ_ME_ROWS = [
  ["Purpose", "Use this standardized workbook for Phase 1 project alignment uploads. Upload only this template format."],
  ["Workbook structure", "Fill the Alignment_Data sheet. One row represents one freelancer assigned to one project slot."],
  ["Project identity", "Project_Code must be stable and consistent. Project_Name is the readable project/client name."],
  ["Slot identity", "Use S1, S2 or S3 in Slot_Code. Slot_Name can be Morning, Afternoon, Evening, etc."],
  ["Date format", "Enter Work_Date as a normal calendar date (DD-MM-YYYY, for example 06-12-2026). The date you type is used exactly as written — it is never shifted to another day."],
  ["Timing", "Enter Start_Time, End_Time and Login_Time in 24-hour HH:MM format (09:00, 14:30). AM/PM entries such as 09:00 AM or 02:30 PM are also accepted and converted automatically. Drive_Timing is an optional readable session window."],
  ["Freelancer identity", "Freelancer_Email and Freelancer_Phone are identity fields. At least one must be provided. If both are provided, use email as primary and phone as secondary validation. Do not invent a Freelancer_ID or Work_Type."],
  ["Phone format", "Enter a 10-digit mobile number. Format the cell as text if Excel removes leading digits."],
  ["Project login", "Project_Login_ID is the project-specific Mercer/login identifier used for OTP matching. It is separate from Freelancer_Email."],
  ["Supervisor", "Supervisor_Email identifies the supervisor account. Supervisor assignment is project/slot-specific, not a permanent employee designation."],
  ["SME identity", "SME_Name is the readable SME name for the slot. SME_Email is that SME's app login email and is optional, but fill it so the SME Workspace shows the supervisors aligned to them."],
  ["Availability values", "Use exactly: Confirmed, Not Available, Not Responded."],
  ["Attendance values", "Use Present, Absent or Half Day. Leave blank when attendance has not yet been recorded. Blank means Not Marked, not Absent."],
  ["Replacement", "For a replacement assignment, enter the original freelancer email in Replacement_For_Email. For a normal assignment leave it blank."],
  ["Duplicate rows", "Use one row per freelancer per project/date/slot. If a freelancer works multiple slots, create one row for each slot."],
  ["Import safety", "The app should validate and preview rows before import. Do not import until the Admin confirms. Locked assignments must not be silently overwritten."],
  ["Example row", "The first row in Alignment_Data is illustrative only. Replace or delete it before uploading."],
  ["Current Phase 1 scope", "All freelancers are treated as online. Work_Type, Centre_Master and a separate Freelancer_ID are not required for this phase."],
];

// Today's calendar date on the user's own clock (IST for our teams), so the
// sample row never carries a stale date.
const todayCalendar = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const SAMPLE_ROW = {
  Project_Code: "PROJECT001",
  Project_Name: "Example Project",
  Work_Date: todayCalendar(),
  Slot_Code: "S1",
  Slot_Name: "Morning",
  Start_Time: "09:00",
  End_Time: "12:00",
  Drive_Timing: "09:00 AM - 12:00 PM",
  Login_Time: "08:30",
  Freelancer_Name: "Example Freelancer",
  Freelancer_Email: "freelancer@example.com",
  Freelancer_Phone: "9876543210",
  Project_Login_ID: "project.login@example.com",
  Supervisor_Name: "Example Supervisor",
  Supervisor_Email: "supervisor@example.com",
  Supervisor_Phone: "9876543211",
  SME_Name: "Example SME",
  SME_Email: "sme@example.com",
  Availability_Status: "Confirmed",
  Availability_Reason: "",
  Attendance_Status: "",
  Replacement_For_Email: "",
  Notes: "Example row only: replace or delete before upload",
};

/** Download the standard Phase 1 alignment workbook. */
export function downloadAlignmentTemplate() {
  const wb = XLSX.utils.book_new();

  const data = XLSX.utils.json_to_sheet([SAMPLE_ROW], { header: ALIGNMENT_COLUMNS });
  data["!cols"] = ALIGNMENT_COLUMNS.map((col) => ({ wch: Math.max(col.length + 2, 16) }));

  // Show the sample Work_Date as DD-MM-YYYY (06-12-2026). Written as text so
  // the sample can never drift a day; the importer reads this format directly.
  const workDateAddr = XLSX.utils.encode_cell({ r: 1, c: ALIGNMENT_COLUMNS.indexOf("Work_Date") });
  const [y, m, d] = SAMPLE_ROW.Work_Date.split("-");
  data[workDateAddr] = { t: "s", v: `${d}-${m}-${y}` };
  XLSX.utils.book_append_sheet(wb, data, ALIGNMENT_SHEET);

  const readMe = XLSX.utils.aoa_to_sheet([
    ["SaberTechs Phase 1 Standard Alignment Template", ""],
    ...READ_ME_ROWS,
  ]);
  readMe["!cols"] = [{ wch: 24 }, { wch: 110 }];
  XLSX.utils.book_append_sheet(wb, readMe, "Read_Me");

  XLSX.writeFile(wb, "SaberTechs_Phase1_Standard_Alignment_Template.xlsx");
}

/** Read the Alignment_Data sheet out of an uploaded workbook. */
export async function parseAlignmentWorkbook(file) {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });
  const ws = wb.Sheets[ALIGNMENT_SHEET];
  if (!ws) return { rows: [], isStandard: false };
  const rows = XLSX.utils.sheet_to_json(ws, { defval: "", raw: true });
  return { rows, isStandard: true };
}

// ── Normalizers ─────────────────────────────────────────────────────────────
const text = (v) => String(v ?? "").trim();
const lower = (v) => text(v).toLowerCase();
const upper = (v) => text(v).toUpperCase();
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

function parseDate(value) {
  const res = parseSpreadsheetDate(value);
  return res.ok ? res.value : null;
}

function parseTime(value) {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    // Excel time cells are read into a Date built in the browser's local time,
    // so the local clock values are the ones written in the sheet. Using UTC
    // getters shifted every imported time by the browser's offset (IST 12:38
    // became 07:08).
    return `${String(value.getHours()).padStart(2, "0")}:${String(value.getMinutes()).padStart(2, "0")}`;
  }
  const num = Number(value);
  if (!isNaN(num) && num >= 0 && num < 1) {
    const totalMinutes = Math.round(num * 24 * 60);
    return `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}`;
  }
  // 24-hour HH:MM is the standard; AM/PM entries are converted so a PM time is
  // never read as its morning equivalent.
  const m = text(value).match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i);
  if (!m) return null;
  let hours = Number(m[1]);
  const minutes = Number(m[2]);
  const suffix = (m[3] || "").toLowerCase();
  if (minutes > 59) return null;
  if (suffix) {
    if (hours < 1 || hours > 12) return null;
    if (suffix === "pm" && hours !== 12) hours += 12;
    if (suffix === "am" && hours === 12) hours = 0;
  }
  if (hours > 23) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function normalizeMobile(raw) {
  let digits = text(raw).replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

function normalizeAvailability(raw) {
  const v = lower(raw).replace(/[\s_-]+/g, "");
  if (!v) return null;
  if (["confirmed", "available", "yes"].includes(v)) return "Available";
  if (["notavailable", "unavailable", "no"].includes(v)) return "Unavailable";
  if (["notresponded", "noresponse", "pending"].includes(v)) return "Not_Responded";
  return "INVALID";
}

function normalizeAttendance(raw) {
  const v = lower(raw).replace(/[\s_-]+/g, "");
  if (!v) return null;
  if (v === "present") return "present";
  if (v === "absent") return "absent";
  if (["halfday", "half"].includes(v)) return "half_day";
  return "INVALID";
}

// ── Preview builder ─────────────────────────────────────────────────────────
// Validates every row and turns the sheet into entity records without writing
// anything, so an Admin can review before confirming the import.
export function buildAlignmentPreview(rows) {
  const errors = [];
  const warnings = [];
  const slots = new Map();
  const freelancers = new Map();
  const supervisors = new Map();
  const availability = new Map();
  const assignments = new Map();
  const attendance = new Map();
  const mappings = new Map();
  const seen = new Set();

  const addFreelancer = (id, name, email, mobile) => {
    if (!id) return;
    const existing = freelancers.get(id);
    if (!existing) {
      freelancers.set(id, {
        freelancer_id: id,
        full_name: name || email.split("@")[0] || id,
        email,
        mobile,
        work_type: "online",
        status: "Active",
        record_key: id,
      });
      return;
    }
    if (!existing.full_name && name) existing.full_name = name;
    if (!existing.email && email) existing.email = email;
    if (!existing.mobile && mobile) existing.mobile = mobile;
  };

  rows.forEach((row, idx) => {
    const line = idx + 2;
    const project_id = upper(row.Project_Code);
    const work_date = parseDate(row.Work_Date);
    const slot_code = upper(row.Slot_Code);
    const supervisorEmail = lower(row.Supervisor_Email);
    const freelancerEmail = lower(row.Freelancer_Email);
    const smeEmail = lower(row.SME_Email);
    const phone = normalizeMobile(row.Freelancer_Phone);
    const availabilityValue = normalizeAvailability(row.Availability_Status);
    const attendanceValue = normalizeAttendance(row.Attendance_Status);
    const replacementFor = lower(row.Replacement_For_Email);
    const start_time = parseTime(row.Start_Time);
    const end_time = parseTime(row.End_Time);
    const login_time = parseTime(row.Login_Time);
    const problems = [];

    if (!project_id) problems.push("Project_Code is required");
    if (!work_date) problems.push("Work_Date is invalid or missing");
    if (!slot_code) problems.push("Slot_Code is required");
    if (!supervisorEmail) problems.push("Supervisor_Email is required");
    else if (!isEmail(supervisorEmail)) problems.push("Supervisor_Email is not a valid email");
    if (!freelancerEmail && !phone) problems.push("Freelancer_Email or Freelancer_Phone is required");
    if (freelancerEmail && !isEmail(freelancerEmail)) problems.push("Freelancer_Email is not a valid email");
    if (smeEmail && !isEmail(smeEmail)) problems.push("SME_Email is not a valid email");
    if (phone && phone.length !== 10) problems.push("Freelancer_Phone must be a 10-digit number");
    if (availabilityValue === "INVALID") problems.push("Availability_Status must be Confirmed, Not Available or Not Responded");
    if (attendanceValue === "INVALID") problems.push("Attendance_Status must be Present, Absent or Half Day");
    if (replacementFor && !isEmail(replacementFor)) problems.push("Replacement_For_Email is not a valid email");
    if (text(row.Start_Time) && !start_time) problems.push("Start_Time must be HH:MM (24-hour)");
    if (text(row.End_Time) && !end_time) problems.push("End_Time must be HH:MM (24-hour)");
    if (text(row.Login_Time) && !login_time) problems.push("Login_Time must be HH:MM (24-hour)");

    if (problems.length) {
      errors.push({ line, id: freelancerEmail || phone || "—", problems });
      return;
    }

    const freelancer_id = freelancerEmail || phone;
    const record_key = `${project_id}|${work_date}|${slot_code}|${freelancer_id}`;

    if (seen.has(record_key)) {
      warnings.push({ line, message: `Duplicate row for ${freelancer_id} in ${project_id} / ${slot_code} — skipped` });
      return;
    }
    seen.add(record_key);

    // Slot (one record per project/date/slot).
    const slotKey = `${project_id}|${work_date}|${slot_code}`;
    if (!slots.has(slotKey)) {
      slots.set(slotKey, {
        project_id,
        work_date,
        slot_code,
        slot_name: text(row.Slot_Name),
        start_time: start_time || "",
        end_time: end_time || "",
        drive_timing: text(row.Drive_Timing),
        login_time: login_time || "",
        work_mode: "online",
        record_key: slotKey,
      });
    }

    // Freelancer and supervisor both live in the alignment freelancer master.
    addFreelancer(freelancer_id, text(row.Freelancer_Name), freelancerEmail, phone);
    addFreelancer(supervisorEmail, text(row.Supervisor_Name), supervisorEmail, normalizeMobile(row.Supervisor_Phone));

    const supKey = `${project_id}|${supervisorEmail}`;
    if (!supervisors.has(supKey)) {
      supervisors.set(supKey, {
        project_id,
        supervisor_id: supervisorEmail,
        supervisor_mode: "online",
        supervisor_status: "Active",
        record_key: supKey,
      });
    }

    if (availabilityValue) {
      availability.set(record_key, {
        project_id,
        work_date,
        slot_code,
        freelancer_id,
        availability: availabilityValue,
        work_mode: "online",
        centre_id: "",
        remarks: text(row.Availability_Reason),
        record_key,
      });
    }

    assignments.set(record_key, {
      project_id,
      work_date,
      slot_code,
      freelancer_id,
      supervisor_id: supervisorEmail,
      work_mode: "online",
      centre_id: "",
      lock_assignment: false,
      project_login_id: text(row.Project_Login_ID),
      sme_name: text(row.SME_Name),
      sme_email: smeEmail,
      replacement_for_email: replacementFor,
      notes: text(row.Notes),
      record_key,
    });

    if (attendanceValue) {
      attendance.set(record_key, {
        project_id,
        work_date,
        slot_code,
        freelancer_id,
        freelancer_name: text(row.Freelancer_Name) || freelancer_id,
        freelancer_email: freelancerEmail,
        supervisor_id: supervisorEmail,
        supervisor_email: supervisorEmail,
        status: attendanceValue,
        marked_by: "Excel import",
        marked_at: new Date().toISOString(),
        notes: text(row.Notes),
        record_key,
      });
    }

    const loginId = lower(row.Project_Login_ID);
    if (loginId) {
      const mapKey = `${project_id}|${loginId}`;
      mappings.set(mapKey, {
        freelancer_id: freelancer_id,
        freelancer_name: text(row.Freelancer_Name) || freelancer_id,
        project_id,
        project_login_email: loginId,
        account_status: "Active",
        record_key: mapKey,
      });
    }
  });

  return {
    rowCount: rows.length,
    slots: [...slots.values()],
    freelancers: [...freelancers.values()],
    supervisors: [...supervisors.values()],
    availability: [...availability.values()],
    assignments: [...assignments.values()],
    attendance: [...attendance.values()],
    mappings: [...mappings.values()],
    errors,
    warnings,
  };
}