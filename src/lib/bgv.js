// Background verification guards — Aadhaar & PAN are mandatory before a
// person can be marked verified, and before a BGV report may be downloaded.

export function getBgvBlockers(person) {
  const missing = [];
  if (!person?.aadhaar_number || !String(person.aadhaar_number).trim()) missing.push("Aadhaar number");
  if (!person?.pan_number || !String(person.pan_number).trim()) missing.push("PAN number");
  return missing;
}

export function bgvMissingMessage(person) {
  const missing = getBgvBlockers(person);
  return missing.length ? `${missing.join(" and ")} missing` : "";
}

export function canDownloadBgvReport(person) {
  return person?.bg_verification_status === "approved" && getBgvBlockers(person).length === 0;
}