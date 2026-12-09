"use client";

import { useState, useRef } from "react";
import { compressImageFile, isValidImageInput } from "@/lib/image-upload";

interface ImageEditorModalProps {
  title: string;
  subtitle?: string;
  currentImageUrl: string;
  defaultImageUrl: string;
  aspect?: "avatar" | "vehicle";
  onSave: (newImageUrl: string) => Promise<void> | void;
  onClose: () => void;
}

export default function ImageEditorModal({
  title,
  subtitle,
  currentImageUrl,
  defaultImageUrl,
  aspect = "avatar",
  onSave,
  onClose,
}: ImageEditorModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string>(currentImageUrl);
  const [urlInput, setUrlInput] = useState<string>(
    currentImageUrl.startsWith("data:") ? "" : currentImageUrl
  );
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError("");
    setProcessing(true);
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: aspect === "avatar" ? 420 : 960,
        maxHeight: aspect === "avatar" ? 420 : 640,
        quality: 0.82,
      });
      setPreviewUrl(compressed);
      setUrlInput("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal memproses foto.");
    } finally {
      setProcessing(false);
      e.target.value = "";
    }
  };

  const handleApplyUrl = () => {
    const trimmed = urlInput.trim();
    if (!isValidImageInput(trimmed)) {
      setError("Masukkan URL gambar yang valid (diawali http://, https://, atau /).");
      return;
    }
    setError("");
    setPreviewUrl(trimmed);
  };

  const handleResetDefault = () => {
    setError("");
    setPreviewUrl(defaultImageUrl);
    setUrlInput(defaultImageUrl);
  };

  const handleSubmit = async () => {
    if (!isValidImageInput(previewUrl)) {
      setError("Foto belum valid. Silakan upload foto atau masukkan URL gambar.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(previewUrl);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan foto.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-container-lowest w-full max-w-md rounded-3xl p-6 shadow-2xl flex flex-col gap-4 animate-in zoom-in-95 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-surface-container-high/60">
          <div>
            <h3 className="font-headline-sm text-base font-bold text-on-surface">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-on-surface-variant mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant hover:text-on-surface"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
              close
            </span>
          </button>
        </div>

        {/* Live Preview */}
        <div className="flex flex-col items-center gap-3 py-2">
          {aspect === "avatar" ? (
            <div className="relative">
              <img
                src={previewUrl || defaultImageUrl}
                alt="Preview Profil"
                onError={() => setError("URL gambar tidak dapat dimuat. Periksa kembali tautan.")}
                className="w-28 h-28 rounded-full object-cover ring-4 ring-primary-container/30 shadow-lg bg-surface-container"
              />
              {processing && (
                <div className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center">
                  <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>
          ) : (
            <div className="relative w-full h-48 rounded-2xl overflow-hidden border border-surface-container-high bg-surface-container-low shadow-inner">
              <img
                src={previewUrl || defaultImageUrl}
                alt="Preview Kendaraan"
                onError={() => setError("URL gambar tidak dapat dimuat. Periksa kembali tautan.")}
                className="w-full h-full object-cover"
              />
              {processing && (
                <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                  <div className="w-7 h-7 border-2 border-white border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>
          )}

          {/* Upload File Button */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="w-full flex gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={processing || saving}
              className="flex-1 h-11 rounded-xl bg-secondary text-on-secondary font-bold text-xs flex items-center justify-center gap-2 shadow-sm hover:brightness-105 active:scale-95 transition-all disabled:opacity-60"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                photo_camera
              </span>
              <span>{processing ? "Memproses..." : "Pilih Foto dari Perangkat"}</span>
            </button>

            <button
              type="button"
              onClick={handleResetDefault}
              disabled={processing || saving}
              title="Kembalikan ke foto default"
              className="px-3.5 h-11 rounded-xl bg-surface-container text-on-surface-variant font-semibold text-xs hover:bg-surface-container-high flex items-center gap-1"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                restart_alt
              </span>
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Optional Image URL Input */}
        <div className="bg-surface-container-low rounded-2xl p-3 flex flex-col gap-2">
          <label className="text-[11px] font-bold text-on-surface-variant">
            Atau masukkan URL foto langsung (opsional):
          </label>
          <div className="flex gap-2">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://contoh.com/foto.jpg"
              className="flex-1 h-10 px-3 bg-surface-container-lowest rounded-xl text-xs text-on-surface border border-surface-container-high focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <button
              type="button"
              onClick={handleApplyUrl}
              className="px-3.5 h-10 rounded-xl bg-surface-container-high text-on-surface font-bold text-xs hover:brightness-95"
            >
              Terapkan
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-error-container/40 border border-error/30 text-error text-xs font-semibold flex items-center gap-2">
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
              error
            </span>
            <span>{error}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex-1 h-11 rounded-xl bg-surface-container text-on-surface-variant font-bold text-xs hover:bg-surface-container-high"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving || processing}
            className="flex-1 h-11 rounded-xl bg-primary text-on-primary font-bold text-xs shadow-md hover:brightness-105 active:scale-95 transition-all flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
              save
            </span>
            <span>{saving ? "Menyimpan..." : "Simpan Foto"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
