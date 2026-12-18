import { Button } from "@/components/ui/button";
import { ImagePlus, Loader2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Take a photo straight from the phone, downscale it in the browser, and
 * store it server-side; `onChange` receives the /api/media URL. Used by the
 * shop product editor and the marketing flyer picker.
 */
async function prepareImage(file: File): Promise<{ dataBase64: string; mimeType: string }> {
  const dataUrl: string = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Couldn't read that file"));
    r.readAsDataURL(file);
  });
  // Canvas re-encoding would freeze an animated GIF — pass those through.
  if (file.type === "image/gif") {
    return { dataBase64: dataUrl.split(",")[1], mimeType: file.type };
  }
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("That doesn't look like an image"));
    img.src = dataUrl;
  });
  const MAX_DIM = 1600;
  const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
  if (scale === 1 && file.size < 900_000) {
    return { dataBase64: dataUrl.split(",")[1], mimeType: file.type };
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const keepPng = file.type === "image/png";
  const out = canvas.toDataURL(keepPng ? "image/png" : "image/jpeg", 0.85);
  return { dataBase64: out.split(",")[1], mimeType: keepPng ? "image/png" : "image/jpeg" };
}

export default function ImageUploadField({
  value,
  onChange,
  buttonLabel = "Upload photo",
}: {
  value: string | null | undefined;
  onChange: (url: string | null) => void;
  buttonLabel?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const pick = async (file: File) => {
    setUploading(true);
    try {
      const { dataBase64, mimeType } = await prepareImage(file);
      const res = await fetch("/api/uploads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ filename: file.name, mimeType, dataBase64 }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) throw new Error(json?.error ?? "Upload failed — please try again.");
      onChange(json.url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="flex items-center gap-3">
      <input aria-label="Upload image"
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void pick(f);
        }}
      />
      {value ? (
        <div className="relative">
          <img src={value} alt="" className="h-16 w-16 rounded-lg object-cover border" />
          <button
            type="button"
            title="Remove image"
            onClick={() => onChange(null)}
            className="absolute -top-2 -right-2 h-5 w-5 rounded-full bg-foreground text-background flex items-center justify-center"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
      >
        {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
        {uploading ? "Uploading..." : value ? "Replace" : buttonLabel}
      </Button>
    </div>
  );
}
