
"""Gmail SMTP email service for Enterprise AI Agent."""

import logging
import re
import smtplib
import ssl

from email.message import EmailMessage
from email.utils import parseaddr

from .config import settings

logger = logging.getLogger(__name__)


class EmailServiceError(Exception):
    """Raised when an email cannot be sent."""


def _validate_email(email: str) -> str:
    email = (email or "").strip()

    if not email or len(email) > 254:
        raise EmailServiceError("A valid recipient email is required.")

    parsed_name, parsed_email = parseaddr(email)

    if parsed_name or parsed_email != email:
        raise EmailServiceError("Invalid email address.")

    pattern = (
        r"[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@"
        r"[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+"
    )

    if not re.fullmatch(pattern, email):
        raise EmailServiceError("Invalid email address.")

    return email


def send_email(to_email: str, subject: str, body: str) -> dict:
    """Send an email using the configured SMTP account."""

    smtp_host = settings.smtp_host.strip()
    smtp_port = settings.smtp_port
    smtp_user = settings.smtp_user.strip()
    smtp_password = settings.smtp_password.replace(" ", "")
    smtp_from = (settings.smtp_from or smtp_user).strip()

    if not smtp_host:
        raise EmailServiceError("SMTP_HOST is not configured.")

    if not smtp_user or not smtp_password:
        raise EmailServiceError(
            "SMTP_USER and SMTP_PASSWORD must be configured."
        )

    if smtp_port not in (465, 587):
        raise EmailServiceError("Use SMTP port 465 or 587.")

    recipient = _validate_email(to_email)

    if not subject or not subject.strip():
        raise EmailServiceError("Email subject cannot be empty.")

    if "\r" in subject or "\n" in subject:
        raise EmailServiceError("Invalid email subject.")

    if not body or not body.strip():
        raise EmailServiceError("Email body cannot be empty.")

    parsed_name, parsed_sender = parseaddr(smtp_from)
    if (
        parsed_name
        or parsed_sender != smtp_from
        or not re.fullmatch(
            r"[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@"
            r"[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+",
            smtp_from,
        )
    ):
        raise EmailServiceError("Invalid SMTP_FROM email address.")

    if smtp_from.lower() != smtp_user.lower():
        raise EmailServiceError(
            "SMTP_FROM must match SMTP_USER unless it is a "
            "verified Gmail sending alias."
        )

    message = EmailMessage()
    message["From"] = smtp_from
    message["To"] = recipient
    message["Subject"] = subject.strip()
    message.set_content(body.strip())

    try:
        context = ssl.create_default_context()

        if smtp_port == 465:
            with smtplib.SMTP_SSL(
                smtp_host,
                smtp_port,
                timeout=20,
                context=context,
            ) as server:
                server.login(smtp_user, smtp_password)
                server.send_message(message)

        else:
            with smtplib.SMTP(
                smtp_host,
                smtp_port,
                timeout=20,
            ) as server:
                server.ehlo()
                server.starttls(context=context)
                server.ehlo()
                server.login(smtp_user, smtp_password)
                server.send_message(message)

        logger.info("Email sent successfully to %s", recipient)

        return {
            "status": "success",
            "message": "Email sent successfully.",
            "recipient": recipient,
        }

    except (smtplib.SMTPException, OSError) as exc:
        logger.exception("Email delivery failed.")
        raise EmailServiceError(
            "Email delivery failed. Check SMTP configuration "
            "and Gmail account security."
        ) from exc
