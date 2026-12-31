"use client";

import { useEffect, useState, type RefObject } from "react";

const mobileQuery =
  "(max-width: 760px), (max-width: 1024px) and (max-height: 500px) and (pointer: coarse)";

export function useMobileLayout() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(mobileQuery);
    const viewport = window.visualViewport;
    const root = document.documentElement;
    let frame = 0;
    function update() {
      setMobile(media.matches);
      if (!media.matches || (viewport && Math.abs(viewport.scale - 1) > 0.02)) {
        root.style.removeProperty("--app-height");
        return;
      }
      const height = `${Math.floor(viewport?.height ?? window.innerHeight)}px`;
      if (root.style.getPropertyValue("--app-height") !== height) {
        root.style.setProperty("--app-height", height);
        const field = document.activeElement;
        if (
          field instanceof HTMLElement &&
          field.matches("input, textarea, select") &&
          field.closest(".profile-panel, .sidebar")
        ) {
          field.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
      }
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    update();
    media.addEventListener("change", schedule);
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      media.removeEventListener("change", schedule);
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      root.style.removeProperty("--app-height");
    };
  }, []);
  return mobile;
}

export function useProfileOverlay() {
  const [overlay, setOverlay] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1199px)");
    const update = () => setOverlay(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return overlay;
}

export function useOverlayFocus(
  open: boolean,
  container: RefObject<HTMLElement | null>,
  close: () => void,
) {
  useEffect(() => {
    const element = container.current;
    if (!open || !element) return;
    const previous = document.activeElement;
    function controls() {
      return Array.from(
        element!.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (control) =>
          control.getClientRects().length > 0 &&
          getComputedStyle(control).visibility !== "hidden" &&
          !control.closest("[inert]"),
      );
    }
    const frame = requestAnimationFrame(() => {
      (controls()[0] ?? element!).focus({ preventScroll: true });
    });
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
      } else if (event.key === "Tab") {
        const available = controls();
        const first = available[0];
        const last = available.at(-1);
        if (!first || !last) {
          event.preventDefault();
          element!.focus();
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", keydown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", keydown);
      if (
        previous instanceof HTMLElement &&
        previous.isConnected &&
        previous.getClientRects().length > 0
      ) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open, container, close]);
}
