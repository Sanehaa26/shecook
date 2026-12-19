"use client";

import React, { useEffect, useRef, useState } from "react";
import { Upload, ImagePlus, Loader2, Trash2, RefreshCw, AlertCircle, CheckCircle2 } from "lucide-react";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

interface ImageDropzoneProps {
  value: string;
  onChange: (imageUrl: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
  disabled?: boolean;
}

export default function ImageDropzone({
  value,
  onChange,
  onUploadingChange,
  disabled = false,
}: ImageDropzoneProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef<number>(0);

  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [justUploaded, setJustUploaded] = useState<boolean>(false);

  // Clean up object URL when preview changes or component unmounts
  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  const setUploadingState = (uploading: boolean) => {
    setIsUploading(uploading);
    onUploadingChange?.(uploading);
  };

  const handleFileUpload = async (file: File) => {
    if (disabled || isUploading) return;

    setUploadError(null);
    setJustUploaded(false);

    if (!ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
      setUploadError("Please drop a valid image file (JPG, PNG, WebP, GIF, or AVIF).");
      return;
    }

    if (file.size === 0) {
      setUploadError("The selected image file is empty.");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setUploadError("Image size must be 5 MB or smaller.");
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setLocalPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return previewUrl;
    });

    setUploadingState(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/seller/upload", {
        method: "POST",
        body: formData,
      });

      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json?.data?.imageUrl) {
        setUploadError(json?.error?.message || "Failed to upload dish photo. Please try again.");
        setLocalPreviewUrl(null);
        return;
      }

      onChange(json.data.imageUrl);
      setLocalPreviewUrl(null);
      setJustUploaded(true);
    } catch {
      setUploadError("Network error while uploading image. Please check your connection.");
      setLocalPreviewUrl(null);
    } finally {
      setUploadingState(false);
    }
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled || isUploading) return;
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled || isUploading) return;
    e.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);

    if (disabled || isUploading) return;

    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      void handleFileUpload(droppedFile);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    e.target.value = "";
    if (selectedFile) {
      void handleFileUpload(selectedFile);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (disabled || isUploading) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const pastedFile = item.getAsFile();
        if (pastedFile) {
          e.preventDefault();
          void handleFileUpload(pastedFile);
          break;
        }
      }
    }
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled || isUploading) return;
    setUploadError(null);
    setJustUploaded(false);
    setLocalPreviewUrl(null);
    onChange("");
  };

  const openFilePicker = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (disabled || isUploading) return;
    fileInputRef.current?.click();
  };

  const displaySrc = localPreviewUrl || value;

  return (
    <div className="space-y-2">
      <input
        ref={fileInputRef}
        id="dishImageFile"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        onChange={handleInputChange}
        disabled={disabled || isUploading}
        className="hidden"
      />

      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label="Upload dish photo by dragging and dropping an image file or clicking to browse"
        onClick={() => openFilePicker()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openFilePicker();
          }
        }}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onPaste={handlePaste}
        className={`relative rounded-2xl border-2 border-dashed transition-all duration-200 overflow-hidden select-none focus:outline-none focus:ring-2 focus:ring-[#C85A32]/40 ${
          disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
        } ${
          isDragging
            ? "border-[#C85A32] bg-[#FBEBE5]/70 scale-[1.01] shadow-sm"
            : displaySrc
            ? "border-[#ECE5DC] bg-[#FAF7F2] hover:border-[#C85A32]/60"
            : "border-stone-300 bg-[#FAF7F2]/60 hover:border-[#C85A32] hover:bg-[#FBEBE5]/30"
        }`}
      >
        {displaySrc ? (
          <div className="relative h-40 w-full group">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={displaySrc}
              alt="Dish preview"
              className="w-full h-full object-cover"
            />

            {/* Uploading or Drag-Over Overlay */}
            {(isUploading || isDragging) && (
              <div className="absolute inset-0 bg-stone-900/60 backdrop-blur-[1px] flex flex-col items-center justify-center text-white p-3 text-center">
                {isUploading ? (
                  <>
                    <Loader2 className="w-6 h-6 animate-spin mb-1.5" />
                    <span className="text-xs font-semibold">Uploading dish photo...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-6 h-6 mb-1.5" />
                    <span className="text-xs font-semibold">Drop photo to replace</span>
                  </>
                )}
              </div>
            )}

            {/* Action Bar */}
            {!isUploading && !isDragging && (
              <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-stone-900/80 via-stone-900/40 to-transparent flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-white/95 truncate flex items-center gap-1">
                  {justUploaded ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      <span>Photo uploaded</span>
                    </>
                  ) : (
                    <span>Drop another image to replace</span>
                  )}
                </span>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={openFilePicker}
                    disabled={disabled}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/95 hover:bg-white text-stone-800 text-[11px] font-semibold shadow-xs transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Replace</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRemove}
                    disabled={disabled}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600/90 hover:bg-red-600 text-white text-[11px] font-semibold shadow-xs transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="py-6 px-4 flex flex-col items-center justify-center text-center gap-2">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                isDragging
                  ? "bg-[#C85A32] text-white"
                  : "bg-[#FBEBE5] text-[#C85A32]"
              }`}
            >
              {isUploading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : isDragging ? (
                <Upload className="w-5 h-5" />
              ) : (
                <ImagePlus className="w-5 h-5" />
              )}
            </div>

            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-stone-800">
                {isDragging
                  ? "Drop your dish photo here"
                  : "Drag & drop a dish photo here, or click to browse"}
              </p>
              <p className="text-[11px] text-stone-500">
                JPG, PNG, WebP, GIF, or AVIF • Max 5 MB (optional)
              </p>
            </div>
          </div>
        )}
      </div>

      {uploadError && (
        <div className="flex items-center gap-1.5 text-xs font-medium text-[#923A1A] bg-[#FDF0ED] border border-[#F6D4C7] rounded-xl px-3 py-2">
          <AlertCircle className="w-3.5 h-3.5 text-[#C85A32] shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}
    </div>
  );
}
