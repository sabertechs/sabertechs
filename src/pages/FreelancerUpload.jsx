import React, { useState, useEffect, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { format } from "date-fns";
import {
  Download,
  Upload,
  FileSpreadsheet,
  CheckCircle,
  AlertCircle,
  Loader2,
  FileText
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { parseSpreadsheetDate } from "@/lib/spreadsheetDateUtils";
import { createEntity, updateEntity } from "@/lib/entityMutations";
import { logActivity } from "@/lib/activityLog";
import UploadHistoryList from "@/components/uploads/UploadHistoryList";

export default function FreelancerUpload() {
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadResult, setUploadResult] = useState(null);
  const [errorLog, setErrorLog] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  useEffect(() => {
    base44.auth.me().then(setCurrentUser).catch(() => {});
  }, []);

  const logUploadHistory = useCallback(async (fileName, result, fileUri) => {
    try {
      await base44.entities.UploadHistory.create({
        upload_type: "freelancer",
        file_name: fileName,
        file_uri: fileUri || null,
        uploaded_by_email: currentUser?.email || "unknown",
        uploaded_by_name: currentUser?.full_name || currentUser?.data?.full_name || currentUser?.email || "Unknown",
        upload_timestamp: new Date().toISOString(),
        total_records: result.total,
        success_count: result.success,
        failed_count: result.failed,
        skipped_count: result.skipped,
      });
      setHistoryRefreshKey((k) => k + 1);
    } catch (e) {
      // best-effort audit log; don't block the UI
      console.error("Failed to log upload history:", e?.message || e);
    }
  }, [currentUser]);

  const sampleData = [
    {
      full_name: "Jane Smith",
      father_name: "William Smith",
      email: "jane.smith@example.com",
      phone: "9876543210",
      date_of_birth: "20/03/1992",
      gender: "female",
      address: "456 Park Avenue",
      locality: "Central",
      city: "Delhi",
      state: "Delhi",
      pincode: "110001",
      aadhaar_number: "987654321098",
      pan_number: "XYZAB5678C",
      department: "design",
      designation: "Graphic Designer",
      date_of_joining: "01/06/2024",
      work_type: "online",
      status: "active"
    }
  ];

  const downloadSampleCSV = () => {
    const headers = [
      "full_name", "father_name", "email", "phone", "date_of_birth", "gender",
      "address", "locality", "city", "state", "pincode",
      "aadhaar_number", "pan_number", "department", "designation",
      "date_of_joining", "work_type", "status"
    ];

    const csvContent = [
      headers.join(","),
      ...sampleData.map(row => 
        headers.map(h => `"${row[h] || ''}"`).join(",")
      )
    ].join("\n");

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'freelancer_upload_sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const parseCSV = (text) => {
    const lines = text.split('\n').filter(line => line.trim());
    if (lines.length < 2) return [];
    
    const headers = lines[0].split(',').map(h => h.replace(/"/g, '').trim());
    const rows = [];
    
    for (let i = 1; i < lines.length; i++) {
      const values = [];
      let current = '';
      let inQuotes = false;
      
      for (const char of lines[i]) {
        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
          values.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      values.push(current.trim());
      
      const row = {};
      headers.forEach((h, idx) => {
        row[h] = values[idx] || '';
      });
      rows.push({ data: row, lineNumber: i + 1 });
    }
    
    return rows;
  };

  // Shared, timezone-safe date parser — handles Excel serials, DD/MM/YYYY,
  // DD-MM-YYYY, YYYY-MM-DD, DD-MMM-YY, etc. without shifting the date.
  const parseDate = (val) => {
    const res = parseSpreadsheetDate(val);
    return res.ok ? res.value : null;
  };
  const dateParseError = (val) => {
    const res = parseSpreadsheetDate(val);
    return res.ok ? null : res.error;
  };

  // Normalize work_type variants to the canonical enum values. Accepts
  // "centre based", "center_based", "center", "centre", "online", "both" (case-
  // and space/underscore-insensitive). Anything unrecognized falls back to
  // "online" to match the previous default behaviour.
  const normalizeWorkType = (raw) => {
    const v = (raw || '').toLowerCase().replace(/[\s_-]+/g, '');
    if (['centre', 'centrebased', 'center', 'centerbased'].includes(v)) return 'centre';
    if (v === 'both') return 'both';
    if (v === 'online') return 'online';
    return 'online';
  };

  const validateRow = (row, lineNumber) => {
    const errors = [];
    
    if (!row.full_name?.trim()) errors.push("Full name is required");
    if (!row.email?.trim()) errors.push("Email is required");
    if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) errors.push("Invalid email format");
    if (!row.phone?.trim()) errors.push("Phone is required");
    if (row.phone && row.phone.replace(/\D/g, '').length !== 10) errors.push("Phone must be exactly 10 digits");
    
    if (row.aadhaar_number && !/^\d{12}$/.test(row.aadhaar_number.replace(/\s/g, ''))) {
      errors.push("Aadhaar must be 12 digits");
    }
    
    if (row.pan_number && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(row.pan_number.toUpperCase())) {
      errors.push("Invalid PAN format");
    }
    
    if (row.gender && !['male', 'female', 'other'].includes(row.gender.toLowerCase())) {
      errors.push("Gender must be male, female, or other");
    }
    
    if (row.status && !['pending', 'active', 'inactive'].includes(row.status.toLowerCase())) {
      errors.push("Invalid status value");
    }

    if (row.date_of_birth) {
      const dobErr = dateParseError(row.date_of_birth);
      if (dobErr) errors.push(`Date of birth invalid: ${dobErr}`);
    }

    if (row.date_of_joining) {
      const dojErr = dateParseError(row.date_of_joining);
      if (dojErr) errors.push(`Date of joining invalid: ${dojErr}`);
    }

    return errors;
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setUploading(true);
    setUploadProgress(0);
    setUploadResult(null);
    setErrorLog([]);

    // Store the original CSV in private storage so admins can download it later
    // to inspect data-entry mistakes. Private because CSVs contain Aadhaar/PAN.
    let uploadedFileUri = null;
    try {
      const uploadRes = await base44.integrations.Core.UploadPrivateFile({ file });
      uploadedFileUri = uploadRes.file_uri;
    } catch (e) {
      console.error("Failed to store uploaded file:", e?.message || e);
    }

    const text = await file.text();
    const rows = parseCSV(text);
    
    if (rows.length === 0) {
      setUploadResult({ success: 0, failed: 0, skipped: 0, total: 0 });
      setUploading(false);
      return;
    }

    // Paginate through ALL contractual employees — list() is capped at 1000, but
    // there are 2600+ freelancers, so a single fetch misses older records and the
    // duplicate check would let real duplicates through.
    const existingEmployees = [];
    let skip = 0;
    while (true) {
      const batch = await base44.entities.Employee.filter({ employment_type: 'contractual' }, '-created_date', 1000, skip);
      existingEmployees.push(...batch);
      if (batch.length < 1000) break;
      skip += 1000;
    }
    const existingEmails = new Set(existingEmployees.map(e => e.email?.toLowerCase().trim()));
    const existingByEmailMap = new Map(
      existingEmployees.map(e => [e.email?.toLowerCase().trim(), e]).filter(([k]) => k)
    );
    const existingPhones = new Set(existingEmployees.map(e => e.phone?.trim()).filter(Boolean));
    // Map aadhaar/pan → employee name for duplicate reporting
    const existingAadhaar = new Map(
      existingEmployees.filter(e => e.aadhaar_number).map(e => [e.aadhaar_number.replace(/\s/g, ''), e.full_name])
    );
    const existingPAN = new Map(
      existingEmployees.filter(e => e.pan_number).map(e => [e.pan_number.toUpperCase(), e.full_name])
    );

    const errors = [];
    let successCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    let updatedCount = 0;

    const batchSize = 3;
    const delayBetweenBatches = 3000;
    const delayBetweenRecords = 800;
    
    for (let i = 0; i < rows.length; i++) {
      const { data, lineNumber } = rows[i];

      // Skip blank rows (all values empty)
      if (Object.values(data).every(v => !v || !v.trim())) {
        setUploadProgress(Math.round(((i + 1) / rows.length) * 100));
        continue;
      }
      
      const emailLower = data.email?.toLowerCase().trim();
      const phoneTrimmed = data.phone?.trim();
      
      if (emailLower && existingByEmailMap.has(emailLower)) {
        // UPDATE existing freelancer (upsert) so fields like work_type are refreshed
        const existing = existingByEmailMap.get(emailLower);
        const validationErrors = validateRow(data, lineNumber);
        if (validationErrors.length > 0) {
          errors.push({ line: lineNumber, email: data.email || 'N/A', name: data.full_name || 'N/A', errors: validationErrors });
          failedCount++;
          setUploadProgress(Math.round(((i + 1) / rows.length) * 100));
          continue;
        }
        let retries = 3;
        let success = false;
        while (retries > 0 && !success) {
          try {
            await updateEntity('Employee', existing.id, {
              full_name: data.full_name?.trim(),
              father_name: data.father_name?.trim() || '',
              phone: data.phone?.replace(/\D/g, '').slice(-10),
              date_of_birth: parseDate(data.date_of_birth),
              gender: data.gender?.toLowerCase() || null,
              address: data.address?.trim() || '',
              locality: data.locality?.trim() || '',
              city: data.city?.trim() || '',
              state: data.state?.trim() || '',
              pincode: data.pincode?.trim() || '',
              aadhaar_number: data.aadhaar_number?.replace(/\s/g, '') || '',
              pan_number: data.pan_number?.toUpperCase() || '',
              department: data.department?.trim() || '',
              designation: data.designation?.trim() || '',
              date_of_joining: parseDate(data.date_of_joining),
              work_type: normalizeWorkType(data.work_type),
              status: data.status?.toLowerCase() || existing.status || 'pending',
            });
            updatedCount++;
            success = true;
          } catch (err) {
            retries--;
            if (err.message?.toLowerCase().includes('rate limit') && retries > 0) {
              await new Promise(resolve => setTimeout(resolve, 5000 * (4 - retries)));
            } else if (retries === 0) {
              errors.push({ line: lineNumber, email: data.email || 'N/A', name: data.full_name || 'N/A', errors: [err.message || 'Failed to update freelancer record'] });
              failedCount++;
            }
          }
        }
        await new Promise(resolve => setTimeout(resolve, delayBetweenRecords));
        if ((i + 1) % batchSize === 0) {
          await new Promise(resolve => setTimeout(resolve, delayBetweenBatches));
        }
        setUploadProgress(Math.round(((i + 1) / rows.length) * 100));
        continue;
      }
      
      if (phoneTrimmed && existingPhones.has(phoneTrimmed)) {
        errors.push({
          line: lineNumber,
          email: data.email || 'N/A',
          name: data.full_name || 'N/A',
          errors: ['Freelancer with this phone number already exists - skipped'],
          skipped: true
        });
        skippedCount++;
        setUploadProgress(Math.round(((i + 1) / rows.length) * 100));
        continue;
      }

      const aadhaarNormalized = data.aadhaar_number?.replace(/\s/g, '');
      if (aadhaarNormalized && existingAadhaar.has(aadhaarNormalized)) {
        const existingName = existingAadhaar.get(aadhaarNormalized);
        errors.push({
          line: lineNumber,
          email: data.email || 'N/A',
          name: data.full_name || 'N/A',
          errors: [`Aadhaar ${aadhaarNormalized} already belongs to "${existingName}" - skipped`],
          skipped: true,
          duplicateType: 'aadhaar',
          conflictsWith: existingName
        });
        skippedCount++;
        setUploadProgress(Math.round(((i + 1) / rows.length) * 100));
        continue;
      }

      const panNormalized = data.pan_number?.toUpperCase();
      if (panNormalized && existingPAN.has(panNormalized)) {
        const existingName = existingPAN.get(panNormalized);
        errors.push({
          line: lineNumber,
          email: data.email || 'N/A',
          name: data.full_name || 'N/A',
          errors: [`PAN ${panNormalized} already belongs to "${existingName}" - skipped`],
          skipped: true,
          duplicateType: 'pan',
          conflictsWith: existingName
        });
        skippedCount++;
        setUploadProgress(Math.round(((i + 1) / rows.length) * 100));
        continue;
      }
      
      const validationErrors = validateRow(data, lineNumber);
      
      if (validationErrors.length > 0) {
        errors.push({
          line: lineNumber,
          email: data.email || 'N/A',
          name: data.full_name || 'N/A',
          errors: validationErrors
        });
        failedCount++;
      } else {
        let retries = 3;
        let success = false;
        
        while (retries > 0 && !success) {
          try {
            await createEntity('Employee', {
              full_name: data.full_name?.trim(),
              father_name: data.father_name?.trim() || '',
              email: data.email?.trim().toLowerCase(),
              phone: data.phone?.replace(/\D/g, '').slice(-10),
              date_of_birth: parseDate(data.date_of_birth),
              gender: data.gender?.toLowerCase() || null,
              address: data.address?.trim() || '',
              locality: data.locality?.trim() || '',
              city: data.city?.trim() || '',
              state: data.state?.trim() || '',
              pincode: data.pincode?.trim() || '',
              aadhaar_number: data.aadhaar_number?.replace(/\s/g, '') || '',
              pan_number: data.pan_number?.toUpperCase() || '',
              department: data.department?.trim() || '',
              designation: data.designation?.trim() || '',
              date_of_joining: parseDate(data.date_of_joining),
              employment_type: 'contractual',
              work_type: normalizeWorkType(data.work_type),
              status: data.status?.toLowerCase() || 'pending',
              bg_verification_status: 'pending'
            });
            successCount++;
            success = true;
            existingEmails.add(emailLower);
            if (phoneTrimmed) existingPhones.add(phoneTrimmed);
          } catch (err) {
            retries--;
            if (err.message?.toLowerCase().includes('rate limit') && retries > 0) {
              await new Promise(resolve => setTimeout(resolve, 5000 * (4 - retries)));
            } else if (retries === 0) {
              errors.push({
                line: lineNumber,
                email: data.email || 'N/A',
                name: data.full_name || 'N/A',
                errors: [err.message || 'Failed to create freelancer record']
              });
              failedCount++;
            }
          }
        }
        
        await new Promise(resolve => setTimeout(resolve, delayBetweenRecords));
        
        if ((i + 1) % batchSize === 0) {
          await new Promise(resolve => setTimeout(resolve, delayBetweenBatches));
        }
      }
      
      setUploadProgress(Math.round(((i + 1) / rows.length) * 100));
    }

    const finalResult = {
      success: successCount,
      updated: updatedCount,
      failed: failedCount,
      skipped: skippedCount,
      total: rows.length
    };
    setErrorLog(errors);
    setUploadResult(finalResult);
    setUploading(false);
    e.target.value = '';
    await logActivity({
      module: 'freelancers',
      action: 'uploaded',
      entity_type: 'Freelancer',
      entity_name: file.name,
      details: `Bulk upload "${file.name}" — ${successCount} added, ${updatedCount} updated, ${failedCount} failed, ${skippedCount} skipped`,
      source: `CSV upload: ${file.name}`
    });
    await logUploadHistory(file.name, finalResult, uploadedFileUri);
  };

  const downloadErrorLog = () => {
    if (errorLog.length === 0) return;

    const skipped = errorLog.filter(e => e.skipped);
    const failed = errorLog.filter(e => !e.skipped);
    const logContent = [
      `Freelancer Upload Report - ${format(new Date(), 'dd-MM-yyyy HH:mm:ss')}`,
      `${'='.repeat(60)}`,
      '',
      `Total Skipped (Duplicates): ${skipped.length}`,
      `Total Failed (Validation): ${failed.length}`,
      '',
      ...(skipped.length > 0 ? [
        'SKIPPED RECORDS (Duplicates)',
        '-'.repeat(40),
        ...skipped.map(err => [
          `Line ${err.line}: ${err.name} (${err.email})`,
          `  Reason: ${err.errors.join(', ')}`,
          err.conflictsWith ? `  Conflicts With: ${err.conflictsWith}` : '',
          ''
        ].filter(Boolean).join('\n'))
      ] : []),
      ...(failed.length > 0 ? [
        'FAILED RECORDS (Validation Errors)',
        '-'.repeat(40),
        ...failed.map(err => [
          `Line ${err.line}: ${err.name} (${err.email})`,
          `  Errors: ${err.errors.join(', ')}`,
          ''
        ].join('\n'))
      ] : [])
    ].join('\n');

    const blob = new Blob([logContent], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `freelancer_upload_errors_${format(new Date(), 'yyyyMMdd_HHmmss')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-800">Freelancer Upload</h2>
        <p className="text-slate-500">Bulk upload contractual employees using CSV file</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Download Sample */}
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileSpreadsheet className="w-5 h-5 text-purple-600" />
              Download Sample Format
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-slate-600 text-sm">
              Download the sample CSV file to understand the required format. Fill in your freelancer data following the same structure.
            </p>
            <div className="bg-slate-50 rounded-lg p-4">
              <h4 className="font-medium text-sm mb-2">Required Fields:</h4>
              <ul className="text-xs text-slate-600 space-y-1">
                <li>• <strong>full_name</strong> - Freelancer's full name</li>
                <li>• <strong>email</strong> - Valid email address</li>
                <li>• <strong>phone</strong> - Contact number</li>
              </ul>
              <h4 className="font-medium text-sm mt-3 mb-2">Optional Fields:</h4>
              <ul className="text-xs text-slate-600 space-y-1">
                <li>• father_name, date_of_birth (DD/MM/YYYY), gender</li>
                <li>• address, locality, city, state, pincode</li>
                <li>• aadhaar_number (12 digits), pan_number</li>
                <li>• department, designation, date_of_joining (DD/MM/YYYY)</li>
                <li>• <strong>work_type</strong> (online/centre/both)</li>
                <li>• status (pending/active/inactive)</li>
              </ul>
            </div>
            <Button onClick={downloadSampleCSV} className="w-full bg-purple-600 hover:bg-purple-700">
              <Download className="w-4 h-4 mr-2" />
              Download Sample CSV
            </Button>
          </CardContent>
        </Card>

        {/* Upload Section */}
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Upload className="w-5 h-5 text-green-600" />
              Upload Freelancer Data
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="border-2 border-dashed border-slate-200 rounded-xl p-8 text-center hover:border-purple-400 transition-colors">
              <label className="cursor-pointer">
                <input
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={handleFileUpload}
                  disabled={uploading}
                />
                {uploading ? (
                  <div className="space-y-3">
                    <Loader2 className="w-10 h-10 mx-auto text-purple-500 animate-spin" />
                    <p className="text-slate-600">Uploading... {uploadProgress}%</p>
                    <Progress value={uploadProgress} className="w-full" />
                  </div>
                ) : (
                  <>
                    <FileText className="w-10 h-10 mx-auto text-slate-400 mb-3" />
                    <p className="text-slate-600 font-medium">Click to upload CSV file</p>
                    <p className="text-slate-400 text-sm mt-1">or drag and drop</p>
                  </>
                )}
              </label>
            </div>

            {uploadResult && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-green-50 rounded-lg p-3 text-center">
                    <CheckCircle className="w-5 h-5 text-green-600 mx-auto mb-1" />
                    <p className="text-lg font-bold text-green-700">{uploadResult.success}</p>
                    <p className="text-xs text-green-600">New</p>
                  </div>
                  <div className="bg-blue-50 rounded-lg p-3 text-center">
                    <CheckCircle className="w-5 h-5 text-blue-600 mx-auto mb-1" />
                    <p className="text-lg font-bold text-blue-700">{uploadResult.updated || 0}</p>
                    <p className="text-xs text-blue-600">Updated</p>
                  </div>
                  <div className="bg-amber-50 rounded-lg p-3 text-center">
                    <AlertCircle className="w-5 h-5 text-amber-600 mx-auto mb-1" />
                    <p className="text-lg font-bold text-amber-700">{uploadResult.skipped}</p>
                    <p className="text-xs text-amber-600">Skipped (Duplicate)</p>
                  </div>
                  <div className="bg-red-50 rounded-lg p-3 text-center">
                    <AlertCircle className="w-5 h-5 text-red-600 mx-auto mb-1" />
                    <p className="text-lg font-bold text-red-700">{uploadResult.failed}</p>
                    <p className="text-xs text-red-600">Failed</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <FileSpreadsheet className="w-5 h-5 text-slate-600 mx-auto mb-1" />
                    <p className="text-lg font-bold text-slate-700">{uploadResult.total}</p>
                    <p className="text-xs text-slate-600">Total</p>
                  </div>
                </div>

                {errorLog.length > 0 && (
                  <Button 
                    onClick={downloadErrorLog} 
                    variant="outline" 
                    className="w-full border-amber-400 text-amber-700 hover:bg-amber-50"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download Full Report ({errorLog.length} records)
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Error Preview */}
      {errorLog.length > 0 && (
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-red-600">
              <AlertCircle className="w-5 h-5" />
              Upload Errors Preview
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="max-h-64 overflow-y-auto space-y-2">
              {errorLog.slice(0, 15).map((err, idx) => (
                <div key={idx} className={`${err.skipped ? 'bg-amber-50 border border-amber-200' : 'bg-red-50 border border-red-200'} rounded-lg p-3 text-sm`}>
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <Badge variant="outline" className={err.skipped ? "text-amber-600 border-amber-300" : "text-red-600 border-red-300"}>
                      Line {err.line}
                    </Badge>
                    {err.skipped && (
                      <Badge className={
                        err.duplicateType === 'aadhaar' ? 'bg-orange-100 text-orange-700' :
                        err.duplicateType === 'pan' ? 'bg-purple-100 text-purple-700' :
                        'bg-amber-100 text-amber-700'
                      }>
                        {err.duplicateType === 'aadhaar' ? 'Duplicate Aadhaar' :
                         err.duplicateType === 'pan' ? 'Duplicate PAN' : 'Duplicate'}
                      </Badge>
                    )}
                    <span className="font-medium text-slate-800">{err.name}</span>
                    <span className="text-slate-500 text-xs">({err.email})</span>
                  </div>
                  <p className={`${err.skipped ? 'text-amber-700' : 'text-red-600'} text-xs`}>{err.errors.join(', ')}</p>
                  {err.conflictsWith && (
                    <p className="text-xs text-slate-500 mt-1">⚠️ Already registered as: <strong>{err.conflictsWith}</strong></p>
                  )}
                </div>
              ))}
              {errorLog.length > 10 && (
                <p className="text-center text-slate-500 text-sm py-2">
                  ... and {errorLog.length - 10} more errors. Download the full log for details.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Upload History */}
      <UploadHistoryList uploadType="freelancer" refreshKey={historyRefreshKey} />
    </div>
  );
}