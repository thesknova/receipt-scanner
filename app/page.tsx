"use client";

import { useRef, useState, useCallback } from "react";

interface Receipt {
  id: string;
  date: string;
  merchant: string;
  total: number | null;
  category: string;
  cardLastFour: string;
  processedAt: string;
  imagePreview?: string;
}

type ProcessingState = "idle" | "processing" | "done" | "error";

export default function Home() {
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [processingState, setProcessingState] = useState<ProcessingState>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const startCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraActive(true);
    } catch {
      setErrorMsg("Camera access denied. Please use file upload instead.");
    }
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  }, []);

  const capturePhoto = useCallback(() => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth;
    canvas.height = videoRef.current.videoHeight;
    canvas.getContext("2d")?.drawImage(videoRef.current, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (blob) {
          stopCamera();
          processImage(blob, canvas.toDataURL("image/jpeg"));
        }
      },
      "image/jpeg",
      0.9
    );
  }, [stopCamera]);

  const processImage = useCallback(
    async (blob: Blob, previewUrl: string) => {
      setProcessingState("processing");
      setErrorMsg("");

      const formData = new FormData();
      formData.append("image", blob, "receipt.jpg");

      try {
        const res = await fetch("/api/process-receipt", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.error || "Processing failed");
        }

        const newReceipt: Receipt = {
          id: crypto.randomUUID(),
          date: data.date || "",
          merchant: data.merchant || "",
          total: data.total ?? null,
          category: data.category || "Other",
          cardLastFour: data.cardLastFour || "",
          processedAt: new Date().toISOString(),
          imagePreview: previewUrl,
        };

        setReceipts((prev) => [newReceipt, ...prev]);
        setProcessingState("done");
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Processing failed");
        setProcessingState("error");
      }
    },
    []
  );

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const previewUrl = ev.target?.result as string;
        processImage(file, previewUrl);
      };
      reader.readAsDataURL(file);
      e.target.value = "";
    },
    [processImage]
  );

  const handleExport = useCallback(async () => {
    if (receipts.length === 0) return;
    setExporting(true);
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(receipts),
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `receipts-${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }, [receipts]);

  const updateReceipt = useCallback(
    (id: string, field: keyof Receipt, value: string | number | null) => {
      setReceipts((prev) =>
        prev.map((r) => (r.id === id ? { ...r, [field]: value } : r))
      );
    },
    []
  );

  const deleteReceipt = useCallback((id: string) => {
    setReceipts((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const cardGroups = receipts.reduce<Record<string, number>>((acc, r) => {
    const key = r.cardLastFour ? `...${r.cardLastFour}` : "Unknown";
    acc[key] = (acc[key] || 0) + (r.total ?? 0);
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-4 py-4 sticky top-0 z-10">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Receipt Scanner</h1>
            <p className="text-xs text-gray-500">
              {receipts.length} receipt{receipts.length !== 1 ? "s" : ""} scanned
            </p>
          </div>
          {receipts.length > 0 && (
            <button
              onClick={handleExport}
              disabled={exporting}
              className="flex items-center gap-2 bg-green-600 hover:bg-green-700 disabled:bg-green-400 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
            >
              {exporting ? (
                <>
                  <Spinner />
                  Exporting…
                </>
              ) : (
                <>
                  <DownloadIcon />
                  Export .xlsx
                </>
              )}
            </button>
          )}
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        {/* Capture controls */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          {cameraActive ? (
            <div className="space-y-0">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full"
              />
              <div className="flex gap-3 p-4">
                <button
                  onClick={capturePhoto}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-xl text-base transition-colors"
                >
                  Capture Receipt
                </button>
                <button
                  onClick={stopCamera}
                  className="px-4 py-3 border border-gray-300 rounded-xl text-gray-600 hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="p-6 space-y-4">
              <div className="text-center">
                <ReceiptIcon className="mx-auto mb-3 text-gray-400" />
                <p className="text-gray-600 text-sm">
                  Take a photo or upload an image of a receipt
                </p>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={startCamera}
                  disabled={processingState === "processing"}
                  className="flex-1 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-medium py-3 rounded-xl transition-colors"
                >
                  <CameraIcon />
                  Use Camera
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={processingState === "processing"}
                  className="flex-1 flex items-center justify-center gap-2 border-2 border-gray-300 hover:border-gray-400 disabled:border-gray-200 text-gray-700 disabled:text-gray-400 font-medium py-3 rounded-xl transition-colors"
                >
                  <UploadIcon />
                  Upload File
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
              />
            </div>
          )}
        </div>

        {/* Processing indicator */}
        {processingState === "processing" && (
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-center gap-3">
            <Spinner className="text-blue-600 shrink-0" />
            <span className="text-blue-700 font-medium">
              Claude AI is reading your receipt…
            </span>
          </div>
        )}

        {/* Error */}
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-red-700 text-sm">
            {errorMsg}
          </div>
        )}

        {/* Card summary */}
        {Object.keys(cardGroups).length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
              Summary by Card
            </h2>
            <div className="space-y-2">
              {Object.entries(cardGroups).map(([card, total]) => (
                <div key={card} className="flex justify-between text-sm">
                  <span className="text-gray-700 font-mono">{card}</span>
                  <span className="font-semibold text-gray-900">
                    ${total.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Receipt list */}
        {receipts.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Scanned Receipts
            </h2>
            {receipts.map((receipt) => (
              <ReceiptCard
                key={receipt.id}
                receipt={receipt}
                editing={editingId === receipt.id}
                onEdit={() => setEditingId(receipt.id)}
                onDone={() => setEditingId(null)}
                onUpdate={updateReceipt}
                onDelete={deleteReceipt}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

const CATEGORIES = [
  "Food & Dining",
  "Travel",
  "Shopping",
  "Entertainment",
  "Healthcare",
  "Office Supplies",
  "Utilities",
  "Gas & Auto",
  "Other",
];

function ReceiptCard({
  receipt,
  editing,
  onEdit,
  onDone,
  onUpdate,
  onDelete,
}: {
  receipt: Receipt;
  editing: boolean;
  onEdit: () => void;
  onDone: () => void;
  onUpdate: (id: string, field: keyof Receipt, value: string | number | null) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
      <div className="p-4">
        {editing ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Date</label>
                <input
                  type="date"
                  value={receipt.date}
                  onChange={(e) => onUpdate(receipt.id, "date", e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Total ($)</label>
                <input
                  type="number"
                  step="0.01"
                  value={receipt.total ?? ""}
                  onChange={(e) =>
                    onUpdate(
                      receipt.id,
                      "total",
                      e.target.value === "" ? null : parseFloat(e.target.value)
                    )
                  }
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Merchant</label>
              <input
                type="text"
                value={receipt.merchant}
                onChange={(e) => onUpdate(receipt.id, "merchant", e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Category</label>
                <select
                  value={receipt.category}
                  onChange={(e) => onUpdate(receipt.id, "category", e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Card Last 4</label>
                <input
                  type="text"
                  maxLength={4}
                  value={receipt.cardLastFour}
                  onChange={(e) =>
                    onUpdate(receipt.id, "cardLastFour", e.target.value.replace(/\D/g, ""))
                  }
                  placeholder="e.g. 1234"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                onClick={onDone}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium py-2 rounded-lg transition-colors"
              >
                Save
              </button>
              <button
                onClick={() => onDelete(receipt.id)}
                className="px-4 py-2 text-red-600 hover:bg-red-50 text-sm rounded-lg transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-3">
            {receipt.imagePreview && (
              <img
                src={receipt.imagePreview}
                alt="Receipt"
                className="w-16 h-16 object-cover rounded-lg shrink-0 border border-gray-100"
              />
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-gray-900 truncate">
                    {receipt.merchant || "Unknown merchant"}
                  </p>
                  <p className="text-sm text-gray-500">
                    {receipt.date || "No date"} &middot;{" "}
                    <span className="bg-gray-100 text-gray-600 text-xs px-2 py-0.5 rounded-full">
                      {receipt.category}
                    </span>
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-gray-900">
                    {receipt.total != null ? `$${receipt.total.toFixed(2)}` : "—"}
                  </p>
                  {receipt.cardLastFour && (
                    <p className="text-xs text-gray-500 font-mono">
                      ...{receipt.cardLastFour}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
      {!editing && (
        <div className="border-t border-gray-100 px-4 py-2">
          <button
            onClick={onEdit}
            className="text-xs text-blue-600 hover:text-blue-700 font-medium"
          >
            Edit
          </button>
        </div>
      )}
    </div>
  );
}

function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`animate-spin h-4 w-4 ${className}`}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
    </svg>
  );
}

function ReceiptIcon({ className = "" }: { className?: string }) {
  return (
    <svg className={`w-12 h-12 ${className}`} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 14l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
    </svg>
  );
}
