import type { Core } from '@strapi/strapi';
import type { Context } from 'koa';

export type StrapiInstance = Core.Strapi;
export type RequestContext = Context;

/** The subset of a users-permissions user that the controllers rely on. */
export interface UserIdentity {
  id?: number | string;
  documentId?: string;
  username?: string;
  email?: string;
}
