import { useRef } from "react";
import type { GestureResponderEvent } from "react-native";
import { selectionHaptic } from "./haptics";

const SLOP = 6;

/**
 * Touch handling for a chart that fills most of a scrolling screen. The touch is held
 * until it moves: sideways scrubs, anything else is handed back to the scroll view.
 * Children must ignore pointer events, so locations stay relative to the chart.
 */
export function useSidewaysTouch(
  onScrub: (x: number) => void,
  onTap?: (x: number, y: number) => void,
) {
  const touch = useRef({ x: 0, y: 0, scrubbing: false });
  return {
    onStartShouldSetResponder: () => true,
    onResponderGrant: ({ nativeEvent }: GestureResponderEvent) => {
      touch.current = {
        x: nativeEvent.pageX,
        y: nativeEvent.pageY,
        scrubbing: false,
      };
    },
    onResponderTerminationRequest: () => !touch.current.scrubbing,
    onResponderMove: ({ nativeEvent }: GestureResponderEvent) => {
      if (!touch.current.scrubbing) {
        const dx = Math.abs(nativeEvent.pageX - touch.current.x);
        const dy = Math.abs(nativeEvent.pageY - touch.current.y);
        if (dx < SLOP || dx < dy * 1.5) return;
        touch.current.scrubbing = true;
        selectionHaptic();
      }
      onScrub(nativeEvent.locationX);
    },
    onResponderRelease: ({ nativeEvent }: GestureResponderEvent) => {
      const moved = Math.hypot(
        nativeEvent.pageX - touch.current.x,
        nativeEvent.pageY - touch.current.y,
      );
      if (!onTap || touch.current.scrubbing || moved >= SLOP) return;
      selectionHaptic();
      onTap(nativeEvent.locationX, nativeEvent.locationY);
    },
  };
}
