# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
from redis.asyncio import Redis
from redis.exceptions import RedisError
from .config import config

logger = logging.getLogger(__name__)

_REDIS_KWARGS = dict(
    decode_responses=True,
    socket_keepalive=True,
    socket_connect_timeout=10,
    socket_timeout=30,
    health_check_interval=30,
    retry_on_timeout=True,
)

# Redis client for auth/session/ticket operations
Token_Blacklist = Redis.from_url(config.Redis_Url, **_REDIS_KWARGS)

# Separate Redis client for Pub/Sub + presence (blocking pubsub sockets shouldn't share with commands)
PubSub_Redis = Redis.from_url(config.Redis_Url, **_REDIS_KWARGS)


async def check_redis_connection() -> bool:
    try:
        await Token_Blacklist.ping()
        logger.info("Redis connection healthy")
        return True
    except RedisError as e:
        logger.warning("Redis connection check failed: %s", e)
        return False


async def add_to_blacklist(jti: str, exp: int = 1800) -> bool:
    try:
        result = await Token_Blacklist.set(name=f"bl:{jti}", value="1", ex=exp)
        return bool(result)
    except RedisError as e:
        logger.warning("Redis error in add_to_blacklist: %s", e)
        return False


async def check_blacklist(jti: str) -> bool:
    try:
        # Check both new prefixed key and legacy unprefixed key for seamless upgrade
        result = await Token_Blacklist.get(name=f"bl:{jti}")
        if result is not None:
            return True
        legacy = await Token_Blacklist.get(name=jti)
        return legacy is not None
    except RedisError as e:
        logger.warning("Redis error in check_blacklist: %s", e)
        return False
