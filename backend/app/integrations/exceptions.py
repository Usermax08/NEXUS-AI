"""Shared exception types for real external integrations."""


class IntegrationError(Exception):
    """Base error for integration failures."""


class IntegrationNotConfiguredError(IntegrationError):
    """Raised when required credentials or endpoints are not configured."""


class IntegrationRequestError(IntegrationError):
    """Raised when an upstream API request fails or returns invalid data."""
