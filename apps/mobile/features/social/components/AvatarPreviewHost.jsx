import { useEffect, useState } from 'react';

import ZoomableImageModal from '../../../components/ZoomableImageModal';
import { getAvatarPreview, hideAvatarPreview, subscribeAvatarPreview } from '../utils/avatarPreview';

/**
 * Profile picture viewer (S19). Long-pressing an avatar (or tapping your own on the profile)
 * opens the picture full screen; it stays open after the finger is lifted so it can be zoomed
 * with two fingers, and closes with the X, a tap on the background or a swipe down.
 */
export default function AvatarPreviewHost() {
  const [preview, setPreview] = useState(getAvatarPreview);

  useEffect(() => subscribeAvatarPreview(setPreview), []);

  return (
    <ZoomableImageModal
      visible={Boolean(preview)}
      uri={preview?.uri ?? null}
      title={preview?.username || ''}
      onClose={hideAvatarPreview}
    />
  );
}
