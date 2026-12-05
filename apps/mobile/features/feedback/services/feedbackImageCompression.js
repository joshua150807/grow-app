import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

import { logger } from "../../../lib/logger";

// Screenshots/photos straight from the picker are full resolution (often 3–6 MB), which made
// sending feedback with an image take up to ~15 s on mobile networks. Downscaling to at most
// this width keeps text in screenshots readable while shrinking uploads to a few hundred KB.
export const FEEDBACK_IMAGE_MAX_WIDTH = 1440;
export const FEEDBACK_IMAGE_COMPRESS = 0.7;

// Loaded optionally on purpose: builds made before expo-image-manipulator was added do not
// contain the native module. An EAS Update must not crash them — they simply upload the
// picker's own (larger) image as before.
const hasNativeManipulator =
  Platform.OS !== "web" &&
  Boolean(requireOptionalNativeModule("ExpoImageManipulator"));

let manipulatorModule = null;
function getManipulator() {
  if (!hasNativeManipulator) return null;
  if (!manipulatorModule) {
    try {
      manipulatorModule = require("expo-image-manipulator");
    } catch (error) {
      logger.debug("expo-image-manipulator konnte nicht geladen werden:", error);
      return null;
    }
  }
  return manipulatorModule;
}

export function canCompressFeedbackImages() {
  return getManipulator() !== null;
}

export function estimateBase64ByteSize(base64) {
  if (typeof base64 !== "string" || !base64) return 0;
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function jpegFileName(fileName, index) {
  const base =
    typeof fileName === "string" && fileName
      ? fileName.replace(/\.[^.]+$/, "")
      : `feedback-${Date.now()}-${index}`;
  return `${base}.jpg`;
}

// Returns picker assets resized/re-encoded as JPEG with base64. If compression is unavailable
// or fails for an asset, that asset is returned unchanged (it still needs its own base64 then).
export async function compressFeedbackImageAssets(assets) {
  const manipulator = getManipulator();
  if (!manipulator || !Array.isArray(assets)) return assets;

  return Promise.all(
    assets.map(async (asset, index) => {
      if (!asset?.uri) return asset;
      try {
        const actions =
          Number(asset.width) > FEEDBACK_IMAGE_MAX_WIDTH
            ? [{ resize: { width: FEEDBACK_IMAGE_MAX_WIDTH } }]
            : [];
        const result = await manipulator.manipulateAsync(asset.uri, actions, {
          compress: FEEDBACK_IMAGE_COMPRESS,
          format: manipulator.SaveFormat.JPEG,
          base64: true,
        });
        if (!result?.uri || !result?.base64) return asset;
        return {
          ...asset,
          uri: result.uri,
          width: result.width,
          height: result.height,
          base64: result.base64,
          fileSize: estimateBase64ByteSize(result.base64),
          mimeType: "image/jpeg",
          fileName: jpegFileName(asset.fileName, index),
        };
      } catch (error) {
        logger.debug("Feedback-Bild konnte nicht komprimiert werden:", error);
        return asset;
      }
    }),
  );
}
