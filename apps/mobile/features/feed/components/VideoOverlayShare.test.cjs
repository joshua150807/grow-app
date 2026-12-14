const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const overlaySource = fs.readFileSync(path.resolve(__dirname, './VideoOverlay.jsx'), 'utf8');
const feedItemSource = fs.readFileSync(path.resolve(__dirname, './FeedItem.jsx'), 'utf8');
const feedSource = fs.readFileSync(path.resolve(__dirname, './VideoFeed.jsx'), 'utf8');

test('share button sits right after the bookmark and only renders with an onShare handler', () => {
  assert.match(overlaySource, /onShare = null,/);
  const bookmarkIndex = overlaySource.indexOf('style={styles.saveButton}');
  const shareIndex = overlaySource.indexOf('style={styles.shareButton}');
  const pointsIndex = overlaySource.indexOf('{showPointReward && (');
  assert.ok(bookmarkIndex > -1 && shareIndex > bookmarkIndex && pointsIndex > shareIndex);
  assert.match(overlaySource, /\{onShare \? \(\s*<TouchableOpacity\s+style=\{styles\.shareButton\}/);
  assert.match(overlaySource, /accessibilityLabel="Video teilen"/);
});

test('FeedItem forwards onShare to the overlay', () => {
  assert.match(feedItemSource, /\n  onShare,\n/);
  assert.match(feedItemSource, /onShare=\{onShare\}/);
});

test('Profil-Redesign: Seeds can be reposted from the feed while Social is on', () => {
  assert.match(feedItemSource, /onToggleRepost=\{onToggleRepost\}/);
  assert.match(feedSource, /const repostEnabled = useSocialAvailability\(\) === true;/);
  assert.match(feedSource, /onToggleRepost=\{repostEnabled \? \(\) => handleToggleRepost\(item\.id\) : undefined\}/);
});

test('VideoFeed only wires sharing when community is enabled', () => {
  assert.match(feedSource, /const COMMUNITY_SHARE_ENABLED = isCommunityEnabled\(\);/);
  assert.match(feedSource, /onShare=\{COMMUNITY_SHARE_ENABLED \? \(\) => handleShare\(item\) : undefined\}/);
  assert.match(feedSource, /\{COMMUNITY_SHARE_ENABLED \? \(\s*<ShareVideoSheet video=\{shareVideoItem\} onClose=\{handleCloseShare\} \/>/);
  const renderItemStart = feedSource.indexOf('const renderItem = useCallback(');
  const renderItemEnd = feedSource.indexOf('const feedExtraData', renderItemStart);
  assert.doesNotMatch(feedSource.slice(renderItemStart, renderItemEnd), /<ShareVideoSheet/);
});
