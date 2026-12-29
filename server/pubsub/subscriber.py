# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import asyncio
import json
import logging
import uuid
from typing import Awaitable, Callable
from redis.asyncio import Redis
from redis.exceptions import RedisError

logger = logging.getLogger(__name__)

MessageHandler = Callable[[dict], Awaitable[None]]


class PubSubListener:
    """
    Listens to Redis Pub/Sub channels (`chat:{id}` and `user:{id}`)
    and forwards decoded dicts to the registered handler.
    """

    def __init__(self, redis_client: Redis, poll_timeout: float = 0.5):
        self.redis = redis_client
        self.pubsub = self.redis.pubsub()
        self._handler: MessageHandler | None = None
        self._running = False
        self._poll_timeout = poll_timeout
        self._subscribed_channels: set[str] = set()

    def set_handler(self, handler: MessageHandler):
        self._handler = handler
        logger.info("PubSub handler registered: %s", getattr(handler, "__qualname__", repr(handler)))

    async def subscribe_channels(self, channels: list[str]):
        if not channels:
            return
        new_channels = [c for c in channels if c not in self._subscribed_channels]
        if not new_channels:
            return
        await self.pubsub.subscribe(*new_channels)
        self._subscribed_channels.update(new_channels)
        logger.info("Subscribed to %d channel(s)", len(new_channels))

    async def unsubscribe_channels(self, channels: list[str]):
        if not channels:
            return
        active = [c for c in channels if c in self._subscribed_channels]
        if not active:
            return
        await self.pubsub.unsubscribe(*active)
        self._subscribed_channels.difference_update(active)
        logger.info("Unsubscribed from %d channel(s)", len(active))

    async def subscribe(self, chat_ids: list[uuid.UUID]):
        await self.subscribe_channels([f"chat:{cid}" for cid in chat_ids])

    async def unsubscribe(self, chat_ids: list[uuid.UUID]):
        await self.unsubscribe_channels([f"chat:{cid}" for cid in chat_ids])

    async def subscribe_user(self, user_id: uuid.UUID):
        await self.subscribe_channels([f"user:{user_id}"])

    async def unsubscribe_user(self, user_id: uuid.UUID):
        await self.unsubscribe_channels([f"user:{user_id}"])

    async def listen(self):
        if not self._handler:
            logger.error("Call set_handler() before listen().")
            return

        self._running = True
        backoff = 1
        logger.info("PubSub listener started")

        while self._running:
            try:
                if not self._subscribed_channels:
                    await asyncio.sleep(self._poll_timeout)
                    continue

                raw = await self.pubsub.get_message(
                    ignore_subscribe_messages=True,
                    timeout=self._poll_timeout,
                )
                if raw is not None:
                    await self._process_one(raw)
                backoff = 1
            except asyncio.CancelledError:
                logger.info("PubSub listener cancelled")
                break
            except RedisError as e:
                logger.error("Redis error: %s. Reconnecting in %ds...", e, backoff)
                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, 30)
                await self._reconnect()
            except Exception as e:
                logger.error("Unexpected PubSub error: %s. Reconnecting in %ds...", e, backoff)
                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, 30)
                await self._reconnect()

        await self._close()

    async def stop(self):
        self._running = False

    async def _process_one(self, raw: dict) -> None:
        if raw.get("type") != "message":
            return
        try:
            decoded = self._decode(raw)
        except (json.JSONDecodeError, KeyError, ValueError) as e:
            logger.error("Failed to decode PubSub message: %s | raw=%s", e, raw)
            return
        try:
            await self._handler(decoded)
        except Exception as e:
            logger.error("PubSub handler error: %s", e)

    async def _reconnect(self) -> None:
        try:
            await self.pubsub.aclose()
        except Exception:
            pass
        self.pubsub = self.redis.pubsub()
        if self._subscribed_channels:
            try:
                await self.pubsub.subscribe(*self._subscribed_channels)
                logger.info("Re-subscribed to %d channel(s)", len(self._subscribed_channels))
            except Exception as e:
                logger.error("Re-subscribe failed: %s", e)

    async def _close(self) -> None:
        try:
            await self.pubsub.aclose()
        except Exception:
            pass
        logger.info("PubSub listener stopped")

    @staticmethod
    def _decode(raw: dict) -> dict:
        return {
            "channel": raw["channel"],
            "data": json.loads(raw["data"]),
        }
