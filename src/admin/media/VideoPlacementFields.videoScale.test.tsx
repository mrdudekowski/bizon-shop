// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({ client: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("@/admin/client/localStore", () => ({ browserAdminClient: () => mockState.client }));

import type { MediaListItem, VideoPlacement } from "@/admin/domain/types";
import { PAGE_IMAGE_FRAMES } from "@/admin/pages/pageImageFrame";
import { VideoPlacementFields } from "./VideoPlacementFields";

const portraitVideo: MediaListItem = {
  id: "portrait-video",
  name: "portrait.mp4",
  mimeType: "video/mp4",
  dataUrl: "",
  usedBy: [],
  videoStatus: "ready",
  videoMetadata: {
    width: 1080,
    height: 1920,
    posterUrl: "/poster.webp",
    renditions: { desktop: "/1080.mp4", compact: "/720.mp4" },
  },
};

function VideoEditor({ initialValue }: { initialValue: VideoPlacement | null }) {
  const [value, setValue] = useState(initialValue);
  return <VideoPlacementFields label="Видео для TIRE IQ" frame={PAGE_IMAGE_FRAMES.expertise} value={value ?? undefined} onChange={setValue} />;
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("VideoPlacementFields mobile framing", () => {
  it("starts a selected portrait video at cover scale and allows mobile zoom-in", async () => {
    mockState.client = { listAssets: vi.fn().mockResolvedValue([portraitVideo]) };
    const user = userEvent.setup();
    render(createElement(VideoEditor, { initialValue: null }));

    await user.click(screen.getByRole("button", { name: "Выбрать из галереи" }));
    await user.click(await screen.findByRole("button", { name: "Выбрать portrait.mp4" }));
    await user.click(screen.getByRole("button", { name: "Телефон" }));

    const preview = screen.getByLabelText("Видео для TIRE IQ: предпросмотр") as HTMLVideoElement;
    const scale = screen.getByRole("slider", { name: "Масштаб видео" }) as HTMLInputElement;
    expect(preview.style.transform).toBe("scale(1)");
    expect(preview.style.objectPosition).toBe("50% 50%");
    expect(scale.min).toBe("1");
    expect(scale.value).toBe("1");

    const drag = screen.getByRole("button", { name: "Положение видео (mobile)" });
    Object.defineProperties(drag, {
      setPointerCapture: { value: vi.fn() },
      hasPointerCapture: { value: () => true },
      getBoundingClientRect: { value: () => ({ width: 400, height: 300 }) },
    });
    fireEvent.pointerDown(drag, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(drag, { pointerId: 1, clientX: 100, clientY: 160 });
    expect(preview.style.objectPosition).not.toBe("50% 50%");
    expect(preview.style.transform).toBe("scale(1)");

    fireEvent.change(scale, { target: { value: "1.5" } });
    await waitFor(() => expect(preview.style.transform).toBe("scale(1.5)"));
    fireEvent.pointerUp(drag, { pointerId: 1 });
    fireEvent.pointerDown(drag, { pointerId: 2, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(drag, { pointerId: 2, clientX: 150, clientY: 100 });
    expect(preview.style.objectPosition.split(" ")[0]).toBe("25%");
  });

  it("renders an old sub-100% mobile scale as cover without changing desktop", async () => {
    mockState.client = { listAssets: vi.fn().mockResolvedValue([portraitVideo]) };
    const initialValue: VideoPlacement = {
      assetId: portraitVideo.id,
      focalByViewport: { desktop: { x: 0.6, y: 0.4 }, mobile: { x: 0.3, y: 0.7 } },
      scaleByViewport: { desktop: 0.8, mobile: 0.42 },
    };
    const user = userEvent.setup();
    render(createElement(VideoEditor, { initialValue }));

    const preview = await screen.findByLabelText("Видео для TIRE IQ: предпросмотр") as HTMLVideoElement;
    const desktopScale = screen.getByRole("slider", { name: "Масштаб видео" }) as HTMLInputElement;
    expect(preview.style.transform).toBe("scale(0.8)");
    expect(desktopScale.min).toBe("0.25");
    await user.click(screen.getByRole("button", { name: "Телефон" }));

    const mobilePreview = screen.getByLabelText("Видео для TIRE IQ: предпросмотр") as HTMLVideoElement;
    const scale = screen.getByRole("slider", { name: "Масштаб видео" }) as HTMLInputElement;
    await waitFor(() => expect(mobilePreview.style.transform).toBe("scale(1)"));
    expect(mobilePreview.style.objectPosition).toBe("30% 70%");
    expect(scale.min).toBe("1");
    expect(scale.value).toBe("1");
  });
});
