import ShareVideoSheet from '../../community/components/ShareVideoSheet';
import { sharePost } from '../services/postApi';

const send = (post, payload) => sharePost(post.id, payload);

/** Send a post to friends and groups (S7); reuses the chat picker of video shares. */
export default function SharePostSheet({ post, onClose }) {
  return <ShareVideoSheet item={post} send={send} noun="Beitrag" onClose={onClose} />;
}
