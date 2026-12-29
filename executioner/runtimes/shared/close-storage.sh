#!/bin/bash
# Tests of one submission share the container. A program must not leave anything behind for the next test: it could
# store a hidden input and print it in a visible test. (/exc/runner --confine closes shared memory and queues.)
# PRIVATE_DIRS, set by the image, are other folders that anyone may write to and that only compiling needs.
for dir in /tmp /var/tmp /dev/shm /dev/mqueue /run/lock; do
  [ -d "$dir" ] || continue
  find "$dir" -mindepth 1 -delete && chmod 755 "$dir" || exit 1
done
for dir in ${PRIVATE_DIRS}; do
  chmod 700 "$dir" || exit 1
done
