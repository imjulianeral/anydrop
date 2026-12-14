import { bestEffort } from "./best-effort.ts";

export const TOUCH_GESTURE_CLASS = "select-none [-webkit-touch-callout:none]";

export const TOUCH_GESTURE_CONTENT_CLASS =
  "[-webkit-touch-callout:none] pointer-coarse:select-none";

export function holdSelection(element: HTMLElement) {
  element.style.setProperty("user-select", "none");
  element.style.setProperty("-webkit-user-select", "none");
  return () => {
    element.style.removeProperty("user-select");
    element.style.removeProperty("-webkit-user-select");
  };
}

export function capturePointer(element: Element, pointerId: number) {
  bestEffort(() => element.setPointerCapture(pointerId));
}

export function releasePointer(element: Element, pointerId: number) {
  bestEffort(() => {
    if (element.hasPointerCapture(pointerId)) {
      element.releasePointerCapture(pointerId);
    }
  });
}

export const isHoveringPointer = (event: {
  pointerType: string;
  buttons: number;
}) => event.pointerType !== "touch" && event.buttons === 0;
