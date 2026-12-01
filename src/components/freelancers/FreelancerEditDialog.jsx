import React, { useState, useEffect } from "react";
import { toast } from "sonner";
import { Loader2, User, CreditCard, MapPin, Landmark, FileText } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { updateEntity } from "@/lib/entityMutations";
import { logActivity, diffFields, describeChanges } from "@/lib/activityLog";
import FreelancerDocumentsTab from "./FreelancerDocumentsTab";

const EMPTY = {
  full_name: "", father_name: "", email: "", phone: "",
  department: "", designation: "", date_of_joining: "", work_type: "both", status: "active",
  date_of_birth: "", gender: "", aadhaar_number: "", pan_number: "",
  address: "", locality: "", city: "", state: "", pincode: "",
  bank_name: "", account_holder_name: "", bank_account_number: "", bank_ifsc: "", bank_branch: "",
  profile_photo: "", aadhaar_document: "", pan_document: "", education_certificates: [],
};

export default function FreelancerEditDialog({ open, onOpenChange, employee, departmentOptions = [], designations = [], onSaved }) {
  const [formData, setFormData] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !employee) return;
    setFormData({
      ...EMPTY,
      ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, employee[k] ?? EMPTY[k]])),
      education_certificates: employee.education_certificates || [],
    });
  }, [open, employee]);

  const setField = (field, value) => setFormData((prev) => ({ ...prev, [field]: value }));

  const handleSave = async () => {
    if (!formData.full_name?.trim() || !formData.email?.trim() || !formData.phone?.trim()) {
      toast.error("Name, email and phone are required");
      return;
    }
    setSaving(true);
    try {
      await updateEntity("Employee", employee.id, formData);
      const changes = diffFields(employee, formData, Object.keys(EMPTY));
      logActivity({
        module: "freelancers",
        action: "updated",
        entity_type: "Freelancer",
        entity_id: employee.id,
        entity_name: formData.full_name || employee.full_name,
        details: `Updated freelancer "${formData.full_name || employee.full_name}"${changes.length ? ` — ${describeChanges(changes)}` : ""}`,
        changes,
        source: "Freelancers page — Edit dialog",
      });
      toast.success("Freelancer details updated");
      onSaved?.();
      onOpenChange(false);
    } catch (err) {
      toast.error(err.message || "Failed to update freelancer");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Freelancer — {employee?.full_name}</DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="basic" className="w-full">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="basic"><User className="w-4 h-4 mr-1" />Basic</TabsTrigger>
            <TabsTrigger value="personal"><CreditCard className="w-4 h-4 mr-1" />Personal</TabsTrigger>
            <TabsTrigger value="address"><MapPin className="w-4 h-4 mr-1" />Address</TabsTrigger>
            <TabsTrigger value="banking"><Landmark className="w-4 h-4 mr-1" />Banking</TabsTrigger>
            <TabsTrigger value="documents"><FileText className="w-4 h-4 mr-1" />Documents</TabsTrigger>
          </TabsList>

          <TabsContent value="basic" className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
            <div className="space-y-2">
              <Label>Full Name *</Label>
              <Input value={formData.full_name} onChange={(e) => setField("full_name", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Email *</Label>
              <Input type="email" value={formData.email} onChange={(e) => setField("email", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Phone *</Label>
              <Input value={formData.phone} onChange={(e) => setField("phone", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Department</Label>
              <Select value={formData.department} onValueChange={(v) => setField("department", v)}>
                <SelectTrigger><SelectValue placeholder="Select department" /></SelectTrigger>
                <SelectContent>
                  {departmentOptions.map((dept) => (
                    <SelectItem key={dept.id} value={dept.name} className="capitalize">{dept.name}</SelectItem>
                  ))}
                  {formData.department && !departmentOptions.some((d) => d.name === formData.department) && (
                    <SelectItem value={formData.department}>{formData.department}</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Designation</Label>
              <Select value={formData.designation} onValueChange={(v) => setField("designation", v)}>
                <SelectTrigger><SelectValue placeholder="Select designation" /></SelectTrigger>
                <SelectContent>
                  {designations.map((des) => (
                    <SelectItem key={des} value={des}>{des}</SelectItem>
                  ))}
                  {formData.designation && !designations.includes(formData.designation) && (
                    <SelectItem value={formData.designation}>{formData.designation}</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Date of Joining</Label>
              <Input type="date" value={formData.date_of_joining} onChange={(e) => setField("date_of_joining", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Work Type</Label>
              <Select value={formData.work_type} onValueChange={(v) => setField("work_type", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="online">Online</SelectItem>
                  <SelectItem value="centre">Centre Based</SelectItem>
                  <SelectItem value="both">Both</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={formData.status} onValueChange={(v) => setField("status", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </TabsContent>

          <TabsContent value="personal" className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
            <div className="space-y-2">
              <Label>Father's Name</Label>
              <Input value={formData.father_name} onChange={(e) => setField("father_name", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Date of Birth</Label>
              <Input type="date" value={formData.date_of_birth} onChange={(e) => setField("date_of_birth", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Gender</Label>
              <Select value={formData.gender} onValueChange={(v) => setField("gender", v)}>
                <SelectTrigger><SelectValue placeholder="Select gender" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="male">Male</SelectItem>
                  <SelectItem value="female">Female</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Aadhaar Number</Label>
              <Input value={formData.aadhaar_number} onChange={(e) => setField("aadhaar_number", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>PAN Number</Label>
              <Input value={formData.pan_number} onChange={(e) => setField("pan_number", e.target.value.toUpperCase())} />
            </div>
          </TabsContent>

          <TabsContent value="address" className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
            <div className="space-y-2 md:col-span-2">
              <Label>Address</Label>
              <Input value={formData.address} onChange={(e) => setField("address", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Locality</Label>
              <Input value={formData.locality} onChange={(e) => setField("locality", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>City</Label>
              <Input value={formData.city} onChange={(e) => setField("city", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>State</Label>
              <Input value={formData.state} onChange={(e) => setField("state", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Pincode</Label>
              <Input value={formData.pincode} onChange={(e) => setField("pincode", e.target.value)} />
            </div>
          </TabsContent>

          <TabsContent value="banking" className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
            <div className="space-y-2">
              <Label>Bank Name</Label>
              <Input value={formData.bank_name} onChange={(e) => setField("bank_name", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Account Holder Name</Label>
              <Input value={formData.account_holder_name} onChange={(e) => setField("account_holder_name", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Account Number</Label>
              <Input value={formData.bank_account_number} onChange={(e) => setField("bank_account_number", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>IFSC Code</Label>
              <Input value={formData.bank_ifsc} onChange={(e) => setField("bank_ifsc", e.target.value.toUpperCase())} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label>Bank Branch</Label>
              <Input value={formData.bank_branch} onChange={(e) => setField("bank_branch", e.target.value)} />
            </div>
          </TabsContent>

          <TabsContent value="documents" className="py-4">
            <FreelancerDocumentsTab formData={formData} setField={setField} />
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving} className="bg-purple-600 hover:bg-purple-700">
            {saving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}