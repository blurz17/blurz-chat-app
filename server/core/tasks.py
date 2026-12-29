# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
from pathlib import Path

import httpx
from jinja2 import Template

from db.config import config

logger = logging.getLogger("uvicorn.error")
BASE_DIR = Path(__file__).resolve().parent.parent / "mailserver" / "templates"


async def bg_send_mail(rec: list[str], sub: str, html_path: str, data_var: dict | None = None):
    """
    Send transactional email via the Brevo HTTP API v3 (Port 443).
    Uses `MAIL_PASSWORD` as the Brevo API key (`xkeysib-...`) and `MAIL_FROM` as verified sender.
    """
    api_key = (config.MAIL_PASSWORD or "").strip()
    sender_email = (config.MAIL_FROM or "").strip()
    sender_name = (config.MAIL_FROM_NAME or "Blurz").strip()

    if not api_key or not sender_email:
        logger.error("[MAIL] Missing MAIL_PASSWORD (Brevo API key) or MAIL_FROM; cannot send to %s", rec)
        return

    try:
        template_path = BASE_DIR / html_path
        with open(template_path, "r", encoding="utf-8") as f:
            html_template = f.read()

        html_content = Template(html_template).render(**(data_var or {}))

        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={
                    "accept": "application/json",
                    "api-key": api_key,
                    "content-type": "application/json",
                },
                json={
                    "sender": {"name": sender_name, "email": sender_email},
                    "to": [{"email": email} for email in rec],
                    "subject": sub,
                    "htmlContent": html_content,
                },
            )
            if resp.status_code >= 400:
                logger.error(
                    "[MAIL] Brevo API error %s for %s: %s",
                    resp.status_code,
                    rec,
                    resp.text,
                )
                return

        logger.info("[MAIL] Sent '%s' via Brevo HTTP API to %s", sub, rec)
    except Exception as e:
        logger.error("[MAIL] Failed to send email to %s: %s", rec, str(e))
