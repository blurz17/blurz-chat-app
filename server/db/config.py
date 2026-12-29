# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

from pydantic_settings import BaseSettings, SettingsConfigDict


class settings(BaseSettings):
    DB_URL: str
    BCRYPT_ROUNDS: int = 14
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    refresh_token_expiary: int = 30  # Sliding cookie session TTL in days
    access_token_expiary: int = 15   # Short-lived in-memory access JWT in minutes
    REFRESH_SESSION_MAX_DAYS: int = 90
    REFRESH_GRACE_SECONDS: int = 15

    # Cookie settings (1st-party via Vercel/Vite proxy -> SameSite=Lax by default)
    COOKIE_SECURE: bool = False  # Set True in production (HTTPS)
    COOKIE_SAMESITE: str = "lax"
    COOKIE_DOMAIN: str | None = None

    Redis_Url: str

    MAIL_USERNAME: str = ""
    MAIL_PASSWORD: str = ""
    MAIL_FROM: str = ""
    MAIL_PORT: int = 587
    MAIL_SERVER: str = ""
    MAIL_FROM_NAME: str = "Blurz"
    MAIL_STARTTLS: bool = True
    MAIL_SSL_TLS: bool = False
    USE_CREDENTIALS: bool = True
    VALIDATE_CERTS: bool = True

    domain: str = "http://localhost:8000/api/v1"
    FRONTEND_URL: str = "http://localhost:5173"
    EXTRA_CORS_ORIGINS: str = ""
    password_secrete_reset: str

    CLOUDINARY_CLOUD_NAME: str = ""
    CLOUDINARY_API_KEY: str = ""
    CLOUDINARY_API_SECRET: str = ""

    # Web Push (VAPID)
    VAPID_PUBLIC_KEY: str = ""
    VAPID_PRIVATE_KEY: str = ""
    VAPID_SUBJECT: str = "mailto:admin@blurz.app"

    # WebRTC TURN (STUN uses Google public STUN by default)
    TURN_URL: str = ""
    TURN_USERNAME: str = ""
    TURN_CREDENTIAL: str = ""

    DEBUG: bool = True
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


config = settings()
