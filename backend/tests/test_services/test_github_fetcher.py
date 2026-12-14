import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from backend.app.config import Settings
from backend.app.services.github_fetcher import GitHubFetcher, GitHubServiceError


def test_github_rate_limit_fails_without_waiting_for_reset():
    response = SimpleNamespace(
        headers={
            "X-RateLimit-Remaining": "0",
            "X-RateLimit-Reset": "4102444800",
        }
    )
    fetcher = GitHubFetcher(Settings())

    with patch("backend.app.services.github_fetcher.asyncio.sleep", new_callable=AsyncMock) as sleep:
        with pytest.raises(GitHubServiceError, match="rate limit exceeded"):
            asyncio.run(fetcher._respect_rate_limit(response))
        sleep.assert_not_awaited()
