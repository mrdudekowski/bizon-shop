"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { FocalPoint, FocalViewport, MediaListItem, VideoPlacement } from "@/admin/domain/types";
import { FOCAL_VIEWPORTS } from "@/admin/domain/types";
import { browserAdminClient } from "@/admin/client/localStore";
import { AdminClientError } from "@/admin/client/errors";
import { resolveMediaPreviewUrl } from "@/admin/domain/catalogPreviewUrl";
import { previewAspectRatio, type PageImageFrame } from "@/admin/pages/pageImageFrame";
import { MediaPicker } from "./MediaPicker";
import styles from "./VideoPlacementFields.module.css";

type Props = { label: string; value: VideoPlacement | null | undefined; onChange(value: VideoPlacement | null): void; frame: PageImageFrame; helperText?: string };
const DEFAULT_POINT: FocalPoint = { x: .5, y: .5 };
function pointFor(value: VideoPlacement | null | undefined, viewport: FocalViewport): FocalPoint { return value?.focalByViewport?.[viewport] ?? DEFAULT_POINT; }
const MIN_VIDEO_SCALE = .25;
function fitScaleFor(asset: MediaListItem | null | undefined, frame: PageImageFrame, viewport: FocalViewport): number {
  if (viewport !== "mobile" || !asset?.videoMetadata?.width || !asset.videoMetadata.height) return 1;
  const sourceAspect = asset.videoMetadata.width / asset.videoMetadata.height;
  const frameAspect = previewAspectRatio(frame.id, viewport);
  const fitScale = sourceAspect > frameAspect ? frameAspect / sourceAspect : sourceAspect / frameAspect;
  return Math.min(1, Math.max(MIN_VIDEO_SCALE, fitScale));
}
function scaleFor(value: VideoPlacement | null | undefined, viewport: FocalViewport, frame: PageImageFrame, asset: MediaListItem | null): number {
  const scale = value?.scaleByViewport?.[viewport] ?? fitScaleFor(asset, frame, viewport);
  return Number.isFinite(scale) ? Math.min(3, Math.max(MIN_VIDEO_SCALE, scale)) : 1;
}
function clamp(value: number) { return Math.min(1, Math.max(0, value)); }
function updatePoint(value: VideoPlacement, viewport: FocalViewport, point: FocalPoint): VideoPlacement {
  return { ...value, focalByViewport: Object.fromEntries(FOCAL_VIEWPORTS.map((mode) => [mode, mode === viewport ? { x: clamp(point.x), y: clamp(point.y) } : pointFor(value, mode)])) };
}
function updateScale(value: VideoPlacement, viewport: FocalViewport, scale: number, frame: PageImageFrame, asset: MediaListItem | null): VideoPlacement {
  return { ...value, scaleByViewport: Object.fromEntries(FOCAL_VIEWPORTS.map((mode) => [mode, mode === viewport ? Math.min(3, Math.max(MIN_VIDEO_SCALE, scale)) : scaleFor(value, mode, frame, asset)])) };
}

export function VideoPlacementFields({ label, value, onChange, frame, helperText }: Props) {
  const [viewport, setViewport] = useState<FocalViewport>("desktop");
  const [asset, setAsset] = useState<MediaListItem | null>(null);
  const [progress, setProgress] = useState<{ sent: number; total: number } | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const drag = useRef<{ x: number; y: number; point: FocalPoint } | null>(null);
  useEffect(() => {
    let active = true;
    if (value?.assetId) void browserAdminClient().listAssets().then((items) => {
      if (active) setAsset(items.find((item) => item.id === value.assetId) ?? null);
    });
    return () => { active = false; controller.current?.abort(); };
  }, [value?.assetId]);
  const fittedLegacyAsset = useRef<string | null>(null);
  useEffect(() => {
    if (!asset || !value || fittedLegacyAsset.current === asset.id) return;
    fittedLegacyAsset.current = asset.id;
    const scales = value.scaleByViewport;
    if (scales?.desktop === 1 && scales.tablet === 1 && scales.mobile === 1) {
      const mobileScale = fitScaleFor(asset, frame, "mobile");
      if (mobileScale < 1) onChange({ ...value, scaleByViewport: { ...scales, mobile: mobileScale } });
    }
  }, [asset, value, frame, onChange]);

  async function acceptFile(file?: File) {
    if (!file || controller.current) return;
    setError("");
    const activeController = new AbortController();
    controller.current = activeController;
    setProgress({ sent: 0, total: file.size });
    let succeeded = false;
    try {
      const result = await browserAdminClient().uploadVideo(file, (sent, total) => setProgress({ sent, total }), (next) => setStatus(next), activeController.signal);
      const items = await browserAdminClient().listAssets();
      const nextAsset = items.find((item) => item.id === result.id);
      if (!nextAsset || nextAsset.videoStatus !== "ready") throw new AdminClientError("publish_blocked");
      setAsset(nextAsset);
      onChange({ assetId: result.id, focalByViewport: { desktop: DEFAULT_POINT, tablet: DEFAULT_POINT, mobile: DEFAULT_POINT }, scaleByViewport: { desktop: 1, tablet: 1, mobile: fitScaleFor(nextAsset, frame, "mobile") } });
      succeeded = true;
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) setError(cause instanceof AdminClientError && cause.code === "publish_blocked" ? "Нужен корректный MP4 до 500 МБ." : "Не удалось загрузить или обработать видео.");
    } finally {
      controller.current = null;
      if (activeController.signal.aborted || !succeeded) { setProgress(null); setStatus(""); }
    }
  }

  async function choose(nextAsset: MediaListItem) {
    if (nextAsset.mimeType !== "video/mp4" || nextAsset.videoStatus !== "ready") throw new Error("video_not_ready");
    setError("");
    setProgress(null);
    setStatus("");
    setAsset(nextAsset);
    onChange(value?.assetId === nextAsset.id ? value : { assetId: nextAsset.id, focalByViewport: { desktop: DEFAULT_POINT, tablet: DEFAULT_POINT, mobile: DEFAULT_POINT }, scaleByViewport: { desktop: 1, tablet: 1, mobile: fitScaleFor(nextAsset, frame, "mobile") } });
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const start = drag.current;
    if (!start || !event.currentTarget.hasPointerCapture(event.pointerId) || !value) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const aspect = asset?.videoMetadata?.width && asset.videoMetadata.height ? asset.videoMetadata.width / asset.videoMetadata.height : 16 / 9;
    const frameAspect = bounds.width / bounds.height;
    const scale = scaleFor(value, viewport, frame, asset);
    const overflowX = aspect > frameAspect ? bounds.height * aspect * scale - bounds.width : 0;
    const overflowY = aspect < frameAspect ? bounds.width / aspect * scale - bounds.height : 0;
    const next = { x: overflowX > 0 ? clamp(start.point.x - (event.clientX - start.x) / overflowX) : start.point.x, y: overflowY > 0 ? clamp(start.point.y - (event.clientY - start.y) / overflowY) : start.point.y };
    onChange(updatePoint(value, viewport, next));
  }

  const point = pointFor(value, viewport);
  const scale = scaleFor(value, viewport, frame, asset);
  const poster = resolveMediaPreviewUrl(asset?.videoMetadata?.posterUrl ?? null);
  const source = (viewport === "desktop" ? asset?.videoMetadata?.renditions?.desktop : asset?.videoMetadata?.renditions?.compact) ?? asset?.videoMetadata?.renditions?.desktop ?? null;
  return <fieldset className={styles.fields}>
    <legend>{label}</legend>
    {helperText ? <p className={styles.help}>{helperText}</p> : null}
    {!value ? <div className={styles.actions}>
      <label className={styles.filePick}>Загрузить видео MP4<input type="file" accept=".mp4,video/mp4" disabled={Boolean(controller.current)} onChange={(event) => { void acceptFile(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} /></label>
      <MediaPicker filterMimeTypes={["video/mp4"]} allowUpload={false} pickerTitle="Выбрать готовое видео" itemLabel="видео" emptyMessage="Готовых видео пока нет." onSelect={choose} />
    </div> : <>
      <div className={styles.preview} data-video-viewport={viewport} style={{ aspectRatio: previewAspectRatio(frame.id, viewport) }}>
        {source ? <video key={source} src={source} poster={poster ?? undefined} muted loop autoPlay playsInline aria-label={`${label}: предпросмотр`} style={{ transform: `scale(${scale})`, transformOrigin: `${point.x * 100}% ${point.y * 100}%`, objectPosition: `${point.x * 100}% ${point.y * 100}%` }} /> : poster ? <img src={poster} alt="Постер видео" /> : <span>Видео {value.assetId}</span>}
        <button type="button" className={styles.drag} aria-label={`Положение видео (${viewport})`} onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); drag.current = { x: event.clientX, y: event.clientY, point }; }} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
      </div>
      <p className={styles.help}>Перетащите видео в нужное положение. Настройки сохраняются отдельно для каждого экрана.</p>
      <div className={styles.controls} role="group" aria-label="Разрешение для настройки видео">
        {FOCAL_VIEWPORTS.map((mode) => <button key={mode} type="button" aria-pressed={viewport === mode} onClick={() => setViewport(mode)}>{mode === "desktop" ? "Широкий экран" : mode === "tablet" ? "Планшет" : "Телефон"}</button>)}
      </div>
      <label className={styles.zoom}>Масштаб кадра: {Math.round(scale * 100)}%<input aria-label="Масштаб видео" type="range" min={MIN_VIDEO_SCALE} max="3" step="0.05" value={scale} onChange={(event) => onChange(updateScale(value, viewport, Number(event.target.value), frame, asset))} /></label>
      <button type="button" className="ghost" onClick={() => { onChange(null); setAsset(null); setProgress(null); setStatus(""); setError(""); }}>Убрать видео</button>
    </>}
    {progress ? <div className={styles.status} aria-live="polite"><span>{status === "processing" ? "Готовим видео для сайта…" : status === "ready" ? "Видео готово" : status === "failed" ? "Не удалось обработать видео" : `${Math.floor(progress.sent / Math.max(progress.total, 1) * 100)}% загружено`}</span><progress max={progress.total || 1} value={progress.sent} />{controller.current ? <button type="button" className="ghost" onClick={() => controller.current?.abort()}>Отменить загрузку</button> : null}</div> : null}
    {error ? <p role="alert" className={styles.error}>{error}</p> : null}
  </fieldset>;
}
