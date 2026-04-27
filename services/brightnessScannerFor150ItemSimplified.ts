/**
 * Simplified 150-Item Brightness Scanner (Using Pure-JS Blob Detection)
 *
 * Alternative implementation inspired by Sacesta's approach.
 * Uses global thresholding + connected component labeling instead of complex recovery logic.
 *
 * PHILOSOPHY: Simpler is better. Let dark blobs do the work.
 */

import { StudentAnswer } from "../types/scanning";
import {
    mapToPixel,
    Markers,
    normalizeMarkers,
    TemplateLayout,
} from "./brightnessScannerFor100Item";
import {
    calculateGlobalThreshold,
    createBinaryImage,
    detectMarkedBubble,
    findDarkBlobs
} from "./simpleBubbleDetector";

// ─── 150-ITEM TEMPLATE LAYOUT (Same as main version) ───
function get150ItemTemplateLayout(): TemplateLayout {
  const fw = 194,
    fh = 281;

  const col0X = 18 / fw;
  const col1X = 52 / fw;
  const col2X = 86 / fw;
  const col3X = 120 / fw;
  const col4X = 154 / fw;

  return {
    answerBlocks: [
      // ROW 1: Y = 18mm
      {
        startQ: 1,
        endQ: 10,
        firstBubbleNX: col0X,
        firstBubbleNY: 18 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
      {
        startQ: 31,
        endQ: 40,
        firstBubbleNX: col1X,
        firstBubbleNY: 18 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
      {
        startQ: 61,
        endQ: 70,
        firstBubbleNX: col2X,
        firstBubbleNY: 18 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
      {
        startQ: 91,
        endQ: 100,
        firstBubbleNX: col3X,
        firstBubbleNY: 18 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
      {
        startQ: 121,
        endQ: 130,
        firstBubbleNX: col4X,
        firstBubbleNY: 18 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },

      // ROW 2: Y = 68mm
      {
        startQ: 11,
        endQ: 20,
        firstBubbleNX: col0X,
        firstBubbleNY: 68 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
      {
        startQ: 41,
        endQ: 50,
        firstBubbleNX: col1X,
        firstBubbleNY: 68 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
      {
        startQ: 71,
        endQ: 80,
        firstBubbleNX: col2X,
        firstBubbleNY: 68 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
      {
        startQ: 101,
        endQ: 110,
        firstBubbleNX: col3X,
        firstBubbleNY: 68 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
      {
        startQ: 131,
        endQ: 140,
        firstBubbleNX: col4X,
        firstBubbleNY: 68 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },

      // ROW 3: Y = 118mm
      {
        startQ: 21,
        endQ: 30,
        firstBubbleNX: col0X,
        firstBubbleNY: 118 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
      {
        startQ: 51,
        endQ: 60,
        firstBubbleNX: col1X,
        firstBubbleNY: 118 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
      {
        startQ: 81,
        endQ: 90,
        firstBubbleNX: col2X,
        firstBubbleNY: 118 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
      {
        startQ: 111,
        endQ: 120,
        firstBubbleNX: col3X,
        firstBubbleNY: 118 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
      {
        startQ: 141,
        endQ: 150,
        firstBubbleNX: col4X,
        firstBubbleNY: 118 / fh,
        bubbleSpacingNX: 4.2 / fw,
        rowSpacingNY: 4.6 / fh,
      },
    ],
    bubbleDiameterNX: 3.2 / 194, // 3.2mm bubble on 194mm frame
    bubbleDiameterNY: 3.2 / 281, // 3.2mm bubble on 281mm frame
  };
}

/**
 * Simplified 150Q Scanner using Pure-JS Blob Detection
 *
 * Algorithm:
 * 1. Calculate global threshold from image luminance
 * 2. Create binary image (dark=1, light=0)
 * 3. Find all dark blobs using flood fill
 * 4. For each bubble position, check if dark blob exists
 * 5. Select answer choice with detected blob
 *
 * No complex recovery logic - just blob detection!
 */
export async function scan150ItemSimplified(
  imageUri: string,
  markers: Markers,
): Promise<StudentAnswer[]> {
  console.log("[150Q-SIMPLIFIED] ════════════════════════════════════════");
  console.log("[150Q-SIMPLIFIED] SIMPLIFIED BLOB DETECTION SCANNER");
  console.log("[150Q-SIMPLIFIED] ════════════════════════════════════════");

  try {
    // Import Skia and FileSystem
    const { Skia } = require("@shopify/react-native-skia");
    const FileSystem = require("expo-file-system/legacy");

    // Load image with Skia
    const normalizedUri = imageUri.startsWith("file://")
      ? imageUri
      : `file://${imageUri}`;
    const base64 = await FileSystem.readAsStringAsync(normalizedUri, {
      encoding: "base64",
    });

    const imageData = Skia.Data.fromBase64(base64);
    const image = Skia.Image.MakeImageFromEncoded(imageData);

    if (!image) {
      throw new Error("Failed to load image with Skia");
    }

    const width = image.width();
    const height = image.height();
    console.log(`[150Q-SIMPLIFIED] Image: ${width}x${height}px`);

    // Read pixel data (RGBA format)
    const pixels = image.readPixels();
    if (!pixels) {
      throw new Error("Failed to read pixels from image");
    }

    // Convert RGBA to grayscale
    const grayscale = new Uint8Array(width * height);
    for (let i = 0; i < width * height; i++) {
      const idx = i * 4;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];
      grayscale[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    }
    console.log(`[150Q-SIMPLIFIED] Converted to grayscale`);

    // ────────────────────────────────────────────────────────────
    // STEP 1: Calculate global threshold (Sacesta's approach)
    // ────────────────────────────────────────────────────────────
    const { avgBrightness, threshold } = calculateGlobalThreshold(
      grayscale,
      width,
      height,
    );
    console.log(
      `[150Q-SIMPLIFIED] Global threshold: avg=${avgBrightness.toFixed(0)}, threshold=${threshold.toFixed(0)}`,
    );

    // ────────────────────────────────────────────────────────────
    // STEP 2: Create binary image (dark regions)
    // ────────────────────────────────────────────────────────────
    const binary = createBinaryImage(grayscale, width, height, threshold);
    console.log(`[150Q-SIMPLIFIED] Binary image created`);

    // ────────────────────────────────────────────────────────────
    // STEP 3: Find dark blobs using flood fill
    // ────────────────────────────────────────────────────────────
    const minBubbleAreaPixels = 50; // Minimum pixels for a valid mark
    const blobs = findDarkBlobs(
      binary,
      grayscale,
      width,
      height,
      minBubbleAreaPixels,
    );
    console.log(`[150Q-SIMPLIFIED] Found ${blobs.length} dark blobs`);

    // ────────────────────────────────────────────────────────────
    // STEP 4: Detect answers by checking bubble positions
    // ────────────────────────────────────────────────────────────
    const layout = get150ItemTemplateLayout();
    const safeMarkers = normalizeMarkers(markers);
    const answers: StudentAnswer[] = [];

    const bubbleDiameterPx = Math.round(
      ((layout.bubbleDiameterNX + layout.bubbleDiameterNY) / 2) *
        Math.min(width, height),
    );
    const bubbleRadiusPx = bubbleDiameterPx / 2;

    console.log(
      `[150Q-SIMPLIFIED] Bubble radius: ${bubbleRadiusPx.toFixed(1)}px`,
    );
    console.log(`[150Q-SIMPLIFIED] Starting answer detection...`);

    let detectedCount = 0;

    for (const block of layout.answerBlocks) {
      for (let q = block.startQ; q <= block.endQ; q++) {
        const rowInBlock = q - block.startQ;

        // Calculate normalized coordinates
        const bubblePositions: { [key: string]: { px: number; py: number } } =
          {};
        const choices = ["A", "B", "C", "D", "E"];

        for (let choiceIdx = 0; choiceIdx < 5; choiceIdx++) {
          const nx = block.firstBubbleNX + choiceIdx * block.bubbleSpacingNX;
          const ny = block.firstBubbleNY + rowInBlock * block.rowSpacingNY;

          const { px, py } = mapToPixel(safeMarkers, nx, ny);
          bubblePositions[choices[choiceIdx]] = { px, py };
        }

        // Detect marked bubble
        const result = detectMarkedBubble(
          bubblePositions,
          bubbleRadiusPx,
          blobs,
        );

        if (result.selectedAnswer) {
          detectedCount++;
        }

        // Log first/last/empty questions per block
        if (
          q === block.startQ ||
          q === block.startQ + 1 ||
          q === block.endQ ||
          !result.selectedAnswer
        ) {
          const debugStr = choices
            .map((c) => {
              const found = result.debug[c].found;
              const conf = found
                ? result.debug[c].confidence.toFixed(2)
                : "N/A";
              return `${c}=${conf}`;
            })
            .join(" ");
          console.log(
            `[150Q-SIMPLIFIED] Q${q}: ${result.selectedAnswer || "?"} (${debugStr})`,
          );
        }

        answers.push({
          questionNumber: q,
          selectedAnswer: result.selectedAnswer,
        });
      }
    }

    console.log(`[150Q-SIMPLIFIED] ════════════════════════════════════════`);
    console.log(`[150Q-SIMPLIFIED] COMPLETE: ${detectedCount}/150 detected`);
    console.log(`[150Q-SIMPLIFIED] ════════════════════════════════════════`);

    answers.sort((a, b) => a.questionNumber - b.questionNumber);
    return answers;
  } catch (error) {
    console.error("[150Q-SIMPLIFIED] Error:", error);
    return Array.from({ length: 150 }, (_, i) => ({
      questionNumber: i + 1,
      selectedAnswer: "",
    }));
  }
}
