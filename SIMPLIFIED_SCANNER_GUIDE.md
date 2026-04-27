## Simplified 150Q Scanner: Integration Guide

### 📋 Overview

I've created two new files implementing a **Sacesta-inspired simplified scanner**:

1. **`services/simpleBubbleDetector.ts`** (280 lines)
   - Pure-JS blob detection using global thresholding
   - No native code, no contour fallback
   - Reusable for other templates

2. **`services/brightnessScannerFor150ItemSimplified.ts`** (210 lines)
   - Alternative 150Q scanner using the simplified detector
   - Cleaner architecture: threshold → binary → blobs → match bubbles
   - No complex recovery logic

### 🔄 Architecture Comparison

**Your Current Implementation (brightnessScannerFor100Item.ts):**

```
detectAnswersFromImage() {
  - Sample each bubble individually with Skia
  - Calculate 8+ different statistics per question
  - Apply multiple recovery paths (pair-tie recovery, two-dark recovery, etc.)
  - Final Guard checks
  → 54 rejected questions on light-fill sheets
}
```

**New Simplified Implementation:**

```
scan150ItemSimplified() {
  1. Calculate global threshold: avg * 0.75 (Sacesta)
  2. Binary filter: pixels darker than threshold
  3. Flood fill: find all connected dark regions
  4. Check bubbles: if dark blob exists at position → marked
  → Pure blob detection, no complex logic
}
```

### 🎯 Key Differences

| Aspect               | Current                 | Simplified             |
| -------------------- | ----------------------- | ---------------------- |
| **Threshold**        | Relative (per-question) | Global (image-wide)    |
| **Detection**        | Individual sampling     | Blob matching          |
| **Recovery Paths**   | 4 different paths       | None (simple = better) |
| **Native Code**      | Skia only               | Skia only              |
| **Complexity**       | ~400 lines of logic     | ~50 lines of logic     |
| **Light-Fill Issue** | 54 rejections           | Should detect most     |

### ⚙️ How to Test

#### Option 1: Quick Comparison (No Code Changes)

Create a test file `testSimplifiedScanner.ts`:

```typescript
import { scan150ItemWithBrightness } from "./brightnessScannerFor150Item";
import { scan150ItemSimplified } from "./brightnessScannerFor150ItemSimplified";
import { Markers } from "./brightnessScannerFor100Item";

export async function compareImplementations(
  imageUri: string,
  markers: Markers,
) {
  console.log("\n═══════════════════════════════════════════════════");
  console.log("SCANNER COMPARISON TEST");
  console.log("═══════════════════════════════════════════════════\n");

  // Run current implementation
  console.log("[CURRENT] Starting...");
  const currentResults = await scan150ItemWithBrightness(imageUri, markers);
  const currentDetected = currentResults.filter((a) => a.selectedAnswer).length;
  console.log(`[CURRENT] Result: ${currentDetected}/150\n`);

  // Run simplified implementation
  console.log("[SIMPLIFIED] Starting...");
  const simplifiedResults = await scan150ItemSimplified(imageUri, markers);
  const simplifiedDetected = simplifiedResults.filter(
    (a) => a.selectedAnswer,
  ).length;
  console.log(`[SIMPLIFIED] Result: ${simplifiedDetected}/150\n`);

  // Compare differences
  console.log("═══════════════════════════════════════════════════");
  console.log("DIFFERENCES:\n");

  let agreements = 0;
  let disagreements = 0;

  for (let i = 0; i < 150; i++) {
    const current = currentResults[i].selectedAnswer;
    const simplified = simplifiedResults[i].selectedAnswer;

    if (current === simplified) {
      agreements++;
    } else {
      disagreements++;
      if (disagreements <= 10) {
        // Show first 10 differences
        console.log(
          `Q${i + 1}: Current="${current || "?"}" vs Simplified="${simplified || "?"}"`,
        );
      }
    }
  }

  console.log(`\nAgreements: ${agreements}/150`);
  console.log(`Disagreements: ${disagreements}/150`);
  console.log(`Current Detected: ${currentDetected}/150`);
  console.log(`Simplified Detected: ${simplifiedDetected}/150`);
  console.log("═══════════════════════════════════════════════════\n");

  return {
    currentDetected,
    simplifiedDetected,
    improvements: simplifiedDetected - currentDetected,
  };
}
```

Then in your scanner component:

```typescript
// In CameraScanner.tsx, after getting answers:
import { compareImplementations } from "./testSimplifiedScanner";

// After processing:
const comparison = await compareImplementations(imageUri, markers);
console.log(`Simplified improved by: ${comparison.improvements} questions`);
```

#### Option 2: Switch to Simplified Scanner (Full Integration)

Edit `services/zipgradeScanner.ts` (line ~2546):

**Before:**

```typescript
import { scan150ItemWithBrightness } from "./brightnessScannerFor150Item";
```

**After:**

```typescript
// Try simplified approach
import { scan150ItemSimplified } from "./brightnessScannerFor150ItemSimplified";
```

Then update the call (line ~2630):

**Before:**

```typescript
const answers = await scan150ItemWithBrightness(imageUri, markers);
```

**After:**

```typescript
const answers = await scan150ItemSimplified(imageUri, markers);
```

### 📊 Expected Results

**If simplified works better:**

- Should detect 100-120+ questions (vs current 96)
- Especially helps light-fill rows (the 54 rejected ones)
- Metro logs will show blob count and positions

**If current works better:**

- Simplified too aggressive (detects noise as marks)
- Need to tune threshold or blob size filtering
- Keep current implementation, but adopt cleaner code style

### 🔧 Tuning Parameters

If simplified detector performs worse, these can be adjusted:

**In `simpleBubbleDetector.ts`:**

```typescript
// Line ~73: Adjust global threshold
const threshold = avgBrightness * 0.75; // Try 0.65-0.80

// Line ~149: Minimum blob size (pixels)
minArea: 100; // Try 50-200 depending on mark darkness

// Line ~177: Search radius for bubble matching
const searchRadius = radius * 1.5; // Try 1.2-2.0

// Line ~194: Confidence threshold for detection
const threshold = 0.4; // Try 0.3-0.6
```

### 📝 Logs to Monitor

When running simplified scanner, watch Metro for:

```
[150Q-SIMPLIFIED] Image: 1440x1920px
[150Q-SIMPLIFIED] Global threshold: avg=180, threshold=135
[150Q-SIMPLIFIED] Found 156 dark blobs
[150Q-SIMPLIFIED] Bubble radius: 22.5px
[150Q-SIMPLIFIED] Q1: A (A=0.85 B=0.12 C=0.10 D=0.09 E=0.08)
```

Key indicators:

- **Found N dark blobs** - Should be 150+ (each marked bubble)
- **A=0.85** - Confidence that choice A is marked (0-1)
- **A=0.08** - Confidence that choice B is marked (should be much lower)

### 🧪 Validation Checklist

- [ ] Simplified version compiles without errors
- [ ] First test scan shows both current and simplified results
- [ ] Simplified detects same or more questions
- [ ] Light-fill rows recover some of the 54 rejected questions
- [ ] No false positives (unmarked bubbles detected as marked)
- [ ] Metro logs show reasonable blob counts

### 🚀 Next Steps

1. **Test Phase**: Run both implementations on 5-10 test sheets
2. **Tuning Phase**: If simplified underperforms, adjust threshold/minArea
3. **Adoption Phase**: If simplified performs better, gradually migrate
4. **Hybrid Phase**: Could combine both (use simplified for light fills, current for strong fills)

### ❓ Troubleshooting

**"Simplified detects too many questions (150 when all blank)"**

- Global threshold too aggressive
- Decrease `avgBrightness * 0.75` to `* 0.70` or lower
- Increase `minArea` from 100 to 200

**"Simplified detects fewer than current"**

- Global threshold too conservative
- Increase `avgBrightness * 0.75` to `* 0.80` or higher
- Decrease `minArea` from 100 to 50

**"Metro shows 'Found 0 dark blobs'"**

- Image too bright or has no contrast
- Check that sheet is well-lit and properly positioned
- Verify markers detected correctly

### 📚 Architecture Benefits of Simplified Approach

1. **No Contour Fallback** - No native code complexity, pure JavaScript
2. **No Recovery Paths** - Simple blob detection replaces 4 conditional branches
3. **Reusable** - `simpleBubbleDetector.ts` can work with other templates
4. **Debuggable** - Blob detection visual (can visualize what was detected)
5. **Maintainable** - 50 lines instead of 400 lines of decision logic

### 🔗 Files

- **New Detector**: `services/simpleBubbleDetector.ts`
- **New Scanner**: `services/brightnessScannerFor150ItemSimplified.ts`
- **Current Scanner**: `services/brightnessScannerFor150Item.ts` (unchanged, still available)
- **Orchestrator**: `services/zipgradeScanner.ts` (only needs import change)

---

**Recommendation**: Start with comparison test (Option 1) to see results before committing to full switch (Option 2).
