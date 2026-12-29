# Copyright (c) 2026 Blurz
#
# This source code is licensed under the MIT license found in the
# LICENSE file in the root directory of this source tree.

import logging
from pathlib import Path

import httpx
from fastapi_mail import ConnectionConfig, FastMail, MessageSchema, MessageType
from jinja2 import Template

from db.config import config

logger = logging.getLogger("uvicorn.error")
BASE_DIR = Path(__file__).resolve().parent.parent / "mailserver" / "templates"


def _render_template(html_path: str, data_var: dict | None = None) -> str:
    template_path = BASE_DIR / html_path
    with open(template_path, "r", encoding="utf-8") as f:
        html_template = f.read()
    return Template(html_template).render(**(data_var or {}))


async def _send_via_brevo_api(
    api_key: str,
    sender_name: str,
    sender_email: str,
    rec: list[str],
    sub: str,
    html_content: str,
) -> None:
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


async def _send_via_smtp(
    username: str,
    password: str,
    sender_name: str,
    sender_email: str,
    rec: list[str],
    sub: str,
    html_content: str,
) -> None:
    mail_cfg = ConnectionConfig(
        MAIL_USERNAME=username,
        MAIL_PASSWORD=password,
        MAIL_FROM=sender_email,
        MAIL_PORT=config.MAIL_PORT,
        MAIL_SERVER=config.MAIL_SERVER.strip(),
        MAIL_FROM_NAME=sender_name,
        MAIL_STARTTLS=config.MAIL_STARTTLS,
        MAIL_SSL_TLS=config.MAIL_SSL_TLS,
        USE_CREDENTIALS=config.USE_CREDENTIALS,
        VALIDATE_CERTS=config.VALIDATE_CERTS,
    )
    fm = FastMail(config=mail_cfg)
    message = MessageSchema(
        recipients=rec,
        subject=sub,
        subtype=MessageType.html,
        body=html_content,
    )
    await fm.send_message(message)
    logger.info(
        "[MAIL] Sent '%s' via SMTP (%s:%s) to %s",
        sub,
        config.MAIL_SERVER,
        config.MAIL_PORT,
        rec,
    )


async def bg_send_mail(rec: list[str], sub: str, html_path: str, data_var: dict | None = None):
    """
    Send transactional email:
    - Uses Brevo HTTP API v3 (Port 443) automatically when `MAIL_PASSWORD` starts with `xkeysib-`.
    - Otherwise uses standard SMTP via fastapi-mail (e.g. Gmail App Password on `smtp.gmail.com:587`).
    """
    password = (config.MAIL_PASSWORD or "").strip()
    sender_email = (config.MAIL_FROM or "").strip()
    sender_name = (config.MAIL_FROM_NAME or "Blurz").strip()
    username = (config.MAIL_USERNAME or sender_email).strip()

    if not password or not sender_email:
        logger.error("[MAIL] Missing MAIL_PASSWORD or MAIL_FROM; cannot send to %s", rec)
        return

    try:
        html_content = _render_template(html_path, data_var)

        if password.startswith("xkeysib-"):
            await _send_via_brevo_api(
                api_key=password,
                sender_name=sender_name,
                sender_email=sender_email,
                rec=rec,
                sub=sub,
                html_content=html_content,
            )
        elif (config.MAIL_SERVER or "").strip():
            await _send_via_smtp(
                username=username,
                password=password,
                sender_name=sender_name,
                sender_email=sender_email,
                rec=rec,
                sub=sub,
                html_content=html_content,
            )
        else:
            logger.error(
                "[MAIL] MAIL_PASSWORD is not a Brevo API key (xkeysib-...) and MAIL_SERVER is empty; cannot send to %s",
                rec,
            )
    except Exception as e:
        logger.error("[MAIL] Failed to send email to %s: %s", rec, str(e))
