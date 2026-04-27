/**
 * Simple Bubble Detector (Inspired by Sacesta's Pure-JS Approach)
 *
 * Replaces complex recovery logic with clean global thresholding + blob detection.
 * Algorithm:
 * 1. Calculate global threshold: avg brightness * 0.75 (Sacesta's approach)
 * 2. Binary filter: pixels darker than threshold = 1, lighter = 0
 * 3. Connected component labeling (flood fill) to find dark blobs
 * 4. For each bubble position, check if a dark blob exists at that location
 * 5. No complex recovery paths - just threshold + blob detection
 *
 * This eliminates contour fallback and decision tree complexity.
 */

export interface SimpleBubbleResult {
  questionNumber: number;
  selectedAnswer: string;
  confidence: number;
  darkBlobFound: boolean;
  brightness: number;
}

export interface Blob {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number; // center X
  cy: number; // center Y
  area: number;
  avgBrightness: number;
}

/**
 * Calculate global luminance and threshold (Sacesta's approach)
 * Uses aggressive downsampling for speed
 */
export function calculateGlobalThreshold(
  grayscale: Uint8Array,
  width: number,
  height: number,
): {
  avgBrightness: number;
  threshold: number;
} {
  const skip = 8; // Very aggressive sampling for speed
  let sum = 0;
  let count = 0;

  for (let y = 0; y < height; y += skip) {
    for (let x = 0; x < width; x += skip) {
      const idx = y * width + x;
      sum += grayscale[idx];
      count++;
    }
  }

  const avgBrightness = sum / count;
  const threshold = avgBrightness * 0.75; // Sacesta's formula

  return { avgBrightness, threshold };
}

/**
 * Create binary image: 1 if darker than threshold, 0 if lighter
 */
export function createBinaryImage(
  grayscale: Uint8Array,
  width: number,
  height: number,
  threshold: number,
): Uint8Array {
  const binary = new Uint8Array(width * height);

  for (let i = 0; i < width * height; i++) {
    binary[i] = grayscale[i] < threshold ? 1 : 0;
  }

  return binary;
}

/**
 * Find all dark blobs using flood fill (connected component labeling)
 */
export function findDarkBlobs(
  binary: Uint8Array,
  grayscale: Uint8Array,
  width: number,
  height: number,
  minArea: number = 100, // Minimum blob size to consider
): Blob[] {
  const visited = new Uint8Array(width * height);
  const blobs: Blob[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (binary[idx] === 1 && !visited[idx]) {
        const blob = floodFill(binary, grayscale, visited, x, y, width, height);
        if (blob.area >= minArea) {
          blobs.push(blob);
        }
      }
    }
  }

  return blobs;
}

/**
 * Flood fill to find connected dark pixels
 */
function floodFill(
  binary: Uint8Array,
  grayscale: Uint8Array,
  visited: Uint8Array,
  startX: number,
  startY: number,
  width: number,
  height: number,
): Blob {
  let minX = startX,
    maxX = startX,
    minY = startY,
    maxY = startY;
  let area = 0;
  let brightSum = 0;

  const stack: [number, number][] = [[startX, startY]];
  visited[startY * width + startX] = 1;

  while (stack.length > 0) {
    const [x, y] = stack.pop()!;
    const idx = y * width + x;

    area++;
    brightSum += grayscale[idx];

    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;

    // Check 4-connected neighbors (up, down, left, right)
    const neighbors = [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
        const nidx = ny * width + nx;
        if (binary[nidx] === 1 && !visited[nidx]) {
          visited[nidx] = 1;
          stack.push([nx, ny]);
        }
      }
    }

    // Safety: prevent infinite loops on huge blobs
    if (area > width * height * 0.5) break;
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    area,
    avgBrightness: Math.round(brightSum / area),
  };
}

/**
 * Check if a bubble at (px, py) contains a dark blob
 * Returns confidence 0-1 based on proximity and size
 */
export function checkBubbleForMark(
  px: number,
  py: number,
  radius: number, // bubble radius in pixels
  blobs: Blob[],
): {
  found: boolean;
  confidence: number;
  nearestBlob: Blob | null;
  distance: number;
} {
  const searchRadius = radius * 1.5; // Search slightly larger than bubble

  let nearestBlob: Blob | null = null;
  let minDistance = Infinity;

  for (const blob of blobs) {
    const dx = blob.cx - px;
    const dy = blob.cy - py;
    const distance = Math.sqrt(dx * dx + dy * dy);

    // Check if blob is within search radius
    if (distance < searchRadius) {
      if (distance < minDistance) {
        minDistance = distance;
        nearestBlob = blob;
      }
    }
  }

  if (nearestBlob) {
    // Calculate confidence: 1.0 if very close, decreases with distance
    const confidence = Math.max(0.3, 1.0 - minDistance / searchRadius);
    return {
      found: true,
      confidence,
      nearestBlob,
      distance: minDistance,
    };
  }

  return {
    found: false,
    confidence: 0,
    nearestBlob: null,
    distance: Infinity,
  };
}

/**
 * Simple decision: if dark blob found near bubble, mark is present
 */
export function decideBubbleFromBlob(
  checkResult: ReturnType<typeof checkBubbleForMark>,
  defaultBrightness: number,
): {
  marked: boolean;
  confidence: number;
} {
  // Simple rule: if found and confidence > 0.4, it's marked
  const threshold = 0.4;

  return {
    marked: checkResult.found && checkResult.confidence > threshold,
    confidence: checkResult.confidence,
  };
}

/**
 * Main entry: detect which bubble (A-E) is marked at a given position
 */
export function detectMarkedBubble(
  bubblePositions: {
    A: { px: number; py: number };
    B: { px: number; py: number };
    C: { px: number; py: number };
    D: { px: number; py: number };
    E: { px: number; py: number };
  },
  radius: number,
  blobs: Blob[],
): {
  selectedAnswer: string;
  confidence: number;
  debug: { [choice: string]: ReturnType<typeof checkBubbleForMark> };
} {
  const choices = ["A", "B", "C", "D", "E"] as const;
  const debug: { [choice: string]: ReturnType<typeof checkBubbleForMark> } = {};
  const results: { choice: string; found: boolean; confidence: number }[] = [];

  for (const choice of choices) {
    const pos = bubblePositions[choice];
    const checkResult = checkBubbleForMark(pos.px, pos.py, radius, blobs);
    debug[choice] = checkResult;

    if (checkResult.found) {
      results.push({
        choice,
        found: true,
        confidence: checkResult.confidence,
      });
    }
  }

  if (results.length === 0) {
    // No marks found
    return {
      selectedAnswer: "",
      confidence: 0,
      debug,
    };
  }

  if (results.length === 1) {
    // Single mark: select it
    return {
      selectedAnswer: results[0].choice,
      confidence: results[0].confidence,
      debug,
    };
  }

  // Multiple marks: select the one with highest confidence
  const best = results.reduce((a, b) => (a.confidence > b.confidence ? a : b));
  return {
    selectedAnswer: best.choice,
    confidence: best.confidence,
    debug,
  };
}
