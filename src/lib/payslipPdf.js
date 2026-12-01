import { jsPDF } from "jspdf";
import { base44 } from "@/api/base44Client";

const LOGO_URL = "https://base44.app/api/apps/6925679300b99789588899b7/files/mp/public/6925679300b99789588899b7/7d35370a958c3071b173fc1191e07901_saber-logo.png";
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];

const fmt = (n) => Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

const loadLogo = async () => {
  try {
    const res = await fetch(LOGO_URL);
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });
  } catch (_) {
    return null;
  }
};

const fmtDate = (d) => {
  if (!d) return "-";
  const [y, m, day] = String(d).slice(0, 10).split("-");
  if (!y || !m || !day) return String(d);
  return `${day}/${MONTH_NAMES[parseInt(m, 10) - 1].slice(0, 3)}/${y}`;
};

// Draws one bordered cell with text (align: 'left' | 'center' | 'right')
const cell = (doc, x, y, w, h, text, { align = "left", bold = false, size = 8.5 } = {}) => {
  doc.setDrawColor(0); doc.setLineWidth(0.25);
  doc.rect(x, y, w, h);
  doc.setFont("helvetica", bold ? "bold" : "normal");
  doc.setFontSize(size);
  const ty = y + h / 2 + 1.1;
  if (align === "center") doc.text(String(text), x + w / 2, ty, { align: "center" });
  else if (align === "right") doc.text(String(text), x + w - 1.5, ty, { align: "right" });
  else doc.text(String(text), x + 1.5, ty);
};

const sectionBar = (doc, y, text, pageW, margin) => {
  doc.setDrawColor(0); doc.setLineWidth(0.3);
  doc.line(margin, y, pageW - margin, y);
  doc.line(margin, y + 6, pageW - margin, y + 6);
  doc.setFont("helvetica", "bold"); doc.setFontSize(10);
  doc.text(text, pageW / 2, y + 4.4, { align: "center" });
};

// Table of Category / (Rs.) rows with a Total row. Returns nothing.
const table = (doc, x, y, w, title, rows, totalValue, rowCount) => {
  const h = 5.5;
  const catW = w * 0.62;
  cell(doc, x, y, w, h, title, { bold: true });
  cell(doc, x, y + h, w, h, "");
  cell(doc, x, y + h * 2, catW, h, "Category", { align: "center", bold: true });
  cell(doc, x + catW, y + h * 2, w - catW, h, "(Rs.)", { align: "center", bold: true });
  for (let i = 0; i < rowCount; i++) {
    const r = rows[i];
    cell(doc, x, y + h * (3 + i), catW, h, r ? r[0] : "");
    cell(doc, x + catW, y + h * (3 + i), w - catW, h, r ? fmt(r[1]) : "", { align: "right" });
  }
  cell(doc, x, y + h * (3 + rowCount), catW, h, "Total", { align: "center", bold: true });
  cell(doc, x + catW, y + h * (3 + rowCount), w - catW, h, fmt(totalValue), { align: "right", bold: true });
};

export async function downloadPayslipPdf(payslip) {
  const monthIdx = /^\d+$/.test(String(payslip.month))
    ? parseInt(payslip.month, 10) - 1
    : MONTH_NAMES.findIndex((m) => m.toLowerCase() === String(payslip.month).toLowerCase());
  const monthName = MONTH_NAMES[monthIdx] || payslip.month;

  const [logo, employees] = await Promise.all([
    loadLogo(),
    base44.entities.Employee.filter({ email: payslip.employee_email }),
  ]);
  const emp = employees[0] || {};

  const earnings = [
    ["Basic Salary", payslip.basic_salary],
    ["House Rent Allowance (HRA)", payslip.hra],
    ["Dearness Allowance (DA)", payslip.da],
    ["Special Allowance", payslip.other_allowances],
  ].filter((r) => Number(r[1]) > 0);

  const hasNewDeductions = payslip.total_deductions != null;
  const deductionRows = hasNewDeductions
    ? [
        ["PF Deduction", payslip.pf_deduction],
        ["ESI Deduction", payslip.esi_deduction],
        ["Professional Tax", payslip.pt_deduction],
        ["TDS", payslip.tds_deduction],
        ["Labour Welfare Fund", payslip.lwf_deduction],
      ]
    : [
        ["PF Deduction", payslip.pf_deduction],
        ["Tax Deduction", payslip.tax_deduction],
        ["Other Deductions", payslip.other_deductions],
      ];
  const deductions = deductionRows.filter((r) => Number(r[1]) > 0);
  const totalDeductions = hasNewDeductions
    ? payslip.total_deductions
    : (payslip.pf_deduction || 0) + (payslip.tax_deduction || 0) + (payslip.other_deductions || 0);
  const gross = payslip.gross_salary || earnings.reduce((s, r) => s + Number(r[1]), 0);
  const net = payslip.net_salary ?? gross - totalDeductions;
  const rowCount = Math.max(3, earnings.length, deductions.length);

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = 297;
  const margin = 10;
  let y = 8;

  // Logo + company header
  if (logo) doc.addImage(logo, "PNG", pageW / 2 - 21, y, 42, 18);
  y += 21;
  doc.setFont("helvetica", "bold"); doc.setFontSize(11);
  doc.text("Saber Technologies Pvt. Ltd.", pageW / 2, y, { align: "center" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(8);
  doc.text("Registered Office: Pkt-3, 4th Floor, Plot No.13, Block -B, Sector 17, Dwarka, Southwest Delhi, Delhi, 110075", pageW / 2, y + 5, { align: "center" });
  doc.text("Branch Office: Ground Floor, Plot No. A-18, Sector-16, NOIDA, Gautam Buddha Nagar, Uttar Pradesh \u2013 201301", pageW / 2, y + 9.5, { align: "center" });
  y += 14;

  // Title box
  doc.setDrawColor(0); doc.setLineWidth(0.3);
  doc.rect(margin, y, pageW - margin * 2, 6.5);
  doc.setFont("helvetica", "bold"); doc.setFontSize(10);
  doc.text(`Payslip for the Month of :        ${monthName} ${payslip.year}`, pageW / 2, y + 4.6, { align: "center" });
  y += 9;

  sectionBar(doc, y, "Employee Details", pageW, margin);
  y += 9;

  // Employee details (two small tables)
  const h = 5.5;
  const labW = 38, valW = 46;
  const details1 = [
    ["Employee ID", emp.employee_id || payslip.employee_id || "-"],
    ["Employee Name", payslip.employee_name || emp.full_name || "-"],
    ["Designation", emp.designation || "-"],
    ["Department", emp.department || "-"],
    ["Date of Joining", fmtDate(emp.date_of_joining)],
  ];
  details1.forEach(([l, v], i) => {
    cell(doc, margin, y + i * h, labW, h, l);
    cell(doc, margin + labW, y + i * h, valW, h, v, { align: "center" });
  });
  const x2 = margin + labW + valW + 3;
  const details2 = [
    ["Account No.", emp.bank_account_number || "-"],
    ["Payable Days", payslip.payable_days != null ? Number(Number(payslip.payable_days).toFixed(2)) : "-"],
  ];
  details2.forEach(([l, v], i) => {
    cell(doc, x2, y + i * h, labW, h, l);
    cell(doc, x2 + labW, y + i * h, valW, h, v, { align: "center" });
  });
  y += h * details1.length + 4;

  sectionBar(doc, y, "Salary Details", pageW, margin);
  y += 10;

  cell(doc, margin, y, 52, h, "Gross Monthly Salary", { bold: true });
  cell(doc, margin + 52, y, 40, h, fmt(gross), { align: "right", bold: true });
  y += h + 4;

  const tw = (pageW - margin * 2 - 8) / 3;
  table(doc, margin, y, tw, "Standard Monthly Payable Salary", earnings, gross, rowCount);
  table(doc, margin + tw + 4, y, tw, "Earnings", earnings, gross, rowCount);
  table(doc, margin + (tw + 4) * 2, y, tw, "Deductions", deductions, totalDeductions, rowCount);
  y += h * (4 + rowCount) + 4;

  cell(doc, margin, y, 52, h, "Net Payable Salary", { bold: true });
  cell(doc, margin + 52, y, 40, h, fmt(net), { align: "right", bold: true });
  y += h + 6;

  doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(60);
  doc.text("This payslip is computer generated and doesn't require signature or any company seal.", margin, y);

  doc.save(`Payslip_${(payslip.employee_name || "Employee").replace(/\s+/g, "_")}_${monthName}_${payslip.year}.pdf`);
}