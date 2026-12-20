"use client";

import { cn } from "cn";
import { FileText, Upload, X } from "lucide-react";
import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { deleteUploadedFile, uploadFile } from "@/lib/cloudinary/upload";
import { UPLOAD_KINDS, formatBytes, type UploadKind, type UploadedFile } from "@/lib/cloudinary/upload-kinds";

import { CloudinaryImage } from "./cloudinary-image";

type UploadItem = {
  id: string;
  name: string;
  size: number;
  status: "uploading" | "done" | "error" | "removing";
  progress: number;
  error?: string;
  result?: UploadedFile;
  controller: AbortController;
};

type FileUploaderProps = {
  /** Loại file được nhận — khai báo ở src/lib/cloudinary/upload-kinds.ts. */
  kind: UploadKind;
  multiple?: boolean;
  /** Gọi mỗi khi danh sách file đã upload xong thay đổi — lưu `publicId` vào database ở đây. */
  onChange?: (files: UploadedFile[]) => void;
  className?: string;
};

/**
 * Ô chọn / kéo-thả file, upload thẳng lên Cloudinary với thanh tiến độ.
 *
 *   <FileUploader kind="image" multiple onChange={(files) => setImages(files)} />
 */
export function FileUploader({ kind, multiple = false, onChange, className }: FileUploaderProps) {
  const config = UPLOAD_KINDS[kind];
  const inputId = useId();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  // Giữ bản mới nhất của danh sách để các upload chạy song song không ghi đè lên nhau.
  const itemsRef = useRef<UploadItem[]>([]);

  function commit(next: UploadItem[]) {
    const previousDone = doneFiles(itemsRef.current);
    itemsRef.current = next;
    setItems(next);

    const nextDone = doneFiles(next);
    const changed =
      previousDone.length !== nextDone.length || previousDone.some((file, index) => file !== nextDone[index]);
    if (changed) onChange?.(nextDone);
  }

  function patch(id: string, changes: Partial<UploadItem>) {
    commit(itemsRef.current.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  }

  function addFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    const files = multiple ? Array.from(fileList) : [fileList[0]];

    const newItems = files.map<UploadItem>((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      size: file.size,
      status: "uploading",
      progress: 0,
      controller: new AbortController(),
    }));

    // Chế độ một file: file mới thay thế file cũ trong danh sách (file cũ vẫn còn trên Cloudinary
    // cho tới khi người dùng bấm xoá).
    commit(multiple ? [...itemsRef.current, ...newItems] : newItems);

    newItems.forEach((item, index) => {
      uploadFile(files[index], kind, {
        signal: item.controller.signal,
        onProgress: (progress) => patch(item.id, { progress }),
      }).then(
        (result) => patch(item.id, { status: "done", progress: 100, result }),
        (error: unknown) =>
          patch(item.id, { status: "error", error: error instanceof Error ? error.message : "Upload thất bại." }),
      );
    });
  }

  async function remove(item: UploadItem) {
    if (item.status === "uploading") item.controller.abort();

    if (item.status === "done" && item.result) {
      patch(item.id, { status: "removing" });
      try {
        await deleteUploadedFile(item.result);
      } catch (error) {
        patch(item.id, { status: "done", error: error instanceof Error ? error.message : "Không xoá được file." });
        return;
      }
    }

    commit(itemsRef.current.filter((current) => current.id !== item.id));
  }

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <label
        htmlFor={inputId}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          addFiles(event.dataTransfer.files);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center transition-colors",
          "hover:bg-muted/50 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
          isDragging && "border-ring bg-muted/50",
        )}
      >
        <Upload className="size-5 text-muted-foreground" aria-hidden />
        <span className="text-sm font-medium">
          Kéo thả hoặc bấm để chọn {config.label.toLowerCase()}
        </span>
        <span className="text-xs text-muted-foreground">
          {config.formats.join(", ").toUpperCase()} · tối đa {formatBytes(config.maxBytes)}
        </span>
        <input
          id={inputId}
          type="file"
          accept={config.accept}
          multiple={multiple}
          className="sr-only"
          onChange={(event) => {
            addFiles(event.target.files);
            // Cho phép chọn lại đúng file vừa chọn.
            event.target.value = "";
          }}
        />
      </label>

      {items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 rounded-lg border p-2">
              <Preview item={item} />

              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2">
                  {item.result ? (
                    <a
                      href={item.result.url}
                      target="_blank"
                      rel="noreferrer"
                      className="truncate text-sm font-medium underline-offset-3 hover:underline"
                    >
                      {item.name}
                    </a>
                  ) : (
                    <span className="truncate text-sm font-medium">{item.name}</span>
                  )}
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatBytes(item.size)}</span>
                </div>

                {item.status === "uploading" && (
                  <Progress value={item.progress} aria-label={`Đang tải lên ${item.name}`} />
                )}
                {item.error && (
                  <p role="alert" className="text-xs text-destructive">
                    {item.error}
                  </p>
                )}
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={item.status === "removing"}
                onClick={() => remove(item)}
                aria-label={item.status === "uploading" ? `Huỷ tải lên ${item.name}` : `Xoá ${item.name}`}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function doneFiles(items: UploadItem[]): UploadedFile[] {
  return items.flatMap((item) => (item.status !== "uploading" && item.status !== "error" && item.result ? [item.result] : []));
}

function Preview({ item }: { item: UploadItem }) {
  if (item.result?.resourceType === "image") {
    return (
      <CloudinaryImage
        src={item.result.publicId}
        alt=""
        width={40}
        height={40}
        className="size-10 shrink-0 rounded-md object-cover"
      />
    );
  }

  return (
    <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
      <FileText className="size-4" aria-hidden />
    </div>
  );
}
