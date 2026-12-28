import { useState } from "react";
import type { MediaListItem } from "@/admin/domain/types";
import { resolveMediaPreviewUrl } from "@/admin/domain/catalogPreviewUrl";
import { Icon } from "@/admin/ui/Icon";

export function MediaThumbnail({ asset, className }: { asset: MediaListItem; className: string }) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const pdf = asset.mimeType === "application/pdf";
  const video = asset.mimeType === "video/mp4";
  const src = pdf ? null : resolveMediaPreviewUrl(video ? asset.videoMetadata?.posterUrl : asset.dataUrl);
  if (src && failedSrc !== src) {
    return <img className={className} src={src} alt="" loading="lazy" onError={() => setFailedSrc(src)} />;
  }
  return <span className={className} aria-hidden="true">{pdf ? "PDF" : video ? "MP4" : <Icon name="image" />}</span>;
}
