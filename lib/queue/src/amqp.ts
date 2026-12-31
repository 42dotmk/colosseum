import { setTimeout } from 'node:timers/promises';
import { Connection, Consumer, ConsumerStatus, Publisher } from 'rabbitmq-client';

/** How long a message that could not be handled waits before it goes back to the queue. */
const RETRY_DELAY_MS = 5000;

/** After an error the message is delivered again, so it must not throw for a message that can never be handled. */
type SubscriptionFn = (msg: string) => Promise<void>;

type ConnectOptions = {
  /** How long one attempt to publish waits for a connection, in milliseconds. */
  acquireTimeout?: number;
  /** How often a message is sent before publishing fails. */
  publishAttempts?: number;
};

export const connect = async (
  url: string,
  { acquireTimeout = 20_000, publishAttempts = 5 }: ConnectOptions = {},
) => {
  const rabbit = new Connection({
    url,
    frameMax: 131072,
    acquireTimeout,
  });
  const consumers: Consumer[] = [];
  const publishers: { [key: string]: Publisher } = {};

  rabbit.on('error', (err) => {
    console.log('RabbitMQ connection error', err);
  });

  rabbit.on('connection', () => {
    console.log('Connection successfully (re)established');
  });

  const disconnect = async () => {
    console.log('Disconnecting');

    console.log('Closing consumers' + consumers.length);
    for (const sub of consumers) {
      console.log('Closing consumer ' + sub.consumerTag);
      await sub.close();
    }

    for (const pub of Object.values(publishers)) {
      console.log('Closing publisher');

      await pub.close();
    }

    await rabbit.close();
  };

  const subscribe = async (queue: string, fn?: SubscriptionFn, prefetchCount: number = 1) => {
    const sub = rabbit.createConsumer(
      {
        queue,
        queueOptions: { durable: true },
        qos: { prefetchCount },
      },
      async (msg) => {
        try {
          const str = msg.body.toString('utf8');
          await fn?.(str);
          return ConsumerStatus.ACK;
        } catch (e) {
          console.error('Error in subscription', e);
          await setTimeout(RETRY_DELAY_MS);
          return ConsumerStatus.REQUEUE;
        }
      },
    );

    sub.on('error', (err) => {
      // Maybe the consumer was cancelled, or the connection was reset before a
      // message could be acknowledged.
      console.log('consumer error (user-events)', err);
    });

    consumers.push(sub);
  };

  const publish = async (queue: string, msg: string) => {
    const pub =
      publishers[queue] ??
      rabbit.createPublisher({
        confirm: true,
        maxAttempts: publishAttempts,
        // Without the queue RabbitMQ drops the message: the consumer may never have been started
        queues: [{ queue, durable: true }],
      });

    if (!publishers[queue]) {
      publishers[queue] = pub;
    }

    // durable: a message that waits in the queue survives a restart of RabbitMQ
    await pub.send({ routingKey: queue, durable: true }, msg);
  };

  return {
    subscribe,
    publish,
    disconnect,
  };
};
