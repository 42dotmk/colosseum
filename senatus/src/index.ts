import type { StrapiInstance } from './utils/types';
import { connect } from '@colosseum/queue';
import type { Core } from '@strapi/strapi';
import { runDevSeed } from './seed/dev-seed';

let disconnectRabbit: (() => Promise<void>) | undefined;

const normalizeOutput = (value: unknown) =>
  String(value ?? '')
    .replace(/\r\n/g, '\n')
    .trim();

const ensureDefaultTutorialExists = async (strapi: StrapiInstance) => {
  const existing = await strapi.documents('api::tutorial.tutorial').findMany({
    filters: {
      title: {
        $eq: "What's Colosseum",
      },
    },
    pagination: {
      page: 1,
      pageSize: 1,
    },
  });

  if (Array.isArray(existing) && existing.length > 0) {
    return;
  }

  const now = new Date();

  await strapi.documents('api::tutorial.tutorial').create({
    data: {
      title: "What's Colosseum",
      readTimeMinutes: 4,
      thumbnailUrl:
        'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80',
      summary:
        'A quick walkthrough of what Colosseum is, who it is for, and how to use it effectively.',
      content: [
        "# What's Colosseum?",
        '',
        'Colosseum is a competitive programming and practice platform designed for events, training, and learning.',
        '',
        '## Why Colosseum exists',
        '',
        '- Organize coding competitions with clear scoring and leaderboards.',
        '- Practice on past event problems in a dedicated training mode.',
        '- Learn from tutorials and explanations to improve problem-solving skills.',
        '',
        '## Core features',
        '',
        '- **Events**: Time-bounded contests with curated tasks.',
        '- **Practice**: Solve archived problems at your own pace.',
        '- **Leaderboards**: Track progress and compare performance.',
        '- **Q&A**: Ask and read clarifications during events.',
        '',
        '## How to get started',
        '',
        '1. Register for an event or open the training section.',
        '2. Pick a problem and submit your solution.',
        '3. Review verdicts, iterate, and improve.',
        '',
        'Colosseum is built to support both beginners and experienced participants with a clean workflow from learning to competing.',
      ].join('\n'),
      publishedAt: now,
    },
    status: 'published',
  });
};

export default {
  /**
   * An asynchronous register function that runs before
   * your application is initialized.
   *
   * This gives you an opportunity to extend code.
   */
  register(/*{ strapi }*/) {},

  /**
   * An asynchronous bootstrap function that runs before
   * your application gets started.
   *
   * This gives you an opportunity to set up your data model,
   * run jobs, or perform some special logic.
   */
  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    console.log('Senatus is bootstrapping');
    console.log(strapi.config.get('server.app.rabbitUrl'));
    await ensureDefaultTutorialExists(strapi);
    if (process.env.SEED_DEV_DATA === 'true') {
      await runDevSeed(strapi);
    }
    const rabbitUrl = strapi.config.get('server.app.rabbitUrl') as string;
    const prefetchCount = strapi.config.get('server.app.prefetchResults') as number;
    const { subscribe, disconnect } = await connect(rabbitUrl);

    disconnectRabbit = disconnect;

    console.log('Connected to RabbitMQ!');

    await subscribe(
      'results',
      async (msg) => {
        try {
          const parsed = JSON.parse(msg);

          for (const result of parsed.result) {
            console.log('Updating execution', result.metadata.executionId);
            const existing = await strapi.documents('api::execution.execution').findOne({
              documentId: result.metadata.executionId,
              populate: ['testCase'],
            });

            if (!existing) {
              throw new Error(`Execution ${result.metadata.executionId} was not found`);
            }

            if (!existing.testCase) {
              throw new Error(`Execution ${result.metadata.executionId} has no test case`);
            }

            const expectedOutput = normalizeOutput(existing.testCase.output);
            const actualOutput = normalizeOutput(result.stdout);

            await strapi.documents('api::execution.execution').update({
              documentId: result.metadata.executionId,

              data: {
                stdout: result.stdout,
                stderr: result.stderr,
                executionTime: result.time,
                processed: true,
                passed: expectedOutput === actualOutput,
                processedAt: new Date(),
                publishedAt: new Date(),
              },
              status: 'published',
            });
          }
        } catch (err) {
          console.error('Error in processing result', err);
          console.error(err);
        }
      },
      prefetchCount,
    );
  },
  async destroy() {
    console.log('Destroying Senatus');
    await disconnectRabbit?.();
  },
};
