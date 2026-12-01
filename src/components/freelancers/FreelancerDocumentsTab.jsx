import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Upload, X, Loader2, FileText } from "lucide-react";
import { toast } from "sonner";

function DocumentUpload({ label, value, uploading, onChange }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="border-2 border-dashed border-slate-200 rounded-xl p-4 text-center hover:border-purple-400 transition-colors">
        {value ? (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <a
              href={value}
              target="_blank"
              rel="noopener noreferrer"
              className="text-purple-600 hover:underline text-sm flex items-center gap-1"
            >
              <FileText className="w-4 h-4" /> View
            </a>
            <label className="cursor-pointer text-sm text-slate-600 underline">
              <input
                type="file"
                className="hidden"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => e.target.files[0] && onChange(e.target.files[0])}
              />
              Replace
            </label>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-red-600 hover:bg-red-50"
              onClick={() => onChange(null)}
            >
              <X className="w-4 h-4 mr-1" /> Remove
            </Button>
          </div>
        ) : uploading ? (
          <Loader2 className="w-6 h-6 mx-auto text-purple-500 animate-spin" />
        ) : (
          <label className="cursor-pointer block">
            <input
              type="file"
              className="hidden"
              accept=".pdf,.jpg,.jpeg,.png"
              onChange={(e) => e.target.files[0] && onChange(e.target.files[0])}
            />
            <Upload className="w-6 h-6 mx-auto text-slate-400 mb-1" />
            <span className="text-sm text-slate-500">Click to upload</span>
          </label>
        )}
      </div>
    </div>
  );
}

export default function FreelancerDocumentsTab({ formData, setField }) {
  const [uploading, setUploading] = useState(null);
  const certificates = formData.education_certificates || [];

  const upload = async (file, field) => {
    if (!file) return;
    setUploading(field);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      if (field === "education_certificates") {
        setField("education_certificates", [...certificates, file_url]);
      } else {
        setField(field, file_url);
      }
    } catch (err) {
      toast.error("Upload failed. Please try again.");
    } finally {
      setUploading(null);
    }
  };

  return (
    <div className="space-y-4">
      <DocumentUpload
        label="Profile Photo"
        value={formData.profile_photo}
        uploading={uploading === "profile_photo"}
        onChange={(file) => (file ? upload(file, "profile_photo") : setField("profile_photo", ""))}
      />
      <DocumentUpload
        label="Aadhaar Document"
        value={formData.aadhaar_document}
        uploading={uploading === "aadhaar_document"}
        onChange={(file) => (file ? upload(file, "aadhaar_document") : setField("aadhaar_document", ""))}
      />
      <DocumentUpload
        label="PAN Document"
        value={formData.pan_document}
        uploading={uploading === "pan_document"}
        onChange={(file) => (file ? upload(file, "pan_document") : setField("pan_document", ""))}
      />

      <div className="space-y-2">
        <Label>Education Certificates (Max 2)</Label>
        <div className="border-2 border-dashed border-slate-200 rounded-xl p-4 text-center">
          {certificates.length > 0 && (
            <div className="flex flex-wrap gap-2 justify-center mb-3">
              {certificates.map((cert, idx) => (
                <div key={idx} className="flex items-center gap-2 bg-slate-100 px-3 py-1.5 rounded-lg">
                  <a
                    href={cert}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-purple-600 hover:underline"
                  >
                    Certificate {idx + 1}
                  </a>
                  <button
                    type="button"
                    className="text-red-600 hover:text-red-700"
                    onClick={() =>
                      setField("education_certificates", certificates.filter((_, i) => i !== idx))
                    }
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {certificates.length < 2 ? (
            uploading === "education_certificates" ? (
              <Loader2 className="w-6 h-6 mx-auto text-purple-500 animate-spin" />
            ) : (
              <label className="cursor-pointer block">
                <input
                  type="file"
                  className="hidden"
                  accept=".pdf,.jpg,.jpeg,.png"
                  multiple
                  onChange={(e) => {
                    const slots = 2 - certificates.length;
                    Array.from(e.target.files).slice(0, slots).forEach((f) => upload(f, "education_certificates"));
                  }}
                />
                <Upload className="w-6 h-6 mx-auto text-slate-400 mb-1" />
                <span className="text-sm text-slate-500">Click to upload</span>
              </label>
            )
          ) : (
            <span className="text-sm text-slate-500">Maximum files uploaded (2/2)</span>
          )}
        </div>
      </div>
    </div>
  );
}