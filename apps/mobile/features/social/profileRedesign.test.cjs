const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformFileSync } = require('@babel/core');
const { loadModule } = require('../community/testUtils/loadModule.cjs');

const apiCalls = [];
const normalizers = loadModule(path.resolve(__dirname, './services/socialNormalizers.js'));
const api = loadModule(path.resolve(__dirname, './services/profileExtrasApi.js'), {
  './socialNormalizers': normalizers,
  '../../../services/apiClient': {
    requestApiV1: async (requestPath, options, normalize) => {
      apiCalls.push({ requestPath, options });
      return normalize ? normalize({ showcase: { visible: true, goal: null, achievements: [], recommendations: [] }, video_ids: ['v1'] }) : null;
    },
  },
});
const form = loadModule(path.resolve(__dirname, './utils/showcaseForm.js'), {
  '../services/profileExtrasApi': api,
});
const display = loadModule(path.resolve(__dirname, './utils/profileDisplay.js'));
const read = (relative) => fs.readFileSync(path.resolve(__dirname, relative), 'utf8');

test('normalizes the showcase defensively', () => {
  const showcase = api.normalizeShowcase({
    showcase: {
      visible: true,
      goal: { id: 'g', title: '100-km-Ultra', comment: null },
      achievements: [{ id: 'a', title: 'Marathon', comment: 'Berlin' }, { id: 'b', title: '  ' }, null],
      recommendations: [
        { id: 'r1', type: 'youtube', title: 'Folge 12', comment: '', link: 'https://youtube.com/x' },
        { id: 'r2', type: 'weird', title: 'Buch', link: 'javascript:alert(1)' },
      ],
    },
  });
  assert.deepEqual(showcase.goal, { id: 'g', title: '100-km-Ultra', comment: '' });
  assert.deepEqual(showcase.achievements.map((item) => item.title), ['Marathon']);
  assert.equal(showcase.recommendations[0].link, 'https://youtube.com/x');
  assert.equal(showcase.recommendations[1].type, 'other');
  assert.equal(showcase.recommendations[1].link, null);
  assert.equal(api.normalizeShowcase({ showcase: { visible: false } }).visible, false);
  assert.throws(() => api.normalizeShowcase({}));
  assert.equal(api.hasShowcaseContent(showcase), true);
  assert.equal(api.hasShowcaseContent(api.EMPTY_SHOWCASE), false);
});

test('normalizes reposted Seeds into the feed shape', () => {
  const page = api.normalizeRepostPage({
    videos: [
      { id: 'v1', title: null, video_url: 'https://cdn/a.mp4', thumbnail_url: 'https://cdn/a.jpg', reposted_at: 't' },
      { id: 'v2', video_url: null },
    ],
    next_cursor: '',
  });
  assert.deepEqual(page, {
    videos: [{ id: 'v1', title: '', source: 'https://cdn/a.mp4', thumbnail: 'https://cdn/a.jpg', repostedAt: 't' }],
    nextCursor: null,
  });
  assert.throws(() => api.normalizeRepostPage({}));
});

test('sends the expected requests', async () => {
  apiCalls.length = 0;
  await api.saveMyShowcase({
    goal: { title: 'Ziel' },
    achievements: [{ title: 'A' }],
    recommendations: [{ type: 'book', title: 'B', link: '' }],
  });
  assert.deepEqual(apiCalls[0], {
    requestPath: '/v1/social/me/showcase',
    options: {
      method: 'PUT',
      body: {
        goal: { title: 'Ziel', comment: '' },
        achievements: [{ title: 'A', comment: '' }],
        recommendations: [{ type: 'book', title: 'B', comment: '', link: null }],
      },
    },
  });
  const ids = Array.from({ length: 60 }, (_, i) => `id${i}`);
  assert.deepEqual(await api.getRepostedVideoIds(ids), ['v1']);
  assert.equal(apiCalls[1].options.query.ids.split(',').length, 50);
  assert.deepEqual(await api.getRepostedVideoIds([]), []);
  await api.repostVideo('a b');
  assert.deepEqual(apiCalls[2], { requestPath: '/v1/social/videos/a%20b/repost', options: { method: 'PUT' } });
});

test('showcase form: drafts, validation and payload', () => {
  const draft = form.toDraft({
    goal: { title: 'Ziel', comment: '' },
    achievements: [{ title: 'Marathon', comment: '' }],
    recommendations: [{ type: 'book', title: 'Buch', comment: '', link: null }],
  });
  assert.equal(draft.recommendations[0].link, '');
  assert.deepEqual(form.validateDraft(draft), {});

  draft.achievements.push(form.emptyEntry());
  draft.recommendations[0].link = 'http://example.com';
  draft.goal.title = '  ';
  draft.goal.comment = 'Nur Kommentar';
  const errors = form.validateDraft(draft);
  assert.equal(errors['goal.title'], 'Bitte gib einen Titel ein.');
  assert.equal(errors['recommendations.0.link'], 'Bitte gib einen https-Link an.');
  assert.equal(errors['achievements.1.title'], undefined, 'blank rows are ignored');

  draft.goal = null;
  draft.recommendations[0].link = ' https://example.com/x ';
  assert.deepEqual(form.draftToShowcase(draft), {
    goal: null,
    achievements: [{ title: 'Marathon', comment: '' }],
    recommendations: [{ type: 'book', title: 'Buch', comment: '', link: 'https://example.com/x' }],
  });
});

test('showcase form: links and ordering', () => {
  assert.equal(form.isAllowedLink(''), true);
  assert.equal(form.isAllowedLink('https://www.youtube.com/watch?v=1'), true);
  assert.equal(form.isAllowedLink('https://user@example.com'), false);
  assert.equal(form.isAllowedLink('https://10.0.0.1'), false);
  assert.equal(form.isAllowedLink('https://localhost'), false);
  assert.equal(form.normalizeLinkInput('youtube.com/x'), 'https://youtube.com/x');
  assert.equal(form.normalizeLinkInput('http://a.de'), 'https://a.de');
  assert.deepEqual(form.moveItem(['a', 'b', 'c'], 0, 1), ['b', 'a', 'c']);
  assert.deepEqual(form.moveItem(['a', 'b'], 0, -1), ['a', 'b']);
  assert.match(form.getShowcaseSaveErrorMessage({ code: 'SHOWCASE_NOT_ALLOWED' }), /nicht erlaubt/);
});

test('cards: only filled ones, in order, with the +N badge', () => {
  assert.deepEqual(display.getShowcaseCards({ visible: false, goal: { title: 'x' } }), []);
  const cards = display.getShowcaseCards({
    visible: true,
    goal: null,
    achievements: [{ title: 'Marathon' }, { title: 'A' }, { title: 'B' }],
    recommendations: [{ title: 'x' }, { title: 'y' }],
  });
  assert.deepEqual(cards.map((card) => card.key), ['achievements', 'recommendations']);
  assert.equal(cards[0].subtitle, 'Marathon');
  assert.equal(cards[0].extra, 2);
  assert.equal(cards[1].title, 'Meine Top 2');
});

test('bio as quote and link hosts', () => {
  assert.equal(display.formatQuote('Geld ist Zeit'), '„Geld ist Zeit“');
  assert.equal(display.formatQuote('„Schon zitiert“'), '„Schon zitiert“');
  assert.equal(display.formatQuote('  '), '');
  assert.equal(display.formatHeroName('@dominik_vilz'), 'Dominik_vilz');
  assert.equal(display.formatHeroName(''), '');
  assert.equal(display.linkHost('https://www.youtube.com/watch?v=1'), 'youtube.com');
  assert.equal(display.linkHost('javascript:alert(1)'), '');
});

test('own profile: layout of the redesign', () => {
  const view = read('./screens/MyProfileSocialView.jsx');
  assert.match(view, /icon="heart-outline" label="Follow-Anfragen" badge=\{requestCount\} onPress=\{\(\) => openFollows\('requests'\)\}/);
  assert.match(view, /onPlus=\{openCreateStory\}/);
  assert.match(view, /onTogglePrivacy=\{social \? togglePrivacy : undefined\}/);
  assert.match(view, /<ShowcaseCards showcase=\{showcase\} onOpen=\{setOpenCard\} \/>/);
  assert.doesNotMatch(view, /share-outline|Teilen/);
  const order = ['<ProfileTopBar', '<ProfileHero', '<ShowcaseCards', '<ProfileHighlights', '<ProfilePostGrid', '<ProfileActionBar'];
  const positions = order.map((tag) => view.indexOf(tag));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
});

test('someone else\'s profile has no own-profile actions', () => {
  const screen = read('../community/screens/UserProfileScreen.jsx');
  assert.doesNotMatch(screen, /onPlus=|onTogglePrivacy=|label="Profil bearbeiten"|label="Statistiken"/);
  assert.match(screen, /<ShowcaseCards showcase=\{showcase\} onOpen=\{setOpenCard\} \/>/);
  assert.match(screen, /useShowcase\(targetId, socialAvailable\)/);
});

test('grid offers the Seeds tab and plays reposts in the feed', () => {
  const grid = read('./components/ProfilePostGrid.jsx');
  assert.match(grid, /\{ key: 'seeds', icon: 'seeds', label: 'Seeds' \}/);
  assert.match(grid, /pathname: '\/social\/reposts\/\[userId\]'/);
  assert.match(read('../../app/social/reposts/[userId].jsx'), /getProfileReposts\(userId, cursor\)/);
  assert.match(read('../../app/(tabs)/profile/showcase.jsx'), /ProfileShowcaseEditScreen/);
});

test('follow overview: requests and suggestions only on the own profile', () => {
  const screen = read('./screens/FollowListScreen.jsx');
  assert.match(screen, /const listType = !isOwn && \(type === 'requests' \|\| type === 'suggestions'\) \? 'followers' : type;/);
  assert.match(screen, /segments=\{isOwn \? OWN_SEGMENTS : LIST_SEGMENTS\}/);
});

test('showcase editor guards unsaved changes with usePreventRemove and leaves only via repeat()', () => {
  const screen = read('../profile/screens/ProfileShowcaseEditScreen.jsx');
  // expo-router 58 removed the beforeRemove event; a listener on it would never fire.
  assert.doesNotMatch(screen, /beforeRemove/);
  assert.match(screen, /import \{ usePreventRemove \} from 'expo-router\/react-navigation';/);
  assert.match(screen, /usePreventRemove\(dirty, \(\{ repeat \}\) =>/);
  assert.match(screen, /if \(savedRef\.current\) \{\s*repeat\(\);/);
  assert.match(screen, /text: 'Verwerfen', style: 'destructive', onPress: repeat/);
});

test('every new or touched redesign file is valid JSX', () => {
  for (const relative of [
    './components/profile/GoldVisuals.jsx',
    './components/profile/ProfileActionBar.jsx',
    './components/profile/ProfileHero.jsx',
    './components/profile/ProfileTopBar.jsx',
    './components/profile/ShowcaseCards.jsx',
    './components/profile/ShowcaseSheet.jsx',
    './components/ProfileHighlights.jsx',
    './components/ProfilePostGrid.jsx',
    '../profile/screens/ProfileShowcaseEditScreen.jsx',
    '../../app/social/reposts/[userId].jsx',
    '../../app/(tabs)/profile/showcase.jsx',
  ]) {
    assert.doesNotThrow(() => transformFileSync(path.resolve(__dirname, relative), {
      babelrc: false,
      configFile: false,
      plugins: [require.resolve('@babel/plugin-syntax-jsx')],
    }), relative);
  }
});

test('profile artwork files exist and are wired into the components', () => {
  const dir = path.join(__dirname, 'components', 'profile');
  const assets = fs.readFileSync(path.join(dir, 'profileAssets.js'), 'utf8');
  const required = [...assets.matchAll(/require\('([^']+)'\)/g)].map((match) => match[1]);
  assert.equal(required.length, 7);
  for (const file of required) assert.ok(fs.existsSync(path.join(dir, file)), file);

  const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
  assert.match(read('ShowcaseCards.jsx'), /PROFILE_ASSETS\.cardBackground/);
  assert.match(read('ShowcaseCards.jsx'), /SHOWCASE_ARTWORK\[cardKey\]/);
  assert.match(read('GoldVisuals.jsx'), /PROFILE_ASSETS\.energyGlow/);
  assert.match(read('ProfileHero.jsx'), /PROFILE_ASSETS\.growPointsPin/);
  assert.match(fs.readFileSync(path.join(__dirname, 'components', 'ProfilePostGrid.jsx'), 'utf8'), /PROFILE_ASSETS\.seedsTab/);
});
