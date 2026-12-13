import type { FastifyPluginAsync } from 'fastify';
import { createProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import {
  createReportRepository,
  createReportService,
  type ReportService,
  type SocialReportTargets,
} from '../../modules/community/reportService.js';
import { createMessageImagePreviewer, createMessageImageReleaser } from '../../modules/community/chatImages.js';
import { createPostService, type PostService } from '../../modules/social/postService.js';
import { createStoryService, type StoryService } from '../../modules/social/storyService.js';
import { createNoteService, type NoteService } from '../../modules/community/noteService.js';
import { createChallengeService, type ChallengeService } from '../../modules/community/challengeService.js';

export type CommunityReportRoutesOptions = {
  reportService?: ReportService;
  postService?: PostService;
  storyService?: StoryService;
  noteService?: NoteService;
  challengeService?: ChallengeService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const communityReportRoutes: FastifyPluginAsync<CommunityReportRoutesOptions> = async (app, options) => {
  let runtimeService: ReportService | null = null;
  let posts: PostService | null = null;
  const postService = () => options.postService ?? (posts ??= createPostService({ warn: (context, message) => app.log.warn(context, message) }));
  let stories: StoryService | null = null;
  const storyService = () => options.storyService ?? (stories ??= createStoryService({ warn: (context, message) => app.log.warn(context, message) }));
  let notes: NoteService | null = null;
  const noteService = () => options.noteService ?? (notes ??= createNoteService());
  let challenges: ChallengeService | null = null;
  const challengeService = () => options.challengeService ?? (challenges ??= createChallengeService(
    undefined,
    undefined,
    app.communityNotifier,
    (context, message) => app.log.warn(context, message),
  ));
  // Reports on posts, comments (S7) and stories (S9). New reports need Social switched on;
  // removing reported content keeps working for admins either way. Notes (B7) are community
  // content and do not need Social.
  const socialTargets: SocialReportTargets = {
    async resolve(reporterId, type, targetId) {
      if (type === 'note') return noteService().reportTarget(reporterId, targetId);
      // C4: private challenges are community content like notes.
      if (type === 'challenge') return challengeService().reportTarget(reporterId, targetId);
      if (!app.isSocialEnabled()) return null;
      if (type === 'story') return storyService().reportTarget(reporterId, targetId);
      return postService().reportTarget(reporterId, type, targetId);
    },
    async remove(adminId, type, targetId, note) {
      if (type === 'note') return noteService().removeAsAdmin(adminId, targetId, note);
      if (type === 'challenge') return challengeService().cancelAsAdmin(adminId, targetId, 'report');
      if (type === 'post') return postService().removePostAsAdmin(adminId, targetId, note);
      if (type === 'comment') return postService().removeCommentAsAdmin(targetId);
      return storyService().removeAsAdmin(adminId, targetId, note);
    },
    async previewUrls(type, targetId, snapshot) {
      if (type === 'note' || type === 'challenge') return [];
      if (type === 'story') return storyService().reportPreviewUrls(targetId);
      return postService().reportPreviewUrls(type, targetId, snapshot);
    },
  };
  const getService = () => options.reportService
    ?? (runtimeService ??= createReportService(createReportRepository(), createProfileRoleLookup(), socialTargets, createMessageImagePreviewer(), createMessageImageReleaser()));

  app.post('/reports', {
    preHandler: [app.requireCommunity, app.requireAuth, app.rateLimit({ name: 'community.reports.create', max: 10, windowMs: HOUR })],
  }, async (request, reply) => {
    const result = await getService().createReport(request.auth.user!, request.body);
    if (result.created) void app.communityNotifier.notifyNewReport(result.report.id);
    return reply.code(result.created ? 201 : 200).send({ report: result.report });
  });

  // Moderation stays available even when the community kill switch is off.
  app.get('/admin/reports', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'admin.reports.list', max: 120, windowMs: MINUTE })],
  }, async (request) => getService().listReports(request.auth.user!, request.query));

  app.patch('/admin/reports/:id', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'admin.reports.review', max: 300, windowMs: HOUR })],
  }, async (request) => ({
    report: await getService().reviewReport(request.auth.user!, request.params, request.body),
  }));
};
