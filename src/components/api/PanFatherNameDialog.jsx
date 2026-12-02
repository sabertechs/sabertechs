import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { TestTube, Clock } from "lucide-react";
import { toast } from "sonner";

export default function PanFatherNameDialog() {
  const [open, setOpen] = useState(false);
  const [pan, setPan] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const handleOpenChange = (next) => {
    setOpen(next);
    if (!next) {
      setPan("");
      setResult(null);
    }
  };

  const handleVerify = async () => {
    if (!pan) {
      toast.error("Please enter PAN number");
      return;
    }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
      toast.error("Invalid PAN format. Use: ABCDE1234F");
      return;
    }

    setLoading(true);
    setResult(null);
    try {
      const response = await base44.functions.invoke("verifyPANFatherName", { pan_number: pan });
      if (response.data.success) {
        setResult({ success: true, ...response.data });
        toast.success("Father's name fetched");
      } else {
        setResult({ success: false, error: response.data.error || "Lookup failed", ...response.data });
        toast.error(response.data.error || "Lookup failed");
      }
    } catch (error) {
      setResult({ success: false, error: error.message });
      toast.error(error.message || "Lookup failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <Button
        variant="outline"
        className="border-orange-600 text-orange-600 hover:bg-orange-50"
        onClick={() => setOpen(true)}
      >
        <TestTube className="w-4 h-4 mr-2" />
        Test PAN to Father Name
      </Button>

      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>PAN to Father Name</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>PAN Number *</Label>
            <Input
              value={pan}
              onChange={(e) => setPan(e.target.value.toUpperCase())}
              placeholder="ABCDE1234F"
              maxLength={10}
              className="uppercase"
            />
            <p className="text-xs text-slate-500">Format: 5 letters + 4 digits + 1 letter</p>
          </div>

          <Button
            onClick={handleVerify}
            disabled={loading}
            className="w-full bg-orange-600 hover:bg-orange-700"
          >
            {loading ? (
              <>
                <Clock className="w-4 h-4 mr-2 animate-spin" />
                Fetching...
              </>
            ) : (
              <>
                <TestTube className="w-4 h-4 mr-2" />
                Fetch Father's Name
              </>
            )}
          </Button>

          {result && (
            <div className="space-y-3 mt-2">
              <div
                className={`flex items-center justify-between p-3 rounded-lg ${
                  result.success
                    ? "bg-green-50 border border-green-200"
                    : "bg-red-50 border border-red-200"
                }`}
              >
                <span
                  className={`font-semibold ${
                    result.success ? "text-green-800" : "text-red-800"
                  }`}
                >
                  API Response {result.statusCode && `(${result.statusCode})`}
                </span>
                <Badge className={result.success ? "bg-green-600" : "bg-red-600"}>
                  {result.success ? "Success" : "Failed"}
                </Badge>
              </div>

              {result.success && result.data && (
                <div className="p-4 bg-slate-50 rounded-lg space-y-3">
                  <div>
                    <Label className="text-xs text-slate-500">Father's Name</Label>
                    <p className="font-semibold text-lg">{result.data.father_name}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {result.data.full_name && (
                      <div className="col-span-2">
                        <Label className="text-xs text-slate-500">Full Name (as per PAN)</Label>
                        <p className="font-medium">{result.data.full_name}</p>
                      </div>
                    )}
                    <div>
                      <Label className="text-xs text-slate-500">PAN Number</Label>
                      <p className="font-mono">{result.data.pan_number}</p>
                    </div>
                    <div>
                      <Label className="text-xs text-slate-500">Individual PAN</Label>
                      <div>
                        <Badge className={result.data.individual_pan ? "bg-green-600" : "bg-slate-500"}>
                          {result.data.individual_pan ? "Yes" : "No"}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  {result.transaction_id && (
                    <div className="pt-2 text-xs text-slate-400">
                      Transaction ID: <span className="font-mono">{result.transaction_id}</span>
                    </div>
                  )}
                </div>
              )}

              {result.error && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
                  <Label className="text-xs text-red-600">Error</Label>
                  <p className="text-sm text-red-800 font-medium mt-1">{result.error}</p>
                </div>
              )}

              <details className="pt-2">
                <summary className="text-xs text-slate-600 cursor-pointer hover:text-slate-800">
                  View Full Response JSON
                </summary>
                <pre className="mt-2 p-3 bg-slate-900 text-slate-100 rounded text-xs overflow-auto max-h-48">
                  {JSON.stringify(result, null, 2)}
                </pre>
              </details>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}