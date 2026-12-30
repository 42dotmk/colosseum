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
	url      string
	queues   []string
	presence []string

	slots   chan struct{}  // one for every message being handled, also those of an earlier connection
	running sync.WaitGroup // the same messages

	mu         sync.Mutex
	connection *amqp.Connection
	publisher  *amqp.Channel // nil while there is no connection
	connected  chan struct{} // closed as soon as there is a publisher
}

// New prepares a connection on which up to `prefetch` messages are handled at a time. The queues are created if they
// do not exist: without them the broker drops messages. The names in presence tell other servers what this one does:
// see Present.
func New(url string, prefetch int, queues, presence []string) *RabbitMQ {
	return &RabbitMQ{url: url, queues: queues, presence: presence, slots: make(chan struct{}, prefetch), connected: make(chan struct{})}
}

func (r *RabbitMQ) setConnection(connection *amqp.Connection, publisher *amqp.Channel) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if publisher != nil {
		close(r.connected)
	} else if r.publisher != nil {
		r.connected = make(chan struct{})
	}
	r.connection, r.publisher = connection, publisher
}

func presenceQueue(name string) string { return "executioner." + name }

// Present reports whether a connected server has this name in its presence list. Without an answer from the broker it
// is assumed to be there.
func (r *RabbitMQ) Present(name string) bool {
	r.mu.Lock()
	connection := r.connection
	r.mu.Unlock()
	if connection == nil {
		return true
	}
	// A channel of its own: the broker closes it when the queue does not exist
	channel, err := connection.Channel()
	if err != nil {
		return true
	}
	defer channel.Close()
	queue, err := channel.QueueDeclarePassive(presenceQueue(name), true, true, false, false, nil)
	if err != nil {
		var reason *amqp.Error
		return !errors.As(err, &reason) || reason.Code != amqp.NotFound
	}
	return queue.Consumers > 0
}

// announce consumes a queue for every name in the presence list. They stay empty and go away with the last server.
func (r *RabbitMQ) announce(channel *amqp.Channel) error {
	for _, name := range r.presence {
		if _, err := channel.QueueDeclare(presenceQueue(name), true, true, false, false, nil); err != nil {
			return err
		}
		messages, err := channel.Consume(presenceQueue(name), "", true, false, false, false, nil)
		if err != nil {
			return err
		}
		go func() {
			for range messages {
			}
		}()
	}
	return nil
}

// Consume handles the messages of a queue until ctx is cancelled. Then it waits for the messages that are still being
// handled, and keeps a connection for what they publish.
func (r *RabbitMQ) Consume(ctx context.Context, queue string, handler Handler) {
	for ctx.Err() == nil || len(r.slots) > 0 {
		err := r.consumeOnce(ctx, queue, handler)
		if err == nil {
			return
		}
		log.Printf("RabbitMQ connection lost, trying again: %v", err)
		time.Sleep(reconnectDelay)
	}
}

func (r *RabbitMQ) consumeOnce(ctx context.Context, queue string, handler Handler) error {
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
	closed := connection.NotifyClose(make(chan *amqp.Error, 1))
	// Consuming alone is no use: when the publisher breaks, start over
	publisherClosed := publisher.NotifyClose(make(chan *amqp.Error, 1))
	go func() {
		<-publisherClosed
		_ = connection.Close()
	}()
	r.setConnection(connection, publisher)
	// Jobs in progress go on when the connection is lost, and publish over the next one
	defer r.setConnection(nil, nil)
	log.Print("Connected to RabbitMQ")

	if ctx.Err() == nil {
		if err := r.receive(ctx, connection, queue, handler); ctx.Err() == nil {
			select {
			case reason := <-closed:
				if reason != nil {
					return reason
				}
			default:
			}
			return err
		}
	}

	finished := make(chan struct{})
	go func() {
		r.running.Wait()
		close(finished)
	}()
	select {
	case <-finished:
		return nil
	case <-closed:
		return errors.New("the connection was closed while finishing jobs")
	}
}

// receive handles messages until ctx is cancelled or the connection is gone. It does not wait for those in progress.
func (r *RabbitMQ) receive(ctx context.Context, connection *amqp.Connection, queue string, handler Handler) error {
	consumer, err := connection.Channel()
	if err != nil {
		return err
	}
	if err := consumer.Qos(cap(r.slots), 0, false); err != nil {
		return err
	}
	const tag = "executioner"
	messages, err := consumer.Consume(queue, tag, false, false, false, false, nil)
	if err != nil {
		return err
	}
	stop := context.AfterFunc(ctx, func() { _ = consumer.Cancel(tag, false) })
	defer stop()
	// A channel of its own, so that a server that is stopping is no longer present
	presence, err := connection.Channel()
	if err != nil {
		return err
	}
	defer presence.Close()
	if err := r.announce(presence); err != nil {
		return err
	}
	closed := connection.NotifyClose(make(chan *amqp.Error, 1))
	for message := range messages {
		// Jobs of an earlier connection still take their slots
		select {
		case r.slots <- struct{}{}:
		case <-ctx.Done():
			_ = message.Nack(false, true)
			continue
		case <-closed:
			// Reconnect now: the jobs that hold the slots need a connection to publish
			go func() {
				for range messages {
				}
			}()
			return errors.New("the connection was closed")
		}
		if ctx.Err() != nil || connection.IsClosed() {
			<-r.slots
			_ = message.Nack(false, true)
			continue
		}
		r.running.Go(func() {
			defer func() { <-r.slots }()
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
