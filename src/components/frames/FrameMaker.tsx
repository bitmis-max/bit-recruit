"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { getSupabaseClient } from "../../lib/supabase/client";
import { CubeMark } from "../site/CubeMark";
import { SiteLink } from "../site/SiteLink";
import "./frames.css";
import { frameImageUrl, uuidPattern, type AvatarFrame } from "./frameUrl";

type Loaded = { key: string; frame: AvatarFrame | null; img: HTMLImageElement | null; error: string };
type Photo = { id: number; img: HTMLImageElement };
type Offset = { x: number; y: number };

const EXPORT_SIZE = 1080;
const PREVIEW_SIZE = 540;
const ROUND_SIZE = 160;
const MAX_ZOOM = 3;
const STEP = 0.1;

// Độ lệch tính theo tỉ lệ cạnh khung (không phụ thuộc kích thước canvas) để xem trước và xuất ảnh khớp nhau.
function clampOffset(photo: Photo | null, zoom: number, offset: Offset): Offset {
  if (!photo) return { x: 0, y: 0 };
  const { naturalWidth: w, naturalHeight: h } = photo.img;
  const min = Math.min(w, h);
  const maxX = Math.max(0, ((w / min) * zoom - 1) / 2);
  const maxY = Math.max(0, ((h / min) * zoom - 1) / 2);
  return { x: Math.min(maxX, Math.max(-maxX, offset.x)), y: Math.min(maxY, Math.max(-maxY, offset.y)) };
}

function drawAvatar(canvas: HTMLCanvasElement, frameImg: HTMLImageElement, photo: Photo | null, zoom: number, offset: Offset) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const size = canvas.width;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = photo ? "#ffffff" : "#e6edf6";
  ctx.fillRect(0, 0, size, size);
  if (photo) {
    const { naturalWidth: w, naturalHeight: h } = photo.img;
    const scale = (size / Math.min(w, h)) * zoom;
    ctx.drawImage(photo.img, size / 2 + offset.x * size - (w * scale) / 2, size / 2 + offset.y * size - (h * scale) / 2, w * scale, h * scale);
  }
  ctx.drawImage(frameImg, 0, 0, size, size);
}

function loadImage(src: string, crossOrigin?: "anonymous"): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = crossOrigin;
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("load"));
    img.src = src;
  });
}

function FrameEditor({ frame, frameImg }: { frame: AvatarFrame; frameImg: HTMLImageElement }) {
  const mainRef = useRef<HTMLCanvasElement>(null);
  const roundRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ pointerId: number; x: number; y: number; start: Offset } | null>(null);
  const photoCounter = useRef(0);
  const resultRef = useRef<string>("");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rawOffset, setRawOffset] = useState<Offset>({ x: 0, y: 0 });
  const [result, setResult] = useState<{ url: string; stamp: string } | null>(null);
  const [error, setError] = useState("");
  const offset = useMemo(() => clampOffset(photo, zoom, rawOffset), [photo, zoom, rawOffset]);
  const stamp = `${photo?.id ?? 0}|${zoom}|${offset.x}|${offset.y}`;

  useEffect(() => {
    if (mainRef.current) drawAvatar(mainRef.current, frameImg, photo, zoom, offset);
    if (roundRef.current) drawAvatar(roundRef.current, frameImg, photo, zoom, offset);
  }, [frameImg, photo, zoom, offset]);

  useEffect(() => () => { if (resultRef.current) URL.revokeObjectURL(resultRef.current); }, []);

  async function pickFile(file: File | undefined) {
    if (!file) return;
    setError("");
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      photoCounter.current += 1;
      setPhoto({ id: photoCounter.current, img });
      setZoom(1);
      setRawOffset({ x: 0, y: 0 });
    } catch {
      setError("Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG khác.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (!photo) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, start: offset };
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const width = event.currentTarget.getBoundingClientRect().width || 1;
    setRawOffset({ x: drag.start.x + (event.clientX - drag.x) / width, y: drag.start.y + (event.clientY - drag.y) / width });
  }

  function endDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    const moves: Record<string, Offset> = { ArrowLeft: { x: -0.02, y: 0 }, ArrowRight: { x: 0.02, y: 0 }, ArrowUp: { x: 0, y: -0.02 }, ArrowDown: { x: 0, y: 0.02 } };
    const move = moves[event.key];
    if (!move || !photo) return;
    event.preventDefault();
    setRawOffset({ x: offset.x + move.x, y: offset.y + move.y });
  }

  function changeZoom(next: number) {
    setZoom(Math.min(MAX_ZOOM, Math.max(1, Math.round(next * 100) / 100)));
  }

  function createResult() {
    if (!photo) return;
    setError("");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = EXPORT_SIZE;
      canvas.height = EXPORT_SIZE;
      drawAvatar(canvas, frameImg, photo, zoom, offset);
      const currentStamp = stamp;
      canvas.toBlob((blob) => {
        if (!blob) { setError("Không tạo được ảnh. Hãy thử lại."); return; }
        if (resultRef.current) URL.revokeObjectURL(resultRef.current);
        const url = URL.createObjectURL(blob);
        resultRef.current = url;
        setResult({ url, stamp: currentStamp });
      }, "image/png");
    } catch {
      setError("Trình duyệt không cho xuất ảnh này. Hãy thử trình duyệt khác.");
    }
  }

  const fileName = `avatar-${frame.name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "khung"}.png`;
  const freshResult = result && result.stamp === stamp ? result : null;

  return <>
    <div className="frame-art"><div className="frame-stage">
      <div className="frame-canvas">
        <canvas ref={mainRef} width={PREVIEW_SIZE} height={PREVIEW_SIZE} role="img" aria-label={photo ? "Ảnh đang ghép với khung. Kéo để căn lại, hoặc dùng phím mũi tên." : "Khung avatar, chưa có ảnh của bạn"} tabIndex={photo ? 0 : -1}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag} onKeyDown={onKeyDown} data-ready={photo ? "" : undefined} />
        {!photo && <p>Chọn ảnh của bạn để ghép vào khung</p>}
      </div>
      {photo && <p>Kéo ảnh bằng ngón tay để căn lại.</p>}
    </div></div>

    <div className="frame-panel">
      <FrameTitle name={frame.name} />
      <section aria-labelledby="step-pick">
        <h2 id="step-pick" className="site-h3">1. Chọn ảnh của bạn</h2>
        <label className={`site-btn frame-pick ${photo ? "site-btn-outline" : ""}`}>
          {photo ? "Đổi ảnh khác" : "Chọn ảnh từ máy"}
          <input type="file" accept="image/*" className="sr-only" onChange={(event) => { void pickFile(event.target.files?.[0]); event.currentTarget.value = ""; }} />
        </label>
        <p className="site-hint">Ảnh được ghép ngay trên máy của bạn và không được tải lên đâu cả.</p>
      </section>

      <section aria-labelledby="step-adjust" data-off={photo ? undefined : ""}>
        <h2 id="step-adjust" className="site-h3">2. Căn ảnh</h2>
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Thu nhỏ" disabled={!photo || zoom <= 1} onClick={() => changeZoom(zoom - STEP)} className="site-square frame-zoom"><ZoomIcon d="M5 12h14" /></button>
          <label className="min-w-0 flex-1"><span className="sr-only">Phóng to</span>
            <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} disabled={!photo} onChange={(event) => changeZoom(Number(event.target.value))} className="frame-range" />
          </label>
          <button type="button" aria-label="Phóng to" disabled={!photo || zoom >= MAX_ZOOM} onClick={() => changeZoom(zoom + STEP)} className="site-square frame-zoom"><ZoomIcon d="M12 5v14M5 12h14" /></button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button type="button" disabled={!photo} onClick={() => { setZoom(1); setRawOffset({ x: 0, y: 0 }); }} className="site-btn site-btn-outline">Đặt lại vị trí</button>
          <div className="flex items-center gap-3"><canvas ref={roundRef} width={ROUND_SIZE} height={ROUND_SIZE} aria-hidden="true" className="size-20 rounded-full bg-white" /><p className="site-hint">Xem trước<br />dạng tròn</p></div>
        </div>
      </section>

      <section aria-labelledby="step-save" data-off={photo ? undefined : ""}>
        <h2 id="step-save" className="site-h3">3. Tải avatar về</h2>
        <button type="button" disabled={!photo} onClick={createResult} className={`site-btn ${freshResult ? "site-btn-outline" : "site-btn-primary"}`}>Tạo ảnh {EXPORT_SIZE}×{EXPORT_SIZE}</button>
        {error && <p role="alert" className="site-notice">{error}</p>}
        {freshResult && <div role="status" ref={showResult} className="frame-result">
          <img src={freshResult.url} alt="Avatar đã ghép khung" />
          <div>
            <p className="font-semibold text-success">Ảnh đã sẵn sàng.</p>
            <a href={freshResult.url} download={fileName} className="site-btn site-btn-primary">Tải ảnh PNG về máy</a>
            <p className="site-hint">Nếu điện thoại không tự tải, hãy nhấn giữ ảnh rồi chọn Lưu ảnh.</p>
          </div>
        </div>}
      </section>
    </div>
  </>;
}

// Kết quả hiện dưới nút: trên điện thoại thường nằm khuất, nên cuộn tới.
function showResult(node: HTMLElement | null) {
  node?.scrollIntoView({ block: "nearest" });
}

function ZoomIcon({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" width={24} height={24} fill="none" stroke="currentColor" strokeWidth={2.6} aria-hidden="true"><path d={d} /></svg>;
}

function FrameTitle({ name }: { name?: string }) {
  return <header><h1 className="site-h1">Tạo avatar có khung</h1>{name && <p className="site-lead">Khung: {name}</p>}</header>;
}

export function FrameMaker({ frameId }: { frameId: string }) {
  const supabase = useMemo(() => getSupabaseClient(), []);
  const validId = uuidPattern.test(frameId);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!supabase || !validId) return;
    let active = true;
    (async () => {
      const { data, error } = await supabase.from("avatar_frames").select("id,name,image_path").eq("id", frameId).maybeSingle();
      if (!active) return;
      if (error) { setLoaded({ key: frameId, frame: null, img: null, error: "Không tải được khung. Vui lòng thử lại." }); return; }
      if (!data) { setLoaded({ key: frameId, frame: null, img: null, error: "" }); return; }
      const frame = data as AvatarFrame;
      try {
        // crossOrigin để canvas không bị "tainted" và vẫn xuất được PNG.
        const img = await loadImage(frameImageUrl(frame.image_path), "anonymous");
        if (active) setLoaded({ key: frameId, frame, img, error: "" });
      } catch {
        if (active) setLoaded({ key: frameId, frame, img: null, error: "Không tải được ảnh khung. Vui lòng thử lại." });
      }
    })();
    return () => { active = false; };
  }, [supabase, frameId, validId]);

  const state = loaded?.key === frameId ? loaded : null;
  const notFound = !validId || (state && !state.frame && !state.error);

  if (state?.frame && state.img) return <FrameEditor key={state.frame.id} frame={state.frame} frameImg={state.img} />;

  const waiting = !!supabase && !notFound && !state;
  return <>
    <div className="frame-art" aria-hidden="true"><CubeMark className={waiting ? "frame-wait" : ""} /></div>
    <div className="frame-panel">
      <FrameTitle name={state?.frame?.name} />
      {!supabase ? <p role="alert" className="site-notice site-notice-warm">Hệ thống chưa được cấu hình. Vui lòng quay lại sau.</p>
        : notFound ? <div role="alert" className="grid justify-items-start gap-4"><p className="text-xl font-semibold">Không tìm thấy khung này.</p><p>Link có thể bị sai hoặc khung đã bị xóa. Hãy hỏi lại Ban chủ chốt để lấy link mới.</p><SiteLink href="/" className="site-btn">Về trang chủ</SiteLink></div>
        : waiting ? <p role="status">Đang tải khung…</p>
        : <p role="alert" className="site-notice">{state?.error}</p>}
    </div>
  </>;
}
