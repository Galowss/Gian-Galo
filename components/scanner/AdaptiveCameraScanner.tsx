/**
 * Adaptive Auto-Capture Camera Scanner
 * 
 * Features:
 * - Real-time marker detection (no manual positioning)
 * - Adaptive frame that adjusts to detected sheet
 * - Auto-capture when markers are stable
 * - Visual feedback for each detected marker
 * - Works at any distance (within reason)
 */

import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { Gyroscope } from "expo-sensors";
import { ArrowLeft, Flashlight } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, SafeAreaView, StyleSheet, Text, TouchableOpacity, View, Dimensions } from "react-native";
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { ZipgradeScanner } from "../../services/zipgradeScanner";
import { AdaptiveFrameOverlay } from "./AdaptiveFrameOverlay";

const { width: screenWidth, height: screenHeight } = Dimensions.get("window");

/**
 * Marker detection using corner finding algorithm
 * Returns [TL, TR, BL, BR] or null if not all 4 found
 */
async function detectMarkers(imageBase64: string): Promise<Array<{ x: number; y: number }> | null> {
  try {
    const { NativeModules } = require('react-native');
    const { CornerDetectionModule } = NativeModules;

    if (!CornerDetectionModule) {
      console.warn('[MARKERS] CornerDetectionModule not available');
      return null;
    }

    const result = await CornerDetectionModule.detectCorners(imageBase64);
    
    if (result && result.corners && result.corners.length === 4) {
      return result.corners; // [TL, TR, BL, BR]
    }
    
    return null;
  } catch (error) {
    console.error('[MARKERS] Detection error:', error);
    return null;
  }
}

export default function AdaptiveCameraScanner() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [markers, setMarkers] = useState<Array<{ x: number; y: number }> | null>(null);
  const [status, setStatus] = useState("LOCATING MARKERS...");
  const [isValid, setIsValid] = useState(false);
  const [isSteady, setIsSteady] = useState(true);
  const [isCapturing, setIsCapturing] = useState(false);
  const [torch, setTorch] = useState<'on' | 'off'>('off');

  // Internal tracking
  const isMounted = useRef(true);
  const isProcessingFrame = useRef(false);
  const hasCapturedFinal = useRef(false);
  const isSteadyRef = useRef(true);
  const markerStabilityCounter = useRef(0); // Count consecutive stable detections

  // ────────────────────────────────────────────────────────────
  // Stability monitoring (Gyroscope)
  // ────────────────────────────────────────────────────────────
  useEffect(() => {
    let lastX = 0, lastY = 0, lastZ = 0;
    const sub = Gyroscope.addListener(data => {
      const delta = Math.abs(data.x - lastX) + Math.abs(data.y - lastY) + Math.abs(data.z - lastZ);
      const steady = delta < 0.35;
      isSteadyRef.current = steady;
      setIsSteady(steady);
      lastX = data.x;
      lastY = data.y;
      lastZ = data.z;
    });
    Gyroscope.setUpdateInterval(150);
    return () => sub.remove();
  }, []);

  // ────────────────────────────────────────────────────────────
  // Main detection loop
  // ────────────────────────────────────────────────────────────
  const runDetection = async () => {
    if (!isMounted.current || isProcessingFrame.current || hasCapturedFinal.current) return;

    isProcessingFrame.current = true;
    let nextDelay = 300; // Fast detection loop

    try {
      if (cameraRef.current) {
        // Low-quality frame for fast detection
        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.2,
          base64: true,
          shutterSound: false,
        });

        if (photo?.base64 && isMounted.current && !hasCapturedFinal.current) {
          const detected = await detectMarkers(photo.base64);

          if (detected && detected.length === 4) {
            // All 4 markers detected
            setMarkers(detected);
            setIsValid(true);
            setStatus("READY - HOLD STEADY");

            markerStabilityCounter.current++;

            // After 3 consecutive stable detections (900ms), auto-capture
            if (
              markerStabilityCounter.current >= 3 &&
              isSteadyRef.current &&
              !hasCapturedFinal.current
            ) {
              setStatus("CAPTURING...";
              await handleFinalCapture();
              return;
            }

            nextDelay = 300; // Keep checking for stability
          } else {
            // Markers lost or incomplete
            setMarkers(detected || null);
            setIsValid(false);
            markerStabilityCounter.current = 0;

            const markerCount = detected ? detected.length : 0;
            setStatus(`ALIGN SHEET ${markerCount}/4 CORNERS`);
            nextDelay = 300;
          }
        }
      }
    } catch (e) {
      console.error('[ADAPTIVE] Detection error:', e);
      nextDelay = 500;
    } finally {
      isProcessingFrame.current = false;
      if (!hasCapturedFinal.current && isMounted.current) {
        setTimeout(runDetection, nextDelay);
      }
    }
  };

  // ────────────────────────────────────────────────────────────
  // Auto-capture triggered when stable
  // ────────────────────────────────────────────────────────────
  const handleFinalCapture = async () => {
    if (hasCapturedFinal.current) return;
    hasCapturedFinal.current = true;

    setIsCapturing(true);

    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      // Take high-quality photo
      const finalPhoto = await cameraRef.current?.takePictureAsync({
        quality: 1.0,
        base64: false,
      });

      if (finalPhoto && isMounted.current) {
        // Process with scanner
        router.push({
          pathname: "/preview",
          params: { uri: finalPhoto.uri },
        });
      }
    } catch (e) {
      console.error('[ADAPTIVE] Capture error:', e);
      hasCapturedFinal.current = false;
      setIsCapturing(false);
      runDetection();
    }
  };

  // ────────────────────────────────────────────────────────────
  // Lifecycle
  // ────────────────────────────────────────────────────────────
  useEffect(() => {
    isMounted.current = true;
    hasCapturedFinal.current = false;
    isProcessingFrame.current = false;
    markerStabilityCounter.current = 0;
    setIsValid(false);
    setMarkers(null);
    setStatus("LOCATING MARKERS...");

    setTimeout(() => runDetection(), 500);

    return () => {
      isMounted.current = false;
    };
  }, []);

  const onCameraReady = () => setTimeout(runDetection, 1000);

  if (!permission) return <View style={styles.container} />;
  if (!permission.granted) {
    return (
      <View style={styles.centered}>
        <TouchableOpacity onPress={requestPermission} style={styles.permBtn}>
          <Text style={styles.permBtnText}>ENABLE CAMERA</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        onCameraReady={onCameraReady}
        enableTorch={torch === 'on'}
      />

      <AdaptiveFrameOverlay
        markers={markers}
        isValid={isValid}
        isSteady={isSteady}
        screenWidth={screenWidth}
        screenHeight={screenHeight}
        status={status}
      />

      <SafeAreaView style={styles.uiOverlay}>
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()}>
            <ArrowLeft size={24} color="#fff" />
          </TouchableOpacity>

          <View style={styles.titleArea}>
            <Text style={styles.titleText}>ADAPTIVE SCAN</Text>
          </View>

          <TouchableOpacity
            style={[styles.iconBtn, torch === 'on' && styles.iconBtnActive]}
            onPress={() => setTorch(torch === 'on' ? 'off' : 'on')}
          >
            <Flashlight size={24} color={torch === 'on' ? '#FACC15' : '#fff'} />
          </TouchableOpacity>
        </View>

        <View style={styles.hintArea}>
          <Text style={styles.hintText}>
            {isValid && isSteady
              ? '✓ Ready - Capturing in 2 seconds...'
              : isValid
              ? '⏱ Hold steady...'
              : '📄 Position sheet in frame'}
          </Text>
        </View>
      </SafeAreaView>

      {isCapturing && (
        <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.captureOverlay}>
          <ActivityIndicator size="large" color="#4ADE80" />
          <Text style={styles.loaderText}>CAPTURING SHEET</Text>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0F172A' },
  permBtn: { backgroundColor: '#4ADE80', paddingHorizontal: 32, paddingVertical: 16, borderRadius: 20 },
  permBtnText: { color: '#064E3B', fontWeight: '900' },
  uiOverlay: { flex: 1, justifyContent: 'space-between', padding: 20, pointerEvents: 'box-none' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center' },
  iconBtnActive: { backgroundColor: 'rgba(250, 204, 21, 0.2)' },
  titleArea: { flex: 1, alignItems: 'center' },
  titleText: { color: '#fff', fontSize: 14, fontWeight: '900', letterSpacing: 2 },
  hintArea: { alignItems: 'center', paddingBottom: 20 },
  hintText: { color: '#4ADE80', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  captureOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center', alignItems: 'center', zIndex: 100 },
  loaderText: { color: '#4ADE80', marginTop: 20, fontWeight: '900', letterSpacing: 2, fontSize: 12 }
});
