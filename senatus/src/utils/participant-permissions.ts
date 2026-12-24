import type { StrapiInstance } from './types';

/**
 * REST actions the web app needs. The controllers decide what each user actually sees; anything not listed
 * (creating, changing or deleting contest data) needs an admin or an API token.
 */
const AUTHENTICATED_ACTIONS = [
  'api::event.event.find',
  'api::event.event.findOne',
  'api::problem.problem.find',
  'api::problem.problem.findOne',
  'api::language.language.find',
  'api::language.language.findOne',
  'api::test-case.test-case.find',
  'api::test-case.test-case.findOne',
  'api::tutorial.tutorial.find',
  'api::tutorial.tutorial.findOne',
  'api::submission.submission.find',
  'api::submission.submission.findOne',
  'api::submission.submission.create',
  'api::execution.execution.find',
  'api::execution.execution.findOne',
  'api::event-registration.event-registration.find',
  'plugin::users-permissions.user.me',
  'plugin::users-permissions.user.findOne',
  'plugin::users-permissions.user.update',
];

const PUBLIC_ACTIONS = [
  'api::language.language.find',
  'api::tutorial.tutorial.find',
  'api::tutorial.tutorial.findOne',
];

/** Everything under these prefixes is managed here; other permissions (login, registration) are left alone. */
const MANAGED_PREFIXES = ['api::', 'plugin::users-permissions.user.'];

const syncPermissions = async (strapi: StrapiInstance, roleType: string, actions: string[]) => {
  const role = await strapi.db
    .query('plugin::users-permissions.role')
    .findOne({ where: { type: roleType } });
  if (!role) return;

  const permissions = strapi.db.query('plugin::users-permissions.permission');
  const granted = (await permissions.findMany({ where: { role: role.id } })) as {
    id: number;
    action: string;
  }[];

  for (const { id, action } of granted) {
    if (MANAGED_PREFIXES.some((prefix) => action.startsWith(prefix)) && !actions.includes(action)) {
      strapi.log.warn(`Removing permission ${action} from the ${roleType} role`);
      await permissions.delete({ where: { id } });
    }
  }
  for (const action of actions) {
    if (!granted.some((permission) => permission.action === action)) {
      await permissions.create({ data: { action, role: role.id } });
    }
  }
};

/**
 * Runs on every start. A fresh deployment works without clicking permissions together, and grants that would let
 * participants write contest data do not survive a restart.
 */
export const syncParticipantPermissions = async (strapi: StrapiInstance) => {
  await syncPermissions(strapi, 'authenticated', AUTHENTICATED_ACTIONS);
  await syncPermissions(strapi, 'public', PUBLIC_ACTIONS);
};
