// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { VideoBackground as VideoBackgroundContent } from "@/lib/content/pages/types";
import { BackgroundVideo } from "./BackgroundVideo";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("BackgroundVideo", () => {
  let host: HTMLDivElement;
  let root: Root;
  let intersectionCallback: IntersectionObserverCallback;

  afterEach(async () => {
    await act(async () => root?.unmount());
    host?.remove();
    vi.unstubAllGlobals();
  });

  it("keeps the first-frame poster until playback, and restores it on load or playback failure", async () => {
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: IntersectionObserverCallback) { intersectionCallback = callback; }
      observe() {}
      disconnect() {}
      unobserve() {}
      takeRecords() { return []; }
    });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));

    const videoContent: VideoBackgroundContent = {
      desktopUrl: "/video-1080.mp4",
      compactUrl: "/video-720.mp4",
      posterUrl: "/poster.webp",
      focalByViewport: {},
      scaleByViewport: { desktop: 0.8, mobile: 0.42 },
    };
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);

    await act(async () => root.render(createElement(BackgroundVideo, { video: videoContent })));
    await act(async () => intersectionCallback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));

    const video = host.querySelector("video");
    const poster = host.querySelector("img");
    const wrapper = host.firstElementChild;
    expect(video).not.toBeNull();
    expect(poster?.getAttribute("src")).toBe(videoContent.posterUrl);
    expect(wrapper?.getAttribute("data-playing")).toBe("false");
    expect((wrapper as HTMLElement | null)?.style.getPropertyValue("--video-m-scale")).toBe("1");
    expect((wrapper as HTMLElement | null)?.style.getPropertyValue("--video-d-scale")).toBe("0.8");

    if (!video) throw new Error("video element missing");
    await act(async () => video.querySelector("source")!.dispatchEvent(new Event("error", { bubbles: true })));
    expect(host.querySelector("video")).toBe(video);
    await act(async () => video.dispatchEvent(new Event("playing")));
    expect(wrapper?.getAttribute("data-playing")).toBe("true");

    await act(async () => video.dispatchEvent(new Event("loadstart")));
    expect(wrapper?.getAttribute("data-playing")).toBe("false");

    await act(async () => video.dispatchEvent(new Event("error")));
    expect(wrapper?.getAttribute("data-playing")).toBe("false");
    expect(host.querySelector("video")).toBeNull();
    expect(host.querySelector("img")?.getAttribute("src")).toBe(videoContent.posterUrl);

    await act(async () => root.render(createElement(BackgroundVideo, { video: { ...videoContent, compactUrl: "/replacement.mp4" } })));
    await act(async () => intersectionCallback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(host.querySelector("video source:last-child")?.getAttribute("src")).toBe("/replacement.mp4");
  });

  it("starts visible video after reduced motion is turned off", async () => {
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: IntersectionObserverCallback) { intersectionCallback = callback; }
      observe() {}
      disconnect() {}
    });
    const motion = Object.assign(new EventTarget(), { matches: true });
    vi.stubGlobal("matchMedia", () => motion);
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const video = { desktopUrl: "/large.mp4", compactUrl: "/small.mp4", posterUrl: "/poster.webp", focalByViewport: {}, scaleByViewport: {} };
    await act(async () => root.render(createElement(BackgroundVideo, { video })));
    await act(async () => intersectionCallback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(host.querySelector("video")).toBeNull();
    motion.matches = false;
    await act(async () => { motion.dispatchEvent(new Event("change")); });
    expect(host.querySelector("video")).not.toBeNull();
  });
});
