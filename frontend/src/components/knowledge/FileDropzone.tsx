"use client";

import { useRef, useState } from "react";
import { FileText, UploadCloud } from "lucide-react";
import { formatBytes } from "@/lib/formatters";

const EXTENSIONS = [".pdf", ".txt", ".md"];

interface FileDropzoneProps {
  file: File | null;
  maxBytes: number;
  disabled: boolean;
  /** Upload percentage while a request is running. */
  progress: number | null;
  onSelect: (file: File | null, error: string | null) => void;
}

function validateFile(file: File, maxBytes: number): string | null {
  const name = file.name.toLowerCase();
  if (!EXTENSIONS.some((extension) => name.endsWith(extension))) {
    return "Choose a PDF (.pdf), text (.txt), or Markdown (.md) file.";
  }
  if (file.size === 0) return "This file is empty.";
  if (file.size > maxBytes) {
    return `This file is ${formatBytes(file.size)}. The limit is ${formatBytes(maxBytes)}.`;
  }
  return null;
}

/** File picker with drag and drop. The backend repeats and extends these checks. */
export function FileDropzone({
  file,
  maxBytes,
  disabled,
  progress,
  onSelect,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  function handleFiles(files: FileList | null) {
    if (disabled || !files || files.length === 0) return;
    if (files.length > 1) {
      onSelect(null, "Upload one file at a time.");
      return;
    }
    const selected = files[0]!;
    const error = validateFile(selected, maxBytes);
    onSelect(error ? null : selected, error);
  }

  const Icon = file ? FileText : UploadCloud;
  return (
    <div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          handleFiles(event.dataTransfer.files);
        }}
        className={`flex w-full cursor-pointer flex-col items-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed ${
          isDragging
            ? "border-accent bg-surface-elevated"
            : "border-border-strong bg-canvas hover:bg-surface-elevated"
        }`}
      >
        <Icon
          className="h-5 w-5 text-ink-muted"
          strokeWidth={1.5}
          aria-hidden="true"
        />
        <span className="mt-3 max-w-full break-all text-sm font-medium text-ink">
          {file ? file.name : "Drop a file here or click to browse"}
        </span>
        <span className="mt-1 text-xs text-ink-muted">
          {file
            ? `${formatBytes(file.size)}, click to choose another file`
            : `PDF, text, or Markdown, up to ${formatBytes(maxBytes)}`}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={EXTENSIONS.join(",")}
        aria-label="Document file"
        className="hidden"
        onChange={(event) => {
          handleFiles(event.target.files);
          event.target.value = "";
        }}
      />
      {progress !== null ? (
        <div className="mt-3">
          <div
            role="progressbar"
            aria-label="Upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-1.5 overflow-hidden rounded-full bg-surface-elevated"
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs text-ink-muted">
            {progress < 100 ? `Uploading ${progress}%` : "Checking the file"}
          </p>
        </div>
      ) : null}
    </div>
  );
}
