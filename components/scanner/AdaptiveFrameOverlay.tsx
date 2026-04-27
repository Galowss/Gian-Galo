/**
 * Adaptive Frame Overlay
 *
 * Shows real-time marker detection with dynamic frame sizing based on detected markers.
 * No manual positioning needed - frame adjusts to sheet automatically.
 */

import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
    interpolateColor,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from "react-native-reanimated";

export interface MarkerPoint {
  x: number;
  y: number;
}

export interface AdaptiveFrameProps {
  markers: MarkerPoint[] | null; // 4 corner points: [TL, TR, BL, BR]
  isValid: boolean;
  isSteady: boolean;
  screenWidth: number;
  screenHeight: number;
  status: string;
}

/**
 * Visual indicator for each detected marker (corner)
 */
const MarkerIndicator = ({
  x,
  y,
  active,
  size = 24,
}: {
  x: number;
  y: number;
  active: boolean;
  size?: number;
}) => (
  <View
    style={[
      styles.markerPoint,
      {
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        backgroundColor: active ? "#4ADE80" : "#FF453A",
        opacity: active ? 1 : 0.6,
      },
    ]}
  />
);

/**
 * Corner bracket indicators (like a QR scanner)
 */
const CornerBracket = ({
  x,
  y,
  size = 40,
  active,
}: {
  x: number;
  y: number;
  size: number;
  active: boolean;
}) => {
  const color = active ? "#4ADE80" : "#FF453A";
  return (
    <View
      style={[
        styles.cornerBracket,
        {
          left: x - size / 2,
          top: y - size / 2,
          width: size,
          height: size,
          borderColor: color,
          opacity: active ? 1 : 0.5,
        },
      ]}
    />
  );
};

export const AdaptiveFrameOverlay: React.FC<AdaptiveFrameProps> = ({
  markers,
  isValid,
  isSteady,
  screenWidth,
  screenHeight,
  status,
}) => {
  const borderColorValue = useSharedValue(0);

  useEffect(() => {
    if (isValid && isSteady) {
      borderColorValue.value = withTiming(2, { duration: 300 }); // Green
    } else if (isValid) {
      borderColorValue.value = withTiming(1, { duration: 300 }); // Yellow
    } else {
      borderColorValue.value = withTiming(0, { duration: 300 }); // Red
    }
  }, [isValid, isSteady]);

  const animatedBorderStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(
      borderColorValue.value,
      [0, 1, 2],
      ["#FF453A", "#FACC15", "#4ADE80"], // Red -> Yellow -> Green
    ),
  }));

  if (!markers || markers.length < 4) {
    return (
      <View style={styles.container} pointerEvents="none">
        {/* Dimmed corners */}
        <View style={styles.dimmer} />

        {/* Central help text */}
        <View style={styles.centeredHelp}>
          <View style={styles.helpBox}>
            <View
              style={[
                styles.frameGuide,
                {
                  borderColor: "#FF453A",
                },
              ]}
            >
              <View style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </View>
    );
  }

  const [tl, tr, bl, br] = markers;

  // Calculate dynamic frame from detected markers
  const frameLeft = Math.min(tl.x, bl.x);
  const frameRight = Math.max(tr.x, br.x);
  const frameTop = Math.min(tl.y, tr.y);
  const frameBottom = Math.max(bl.y, br.y);

  const frameWidth = frameRight - frameLeft;
  const frameHeight = frameBottom - frameTop;

  return (
    <View style={styles.container} pointerEvents="none">
      {/* Top dimmer */}
      <View style={[styles.dimmer, { height: frameTop, width: screenWidth }]} />

      {/* Middle row */}
      <View style={{ flexDirection: "row", height: frameHeight }}>
        {/* Left dimmer */}
        <View
          style={[styles.dimmer, { width: frameLeft, height: frameHeight }]}
        />

        {/* Frame area */}
        <Animated.View
          style={[
            styles.frameGuide,
            {
              width: frameWidth,
              height: frameHeight,
            },
            animatedBorderStyle,
          ]}
        >
          {/* Corner brackets */}
          <CornerBracket x={0} y={0} size={32} active={isValid} /> {/* TL */}
          <CornerBracket x={frameWidth} y={0} size={32} active={isValid} />{" "}
          {/* TR */}
          <CornerBracket
            x={0}
            y={frameHeight}
            size={32}
            active={isValid}
          />{" "}
          {/* BL */}
          <CornerBracket
            x={frameWidth}
            y={frameHeight}
            size={32}
            active={isValid}
          />{" "}
          {/* BR */}
        </Animated.View>

        {/* Right dimmer */}
        <View
          style={[
            styles.dimmer,
            { width: screenWidth - frameRight, height: frameHeight },
          ]}
        />
      </View>

      {/* Bottom dimmer */}
      <View style={[styles.dimmer, { height: screenHeight - frameBottom }]} />

      {/* Marker center points (debug) */}
      <MarkerIndicator x={tl.x} y={tl.y} active={isValid} size={16} />
      <MarkerIndicator x={tr.x} y={tr.y} active={isValid} size={16} />
      <MarkerIndicator x={bl.x} y={bl.y} active={isValid} size={16} />
      <MarkerIndicator x={br.x} y={br.y} active={isValid} size={16} />

      {/* Status indicator */}
      <View style={styles.statusOverlay}>
        <View
          style={[
            styles.statusBadge,
            {
              backgroundColor: isValid
                ? isSteady
                  ? "#064E3B"
                  : "#7C2D12"
                : "#450A0A",
            },
          ]}
        >
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: isValid
                  ? isSteady
                    ? "#4ADE80"
                    : "#FACC15"
                  : "#FF453A",
              },
            ]}
          />
          <Text style={styles.statusText}>{status}</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    pointerEvents: "none",
  },
  dimmer: {
    backgroundColor: "rgba(0, 0, 0, 0.6)",
  },
  frameGuide: {
    borderWidth: 3,
    borderStyle: "dashed",
    position: "absolute",
  },
  centeredHelp: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  helpBox: {
    width: "70%",
    aspectRatio: 0.687, // A4 ratio
  },
  markerPoint: {
    position: "absolute",
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#fff",
  },
  cornerBracket: {
    position: "absolute",
    borderWidth: 3,
    borderRadius: 4,
  },
  statusOverlay: {
    position: "absolute",
    bottom: 40,
    alignSelf: "center",
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1,
  },
});
