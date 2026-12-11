"""Render cron entrypoint: untrusted WhatsApp reminders and the afternoon summary."""

import asyncio

from app.core.db import get_sessionmaker
from app.services.attendance_reminders import notify_missing_replies, send_untrusted_reminders


async def _run() -> None:
    async with get_sessionmaker()() as session:
        reminded = await send_untrusted_reminders(session)
        missing = await notify_missing_replies(session)
    print(f"reminded={reminded} missing={missing}")


def main() -> None:
    asyncio.run(_run())


if __name__ == "__main__":
    main()
