# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
import time
from fastapi import FastAPI
from fastapi.requests import Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from db.config import config

logger = logging.getLogger(__name__)

# Allow localhost AND any device on the local network (phones on same Wi-Fi).
LOCAL_ORIGIN_REGEX = (
    r"^https?://"
    r"(localhost"
    r"|127(\.\d{1,3}){3}"
    r"|192\.168(\.\d{1,3}){2}"
    r"|10(\.\d{1,3}){3}"
    r"|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}"
    r")(:\d+)?$"
)


def get_allowed_origins() -> list[str]:
    origins = {"https://blurz-chat-app.vercel.app"}
    if config.FRONTEND_URL:
        origins.add(config.FRONTEND_URL.rstrip("/"))
    if config.EXTRA_CORS_ORIGINS:
        for item in config.EXTRA_CORS_ORIGINS.split(","):
            cleaned = item.strip().rstrip("/")
            if cleaned:
                origins.add(cleaned)
    return sorted(origins)


def custome_simple_middle(app: FastAPI):
    @app.middleware("http")
    async def custome_logging(request: Request, call_next):
        start_time = time.time()
        response = await call_next(request)
        processed_time = time.time() - start_time
        client_host = request.client.host if request.client else "unknown"
        client_port = request.client.port if request.client else 0
        logger.info(
            "%s:%s - %s - %s - %s (%.3fs)",
            client_host,
            client_port,
            request.method,
            request.url.path,
            response.status_code,
            processed_time,
        )
        return response

    app.add_middleware(
        CORSMiddleware,
        allow_origins=get_allowed_origins(),
        allow_origin_regex=LOCAL_ORIGIN_REGEX,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "PUT", "OPTIONS"],
        allow_headers=["*"],
        allow_credentials=True,
    )

    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=["*"],
    )
