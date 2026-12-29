// Package queue talks to RabbitMQ and reconnects when the connection is lost.
package queue

import (
	"context"
	"errors"
	"fmt"
	"log"
	"sync"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
)

const (
	reconnectDelay  = 2 * time.Second
	publishAttempts = 5
	// How long one attempt to publish waits for a connection and the confirmation of the broker
	publishTimeout = 20 * time.Second
)

// Handler handles one message. After an error the message goes back to the queue.
type Handler func(ctx context.Context, body []byte) error

type RabbitMQ struct {
	url    string
	queues []string

	mu        sync.Mutex
	publisher *amqp.Channel // nil while there is no connection
	connected chan struct{} // closed as soon as there is a publisher
}

// New prepares a connection. The queues are created if they do not exist: without them the broker drops messages.
func New(url string, queues ...string) *RabbitMQ {
	return &RabbitMQ{url: url, queues: queues, connected: make(chan struct{})}
}

func (r *RabbitMQ) setPublisher(channel *amqp.Channel) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if channel != nil {
		r.publisher = channel
		close(r.connected)
	} else if r.publisher != nil {
		r.publisher = nil
		r.connected = make(chan struct{})
	}
}

// Consume handles the messages of a queue, up to `prefetch` at a time, until ctx is cancelled. Then it waits for the
// messages that are still being handled.
func (r *RabbitMQ) Consume(ctx context.Context, queue string, prefetch int, handler Handler) {
	for ctx.Err() == nil {
		err := r.consumeOnce(ctx, queue, prefetch, handler)
		if ctx.Err() != nil {
			return
		}
		log.Printf("RabbitMQ connection lost, trying again: %v", err)
		select {
		case <-ctx.Done():
		case <-time.After(reconnectDelay):
		}
	}
}

func (r *RabbitMQ) consumeOnce(ctx context.Context, queue string, prefetch int, handler Handler) error {
	connection, err := amqp.Dial(r.url)
	if err != nil {
		return err
	}
	defer connection.Close()

	publisher, err := connection.Channel()
	if err != nil {
		return err
	}
	if err := publisher.Confirm(false); err != nil {
		return err
	}
	for _, name := range r.queues {
		if _, err := publisher.QueueDeclare(name, true, false, false, false, nil); err != nil {
			return err
		}
	}
	consumer, err := connection.Channel()
	if err != nil {
		return err
	}
	if err := consumer.Qos(prefetch, 0, false); err != nil {
		return err
	}
	const tag = "executioner"
	messages, err := consumer.Consume(queue, tag, false, false, false, false, nil)
	if err != nil {
		return err
	}
	closed := connection.NotifyClose(make(chan *amqp.Error, 1))
	// Consuming alone is no use: when the publisher breaks, start over
	publisherClosed := publisher.NotifyClose(make(chan *amqp.Error, 1))
	go func() {
		<-publisherClosed
		_ = connection.Close()
	}()
	r.setPublisher(publisher)
	log.Print("Connected to RabbitMQ")

	var running sync.WaitGroup
	stop := context.AfterFunc(ctx, func() { _ = consumer.Cancel(tag, false) })
	defer stop()
	for message := range messages {
		if ctx.Err() != nil {
			_ = message.Nack(false, true)
			continue
		}
		running.Go(func() {
			// A job that has started is finished, also while the server is stopping
			if err := handler(context.WithoutCancel(ctx), message.Body); err != nil {
				log.Printf("Returning a message to the queue: %v", err)
				_ = message.Nack(false, true)
				return
			}
			if err := message.Ack(false); err != nil {
				log.Printf("Cannot acknowledge a message, it will be delivered again: %v", err)
			}
		})
	}
	if ctx.Err() != nil {
		running.Wait()
		r.setPublisher(nil)
		return ctx.Err()
	}
	// The connection is gone. Jobs in progress go on and publish over the next one.
	r.setPublisher(nil)
	select {
	case err := <-closed:
		if err != nil {
			return err
		}
	default:
	}
	return errors.New("the channel was closed")
}

// Publish sends a message that survives a restart of the broker, and returns when the broker has it.
func (r *RabbitMQ) Publish(ctx context.Context, queue string, body []byte) error {
	var err error
	for attempt := range publishAttempts {
		if attempt > 0 {
			time.Sleep(reconnectDelay)
		}
		if err = r.publishOnce(ctx, queue, body); err == nil {
			return nil
		}
		log.Printf("Cannot publish to %s: %v", queue, err)
	}
	return fmt.Errorf("cannot publish to %s: %w", queue, err)
}

func (r *RabbitMQ) publishOnce(ctx context.Context, queue string, body []byte) error {
	ctx, cancel := context.WithTimeout(ctx, publishTimeout)
	defer cancel()

	r.mu.Lock()
	connected := r.connected
	r.mu.Unlock()
	select {
	case <-connected:
	case <-ctx.Done():
		return errors.New("no connection to RabbitMQ")
	}
	r.mu.Lock()
	channel := r.publisher
	r.mu.Unlock()
	if channel == nil {
		return errors.New("no connection to RabbitMQ")
	}

	confirmation, err := channel.PublishWithDeferredConfirmWithContext(ctx, "", queue, false, false,
		amqp.Publishing{ContentType: "text/plain", DeliveryMode: amqp.Persistent, Body: body})
	if err != nil {
		return err
	}
	confirmed, err := confirmation.WaitContext(ctx)
	if err == nil && !confirmed {
		err = errors.New("the broker refused the message")
	}
	return err
}
