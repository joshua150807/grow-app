import { getPgPool } from '../../../db/client.js';
import {
  createMentorActionRegistry,
  type MentorActionContext,
  type MentorActionRegistry,
} from '../actions/mentorActionRegistry.js';
import { createAffirmationActions } from './affirmationActions.js';
import { createDeepWorkActions } from './deepWorkActions.js';
import { createGoalActions } from './goalActions.js';
import { createHabitActions } from './habitActions.js';
import { createJournalActions } from './journalActions.js';
import { createLeitfragenActions } from './leitfragenActions.js';
import { createNoteActions } from './noteActions.js';
import { createPlannerActions } from './plannerActions.js';
import { createTodoActions } from './todoActions.js';
import type { Queryable } from './toolShared.js';
import { createTrainingActions, type MentorTrainingServices } from './trainingActions.js';
import { createTrainingPlanService } from '../../trainingPlans/trainingPlanService.js';
import { createTrainingSessionService } from '../../trainingSessions/trainingSessionService.js';
import { createTrainingAnalyticsService } from '../../trainingSessions/trainingAnalyticsService.js';
import { createTrainingTemplateService } from '../../trainingTemplates/trainingTemplateService.js';
import { createTrainingExerciseService } from '../../trainingExercises/trainingExerciseService.js';

/** Created on first use so the mentor does not open a database pool just to start. */
function lazyTrainingServices(): () => MentorTrainingServices {
  let services: MentorTrainingServices | null = null;
  return () => (services ??= {
    plans: createTrainingPlanService(),
    sessions: createTrainingSessionService(),
    analytics: createTrainingAnalyticsService(),
    templates: createTrainingTemplateService(),
    exercises: createTrainingExerciseService(),
  });
}

/**
 * Actions available to the mentor in production.
 * M8: habits, todos. M8b: training (Training V2, through its own services).
 * P2: building and editing training plans.
 * M9: goals, daily planner, deep work (read-only).
 * M10: journal and notes (behind the user's data-access switches),
 *      affirmations, guiding questions (Leitfragen).
 */
export function createDefaultMentorActionRegistry(
  context: MentorActionContext,
  db: () => Queryable = getPgPool,
  trainingServices: () => MentorTrainingServices = lazyTrainingServices(),
): MentorActionRegistry {
  return createMentorActionRegistry([
    ...createHabitActions(db, context),
    ...createTodoActions(db, context),
    ...createTrainingActions(trainingServices, context),
    ...createGoalActions(db, context),
    ...createPlannerActions(db, context),
    ...createDeepWorkActions(db, context),
    ...createJournalActions(db, context),
    ...createNoteActions(db, context),
    ...createAffirmationActions(db, context),
    ...createLeitfragenActions(db, context),
  ]);
}
