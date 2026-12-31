import type { StrapiInstance, UserIdentity } from './types';

/** So that one participant cannot fill the queue and keep everybody else waiting. */
const MAX_RUNNING_SUBMISSIONS = 3;
/** A submission whose result got lost does not block its owner for longer than this. */
export const LOST_AFTER_MS = 10 * 60 * 1000;

export const MAX_SOURCE_KB = 64;

export const isSourceTooLong = (code: string) => Buffer.byteLength(code) > MAX_SOURCE_KB * 1024;

/** Why this user has to wait before the judge takes another submission for the problem, or null. */
export const getWaitReason = async (
  strapi: StrapiInstance,
  user: UserIdentity,
  problemDocumentId: string,
  exceptSubmissionId?: number,
) => {
  const running = (await strapi.db.query('api::submission.submission').findMany({
    where: {
      user: { id: user.id },
      triggeredAt: { $gt: new Date(Date.now() - LOST_AFTER_MS) },
      // Without executions it is just being queued
      $or: [{ executions: { processed: false } }, { executions: { id: { $null: true } } }],
      ...(exceptSubmissionId ? { id: { $ne: exceptSubmissionId } } : {}),
    },
    populate: { problem: { select: ['documentId'] } },
  })) as { problem?: { documentId: string } }[];

  if (running.some(({ problem }) => problem?.documentId === problemDocumentId)) {
    return 'Your last submission for this problem is still running';
  }
  if (running.length >= MAX_RUNNING_SUBMISSIONS) {
    return `You already have ${MAX_RUNNING_SUBMISSIONS} submissions running. Wait for one to finish`;
  }
  return null;
};
