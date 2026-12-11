import { loadViewShot } from '../utils/nativeCapabilities';
import { STORY_RENDER_SIZE } from '../utils/storyMedia';
import { pickerNeedsBase64 } from './mediaUpload';

/**
 * S22f: renders the media layer of the story editor (moved/zoomed photo over its blurred copy, or the
 * gradient of a text-only story) to a 1080×1920 JPG. Layers stay data and are not part of it.
 * Needs react-native-view-shot (native build); without it photos fill the story as before.
 */
export function canRenderStory(viewShot = loadViewShot()) {
  return Boolean(viewShot?.captureRef);
}

export class StoryRenderError extends Error {
  constructor() {
    super('Die Story konnte nicht vorbereitet werden. Bitte versuch es erneut.');
    this.code = 'STORY_RENDER_FAILED';
  }
}

export async function renderStoryMedia(viewRef, { viewShot = loadViewShot(), needsBase64 = pickerNeedsBase64() } = {}) {
  if (!viewShot?.captureRef || !viewRef?.current) throw new StoryRenderError();
  const options = { format: 'jpg', quality: 0.92, ...STORY_RENDER_SIZE };
  try {
    const uri = await viewShot.captureRef(viewRef, { ...options, result: 'tmpfile' });
    // Builds without the image manipulator upload the picker's base64 instead of re-encoding the file.
    const base64 = needsBase64 ? await viewShot.captureRef(viewRef, { ...options, result: 'base64' }) : null;
    return {
      uri,
      ...STORY_RENDER_SIZE,
      type: 'image',
      mimeType: 'image/jpeg',
      fileName: 'grow-story.jpg',
      ...(base64 ? { base64 } : {}),
    };
  } catch {
    throw new StoryRenderError();
  }
}
