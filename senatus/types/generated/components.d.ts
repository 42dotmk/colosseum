import type { Schema, Struct } from '@strapi/strapi';

export interface ProblemStarterCode extends Struct.ComponentSchema {
  collectionName: 'components_problem_starter_codes';
  info: {
    displayName: 'Starter Code';
    icon: 'alien';
  };
  attributes: {
    code: Schema.Attribute.Text;
    language: Schema.Attribute.Relation<'oneToOne', 'api::language.language'>;
  };
}

declare module '@strapi/strapi' {
  export namespace Public {
    export interface ComponentSchemas {
      'problem.starter-code': ProblemStarterCode;
    }
  }
}
