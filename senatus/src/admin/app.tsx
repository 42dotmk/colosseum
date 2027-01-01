import { useFetchClient, useNotification, type StrapiApp } from '@strapi/strapi/admin';
import type {
  ContentManagerPlugin,
  DocumentActionComponent,
} from '@strapi/content-manager/strapi-admin';

/** On a problem: judges all its submissions again, for example after a wrong test case was corrected. */
const JudgeAgainAction: DocumentActionComponent = ({ model, documentId, document }) => {
  const { post } = useFetchClient();
  const { toggleNotification } = useNotification();

  if (model !== 'api::problem.problem' || !documentId || !document) return null;

  const judgeAgain = async () => {
    try {
      const { data } = await post<{ count: number }>(`/rejudge/${documentId}`);
      toggleNotification({
        type: 'success',
        message: `Submissions being judged again: ${data.count}`,
      });
    } catch (error) {
      toggleNotification({
        type: 'danger',
        message: error instanceof Error ? error.message : 'Could not judge the submissions again',
      });
    }
  };

  return {
    label: 'Judge submissions again',
    position: 'panel',
    variant: 'secondary',
    dialog: {
      type: 'dialog',
      title: 'Judge all submissions again?',
      content:
        'Every submission of this problem gets a new verdict from the published test cases and limits. Until that is done, scores are incomplete.',
      onConfirm: judgeAgain,
    },
  };
};

export default {
  bootstrap(app: StrapiApp) {
    const contentManager = app.getPlugin('content-manager') as unknown as {
      apis: ContentManagerPlugin['config']['apis'];
    };
    contentManager.apis.addDocumentAction((actions) => [...actions, JudgeAgainAction]);
  },
};
