'use strict';

/**
 * Executions no longer have a draft and a published version of their own. Strapi deletes the drafts and with them the
 * links to the drafts of submissions and test cases, which leaderboards read. So link the remaining executions to those.
 */
const linkToDrafts = (knex, linkTable, table, column) =>
  knex.raw(
    `
    INSERT INTO ?? (execution_id, ??)
    SELECT link.execution_id, draft.id
    FROM ?? link
    JOIN executions execution ON execution.id = link.execution_id AND execution.published_at IS NOT NULL
    JOIN ?? published ON published.id = link.?? AND published.published_at IS NOT NULL
    JOIN ?? draft ON draft.document_id = published.document_id AND draft.published_at IS NULL
    ON CONFLICT DO NOTHING
    `,
    [linkTable, column, linkTable, table, column, table],
  );

module.exports = {
  async up(knex) {
    // A new database has no tables yet
    if (!(await knex.schema.hasTable('executions'))) return;

    await linkToDrafts(knex, 'executions_submission_lnk', 'submissions', 'submission_id');
    await linkToDrafts(knex, 'executions_test_case_lnk', 'test_cases', 'test_case_id');
  },
};
